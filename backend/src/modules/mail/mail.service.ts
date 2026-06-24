import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';

/**
 * Thin mailer used for transactional auth emails (password reset, login codes).
 * If RESEND_API_KEY is not configured the email is logged instead of sent, so
 * the flows remain testable in local development.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly resend: Resend | null;
  private readonly from: string;
  private readonly isDev: boolean;

  constructor(private readonly config: ConfigService) {
    const key = this.config.get<string>('RESEND_API_KEY');
    this.resend = key ? new Resend(key) : null;
    this.from = this.config.get<string>('EMAIL_FROM')!;
    this.isDev = this.config.get('NODE_ENV') !== 'production';
  }

  get configured(): boolean {
    return this.resend !== null;
  }

  async send(to: string, subject: string, html: string): Promise<void> {
    if (!this.resend) {
      this.logger.warn(
        `[email not configured] would send to ${to} — "${subject}"`,
      );
      return;
    }
    try {
      await this.resend.emails.send({ from: this.from, to, subject, html });
    } catch (e) {
      this.logger.error(`Failed to send "${subject}" to ${to}: ${(e as Error).message}`);
    }
  }

  passwordResetEmail(token: string): { subject: string; html: string } {
    return {
      subject: 'Reset your password',
      html: this.wrap(
        'Reset your password',
        `<p>Use the code below to reset your password. It expires in 30 minutes.</p>
         <p style="font-size:22px;font-weight:700;letter-spacing:1px">${token}</p>
         <p>If you didn't request this, you can ignore this email.</p>`,
      ),
    };
  }

  loginCodeEmail(code: string): { subject: string; html: string } {
    return {
      subject: 'Your login code',
      html: this.wrap(
        'Your login code',
        `<p>Enter this code to sign in. It expires in 10 minutes.</p>
         <p style="font-size:28px;font-weight:700;letter-spacing:4px">${code}</p>
         <p>If you didn't try to sign in, you can ignore this email.</p>`,
      ),
    };
  }

  private wrap(title: string, body: string): string {
    return `<div style="font-family:system-ui,sans-serif;max-width:520px;margin:auto">
      <h2 style="color:#111">${title}</h2>
      ${body}
      <hr style="border:none;border-top:1px solid #eee;margin:24px 0"/>
      <p style="color:#999;font-size:12px">Subscription Tracker</p>
    </div>`;
  }
}
