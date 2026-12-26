import type { Currency } from '~/config/tuppence';
import { isDay, makeDay, type Day } from './dates';
import { parseAmount } from './money';

export type DateOrder = 'ymd' | 'mdy' | 'dmy';

/** How to read a file. The person can correct every part of it. */
export type Mapping = {
  delimiter: ',' | ';' | '\t' | '|';
  /** Index of the header row, or -1 when there is none. */
  header: number;
  date: number;
  dateOrder: DateOrder;
  description: number[];
  /** 1 signed column, or separate debit and credit columns. */
  amount: number | null;
  debit: number | null;
  credit: number | null;
  /** A column that says DR or CR. */
  side: number | null;
  balance: number | null;
  decimal: '.' | ',';
  /** The file writes money out without a minus sign. */
  flip: boolean;
};

export type Guess = { mapping: Mapping; signature: string; unsure: ('dateOrder' | 'flip')[] };

/** RFC 4180 with the liberties banks take: any line ending, loose quotes. */
export function parseCsv(text: string, delimiter: string, maxRows = Infinity): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const length = text.length;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const endRow = () => {
    row.push(cell);
    cell = '';
    if (row.length > 1 || row[0]!.trim() !== '') rows.push(row);
    row = [];
  };
  for (; i < length; i++) {
    const char = text[i]!;
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; }
        else quoted = false;
      } else cell += char;
    } else if (char === '"' && cell.trim() === '') { cell = ''; quoted = true; }
    else if (char === delimiter) { row.push(cell); cell = ''; }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      endRow();
      if (rows.length >= maxRows) return rows;
    } else cell += char;
  }
  if (cell !== '' || row.length > 0) endRow();
  return rows;
}

/** UTF-8 first, then the older Windows encoding many banks still export. */
export function decodeFile(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

export function guessDelimiter(text: string): Mapping['delimiter'] {
  const head = text.slice(0, 20_000);
  let best: Mapping['delimiter'] = ',';
  let bestScore = -1;
  for (const delimiter of [',', ';', '\t', '|'] as const) {
    const rows = parseCsv(head, delimiter, 40);
    const widths = new Map<number, number>();
    for (const row of rows) if (row.length > 1) widths.set(row.length, (widths.get(row.length) ?? 0) + 1);
    let score = 0;
    for (const [width, count] of widths) score = Math.max(score, count * 100 + Math.min(width, 20));
    if (score > bestScore) { best = delimiter; bestScore = score; }
  }
  return best;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

export function parseDate(input: string, order: DateOrder): Day | null {
  const text = input.trim();
  const done = (y: number, m: number, d: number): Day | null => {
    const year = y < 100 ? 2000 + y : y;
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    const day = `${String(year).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    return isDay(day) && makeDay(year, m, d) === day ? day : null;
  };
  let match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/.exec(text);
  if (match) return done(+match[1]!, +match[2]!, +match[3]!);
  match = /^(\d{4})(\d{2})(\d{2})(?!\d)/.exec(text);
  if (match) return done(+match[1]!, +match[2]!, +match[3]!);
  match = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4}|\d{2})(?!\d)/.exec(text);
  if (match) {
    const [a, b, y] = [+match[1]!, +match[2]!, +match[3]!];
    if (order === 'ymd') return done(a, b, y);
    return order === 'dmy' ? done(y, b, a) : done(y, a, b);
  }
  match = /^(\d{1,2})[-\s.]*([A-Za-z]{3})[a-z]*[-\s.,]*(\d{4}|\d{2})/.exec(text);
  if (match) return done(+match[3]!, MONTHS.indexOf(match[2]!.toLowerCase()) + 1, +match[1]!);
  match = /^([A-Za-z]{3})[a-z]*[-\s.]*(\d{1,2})[a-z]{0,2}[\s,]+(\d{4}|\d{2})/.exec(text);
  if (match) return done(+match[3]!, MONTHS.indexOf(match[1]!.toLowerCase()) + 1, +match[2]!);
  return null;
}

const looksLikeDate = (cell: string) =>
  parseDate(cell, 'mdy') !== null || parseDate(cell, 'dmy') !== null;
const looksLikeAmount = (cell: string) =>
  /\d/.test(cell) && /^[\s\-+−(]*([A-Z]{3}|\p{Sc}|[A-Z]{0,2}\$)?[\s\-+−]*\d[\d.,'’\s\u00a0]*(\s?([A-Z]{3}|\p{Sc}|CR|DR|kr))?[\s\-)]*$/u.test(cell);

const HEAD = {
  date: /^(transaction |trans\.? |posting |posted |booking |value |completed )?date|^datum|^fecha|^data\b|buchungstag|valuta|date op|bokf|取引日|日付/i,
  posted: /post|value|valuta|booking|settle/i,
  description: /descr|payee|merchant|name|memo|detail|narrat|reference|particular|text|verwendungszweck|empf|beguns|auftraggeber|libell|concept|historico|histórico|omschrijving|naam|摘要|内容/i,
  amount: /amount|betrag|montant|importe|valor|bedrag|belopp|value$|金額/i,
  debit: /debit|withdraw|paid out|money out|soll|cargo|d[ée]bit|出金|お支払/i,
  credit: /credit|deposit|paid in|money in|haben|abono|cr[ée]dit|入金|お預/i,
  balance: /balance|saldo|solde|残高/i,
  side: /^type$|dr\/?cr|cr\/?dr|credit or debit|debit or credit|af bij|indicator|credit debit/i,
  skip: /account|konto|iban|card|number|^no\.?$|currency|w[äa]hrung|status|id$|category|bic|check/i
};

export function guessMapping(text: string, options: { flipIfPositive?: boolean } = {}): Guess {
  const delimiter = guessDelimiter(text);
  const rows = parseCsv(text, delimiter, 400);
  const width = mode(rows.map((r) => r.length));

  // The first full row whose cells hold a date starts the data. Anything
  // above it is a header or a title the bank added.
  let first = rows.findIndex((r) => r.length >= Math.min(width, 2) && r.some(looksLikeDate) && r.some(looksLikeAmount));
  if (first < 0) first = Math.min(1, rows.length - 1);
  let header = -1;
  for (let i = first - 1; i >= 0; i--)
    if (rows[i]!.length >= width - 1 && rows[i]!.filter((c) => c.trim() && !looksLikeAmount(c)).length >= 2) {
      header = i;
      break;
    }
  const names = header >= 0 ? rows[header]!.map((c) => c.trim()) : [];
  const data = rows.slice(Math.max(first, 0)).filter((r) => r.length >= width - 1).slice(0, 300);
  const columns = Array.from({ length: width }, (_, i) => data.map((r) => (r[i] ?? '').trim()));
  const share = (values: string[], test: (v: string) => boolean) => {
    const filled = values.filter(Boolean);
    return filled.length ? filled.filter(test).length / filled.length : 0;
  };
  const dateLike = columns.map((c) => share(c, looksLikeDate) > 0.8);
  const amountLike = columns.map((c, i) => !dateLike[i] && share(c, looksLikeAmount) > (HEAD.amount.test(names[i] ?? '') ? 0.5 : 0.9));

  const dates = dateLike.flatMap((yes, i) => (yes ? [i] : []));
  const date =
    dates.find((i) => HEAD.date.test(names[i] ?? '') && !HEAD.posted.test(names[i] ?? '')) ??
    dates.find((i) => HEAD.date.test(names[i] ?? '')) ?? dates[0] ?? 0;

  const named = (test: RegExp, ok: (i: number) => boolean = () => true) =>
    names.findIndex((name, i) => i !== date && test.test(name) && ok(i));
  const orNull = (i: number) => (i >= 0 ? i : null);
  const money = (i: number) => amountLike[i]! || columns[i]!.every((c) => !c);

  const balance = orNull(named(HEAD.balance, money));
  let debit = orNull(named(HEAD.debit, (i) => money(i) && i !== balance));
  let credit = orNull(named(HEAD.credit, (i) => money(i) && i !== balance && i !== debit));
  let amount = orNull(named(HEAD.amount, (i) => amountLike[i]! && i !== balance));
  if (debit === null || credit === null) debit = credit = null;
  if (amount !== null && debit !== null) amount = null;
  if (amount === null && debit === null) {
    const numeric = amountLike.flatMap((yes, i) => (yes && i !== balance && !HEAD.skip.test(names[i] ?? '') ? [i] : []));
    // Without names, a real amount column has cents or minus signs.
    amount = numeric.find((i) => share(columns[i]!, (c) => /[.,]\d{2}\b|^-/.test(c)) > 0.5) ?? numeric[0] ?? Math.min(1, width - 1);
  }

  const sideValues = /^(d|c|dr|cr|debit|credit|af|bij|sale|soll|haben|s|h|in|out)$/i;
  const side = amount === null ? null
    : orNull(columns.findIndex((c, i) => i !== date && !amountLike[i] && c.some(Boolean) && share(c, (v) => sideValues.test(v)) > 0.95 && new Set(c).size > 1));

  const free = (i: number) =>
    ![date, amount, debit, credit, balance, side].includes(i) && !dateLike[i] && !amountLike[i];
  let description = names.flatMap((name, i) => (free(i) && HEAD.description.test(name) && !HEAD.skip.test(name) && columns[i]!.some(Boolean) ? [i] : [])).slice(0, 2);
  if (description.length === 0) {
    const length = (i: number) => columns[i]!.reduce((n, c) => n + c.length, 0) * Math.min(1, new Set(columns[i]).size / 3);
    const texts = columns.map((_, i) => i).filter(free).sort((a, b) => length(b) - length(a));
    description = texts.slice(0, 1);
  }

  const amountText = [amount, debit, credit].flatMap((i) => (i === null ? [] : columns[i]!)).filter(Boolean);
  const decimal = guessDecimal(amountText);
  const { order, sure } = guessOrder(columns[date] ?? [], decimal);

  let flip = false;
  const unsure: Guess['unsure'] = sure ? [] : ['dateOrder'];
  if (amount !== null && side === null) {
    const values = columns[amount]!.map((c) => parseAmount(c, 'USD', decimal) ?? 0).filter((n) => n !== 0);
    const plus = values.filter((n) => n > 0).length / (values.length || 1);
    // Card files list purchases without a minus sign.
    if (plus > 0.75) {
      flip = true;
      unsure.push('flip');
    } else if (plus > 0.45 && options.flipIfPositive) unsure.push('flip');
  }
  const signature = `${delimiter}${header >= 0 ? names.map((n) => n.toLowerCase()).join('|') : `none:${width}:${columns.map((_, i) => (dateLike[i] ? 'd' : amountLike[i] ? 'n' : 't')).join('')}`}`.slice(0, 300);
  return {
    mapping: { delimiter, header, date, dateOrder: order, description, amount, debit, credit, side, balance, decimal, flip },
    signature, unsure
  };
}

function mode(values: number[]): number {
  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? 0;
}

function guessDecimal(values: string[]): '.' | ',' {
  let comma = 0;
  let dot = 0;
  for (const value of values) {
    const match = /([.,])(\d{1,2})(?!\d)[^\d]*$/.exec(value);
    if (match?.[1] === ',') comma++;
    else if (match) dot++;
    else if (/\d\.\d{3}(?!\d)/.test(value)) comma += 0.1;
  }
  return comma > dot ? ',' : '.';
}

function guessOrder(values: string[], decimal: '.' | ','): { order: DateOrder; sure: boolean } {
  let first = 0;
  let second = 0;
  let numeric = 0;
  for (const value of values) {
    if (/^\d{4}/.test(value)) return { order: 'ymd', sure: true };
    const match = /^(\d{1,2})[-/. ](\d{1,2})[-/. ]\d{2,4}/.exec(value);
    if (!match) continue;
    numeric++;
    first = Math.max(first, +match[1]!);
    second = Math.max(second, +match[2]!);
  }
  if (first > 12 && second <= 12) return { order: 'dmy', sure: true };
  if (second > 12 && first <= 12) return { order: 'mdy', sure: true };
  if (numeric === 0) return { order: 'mdy', sure: true };
  // Every day is 12 or below. A file runs through time in 1 direction, so the
  // reading with fewer back-and-forth turns is the likelier one.
  const turns = (order: DateOrder) => {
    const days = values.map((v) => parseDate(v, order)).filter((d): d is Day => d !== null);
    let up = 0;
    let down = 0;
    for (let i = 1; i < days.length; i++) {
      if (days[i]! > days[i - 1]!) up++;
      else if (days[i]! < days[i - 1]!) down++;
    }
    return Math.min(up, down);
  };
  const [dmy, mdy] = [turns('dmy'), turns('mdy')];
  if (dmy !== mdy) return { order: dmy < mdy ? 'dmy' : 'mdy', sure: false };
  const dots = values.some((v) => /^\d{1,2}\./.test(v));
  return { order: dots || decimal === ',' ? 'dmy' : 'mdy', sure: false };
}

export type ReadRow = { line: number; date: Day; amount: number; raw: string; balance: number | null };
export type ReadResult = { rows: ReadRow[]; bad: { line: number; reason: string; cells: string[] }[] };

const OUT = /^(d|dr|debit|af|sale|soll|s|out)$/i;

export function readRows(text: string, mapping: Mapping, currency: Currency): ReadResult {
  const cells = parseCsv(text, mapping.delimiter);
  const rows: ReadRow[] = [];
  const bad: ReadResult['bad'] = [];
  const amountAt = (row: string[], i: number | null) =>
    i === null ? null : parseAmount(row[i] ?? '', currency, mapping.decimal);
  for (let i = mapping.header + 1; i < cells.length; i++) {
    const row = cells[i]!;
    const line = i + 1;
    const raw = mapping.description.map((c) => (row[c] ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean).join(' ');
    const date = parseDate(row[mapping.date] ?? '', mapping.dateOrder);
    let amount: number | null;
    if (mapping.debit !== null || mapping.credit !== null) {
      const out = amountAt(row, mapping.debit);
      const into = amountAt(row, mapping.credit);
      amount = out === null && into === null ? null : Math.abs(into ?? 0) - Math.abs(out ?? 0);
    } else {
      amount = amountAt(row, mapping.amount);
      if (amount !== null && mapping.side !== null)
        amount = OUT.test((row[mapping.side] ?? '').trim()) ? -Math.abs(amount) : Math.abs(amount);
      else if (amount !== null && mapping.flip) amount = -amount || 0;
    }
    if (date === null || amount === null) {
      // Totals and footers have neither. Only report rows that nearly worked.
      if (date !== null || (amount !== null && raw && row.length > 2))
        bad.push({ line, reason: date === null ? 'No date' : 'No amount', cells: row.slice(0, 8) });
      continue;
    }
    rows.push({ line, date, amount, raw: raw.slice(0, 300) || 'No description', balance: amountAt(row, mapping.balance) });
  }
  return { rows, bad };
}
