import { COUNTRIES } from './countries.data';

export interface CurrencyRef {
  code: string;
  name: string;
}

export interface TimezoneRef {
  id: string;
}

function buildCurrencyCatalog(): CurrencyRef[] {
  const display = new Intl.DisplayNames(['en'], { type: 'currency' });
  return Intl.supportedValuesOf('currency')
    .map((code) => ({
      code,
      name: display.of(code) ?? code,
    }))
    .sort((a, b) => a.code.localeCompare(b.code));
}

function buildTimezoneCatalog(): TimezoneRef[] {
  return Intl.supportedValuesOf('timeZone')
    .map((id) => ({ id }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

export const CURRENCY_CATALOG = buildCurrencyCatalog();
export const TIMEZONE_CATALOG = buildTimezoneCatalog();

export const COUNTRY_BY_CODE = new Map(
  COUNTRIES.map((c) => [c.code.toUpperCase(), c]),
);
export const CURRENCY_CODES = new Set(CURRENCY_CATALOG.map((c) => c.code));
export const TIMEZONE_IDS = new Set(TIMEZONE_CATALOG.map((t) => t.id));
