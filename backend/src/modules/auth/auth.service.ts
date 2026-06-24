import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService, JwtSignOptions } from '@nestjs/jwt';
import { UserRole, VerificationTokenType } from '@prisma/client';
import * as argon2 from 'argon2';
import { createHash, randomBytes, randomInt } from 'crypto';
import { PrismaService } from '@/prisma/prisma.service';
import { JwtPayload } from '@/common/types/auth.types';
import { ActivityService } from '@/modules/activity/activity.service';
import { MailService } from '@/modules/mail/mail.service';
import { ReferenceService } from '@/modules/reference/reference.service';
import { AssistantWalletService } from '@/modules/assistant/assistant-wallet.service';
import { LoginDto, RegisterDto } from './dto/auth.dto';

const MAX_OTP_ATTEMPTS = 5;
const RESET_TTL_MIN = 30;
const LOGIN_CODE_TTL_MIN = 10;

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

const DEFAULT_NOTIFICATION_PREFS = {
  email: true,
  inApp: true,
  renewalReminders: true,
  weeklySummary: true,
  unusedAlerts: true,
};

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly activity: ActivityService,
    private readonly mail: MailService,
    private readonly reference: ReferenceService,
    private readonly assistantWallet: AssistantWalletService,
  ) {}

  private get devReveal(): boolean {
    // In development without email configured, return the code in the response
    // so the flows are testable locally. Never in production.
    return this.config.get('NODE_ENV') !== 'production' && !this.mail.configured;
  }

  async register(dto: RegisterDto): Promise<AuthTokens & { userId: string }> {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
    });
    if (existing) throw new ConflictException('Email already registered');

    const passwordHash = await argon2.hash(dto.password);
    const locale = this.reference.resolveLocale({
      country: dto.country,
      baseCurrency: dto.baseCurrency,
      timezone: dto.timezone,
    });
    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email: dto.email.toLowerCase(),
          passwordHash,
          name: dto.name,
          country: locale.country,
          baseCurrency: locale.baseCurrency,
          timezone: locale.timezone,
          notificationPrefs: DEFAULT_NOTIFICATION_PREFS,
        },
      });
      await this.assistantWallet.grantSignupBonus(tx, created.id);
      return created;
    });

    const tokens = await this.issueTokens(user.id, user.email, user.role);
    this.activity.record({
      userId: user.id,
      action: 'auth.register',
      resourceType: 'user',
      resourceId: user.id,
      description: `New account registered: ${user.email}`,
    });
    return { ...tokens, userId: user.id };
  }

  async login(dto: LoginDto): Promise<AuthTokens> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
    });
    if (!user) throw new UnauthorizedException('Invalid credentials');

    const valid = await argon2.verify(user.passwordHash, dto.password);
    if (!valid) throw new UnauthorizedException('Invalid credentials');

    this.activity.record({
      userId: user.id,
      action: 'auth.login',
      resourceType: 'auth',
      description: `User logged in: ${user.email}`,
    });
    return this.issueTokens(user.id, user.email, user.role);
  }

  /** Validates + rotates a refresh token, returning a fresh token pair. */
  async refresh(refreshToken: string): Promise<AuthTokens> {
    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(refreshToken, {
        secret: this.config.get<string>('JWT_REFRESH_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const tokenHash = this.hashToken(refreshToken);
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
    });
    if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
      throw new UnauthorizedException('Refresh token expired or revoked');
    }

    // Rotation: revoke the used token before issuing a new pair.
    await this.prisma.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date() },
    });

    return this.issueTokens(
      payload.sub,
      payload.email,
      payload.role ?? UserRole.USER,
    );
  }

  async logout(refreshToken: string): Promise<void> {
    const tokenHash = this.hashToken(refreshToken);
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        country: true,
        baseCurrency: true,
        timezone: true,
        notificationPrefs: true,
        createdAt: true,
      },
    });
    if (!user) throw new UnauthorizedException();
    return user;
  }

  // --- Password management -------------------------------------------------

  /** Change password while authenticated (requires the current password). */
  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    const valid = await argon2.verify(user.passwordHash, currentPassword);
    if (!valid) throw new UnauthorizedException('Current password is incorrect');

    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await argon2.hash(newPassword) },
    });
    await this.revokeAllRefreshTokens(userId);

    this.activity.record({
      userId,
      action: 'auth.password_changed',
      resourceType: 'auth',
      description: 'Password changed',
    });
    return { success: true };
  }

  /** Begin a password reset: emails a code. Always returns a generic message. */
  async forgotPassword(email: string) {
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase() },
    });

    let devToken: string | undefined;
    if (user) {
      const token = randomBytes(24).toString('base64url');
      await this.createVerificationToken(
        user.id,
        VerificationTokenType.PASSWORD_RESET,
        token,
        RESET_TTL_MIN,
      );
      const { subject, html } = this.mail.passwordResetEmail(token);
      await this.mail.send(user.email, subject, html);
      this.activity.record({
        userId: user.id,
        action: 'auth.password_reset_requested',
        resourceType: 'auth',
      });
      if (this.devReveal) devToken = token;
    }

    return {
      success: true,
      message: 'If an account exists for that email, a reset code has been sent.',
      ...(devToken && { devToken }),
    };
  }

  /** Complete a password reset using the emailed code. */
  async resetPassword(email: string, token: string, newPassword: string) {
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase() },
    });
    const ok =
      user &&
      (await this.consumeVerificationToken(
        user.id,
        VerificationTokenType.PASSWORD_RESET,
        token,
      ));
    if (!user || !ok) {
      throw new BadRequestException('Invalid or expired reset code');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await argon2.hash(newPassword) },
    });
    await this.revokeAllRefreshTokens(user.id);

    this.activity.record({
      userId: user.id,
      action: 'auth.password_reset',
      resourceType: 'auth',
      description: 'Password reset via email',
    });
    return { success: true };
  }

  // --- Passwordless email-code login --------------------------------------

  /** Request a one-time login code by email. Generic response. */
  async requestLoginCode(email: string) {
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase() },
    });

    let devCode: string | undefined;
    if (user) {
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
      await this.createVerificationToken(
        user.id,
        VerificationTokenType.LOGIN_OTP,
        code,
        LOGIN_CODE_TTL_MIN,
      );
      const { subject, html } = this.mail.loginCodeEmail(code);
      await this.mail.send(user.email, subject, html);
      this.activity.record({
        userId: user.id,
        action: 'auth.login_code_requested',
        resourceType: 'auth',
      });
      if (this.devReveal) devCode = code;
    }

    return {
      success: true,
      message: 'If an account exists for that email, a login code has been sent.',
      ...(devCode && { devCode }),
    };
  }

  /** Exchange a valid login code for tokens. */
  async verifyLoginCode(email: string, code: string): Promise<AuthTokens> {
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase() },
    });
    const ok =
      user &&
      (await this.consumeVerificationToken(
        user.id,
        VerificationTokenType.LOGIN_OTP,
        code,
      ));
    if (!user || !ok) {
      throw new UnauthorizedException('Invalid or expired login code');
    }

    this.activity.record({
      userId: user.id,
      action: 'auth.login',
      resourceType: 'auth',
      description: `Passwordless login: ${user.email}`,
    });
    return this.issueTokens(user.id, user.email, user.role);
  }

  // --- Verification-token helpers -----------------------------------------

  private async createVerificationToken(
    userId: string,
    type: VerificationTokenType,
    plaintext: string,
    ttlMinutes: number,
  ): Promise<void> {
    // Invalidate any prior unconsumed token of the same type first.
    await this.prisma.verificationToken.updateMany({
      where: { userId, type, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    await this.prisma.verificationToken.create({
      data: {
        userId,
        type,
        tokenHash: this.hashToken(plaintext),
        expiresAt: new Date(Date.now() + ttlMinutes * 60_000),
      },
    });
  }

  /**
   * Validates and single-use-consumes a verification token. Enforces an attempt
   * limit so 6-digit login codes can't be brute-forced within their TTL.
   */
  private async consumeVerificationToken(
    userId: string,
    type: VerificationTokenType,
    plaintext: string,
  ): Promise<boolean> {
    const vt = await this.prisma.verificationToken.findFirst({
      where: { userId, type, consumedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!vt) return false;

    if (vt.attempts >= MAX_OTP_ATTEMPTS) {
      await this.prisma.verificationToken.update({
        where: { id: vt.id },
        data: { consumedAt: new Date() },
      });
      return false;
    }

    if (vt.tokenHash !== this.hashToken(plaintext)) {
      await this.prisma.verificationToken.update({
        where: { id: vt.id },
        data: { attempts: { increment: 1 } },
      });
      return false;
    }

    await this.prisma.verificationToken.update({
      where: { id: vt.id },
      data: { consumedAt: new Date() },
    });
    return true;
  }

  private revokeAllRefreshTokens(userId: string) {
    return this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async issueTokens(
    userId: string,
    email: string,
    role: UserRole,
  ): Promise<AuthTokens> {
    const payload: JwtPayload = { sub: userId, email, role };

    const accessToken = await this.jwt.signAsync(payload, {
      secret: this.config.get<string>('JWT_ACCESS_SECRET'),
      expiresIn: this.config.get<string>('JWT_ACCESS_TTL'),
    } as JwtSignOptions);

    // Add jti so identical payloads still produce unique refresh tokens.
    const refreshToken = await this.jwt.signAsync(
      { ...payload, jti: randomBytes(16).toString('hex') },
      {
        secret: this.config.get<string>('JWT_REFRESH_SECRET'),
        expiresIn: this.config.get<string>('JWT_REFRESH_TTL'),
      } as JwtSignOptions,
    );

    const decoded = this.jwt.decode(refreshToken) as { exp: number };
    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: this.hashToken(refreshToken),
        expiresAt: new Date(decoded.exp * 1000),
      },
    });

    return { accessToken, refreshToken };
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
