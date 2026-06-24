import { BadRequestException, Injectable } from '@nestjs/common';
import { COUNTRIES } from './countries.data';
import {
  COUNTRY_BY_CODE,
  CURRENCY_CATALOG,
  CURRENCY_CODES,
  TIMEZONE_CATALOG,
  TIMEZONE_IDS,
} from './reference.constants';

export interface ResolvedLocale {
  country: string;
  baseCurrency: string;
  timezone: string;
}

@Injectable()
export class ReferenceService {
  listCountries() {
    return { items: COUNTRIES };
  }

  listCurrencies() {
    return { items: CURRENCY_CATALOG };
  }

  listTimezones() {
    return { items: TIMEZONE_CATALOG };
  }

  getCountry(code: string) {
    return COUNTRY_BY_CODE.get(code.toUpperCase());
  }

  assertCurrency(code: string, field = 'currency'): string {
    const upper = code.toUpperCase();
    if (!CURRENCY_CODES.has(upper)) {
      throw new BadRequestException(`Unsupported ${field}: ${code}`);
    }
    return upper;
  }

  assertTimezone(id: string, field = 'timezone'): string {
    if (!TIMEZONE_IDS.has(id)) {
      throw new BadRequestException(`Unsupported ${field}: ${id}`);
    }
    return id;
  }

  assertCountry(code: string): string {
    const upper = code.toUpperCase();
    if (!COUNTRY_BY_CODE.has(upper)) {
      throw new BadRequestException(`Unsupported country: ${code}`);
    }
    return upper;
  }

  /**
   * Resolve signup/settings locale from a country plus optional overrides.
   * Country defaults apply when currency/timezone are omitted.
   */
  resolveLocale(input: {
    country: string;
    baseCurrency?: string;
    timezone?: string;
  }): ResolvedLocale {
    const country = this.assertCountry(input.country);
    const defaults = COUNTRY_BY_CODE.get(country)!;

    return {
      country,
      baseCurrency: input.baseCurrency
        ? this.assertCurrency(input.baseCurrency, 'baseCurrency')
        : this.assertCurrency(defaults.currency, 'baseCurrency'),
      timezone: input.timezone
        ? this.assertTimezone(input.timezone)
        : this.assertTimezone(defaults.timezone),
    };
  }
}
