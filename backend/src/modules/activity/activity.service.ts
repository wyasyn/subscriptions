import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ActivityStatus, Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { AuthenticatedUser } from '@/common/types/auth.types';
import { ListActivityQuery } from './dto/activity.dto';

export interface RecordActivityInput {
  userId?: string | null;
  action: string;
  resourceType?: string | null;
  resourceId?: string | null;
  description?: string | null;
  method?: string | null;
  path?: string | null;
  statusCode?: number | null;
  status?: ActivityStatus;
  ip?: string | null;
  userAgent?: string | null;
  metadata?: Prisma.InputJsonValue | null;
}

/**
 * Append-only activity / audit log.
 *
 * Writes are non-blocking: `record()` pushes into an in-memory buffer and
 * returns immediately. A background timer flushes the buffer in batches via
 * `createMany` (and an early flush triggers when the buffer is large). Remaining
 * entries are flushed on shutdown. This keeps the request path fast and
 * decoupled from the audit store, at the cost of at-most a few seconds /
 * a crash-window of un-persisted events — the standard trade-off for
 * high-volume audit logging.
 */
@Injectable()
export class ActivityService implements OnModuleDestroy {
  private readonly logger = new Logger(ActivityService.name);
  private buffer: Prisma.ActivityLogCreateManyInput[] = [];
  private flushing = false;
  private readonly maxBuffer = 200;
  private readonly flushIntervalMs = 2000;
  private readonly timer: NodeJS.Timeout;

  constructor(private readonly prisma: PrismaService) {
    this.timer = setInterval(() => {
      void this.flush();
    }, this.flushIntervalMs);
    // Don't keep the event loop alive solely for the flush timer.
    this.timer.unref?.();
  }

  /** Fire-and-forget: enqueue an activity entry. Never throws to the caller. */
  record(entry: RecordActivityInput): void {
    try {
      this.buffer.push({
        userId: entry.userId ?? null,
        action: entry.action,
        resourceType: entry.resourceType ?? null,
        resourceId: entry.resourceId ?? null,
        description: entry.description ?? null,
        method: entry.method ?? null,
        path: entry.path ?? null,
        statusCode: entry.statusCode ?? null,
        status: entry.status ?? ActivityStatus.SUCCESS,
        ip: entry.ip ?? null,
        userAgent: entry.userAgent ?? null,
        metadata: entry.metadata ?? Prisma.DbNull,
      });
      if (this.buffer.length >= this.maxBuffer) {
        void this.flush();
      }
    } catch (err) {
      this.logger.error(`Failed to enqueue activity: ${(err as Error).message}`);
    }
  }

  private async flush(): Promise<void> {
    if (this.flushing || this.buffer.length === 0) return;
    this.flushing = true;
    const batch = this.buffer.splice(0, this.buffer.length);
    try {
      await this.prisma.activityLog.createMany({ data: batch });
    } catch (err) {
      this.logger.error(
        `Failed to flush ${batch.length} activity entries: ${(err as Error).message}`,
      );
    } finally {
      this.flushing = false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.timer);
    await this.flush();
  }

  /**
   * Tenant-scoped listing. Regular users only ever see their own activity;
   * admins can see everything and may filter by a specific user (including
   * system events where userId is null).
   */
  async list(requester: AuthenticatedUser, q: ListActivityQuery) {
    const isAdmin = requester.role === UserRole.ADMIN;
    const page = q.page ?? 1;
    const pageSize = Math.min(q.pageSize ?? 50, 200);

    const where: Prisma.ActivityLogWhereInput = {};

    if (isAdmin) {
      // Admin: optionally narrow to one user; otherwise all (incl. system).
      if (q.userId) where.userId = q.userId;
    } else {
      // Non-admin: hard-locked to own activity.
      where.userId = requester.id;
    }

    if (q.action) where.action = { contains: q.action, mode: 'insensitive' };
    if (q.resourceType) where.resourceType = q.resourceType;
    if (q.status) where.status = q.status;
    if (q.from || q.to) {
      where.createdAt = {
        ...(q.from && { gte: new Date(q.from) }),
        ...(q.to && { lte: new Date(q.to) }),
      };
    }

    const [items, total] = await this.prisma.$transaction([
      this.prisma.activityLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        ...(isAdmin && {
          include: { user: { select: { id: true, email: true, name: true } } },
        }),
      }),
      this.prisma.activityLog.count({ where }),
    ]);

    return { items, total, page, pageSize };
  }
}
