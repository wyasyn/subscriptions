import { BillingCycle } from '@prisma/client';

/** Approximate number of billing periods per year for each cycle. */
const PERIODS_PER_YEAR: Record<Exclude<BillingCycle, 'CUSTOM'>, number> = {
  WEEKLY: 52,
  MONTHLY: 12,
  QUARTERLY: 4,
  YEARLY: 1,
};

/**
 * Normalizes a per-cycle amount to an equivalent monthly amount so spend across
 * different billing cycles can be compared and summed on the dashboard.
 */
export function toMonthlyAmount(
  amount: number,
  cycle: BillingCycle,
  customIntervalDays?: number | null,
): number {
  if (cycle === BillingCycle.CUSTOM) {
    const days = customIntervalDays && customIntervalDays > 0 ? customIntervalDays : 30;
    return (amount * 365) / days / 12;
  }
  return (amount * PERIODS_PER_YEAR[cycle]) / 12;
}

/** Equivalent yearly amount for trend/forecast math. */
export function toYearlyAmount(
  amount: number,
  cycle: BillingCycle,
  customIntervalDays?: number | null,
): number {
  return toMonthlyAmount(amount, cycle, customIntervalDays) * 12;
}

/** Advances a renewal date by exactly one billing cycle. */
export function nextRenewalFrom(
  from: Date,
  cycle: BillingCycle,
  customIntervalDays?: number | null,
): Date {
  const d = new Date(from);
  switch (cycle) {
    case BillingCycle.WEEKLY:
      d.setUTCDate(d.getUTCDate() + 7);
      break;
    case BillingCycle.MONTHLY:
      d.setUTCMonth(d.getUTCMonth() + 1);
      break;
    case BillingCycle.QUARTERLY:
      d.setUTCMonth(d.getUTCMonth() + 3);
      break;
    case BillingCycle.YEARLY:
      d.setUTCFullYear(d.getUTCFullYear() + 1);
      break;
    case BillingCycle.CUSTOM:
      d.setUTCDate(d.getUTCDate() + (customIntervalDays && customIntervalDays > 0 ? customIntervalDays : 30));
      break;
  }
  return d;
}

/** The current period window [start, end) that contains `renewalDate`. */
export function currentPeriod(
  renewalDate: Date,
  cycle: BillingCycle,
  customIntervalDays?: number | null,
): { start: Date; end: Date } {
  const end = renewalDate;
  const start = new Date(end);
  switch (cycle) {
    case BillingCycle.WEEKLY:
      start.setUTCDate(start.getUTCDate() - 7);
      break;
    case BillingCycle.MONTHLY:
      start.setUTCMonth(start.getUTCMonth() - 1);
      break;
    case BillingCycle.QUARTERLY:
      start.setUTCMonth(start.getUTCMonth() - 3);
      break;
    case BillingCycle.YEARLY:
      start.setUTCFullYear(start.getUTCFullYear() - 1);
      break;
    case BillingCycle.CUSTOM:
      start.setUTCDate(start.getUTCDate() - (customIntervalDays && customIntervalDays > 0 ? customIntervalDays : 30));
      break;
  }
  return { start, end };
}
