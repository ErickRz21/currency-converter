// Separators ("1,234.5" vs "1.234,5") follow the user's locale; the number of
// decimals follows the currency (JPY 0, USD 2, KWD 3).

export interface Separators {
  group: string;
  decimal: string;
}

export const DEFAULT_SEPARATORS: Separators = { group: ',', decimal: '.' };

export function formatNumber(
  value: number | bigint,
  options: Intl.NumberFormatOptions = {},
  locale?: string,
): string {
  // Latin digits everywhere: the amount field only accepts 0-9.
  return new Intl.NumberFormat(locale, { numberingSystem: 'latn', ...options }).format(value);
}

export function getSeparators(locale?: string): Separators {
  const parts = new Intl.NumberFormat(locale, { numberingSystem: 'latn' }).formatToParts(1234567.5);
  const find = (type: string) => parts.find((p) => p.type === type)?.value;
  return {
    group: find('group') ?? DEFAULT_SEPARATORS.group,
    decimal: find('decimal') ?? DEFAULT_SEPARATORS.decimal,
  };
}

/** Text as edited in the amount field → plain "1234.5", or null if it isn't a number. */
export function parseTypedAmount(text: string, { group }: Separators): string | null {
  const raw = text
    .replaceAll(group, '')
    .replace(/[\s'’]/g, '')
    // "." or "," that isn't the locale's thousands separator can only mean decimals.
    .replace(/[.,]/g, '.');
  return /^\d*\.?\d*$/.test(raw) ? raw : null;
}

/** Like parseTypedAmount, but for a whole pasted number that may use another country's format. */
export function parsePastedAmount(text: string, separators: Separators): string | null {
  const clean = text.replace(/[^\d.,]/g, '');
  const last = Math.max(clean.lastIndexOf('.'), clean.lastIndexOf(','));
  if (last === -1) return clean || null;

  const char = clean[last];
  const repeated = clean.indexOf(char) !== last;
  const mixed = clean.includes(char === '.' ? ',' : '.');
  // Thousands groups always have 3 digits, so anything else must be decimals.
  const isDecimal =
    !repeated && (mixed || clean.length - last - 1 !== 3 || char !== separators.group);

  const digits = (s: string) => s.replace(/[.,]/g, '');
  const result = isDecimal
    ? `${digits(clean.slice(0, last))}.${digits(clean.slice(last + 1))}`
    : digits(clean);
  return /\d/.test(result) ? result : null;
}

/** Plain "1234.5" → text for the amount field, keeping a trailing separator while typing. */
export function formatAmountInput(amount: string, { decimal }: Separators, locale?: string): string {
  if (amount === '') return '';
  const [integer, fraction] = amount.split('.');
  const formatted = integer === '' ? '' : formatNumber(BigInt(integer), {}, locale);
  return fraction === undefined ? formatted : `${formatted}${decimal}${fraction}`;
}

/** Decimal places used by a currency. Crypto isn't in ISO 4217, so it keeps up to 8. */
export function getCurrencyDecimals(code: string): { min: number; max: number } {
  try {
    if (!Intl.supportedValuesOf('currency').includes(code)) return { min: 2, max: 8 };
    const digits =
      new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions()
        .maximumFractionDigits ?? 2;
    return { min: digits, max: digits };
  } catch {
    return { min: 2, max: 2 };
  }
}

/** Currency decimals normally; below 1, enough to keep 4 significant digits (e.g. 0.00005021). */
export function formatResult(value: number, currency: string, locale?: string): string {
  const { min, max } = getCurrencyDecimals(currency);
  const significant = value > 0 && value < 1 ? Math.min(20, 3 - Math.floor(Math.log10(value))) : 0;
  return formatNumber(
    value,
    { minimumFractionDigits: min, maximumFractionDigits: Math.max(max, significant) },
    locale,
  );
}
