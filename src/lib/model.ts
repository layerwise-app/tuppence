import { currencies, kinds, type Currency, type PictureId } from '~/config/tuppence';
import { isDay, type Day } from './dates';

/** Every row has an ID made in the browser and the time it last changed. */
type Base = { id: string; updatedAt: number };

export type Interval =
  | 'once' | 'weekly' | 'biweekly' | 'semimonthly' | 'monthly' | 'quarterly' | 'yearly';

export type Account = Base & {
  name: string;
  type: 'checking' | 'savings' | 'card' | 'cash';
  currency: Currency;
  /** What it held before its first transaction. A card is below 0. */
  opening: number;
  /** Counts toward safe to spend. */
  counted: boolean;
};

export type Split = { categoryId: string; amount: number; note: string };

export type Transaction = Base & {
  accountId: string;
  date: Day;
  /** Below 0 is money out. */
  amount: number;
  merchant: string;
  /** The bank's own words. */
  raw: string;
  categoryId: string;
  note: string;
  kind: 'normal' | 'transfer' | 'refund';
  subscriptionId: string | null;
  billId: string | null;
  importId: string | null;
  splits: Split[] | null;
};

export type SubStatus = 'active' | 'trial' | 'paused' | 'canceled';

export type Subscription = Base & {
  name: string;
  /** The lowercase merchant name that its payments carry. */
  merchantKey: string;
  kind: string;
  picture: PictureId;
  /** What 1 payment costs, above 0. */
  price: number;
  currency: Currency;
  interval: Interval;
  /** Day of the month to aim for. */
  anchor: number;
  nextDate: Day;
  startDate: Day;
  trialEnds: Day | null;
  categoryId: string;
  note: string;
  cancelUrl: string;
  status: SubStatus;
  canceledOn: Day | null;
  lastUsed: Day | null;
  accountId: string | null;
  /** Why it was found, in plain words. Empty when added by hand. */
  why: string;
  importId: string | null;
};

export type PriceChange = Base & {
  subscriptionId: string;
  date: Day;
  before: number;
  after: number;
};

export type Bill = Base & {
  name: string;
  merchantKey: string;
  amount: number;
  currency: Currency;
  interval: Interval;
  anchor: number;
  nextDate: Day;
  categoryId: string;
  accountId: string | null;
  /** `plan` is something the person typed in, like "dinner, 60". */
  type: 'bill' | 'plan';
  note: string;
  importId: string | null;
};

export type Income = Base & {
  name: string;
  merchantKey: string;
  amount: number;
  currency: Currency;
  interval: Interval;
  anchor: number;
  nextDate: Day;
  accountId: string | null;
};

export type Category = Base & {
  name: string;
  kind: 'bill' | 'spend' | 'income' | 'transfer';
  position: number;
};

export type Rule = Base & {
  /** prefix strips text, rename sets a name, ignore keeps a payment out of the album. */
  type: 'prefix' | 'rename' | 'ignore';
  match: string;
  value: string;
  categoryId: string | null;
  enabled: boolean;
};

export type Import = Base & {
  fileName: string;
  accountId: string;
  date: Day;
  bytes: number;
  rows: number;
  added: number;
  skipped: number;
  /** Tells files from the same bank apart from others. */
  signature: string;
  /** How the columns were read, kept for the next file. */
  mapping: string;
};

export type Settings = Base & {
  ownerName: string;
  homeCurrency: Currency;
  keep: number;
  /** Units of the home currency for 1 of another, as typed. */
  rates: Record<string, string>;
};

export type Tables = {
  accounts: Account;
  transactions: Transaction;
  subscriptions: Subscription;
  priceChanges: PriceChange;
  bills: Bill;
  incomes: Income;
  categories: Category;
  rules: Rule;
  imports: Import;
  settings: Settings;
};
export type TableName = keyof Tables;

/** In the order rows must reach the server. */
export const tableNames: TableName[] = [
  'settings', 'categories', 'accounts', 'imports', 'subscriptions',
  'priceChanges', 'bills', 'incomes', 'rules', 'transactions'
];

/** 1 row to write, or `row: null` to remove it. */
export type Change<T extends TableName = TableName> = {
  [K in T]: { t: K; id: string; row: Tables[K] | null };
}[T];

export type Book = { [K in TableName]: Map<string, Tables[K]> };

export const emptyBook = (): Book =>
  Object.fromEntries(tableNames.map((t) => [t, new Map()])) as unknown as Book;

// ------------------------------------------------------------- Validation

type Col =
  | { type: 'text'; max: number; min?: number; null?: true; oneOf?: readonly string[] }
  | { type: 'day'; null?: true }
  | { type: 'int'; min: number; max: number }
  | { type: 'bool' }
  | { type: 'json'; null?: true; check: (value: unknown) => boolean };

const text = (max: number, min = 0): Col => ({ type: 'text', max, min });
const id: Col = { type: 'text', max: 80, min: 1 };
const idOrNull: Col = { type: 'text', max: 80, min: 1, null: true };
const oneOf = (...values: readonly string[]): Col => ({ type: 'text', max: 40, oneOf: values });
const day: Col = { type: 'day' };
const dayOrNull: Col = { type: 'day', null: true };
const MAX = 1_000_000_000_000;
const signed: Col = { type: 'int', min: -MAX, max: MAX };
const positive: Col = { type: 'int', min: 0, max: MAX };
const anchor: Col = { type: 'int', min: 1, max: 31 };
const currency = oneOf(...Object.keys(currencies));
const interval = oneOf('once', 'weekly', 'biweekly', 'semimonthly', 'monthly', 'quarterly', 'yearly');
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isWhole = (v: unknown): v is number => Number.isSafeInteger(v);

const splits: Col = {
  type: 'json',
  null: true,
  check: (value) =>
    Array.isArray(value) && value.length >= 2 && value.length <= 20 &&
    value.every(
      (part) =>
        isObject(part) && isWhole(part.amount) &&
        typeof part.categoryId === 'string' && part.categoryId.length <= 80 &&
        typeof part.note === 'string' && part.note.length <= 200
    )
};
const rates: Col = {
  type: 'json',
  check: (value) =>
    isObject(value) &&
    Object.entries(value).every(
      ([key, rate]) => key in currencies && typeof rate === 'string' && /^\d{1,7}(\.\d{1,8})?$/.test(rate)
    )
};

/** The columns of every table. The browser, the server, and exports share it. */
export const columns: { [K in TableName]: Record<Exclude<keyof Tables[K], keyof Base>, Col> } = {
  accounts: {
    name: text(60, 1), type: oneOf('checking', 'savings', 'card', 'cash'), currency,
    opening: signed, counted: { type: 'bool' }
  },
  transactions: {
    accountId: id, date: day, amount: signed, merchant: text(120), raw: text(300),
    categoryId: id, note: text(500), kind: oneOf('normal', 'transfer', 'refund'),
    subscriptionId: idOrNull, billId: idOrNull, importId: idOrNull, splits
  },
  subscriptions: {
    name: text(80, 1), merchantKey: text(120), kind: oneOf('', ...kinds.map((k) => k.id)),
    picture: oneOf(...kinds.map((k) => k.picture)), price: positive, currency, interval, anchor,
    nextDate: day, startDate: day, trialEnds: dayOrNull, categoryId: id, note: text(500),
    cancelUrl: text(500), status: oneOf('active', 'trial', 'paused', 'canceled'),
    canceledOn: dayOrNull, lastUsed: dayOrNull, accountId: idOrNull, why: text(300), importId: idOrNull
  },
  priceChanges: { subscriptionId: id, date: day, before: positive, after: positive },
  bills: {
    name: text(80, 1), merchantKey: text(120), amount: positive, currency, interval, anchor,
    nextDate: day, categoryId: id, accountId: idOrNull, type: oneOf('bill', 'plan'),
    note: text(500), importId: idOrNull
  },
  incomes: {
    name: text(80, 1), merchantKey: text(120), amount: positive, currency, interval, anchor,
    nextDate: day, accountId: idOrNull
  },
  categories: {
    name: text(60, 1), kind: oneOf('bill', 'spend', 'income', 'transfer'),
    position: { type: 'int', min: 0, max: 1000 }
  },
  rules: {
    type: oneOf('prefix', 'rename', 'ignore'), match: text(120, 1), value: text(120),
    categoryId: idOrNull, enabled: { type: 'bool' }
  },
  imports: {
    fileName: text(200), accountId: id, date: day,
    bytes: positive, rows: positive, added: positive, skipped: positive,
    signature: text(300), mapping: text(2000)
  },
  settings: { ownerName: text(80), homeCurrency: currency, keep: positive, rates }
};

function valid(col: Col, value: unknown): boolean {
  if (value === null) return 'null' in col && col.null === true;
  switch (col.type) {
    case 'text':
      return (
        typeof value === 'string' && value.length <= col.max &&
        value.length >= (col.min ?? 0) && (!col.oneOf || col.oneOf.includes(value))
      );
    case 'day':
      return isDay(value);
    case 'int':
      return isWhole(value) && value >= col.min && value <= col.max;
    case 'bool':
      return typeof value === 'boolean';
    case 'json':
      return col.check(value);
  }
}

export const isId = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 80;

/**
 * Checks 1 row and returns a clean copy with only known columns. Throws with
 * the column's name, never its value, so money can't leak into an error.
 */
export function checkRow<T extends TableName>(table: T, input: unknown): Tables[T] {
  if (!isObject(input) || !isId(input.id)) throw new Error(`Bad row in ${table}`);
  if (!isWhole(input.updatedAt) || input.updatedAt < 0) throw new Error(`Bad updatedAt in ${table}`);
  const row: Record<string, unknown> = { id: input.id, updatedAt: input.updatedAt };
  for (const [name, col] of Object.entries(columns[table] as Record<string, Col>)) {
    if (!valid(col, input[name])) throw new Error(`Bad ${name} in ${table}`);
    row[name] = input[name];
  }
  if (table === 'transactions' && row.splits) {
    const parts = row.splits as Split[];
    if (parts.reduce((n, part) => n + part.amount, 0) !== row.amount)
      throw new Error('The parts of a split must add up');
  }
  if (table === 'subscriptions' && row.cancelUrl && !/^https?:\/\//.test(row.cancelUrl as string))
    throw new Error('Bad cancelUrl in subscriptions');
  return row as Tables[T];
}

export const newId = (): string => crypto.randomUUID();

export const merchantKey = (name: string): string =>
  name.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
