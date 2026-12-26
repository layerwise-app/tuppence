import { expect, test } from 'vitest';
import { parseCsv } from '~/lib/csv';
import { fromJson, tableToCsv, toCalendar, toCsvZip, toJson } from '~/lib/exporters';
import { makeSample } from '~/lib/sample';
import { account, book, plain, subscription, transaction } from './support/help';

test('an export and import restore the same data', () => {
  const start = makeSample('2026-12-26');
  const back = fromJson(toJson(start));
  expect(back).toEqual(start);
});
test('a damaged or foreign file is refused without quoting it', () => {
  expect(() => fromJson('{')).toThrow("isn't a Tuppence");
  expect(() => fromJson('{"format":"other"}')).toThrow("isn't a Tuppence");
  const file = toJson(book({ accounts: [account()], transactions: [transaction()] })).replace('"amount": -500', '"amount": "secret 500"');
  expect(() => fromJson(file)).toThrow(/^Bad amount in transactions$/);
});
test('the CSV has every transaction, exact amounts, and safe cells', () => {
  const made = book({ accounts: [account()], transactions: [transaction({ note: '=1+1', merchant: 'A "B", C\nD' })] });
  const [head, row] = parseCsv(tableToCsv(made, 'transactions'), ',');
  const cell = (name: string) => row![head!.indexOf(name)];
  expect([cell('amount'), cell('note'), cell('merchant'), cell('account')]).toEqual(['-5.00', "'=1+1", 'A "B", C\nD', 'Checking']);
  const start = makeSample('2026-12-26');
  expect(parseCsv(tableToCsv(start, 'transactions'), ',')).toHaveLength(start.transactions.size + 1);
});
test('the zip holds 1 file per table', () => {
  const text = new TextDecoder('latin1').decode(toCsvZip(makeSample('2026-12-26')));
  expect(text.startsWith('PK')).toBe(true);
  for (const name of ['transactions.csv', 'subscriptions.csv', 'price-changes.csv', 'settings.csv']) expect(text).toContain(name);
});
test('the calendar has every renewal and a reminder 3 days before', () => {
  const made = book({ subscriptions: [subscription({ id: 'end', anchor: 31, nextDate: '2027-01-31' }), subscription({ id: 'gone', status: 'canceled' })] });
  const text = toCalendar(made, '2026-12-26');
  expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(1);
  expect(text).toContain('DTSTART;VALUE=DATE:20270131');
  expect(text).toContain('RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1');
  expect(text).toContain('TRIGGER:-P3D');
  expect(text.split('\r\n').every((line) => new TextEncoder().encode(line).length <= 75)).toBe(true);
});
test('plain() compares whole albums', () => {
  expect(plain(makeSample('2026-12-26'))).toEqual(plain(makeSample('2026-12-26')));
});
