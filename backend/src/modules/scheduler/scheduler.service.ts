import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import {
  NotificationSeverity,
  NotificationType,
  Prisma,
  SubscriptionStatus,
} from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { CurrencyService } from '@/modules/currency/currency.service';
import { NotificationsService } from '@/modules/notifications/notifications.service';
import { DashboardService } from '@/modules/dashboard/dashboard.service';
import {
  currentPeriod,
  nextRenewalFrom,
} from '@/common/utils/billing.util';

const DAY = 24 * 60 * 60 * 1000;
const UNUSED_THRESHOLD_DAYS = 30;

@Injectable()
export class SchedulerService {
  private readonly logger = new Logger(SchedulerService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly currency: CurrencyService,
    private readonly notifications: NotificationsService,
    private readonly dashboard: DashboardService,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_2AM, { name: 'daily-fx' })
  async refreshFx(): Promise<number> {
    return this.currency.refreshRates();
  }

  /**
   * Daily: advance due auto-renew subscriptions, record their payment, and
   * emit renewal reminders for subscriptions inside their reminder window.
   */
  @Cron(CronExpression.EVERY_DAY_AT_6AM, { name: 'daily-renewals' })
  async processRenewals(): Promise<{ advanced: number; reminders: number }> {
    const now = new Date();
    let advanced = 0;
    let reminders = 0;

    const active = await this.prisma.subscription.findMany({
      where: {
        status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIAL] },
      },
      include: { user: { select: { baseCurrency: true } } },
    });

    for (const sub of active) {
      // Reminder: within reminderDaysBefore of the renewal date.
      const daysUntil = Math.ceil(
        (sub.nextRenewalDate.getTime() - now.getTime()) / DAY,
      );
      if (daysUntil >= 0 && daysUntil <= sub.reminderDaysBefore) {
        await this.notifications.dispatch({
          userId: sub.userId,
          type: NotificationType.RENEWAL_REMINDER,
          severity: NotificationSeverity.WARNING,
          title: `${sub.name} renews in ${daysUntil} day${daysUntil === 1 ? '' : 's'}`,
          body: `Your ${sub.name} subscription (${sub.currency} ${Number(
            sub.amount,
          ).toFixed(2)}) renews on ${sub.nextRenewalDate.toDateString()}.`,
          relatedSubscriptionId: sub.id,
          dedupeKey: `renewal:${sub.id}:${sub.nextRenewalDate.toISOString().slice(0, 10)}`,
        });
        reminders++;
      }

      // Advance past-due auto-renew subscriptions and record a payment.
      if (sub.autoRenew && sub.nextRenewalDate <= now) {
        const base = sub.user.baseCurrency;
        const baseAmount = await this.currency.convert(
          Number(sub.amount),
          sub.currency,
          base,
        );
        const period = currentPeriod(
          sub.nextRenewalDate,
          sub.billingCycle,
          sub.customIntervalDays,
        );

        await this.prisma.paymentRecord.create({
          data: {
            subscriptionId: sub.id,
            userId: sub.userId,
            amount: new Prisma.Decimal(sub.amount),
            currency: sub.currency,
            baseAmount: new Prisma.Decimal(baseAmount.toFixed(2)),
            baseCurrency: base,
            paidAt: sub.nextRenewalDate,
            periodStart: period.start,
            periodEnd: period.end,
          },
        });

        await this.prisma.subscription.update({
          where: { id: sub.id },
          data: {
            nextRenewalDate: nextRenewalFrom(
              sub.nextRenewalDate,
              sub.billingCycle,
              sub.customIntervalDays,
            ),
          },
        });
        advanced++;
      }
    }

    this.logger.log(`Renewals processed: ${advanced} advanced, ${reminders} reminders`);
    return { advanced, reminders };
  }

  /** Daily: flag subscriptions unused beyond the threshold. */
  @Cron(CronExpression.EVERY_DAY_AT_7AM, { name: 'daily-unused' })
  async detectUnused(): Promise<number> {
    const cutoff = new Date(Date.now() - UNUSED_THRESHOLD_DAYS * DAY);
    const stale = await this.prisma.subscription.findMany({
      where: {
        status: SubscriptionStatus.ACTIVE,
        lastUsedAt: { not: null, lt: cutoff },
      },
    });

    for (const sub of stale) {
      const days = sub.lastUsedAt
        ? Math.floor((Date.now() - sub.lastUsedAt.getTime()) / DAY)
        : UNUSED_THRESHOLD_DAYS;
      await this.notifications.dispatch({
        userId: sub.userId,
        type: NotificationType.UNUSED_SUBSCRIPTION,
        severity: NotificationSeverity.INFO,
        title: `Unused: ${sub.name}`,
        body: `You haven't used ${sub.name} in ${days} days. Consider pausing or cancelling to save money.`,
        relatedSubscriptionId: sub.id,
        dedupeKey: `unused:${sub.id}:${new Date().toISOString().slice(0, 7)}`,
      });
    }

    this.logger.log(`Unused detection flagged ${stale.length} subscriptions`);
    return stale.length;
  }

  /** Weekly: send each user a spend summary. */
  @Cron(CronExpression.EVERY_WEEK, { name: 'weekly-summary' })
  async weeklySummary(): Promise<number> {
    const users = await this.prisma.user.findMany({ select: { id: true } });
    for (const user of users) {
      const summary = await this.dashboard.summary(user.id);
      if (summary.activeSubscriptions === 0) continue;
      await this.notifications.dispatch({
        userId: user.id,
        type: NotificationType.WEEKLY_SUMMARY,
        severity: NotificationSeverity.INFO,
        title: 'Your weekly subscription summary',
        body: `You have ${summary.activeSubscriptions} active subscriptions totalling ${summary.baseCurrency} ${summary.monthlySpend}/mo. ${summary.upcomingRenewals} renew in the next 30 days. Potential savings from unused subscriptions: ${summary.baseCurrency} ${summary.potentialSavings}.`,
        dedupeKey: `weekly:${user.id}:${new Date().toISOString().slice(0, 10)}`,
      });
    }
    this.logger.log(`Weekly summary dispatched to ${users.length} users`);
    return users.length;
  }
}
