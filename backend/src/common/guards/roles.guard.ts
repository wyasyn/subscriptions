import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { AuthenticatedUser } from '../types/auth.types';
import { ROLES_KEY } from '../decorators/roles.decorator';

/**
 * Enforces @Roles(...) on a handler. Runs after JwtAuthGuard, so req.user is
 * populated.
 *
 * Routes without @Roles short-circuit immediately and incur NO database work —
 * so the vast majority of traffic (dashboard, subscriptions, assistant) is
 * unaffected. Only role-guarded routes (a handful of admin endpoints) perform a
 * single primary-key lookup to read the *current* role from the database. This
 * makes promotions/demotions take effect instantly (no re-login needed) at
 * negligible cost, rather than trusting the possibly-stale role in the JWT.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;

    const user = context.switchToHttp().getRequest().user as
      | AuthenticatedUser
      | undefined;
    if (!user) throw new ForbiddenException('Insufficient permissions');

    // Read the live role (not the token's, which may be stale).
    const record = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { role: true },
    });
    if (!record || !required.includes(record.role)) {
      throw new ForbiddenException('Insufficient permissions');
    }

    // Keep req.user in sync for any downstream handler that reads the role.
    user.role = record.role;
    return true;
  }
}
