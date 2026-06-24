import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';

/**
 * Fetches and caches FX rates, and converts amounts between currencies.
 * Rates are stored per day in the FxRate table keyed by (base, quote, date).
 * The upstream free provider (open.er-api.com) returns USD-based rates, so we
 * derive any base→quote pair via USD as the pivot.
 */
@Injectable()
export class CurrencyService {
  private readonly logger = new Logger(CurrencyService.name);
  private readonly pivot = 'USD';

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  private today(): Date {
    const d = new Date();
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  }

  /** Refreshes USD-based rates for today from the upstream provider. */
  async refreshRates(): Promise<number> {
    const url = `${this.config.get<string>('FX_API_URL')}/${this.pivot}`;
    let payload: { rates?: Record<string, number> };
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`FX provider returned ${res.status}`);
      payload = (await res.json()) as { rates?: Record<string, number> };
    } catch (err) {
      this.logger.error(`Failed to refresh FX rates: ${(err as Error).message}`);
      return 0;
    }

    const rates = payload.rates ?? {};
    const date = this.today();
    const ops: Prisma.PrismaPromise<unknown>[] = [];

    for (const [quote, rate] of Object.entries(rates)) {
      ops.push(
        this.prisma.fxRate.upsert({
          where: { base_quote_date: { base: this.pivot, quote, date } },
          update: { rate: new Prisma.Decimal(rate) },
          create: {
            base: this.pivot,
            quote,
            rate: new Prisma.Decimal(rate),
            date,
          },
        }),
      );
    }

    await this.prisma.$transaction(ops);
    this.logger.log(`Refreshed ${ops.length} FX rates for ${date.toISOString().slice(0, 10)}`);
    return ops.length;
  }

  /** USD->quote rate, falling back to the most recent stored rate. */
  private async usdRate(quote: string): Promise<number | null> {
    if (quote === this.pivot) return 1;
    const row = await this.prisma.fxRate.findFirst({
      where: { base: this.pivot, quote },
      orderBy: { date: 'desc' },
    });
    return row ? Number(row.rate) : null;
  }

  /**
   * Converts an amount from one currency to another using USD as pivot.
   * If a rate is unavailable, returns the original amount (best-effort) so the
   * app degrades gracefully rather than throwing inside aggregations.
   */
  async convert(
    amount: number,
    from: string,
    to: string,
  ): Promise<number> {
    if (from === to) return amount;

    const fromRate = await this.usdRate(from); // USD->from
    const toRate = await this.usdRate(to); // USD->to
    if (fromRate == null || toRate == null || fromRate === 0) {
      this.logger.warn(`Missing FX rate ${from}->${to}; returning unconverted`);
      return amount;
    }

    const usd = amount / fromRate;
    return usd * toRate;
  }

  /** Ensures at least one day of rates exists (used on first boot). */
  async ensureRates(): Promise<void> {
    const count = await this.prisma.fxRate.count();
    if (count === 0) await this.refreshRates();
  }
}
