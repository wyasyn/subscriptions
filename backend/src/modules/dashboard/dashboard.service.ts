import { Injectable } from '@nestjs/common';
import { Subscription, SubscriptionStatus } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { CurrencyService } from '@/modules/currency/currency.service';
import {
  toMonthlyAmount,
  toYearlyAmount,
} from '@/common/utils/billing.util';

const DAY = 24 * 60 * 60 * 1000;
const UNUSED_THRESHOLD_DAYS = 30;

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly currency: CurrencyService,
  ) {}

  private async baseCurrency(userId: string): Promise<string> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { baseCurrency: true },
    });
    return user?.baseCurrency ?? 'USD';
  }

  /** Monthly-normalized amount of a subscription, converted to base currency. */
  private async monthlyInBase(
    sub: Pick<Subscription, 'amount' | 'currency' | 'billingCycle' | 'customIntervalDays'>,
    base: string,
  ): Promise<number> {
    const monthlyNative = toMonthlyAmount(
      Number(sub.amount),
      sub.billingCycle,
      sub.customIntervalDays,
    );
    return this.currency.convert(monthlyNative, sub.currency, base);
  }

  private activeWhere(userId: string) {
    return {
      userId,
      status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIAL] },
    };
  }

  /** KPI cards: monthly spend, active count, upcoming renewals, potential savings. */
  async summary(userId: string) {
    const base = await this.baseCurrency(userId);
    const subs = await this.prisma.subscription.findMany({
      where: this.activeWhere(userId),
    });

    let monthlySpend = 0;
    let potentialSavings = 0;
    const now = Date.now();
    const in30 = new Date(now + 30 * DAY);
    const unusedCutoff = new Date(now - UNUSED_THRESHOLD_DAYS * DAY);

    for (const sub of subs) {
      const monthly = await this.monthlyInBase(sub, base);
      monthlySpend += monthly;
      const isUnused =
        sub.lastUsedAt != null && sub.lastUsedAt < unusedCutoff;
      if (isUnused) potentialSavings += monthly;
    }

    const upcomingRenewals = subs.filter(
      (s) => s.nextRenewalDate >= new Date(now) && s.nextRenewalDate <= in30,
    ).length;

    return {
      baseCurrency: base,
      monthlySpend: round(monthlySpend),
      yearlySpend: round(monthlySpend * 12),
      activeSubscriptions: subs.length,
      upcomingRenewals,
      potentialSavings: round(potentialSavings),
    };
  }

  /** Donut chart data: spend grouped by category (monthly, base currency). */
  async spendByCategory(userId: string) {
    const base = await this.baseCurrency(userId);
    const subs = await this.prisma.subscription.findMany({
      where: this.activeWhere(userId),
      include: { category: { select: { id: true, name: true, color: true } } },
    });

    const buckets = new Map<
      string,
      { categoryId: string | null; name: string; color: string | null; amount: number }
    >();

    for (const sub of subs) {
      const monthly = await this.monthlyInBase(sub, base);
      const key = sub.category?.id ?? 'uncategorized';
      const existing = buckets.get(key);
      if (existing) {
        existing.amount += monthly;
      } else {
        buckets.set(key, {
          categoryId: sub.category?.id ?? null,
          name: sub.category?.name ?? 'Uncategorized',
          color: sub.category?.color ?? null,
          amount: monthly,
        });
      }
    }

    const total = [...buckets.values()].reduce((s, b) => s + b.amount, 0);
    return {
      baseCurrency: base,
      total: round(total),
      categories: [...buckets.values()]
        .map((b) => ({
          ...b,
          amount: round(b.amount),
          percentage: total > 0 ? round((b.amount / total) * 100) : 0,
        }))
        .sort((a, b) => b.amount - a.amount),
    };
  }

  /** Monthly spend distribution over the last N months (from payment records). */
  async spendTrend(userId: string, months = 12) {
    const base = await this.baseCurrency(userId);
    const since = new Date();
    since.setUTCMonth(since.getUTCMonth() - (months - 1));
    since.setUTCDate(1);
    since.setUTCHours(0, 0, 0, 0);

    const payments = await this.prisma.paymentRecord.findMany({
      where: { userId, paidAt: { gte: since } },
      select: { paidAt: true, baseAmount: true, baseCurrency: true },
    });

    // Initialize all month buckets so the chart has no gaps.
    const buckets = new Map<string, number>();
    for (let i = 0; i < months; i++) {
      const d = new Date(since);
      d.setUTCMonth(d.getUTCMonth() + i);
      buckets.set(monthKey(d), 0);
    }

    for (const p of payments) {
      const key = monthKey(p.paidAt);
      if (buckets.has(key)) {
        let amount = Number(p.baseAmount);
        if (p.baseCurrency !== base) {
          amount = await this.currency.convert(amount, p.baseCurrency, base);
        }
        buckets.set(key, (buckets.get(key) ?? 0) + amount);
      }
    }

    return {
      baseCurrency: base,
      points: [...buckets.entries()].map(([month, amount]) => ({
        month,
        amount: round(amount),
      })),
    };
  }

  /** Upcoming renewals list within the next `days` days. */
  async upcomingRenewals(userId: string, days = 30) {
    const base = await this.baseCurrency(userId);
    const now = new Date();
    const until = new Date(now.getTime() + days * DAY);

    const subs = await this.prisma.subscription.findMany({
      where: {
        ...this.activeWhere(userId),
        nextRenewalDate: { gte: now, lte: until },
      },
      include: {
        vendor: { select: { name: true, logoUrl: true } },
        category: { select: { name: true } },
      },
      orderBy: { nextRenewalDate: 'asc' },
    });

    return Promise.all(
      subs.map(async (s) => ({
        id: s.id,
        name: s.name,
        logoUrl: s.logoUrl ?? s.vendor?.logoUrl ?? null,
        category: s.category?.name ?? null,
        amount: Number(s.amount),
        currency: s.currency,
        amountInBase: round(
          await this.currency.convert(Number(s.amount), s.currency, base),
        ),
        baseCurrency: base,
        renewalDate: s.nextRenewalDate,
        daysUntil: Math.ceil((s.nextRenewalDate.getTime() - now.getTime()) / DAY),
      })),
    );
  }

  /** Where you spend most / least — ranked by monthly base-currency cost. */
  async spendingRanking(userId: string) {
    const base = await this.baseCurrency(userId);
    const subs = await this.prisma.subscription.findMany({
      where: this.activeWhere(userId),
      include: { vendor: { select: { name: true, logoUrl: true } } },
    });

    const ranked = await Promise.all(
      subs.map(async (s) => ({
        id: s.id,
        name: s.name,
        logoUrl: s.logoUrl ?? s.vendor?.logoUrl ?? null,
        monthlyInBase: round(await this.monthlyInBase(s, base)),
        yearlyInBase: round(
          await this.currency.convert(
            toYearlyAmount(Number(s.amount), s.billingCycle, s.customIntervalDays),
            s.currency,
            base,
          ),
        ),
      })),
    );

    ranked.sort((a, b) => b.monthlyInBase - a.monthlyInBase);
    return {
      baseCurrency: base,
      mostExpensive: ranked.slice(0, 5),
      leastExpensive: [...ranked].reverse().slice(0, 5),
      all: ranked,
    };
  }

  /** Subscriptions not used within the threshold (candidates to cancel). */
  async unused(userId: string, thresholdDays = UNUSED_THRESHOLD_DAYS) {
    const base = await this.baseCurrency(userId);
    const cutoff = new Date(Date.now() - thresholdDays * DAY);

    const subs = await this.prisma.subscription.findMany({
      where: {
        ...this.activeWhere(userId),
        OR: [{ lastUsedAt: { lt: cutoff } }, { lastUsedAt: null }],
      },
      include: { vendor: { select: { name: true, logoUrl: true } } },
    });

    return Promise.all(
      subs.map(async (s) => ({
        id: s.id,
        name: s.name,
        logoUrl: s.logoUrl ?? s.vendor?.logoUrl ?? null,
        lastUsedAt: s.lastUsedAt,
        daysSinceUse: s.lastUsedAt
          ? Math.floor((Date.now() - s.lastUsedAt.getTime()) / DAY)
          : null,
        monthlyInBase: round(await this.monthlyInBase(s, base)),
        baseCurrency: base,
      })),
    );
  }
}

function round(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function monthKey(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}
