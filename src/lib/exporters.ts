import { addDays, today as dayNow, type Day } from './dates';
import {
  checkRow, columns, emptyBook, tableNames, type Book, type Interval, type TableName, type Tables
} from './model';
import { money, toDecimal } from './money';

const FORMAT = 'tuppence-album';

/** Everything in the album as 1 JSON file. */
export function toJson(book: Book): string {
  const tables = Object.fromEntries(tableNames.map((t) => [t, [...book[t].values()]]));
  return JSON.stringify({ format: FORMAT, version: 1, tables }, null, 1);
}

/** Reads a JSON export back and checks every row. */
export function fromJson(text: string): Book {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("This isn't a Tuppence JSON file.");
  }
  const file = data as { format?: string; tables?: Record<string, unknown> };
  if (file?.format !== FORMAT || typeof file.tables !== 'object')
    throw new Error("This isn't a Tuppence JSON file.");
  const book = emptyBook();
  for (const table of tableNames) {
    const rows = file.tables?.[table] ?? [];
    if (!Array.isArray(rows)) throw new Error('This file is damaged.');
    for (const input of rows) {
      const row = checkRow(table, input);
      (book[table] as Map<string, Tables[TableName]>).set(row.id, row);
    }
  }
  if (!book.settings.has('settings')) throw new Error('This file is damaged.');
  return book;
}

/** Quotes a cell, and keeps a spreadsheet from running text as a formula. */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let text = typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

const amountColumns = new Set(['amount', 'opening', 'price', 'before', 'after', 'keep']);

export function tableToCsv(book: Book, table: TableName): string {
  const names = ['id', ...Object.keys(columns[table])];
  const home = book.settings.get('settings')?.homeCurrency ?? 'USD';
  const extra = table === 'transactions' ? ['currency', 'account', 'category'] : [];
  const lines = [[...names, ...extra].join(',')];
  for (const row of book[table].values() as Iterable<Tables[TableName]>) {
    const cells = row as unknown as Record<string, unknown>;
    const account = book.accounts.get(cells.accountId as string);
    const subscription = book.subscriptions.get(cells.subscriptionId as string);
    const currency = (cells.currency ?? cells.homeCurrency ?? (table === 'priceChanges' ? subscription?.currency : account?.currency) ?? home) as typeof home;
    const line = names.map((name) =>
      amountColumns.has(name) ? toDecimal(cells[name] as number, currency) : csvCell(cells[name])
    );
    if (table === 'transactions')
      line.push(currency, csvCell(account?.name), csvCell(book.categories.get(cells.categoryId as string)?.name));
    lines.push(line.join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}

/** 1 CSV file per table, in an uncompressed zip. */
export function toCsvZip(book: Book): Uint8Array<ArrayBuffer> {
  return zip(tableNames.map((t) => ({ name: `${t.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}.csv`, text: tableToCsv(book, t) })));
}

let crcTable: Uint32Array | undefined;
function crc32(bytes: Uint8Array): number {
  crcTable ??= Uint32Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export function zip(files: { name: string; text: string }[]): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const record = (signature: number, size: number, fields: [number, 2 | 4, number][]) => {
    const view = new DataView(new ArrayBuffer(size));
    view.setUint32(0, signature, true);
    for (const [at, width, value] of fields)
      if (width === 2) view.setUint16(at, value, true);
      else view.setUint32(at, value, true);
    return new Uint8Array(view.buffer);
  };
  for (const file of files) {
    const name = encoder.encode(file.name);
    const body = encoder.encode(file.text);
    const crc = crc32(body);
    const shared = (at: number): [number, 2 | 4, number][] => [
      [at, 2, 20], [at + 2, 2, 0x0800], [at + 8, 2, 0x21], [at + 10, 4, crc],
      [at + 14, 4, body.length], [at + 18, 4, body.length], [at + 22, 2, name.length]
    ];
    parts.push(record(0x04034b50, 30, shared(4)), name, body);
    central.push(record(0x02014b50, 46, [[4, 2, 20], ...shared(6), [42, 4, offset]]), name);
    offset += 30 + name.length + body.length;
  }
  const size = central.reduce((n, p) => n + p.length, 0);
  const end = record(0x06054b50, 22, [[8, 2, files.length], [10, 2, files.length], [12, 4, size], [16, 4, offset]]);
  const all = [...parts, ...central, end];
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of all) { out.set(part, at); at += part.length; }
  return out;
}

const compact = (day: Day) => day.replaceAll('-', '');
const icsText = (text: string) =>
  text.replaceAll('\\', '\\\\').replaceAll(';', '\\;').replaceAll(',', '\\,').replace(/\r?\n/g, '\\n');

/** Lines longer than 75 bytes continue on the next line with a space. */
function fold(line: string): string {
  const out: string[] = [];
  let current = '';
  let size = 0;
  for (const char of line) {
    const bytes = new TextEncoder().encode(char).length;
    if (size + bytes > 73) { out.push(current); current = ''; size = 0; }
    current += char;
    size += bytes;
  }
  out.push(current);
  return out.join('\r\n ');
}

function repeatRule(interval: Interval, anchor: number): string | null {
  // Short months end earlier, so ask for the last of the days that fit.
  const by = anchor > 28
    ? `;BYMONTHDAY=${Array.from({ length: anchor - 27 }, (_, i) => 28 + i).join(',')};BYSETPOS=-1`
    : '';
  switch (interval) {
    case 'weekly': return 'FREQ=WEEKLY';
    case 'biweekly': return 'FREQ=WEEKLY;INTERVAL=2';
    case 'monthly': return `FREQ=MONTHLY${by}`;
    case 'quarterly': return `FREQ=MONTHLY;INTERVAL=3${by}`;
    case 'yearly': return 'FREQ=YEARLY';
    default: return null;
  }
}

/** A calendar of every renewal, with a reminder 3 days before. */
export function toCalendar(book: Book, today: Day = dayNow()): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Tuppence//Renewals//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Tuppence renewals'];
  for (const sub of book.subscriptions.values()) {
    if (sub.status !== 'active' && sub.status !== 'trial') continue;
    const rule = repeatRule(sub.interval, sub.anchor);
    const price = money(sub.price, sub.currency);
    const trial = sub.status === 'trial';
    lines.push(
      'BEGIN:VEVENT', `UID:${sub.id}@tuppence`, `DTSTAMP:${compact(today)}T000000Z`,
      `DTSTART;VALUE=DATE:${compact(sub.nextDate)}`, `DTEND;VALUE=DATE:${compact(addDays(sub.nextDate, 1))}`,
      ...(rule ? [`RRULE:${rule}`] : []),
      `SUMMARY:${icsText(trial ? `${sub.name} trial ends, then ${price}` : `${sub.name} renews, ${price}`)}`,
      ...(sub.cancelUrl ? [`DESCRIPTION:${icsText(`To cancel: ${sub.cancelUrl}`)}`] : []),
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(`${sub.name}: ${price} in 3 days`)}`, 'TRIGGER:-P3D', 'END:VALARM',
      'END:VEVENT'
    );
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
