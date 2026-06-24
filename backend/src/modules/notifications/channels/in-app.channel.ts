import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import {
  NotificationChannel,
  NotificationPayload,
} from './notification-channel.interface';

@Injectable()
export class InAppChannel implements NotificationChannel {
  readonly name = 'in-app' as const;

  constructor(private readonly prisma: PrismaService) {}

  isEnabled(prefs: Record<string, unknown>): boolean {
    return prefs.inApp !== false; // default on
  }

  async send(payload: NotificationPayload): Promise<void> {
    try {
      await this.prisma.notification.create({
        data: {
          userId: payload.userId,
          type: payload.type,
          severity: payload.severity,
          title: payload.title,
          body: payload.body,
          relatedSubscriptionId: payload.relatedSubscriptionId,
          dedupeKey: payload.dedupeKey,
        },
      });
    } catch (e) {
      // Unique (userId, dedupeKey) violation => already notified; ignore.
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        return;
      }
      throw e;
    }
  }
}
