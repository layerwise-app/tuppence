import { currencies, type Currency } from '~/config/tuppence';

export const digitsOf = (currency: Currency) => currencies[currency].digits;

/** 1799 → "17.99", exactly, with no decimals in between. */
export function toDecimal(amount: number, currency: Currency): string {
  const digits = digitsOf(currency);
  const text = String(Math.abs(amount)).padStart(digits + 1, '0');
  const sign = amount < 0 ? '-' : '';
  return digits === 0
    ? sign + text
    : `${sign}${text.slice(0, -digits)}.${text.slice(-digits)}`;
}

/** 128460 → "$1,284.60". Negative amounts get a true minus sign. */
export function money(
  amount: number,
  currency: Currency,
  options: { plus?: boolean; whole?: boolean } = {}
): string {
  const [int = '0', dec] = toDecimal(Math.abs(amount), currency).split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const cents = dec && !(options.whole && /^0+$/.test(dec)) ? `.${dec}` : '';
  const sign = amount < 0 ? '−' : options.plus && amount > 0 ? '+' : '';
  return `${sign}${currencies[currency].symbol}${grouped}${cents}`;
}

/**
 * Reads what a person or a bank wrote: "1,284.60", "1.284,60 €", "(42.10)",
 * "42.10-", "¥780". Returns null when it isn't an amount.
 */
export function parseAmount(
  input: string,
  currency: Currency,
  decimal?: '.' | ','
): number | null {
  let text = input.replace(/[\s\u00a0\u202f'’]/g, '').replace(/[−–]/g, '-');
  if (!text) return null;
  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1);
  }
  if (/(^-)|(-$)|(^\D*-\d)|(DR$)/i.test(text)) negative = !negative;
  text = text.replace(/[^\d.,]/g, '').replace(/^[.,](?=\d{3}[.,])/, '');
  if (!/\d/.test(text)) return null;

  const digits = digitsOf(currency);
  let mark = decimal;
  if (!mark) {
    const dot = text.lastIndexOf('.');
    const comma = text.lastIndexOf(',');
    if (dot >= 0 && comma >= 0) mark = dot > comma ? '.' : ',';
    else if (dot >= 0 || comma >= 0) {
      const only = dot >= 0 ? '.' : ',';
      const tail = text.length - 1 - text.lastIndexOf(only);
      const many = text.split(only).length > 2;
      mark = many || (tail === 3 && only === ',') || (digits === 0 && tail === 3)
        ? only === '.' ? ',' : '.'
        : only;
    } else mark = '.';
  }
  const at = text.lastIndexOf(mark);
  const whole = (at >= 0 ? text.slice(0, at) : text).replace(/\D/g, '') || '0';
  const rest = at >= 0 ? text.slice(at + 1).replace(/\D/g, '') : '';
  if (whole.length > 13) return null;
  if (rest.length > digits && /[1-9]/.test(rest.slice(digits))) {
    // More decimals than the currency has: round half up on the text itself.
    const up = rest[digits]! >= '5' ? 1 : 0;
    const base = Number(whole + rest.slice(0, digits)) + up;
    return negative ? -base || 0 : base;
  }
  const value = Number(whole + rest.slice(0, digits).padEnd(digits, '0'));
  return negative ? -value || 0 : value;
}

export const sum = (values: Iterable<number>): number => {
  let total = 0;
  for (const value of values) total += value;
  return total;
};

/**
 * Converts with a rate the person typed, such as "1.0842" US dollars for 1
 * euro. Works on whole numbers only and rounds half away from zero.
 */
export function convert(
  amount: number,
  from: Currency,
  to: Currency,
  rates: Record<string, string>
): number | null {
  if (from === to) return amount;
  const rate = rates[from];
  if (!rate || !/^\d{1,7}(\.\d{1,8})?$/.test(rate) || !/[1-9]/.test(rate)) return null;
  const [whole = '0', part = ''] = rate.split('.');
  const top = BigInt(Math.abs(amount)) * BigInt(whole + part) * 10n ** BigInt(digitsOf(to));
  const bottom = 10n ** BigInt(part.length + digitsOf(from));
  const rounded = Number((top * 2n + bottom) / (bottom * 2n));
  return amount < 0 ? -rounded || 0 : rounded;
}
