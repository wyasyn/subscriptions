import { Inject, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';
import {
  NOTIFICATION_CHANNELS,
  NotificationChannel,
  NotificationPayload,
} from './channels/notification-channel.interface';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(NOTIFICATION_CHANNELS)
    private readonly channels: NotificationChannel[],
  ) {}

  /**
   * Dispatches a notification through every channel enabled for the user's
   * preferences. In-app persistence and email delivery are independent.
   */
  async dispatch(
    payload: Omit<NotificationPayload, 'userEmail'> & { userEmail?: string },
  ): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.userId },
      select: { email: true, notificationPrefs: true },
    });
    if (!user) return;

    const prefs = (user.notificationPrefs as Record<string, unknown>) ?? {};
    const full: NotificationPayload = { ...payload, userEmail: user.email };

    await Promise.all(
      this.channels
        .filter((c) => c.isEnabled(prefs))
        .map((c) =>
          c.send(full).catch((e) =>
            this.logger.error(
              `Channel ${c.name} failed: ${(e as Error).message}`,
            ),
          ),
        ),
    );
  }

  list(userId: string, unreadOnly = false) {
    return this.prisma.notification.findMany({
      where: { userId, ...(unreadOnly && { isRead: false }) },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async markRead(userId: string, id: string) {
    await this.prisma.notification.updateMany({
      where: { id, userId },
      data: { isRead: true },
    });
    return { success: true };
  }

  async markAllRead(userId: string) {
    await this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });
    return { success: true };
  }
}
