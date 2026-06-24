import { NotificationSeverity, NotificationType } from '@prisma/client';

export interface NotificationPayload {
  userId: string;
  userEmail: string;
  type: NotificationType;
  severity: NotificationSeverity;
  title: string;
  body: string;
  relatedSubscriptionId?: string;
  dedupeKey?: string;
}

export const NOTIFICATION_CHANNELS = Symbol('NOTIFICATION_CHANNELS');

export interface NotificationChannel {
  readonly name: 'in-app' | 'email';
  /** Whether this channel is enabled for the given user prefs. */
  isEnabled(prefs: Record<string, unknown>): boolean;
  send(payload: NotificationPayload): Promise<void>;
}
