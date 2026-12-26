/** Plain calendar dates as `YYYY-MM-DD` text. No time zones anywhere. */
export type Day = string;

const DAY_MS = 86_400_000;

export function toNumber(day: Day): number {
  return (
    Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) / DAY_MS
  );
}

export function fromNumber(n: number): Day {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

export const addDays = (day: Day, n: number): Day =>
  fromNumber(toNumber(day) + n);

/** Whole days from `a` to `b`. */
export const daysBetween = (a: Day, b: Day): number => toNumber(b) - toNumber(a);

/** 0 is Sunday. */
export const weekday = (day: Day): number => (((toNumber(day) + 4) % 7) + 7) % 7;

export const dayOfMonth = (day: Day): number => +day.slice(8, 10);

export const monthOf = (day: Day): string => day.slice(0, 7);

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function makeDay(year: number, month: number, day: number): Day {
  const last = daysInMonth(year, month);
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(Math.min(day, last)).padStart(2, '0')}`;
}

/**
 * Moves by whole months. `anchor` is the day of the month to aim for, so a
 * bill on the 31st lands on February 28 and then goes back to March 31.
 */
export function addMonths(day: Day, n: number, anchor = dayOfMonth(day)): Day {
  const total = +day.slice(0, 4) * 12 + (+day.slice(5, 7) - 1) + n;
  return makeDay(Math.floor(total / 12), (total % 12) + 1, anchor);
}

export const addMonthsTo = (month: string, n: number): string =>
  monthOf(addMonths(`${month}-01`, n));

export function isDay(value: unknown): value is Day {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const month = +value.slice(5, 7);
  const day = +value.slice(8, 10);
  const year = +value.slice(0, 4);
  return (
    year >= 1900 && year <= 2200 && month >= 1 && month <= 12 &&
    day >= 1 && day <= daysInMonth(year, month)
  );
}

/** Today where the person is, as a calendar date. */
export function today(now = new Date()): Day {
  return makeDay(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

const format = (options: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' });
  return (day: Day) => f.format(toNumber(day) * DAY_MS);
};

/** May 14, 2026 */
export const longDate = format({ month: 'long', day: 'numeric', year: 'numeric' });
/** Thursday, May 14 */
export const weekdayDate = format({ weekday: 'long', month: 'long', day: 'numeric' });
/** Thu, May 14 */
export const shortWeekdayDate = format({ weekday: 'short', month: 'short', day: 'numeric' });
/** May 14 */
export const shortDate = format({ month: 'short', day: 'numeric' });
/** May 14, 2026, short month */
export const mediumDate = format({ month: 'short', day: 'numeric', year: 'numeric' });
const monthName = format({ month: 'long', year: 'numeric' });
/** May 2026, from `2026-05` */
export const longMonth = (month: string) => monthName(`${month}-01`);

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
}

/** today, tomorrow, in 5 days, 3 days ago */
export function relativeDay(day: Day, from: Day): string {
  const n = daysBetween(from, day);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  if (n < 0) return `${plural(-n, 'day')} ago`;
  if (n > 60) return `in ${plural(Math.round(n / 30.4), 'month')}`;
  return `in ${plural(n, 'day')}`;
}
