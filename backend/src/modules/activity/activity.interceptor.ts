import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { ActivityStatus } from '@prisma/client';
import { Request } from 'express';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { AuthenticatedUser } from '@/common/types/auth.types';
import { ActivityService } from './activity.service';

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

// Paths handled by explicit domain events (auth) or that are noisy/internal —
// skipped here to avoid duplicate or low-value entries.
const SKIP_PREFIXES = ['/api/v1/auth', '/api/v1/activity'];

/**
 * Globally records every successful or failed mutating HTTP request as an
 * activity entry. Writes go through ActivityService's non-blocking buffer, so
 * this adds negligible latency to the request.
 */
@Injectable()
export class ActivityInterceptor implements NestInterceptor {
  constructor(private readonly activity: ActivityService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<Request>();
    const method = req.method;

    if (!MUTATING.has(method) || this.shouldSkip(req.path)) {
      return next.handle();
    }

    const user = req.user as AuthenticatedUser | undefined;
    const { resourceType, resourceId } = this.parsePath(req.path);
    const base = {
      userId: user?.id ?? null,
      method,
      path: req.path,
      resourceType,
      resourceId,
      ip: req.ip ?? null,
      userAgent: req.get('user-agent') ?? null,
    };

    return next.handle().pipe(
      tap({
        next: () => {
          this.activity.record({
            ...base,
            action: `${resourceType ?? 'request'}.${this.verb(method)}`,
            description: `${method} ${req.path}`,
            statusCode: context.switchToHttp().getResponse().statusCode,
            status: ActivityStatus.SUCCESS,
          });
        },
        error: (err: { status?: number }) => {
          this.activity.record({
            ...base,
            action: `${resourceType ?? 'request'}.${this.verb(method)}`,
            description: `${method} ${req.path} failed`,
            statusCode: err?.status ?? 500,
            status: ActivityStatus.FAILURE,
          });
        },
      }),
    );
  }

  private shouldSkip(path: string): boolean {
    return SKIP_PREFIXES.some((p) => path.startsWith(p));
  }

  private verb(method: string): string {
    switch (method) {
      case 'POST':
        return 'created';
      case 'DELETE':
        return 'deleted';
      default:
        return 'updated';
    }
  }

  /** Derive resourceType + id from /api/v1/<resource>/<id?>/<sub?>. */
  private parsePath(path: string): {
    resourceType: string | null;
    resourceId: string | null;
  } {
    const segments = path
      .replace(/^\/api\/v\d+\//, '')
      .split('/')
      .filter(Boolean);
    return {
      resourceType: segments[0] ?? null,
      resourceId: segments[1] ?? null,
    };
  }
}
