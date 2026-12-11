import type { CurrenciesResponse, RatesResponse } from '../types/currency';

// NOTE: Using the external API directly so this works in Capacitor (no Astro server).
const API = 'https://api.frankfurter.dev/v2';

/** All rates are fetched once against this base; any pair is derived as a cross rate. */
export const RATES_BASE = 'EUR';

const RATES_CACHE_KEY = 'cc:rates:v1';
const CURRENCIES_CACHE_KEY = 'cc:currencies:v1';

/** Frankfurter updates once per working day; refresh in the background after this. */
const RATES_TTL_MS = 60 * 60 * 1000; // 1 hour
const CURRENCIES_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 1 week

interface Cached<T> {
  data: T;
  fetchedAt: number;
}

function readCache<T>(key: string): Cached<T> | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Cached<T>) : null;
  } catch {
    return null;
  }
}

function writeCache<T>(key: string, data: T) {
  try {
    localStorage.setItem(key, JSON.stringify({ data, fetchedAt: Date.now() } satisfies Cached<T>));
  } catch {
    // Storage full or unavailable (private mode): caching is best-effort.
  }
}

export function getCachedRates() {
  const c = readCache<RatesResponse>(RATES_CACHE_KEY);
  return c ? { data: c.data, fresh: Date.now() - c.fetchedAt < RATES_TTL_MS } : null;
}

export function getCachedCurrencies() {
  const c = readCache<CurrenciesResponse>(CURRENCIES_CACHE_KEY);
  return c ? { data: c.data, fresh: Date.now() - c.fetchedAt < CURRENCIES_TTL_MS } : null;
}

export async function fetchCurrencies(signal?: AbortSignal): Promise<CurrenciesResponse> {
  const res = await fetch(`${API}/currencies`, { signal });
  if (!res.ok) throw new Error('Failed to fetch currencies');
  // v2 returns an array; transform into { CODE: name } map
  const raw: { iso_code: string; name: string }[] = await res.json();
  const map: CurrenciesResponse = {};
  for (const c of raw) map[c.iso_code] = c.name;
  writeCache(CURRENCIES_CACHE_KEY, map);
  return map;
}

export async function fetchRates(signal?: AbortSignal): Promise<RatesResponse> {
  const res = await fetch(`${API}/rates?base=${RATES_BASE}`, { signal });
  if (!res.ok) throw new Error('Failed to fetch rates');
  // v2 returns an array of rows; normalize to { amount, base, date, rates: {} }
  const raw: { date: string; quote: string; rate: number }[] = await res.json();
  const rates: Record<string, number> = { [RATES_BASE]: 1 };
  let date = '';
  for (const row of raw) {
    rates[row.quote] = row.rate;
    // Rows can carry different dates (e.g. crypto vs fiat); keep the most recent.
    if (row.date > date) date = row.date;
  }
  const data: RatesResponse = { amount: 1, base: RATES_BASE, date, rates };
  writeCache(RATES_CACHE_KEY, data);
  return data;
}

/** Rate to convert 1 unit of `from` into `to`, or null if either side is unknown. */
export function crossRate(rates: RatesResponse, from: string, to: string): number | null {
  if (from === to) return 1;
  const f = rates.rates[from];
  const t = rates.rates[to];
  if (!f || !t) return null;
  return t / f;
}

/** Narrow symbol for a currency code ("$", "€", "¥"), falling back to the code itself. */
export function getCurrencySymbol(code: string): string {
  try {
    const part = new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: code,
      currencyDisplay: 'narrowSymbol',
    })
      .formatToParts(0)
      .find((p) => p.type === 'currency');
    return part?.value ?? code;
  } catch {
    // Non-ISO codes (e.g. 4-letter crypto tickers) throw a RangeError.
    return code;
  }
}
