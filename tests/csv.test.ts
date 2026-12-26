import { describe, expect, test } from 'vitest';
import type { Currency } from '~/config/tuppence';
import { decodeFile, guessMapping, parseCsv, readRows } from '~/lib/csv';

const read = (text: string, currency: Currency = 'USD', isCard = false) => {
  const guess = guessMapping(text, { flipIfPositive: isCard });
  const result = readRows(text, guess.mapping, currency);
  return { guess, bad: result.bad, rows: result.rows.map((r) => [r.date, r.amount, r.raw]) };
};

describe('10 bank formats', () => {
  test('1. plain US file, month first, 1 signed column', () => {
    const { rows } = read('Date,Description,Amount\n05/14/2026,SQ *BLUE HERON 0921,-4.75\n05/13/2026,"CLINIC PAYROLL","2,140.38"\n');
    expect(rows).toEqual([['2026-05-14', -475, 'SQ *BLUE HERON 0921'], ['2026-05-13', 214038, 'CLINIC PAYROLL']]);
  });

  test('2. semicolons, decimal commas, day first with dots', () => {
    const { rows, guess } = read(
      'Buchungstag;Valuta;Auftraggeber;Verwendungszweck;Betrag;Währung\n14.05.2026;14.05.2026;Bäckerei Mohn;Kartenzahlung;-1.204,60;EUR\n02.05.2026;03.05.2026;Praxis Linde;Gehalt Mai;2.950,00;EUR\n', 'EUR');
    expect(guess.mapping).toMatchObject({ delimiter: ';', decimal: ',', dateOrder: 'dmy', date: 0 });
    expect(rows).toEqual([['2026-05-14', -120460, 'Bäckerei Mohn Kartenzahlung'], ['2026-05-02', 295000, 'Praxis Linde Gehalt Mai']]);
  });

  test('3. separate debit and credit columns with a balance', () => {
    const { rows, guess } = read(
      'Transaction Date,Posting Date,Description,Debit,Credit,Balance\n2026-05-14,2026-05-15,RIDGELINE CLIMBING,64.00,,910.10\n2026-05-12,2026-05-12,REFUND LOOSE THREAD,,64.50,974.10\n');
    expect(guess.mapping).toMatchObject({ debit: 3, credit: 4, balance: 5, amount: null, date: 0 });
    expect(rows).toEqual([['2026-05-14', -6400, 'RIDGELINE CLIMBING'], ['2026-05-12', 6450, 'REFUND LOOSE THREAD']]);
  });

  test('4. line breaks, commas, and quotes inside quotes', () => {
    const { rows } = read('Date,Payee,Memo,Amount\r\n2026-05-14,"Harbor Lamp\r\nInn, Maine","Room ""4""",-612.00\r\n2026-05-15,"Casco Ferry","Boat",-34.50\r\n');
    expect(rows).toEqual([['2026-05-14', -61200, 'Harbor Lamp Inn, Maine Room "4"'], ['2026-05-15', -3450, 'Casco Ferry Boat']]);
  });

  test('5. British file, day first with slashes, paid out and paid in', () => {
    const { rows, guess } = read('Date,Type,Description,Paid out,Paid in,Balance\n03/04/2026,VIS,Kettle & Crumb,£4.20,,£1,002.10\n28/03/2026,BGC,Salary,,"£1,850.00","£1,006.30"\n'.replace('£1,002.10', '"£1,002.10"'), 'GBP');
    expect(guess.mapping.dateOrder).toBe('dmy');
    expect(rows).toEqual([['2026-04-03', -420, 'Kettle & Crumb'], ['2026-03-28', 185000, 'Salary']]);
  });

  test('6. tabs, dates as 14 May 2026, brackets for money out', () => {
    const { rows } = read('Date\tNarrative\tAmount\n14 May 2026\tTidewater Razor\t(21.00)\n1 Jun 2026\tClinic\t500.00\n');
    expect(rows).toEqual([['2026-05-14', -2100, 'Tidewater Razor'], ['2026-06-01', 50000, 'Clinic']]);
  });

  test('7. no header at all, compact dates', () => {
    const { rows, guess } = read('20260514,-17.99,LANTERN ROW VIDEO,000123\n20260513,-11.99,HUSHWOOD MUSIC,000124\n20260510,-42.10,SUNNY KNOB GROCER,000125\n');
    expect(guess.mapping.header).toBe(-1);
    expect(rows[0]).toEqual(['2026-05-14', -1799, 'LANTERN ROW VIDEO']);
    expect(rows).toHaveLength(3);
  });

  test('8. titles above the header and a total below', () => {
    const { rows } = read('Statement for account ending 4471\nPeriod;01/05/2026 - 31/05/2026\n\nDate;Libellé;Montant\n14/05/2026;Boulangerie du Pont;-6,40\n21/05/2026;Loyer mai;-1 150,00\n;Total;-1 156,40\n', 'EUR');
    expect(rows).toEqual([['2026-05-14', -640, 'Boulangerie du Pont'], ['2026-05-21', -115000, 'Loyer mai']]);
  });

  test('9. a DR or CR column beside amounts without a sign', () => {
    const { rows, guess } = read('Date|Details|Amount|DR/CR\n2026-05-14|Copperhead Fuel|38.20|DR\n2026-05-15|Clinic|900.00|CR\n');
    expect(guess.mapping.side).toBe(3);
    expect(rows).toEqual([['2026-05-14', -3820, 'Copperhead Fuel'], ['2026-05-15', 90000, 'Clinic']]);
  });

  test('10. a card that lists purchases without a minus sign, and yen', () => {
    const { rows, guess } = read('ご利用日,ご利用店名,ご利用金額\n2026/05/14,青いサギ珈琲,"1,280"\n2026/05/15,文房具,780\n2026/05/16,返金,-780\n2026/05/17,切符,240\n2026/05/18,本,1650\n', 'JPY', true);
    expect(guess.mapping.flip).toBe(true);
    expect(guess.unsure).toContain('flip');
    expect(rows[0]).toEqual(['2026-05-14', -1280, '青いサギ珈琲']);
    expect(rows[2]![1]).toBe(780);
  });
});

test('says when a date order is a guess', () => {
  expect(read('Date,Description,Amount\n05/04/2026,A,-1.00\n05/04/2026,B,-2.00\n').guess.unsure).toContain('dateOrder');
});
test('uses the order of the file when every day is 12 or below', () => {
  const { guess } = read('Date,Description,Amount\n03/01/2026,A,-1.00\n04/01/2026,B,-2.00\n01/02/2026,C,-2.00\n02/02/2026,D,-2.00\n');
  expect(guess.mapping.dateOrder).toBe('dmy');
});
test('reads an old Windows file and a file with a byte order mark', () => {
  expect(decodeFile(new Uint8Array([0x42, 0xe4, 0x63, 0x6b]))).toBe('Bäck');
  expect(parseCsv('\ufeffa,b\n1,2', ',')[0]).toEqual(['a', 'b']);
});
test('reports a row it cannot read and keeps the others', () => {
  const { rows, bad } = read('Date,Description,Amount\n2026-05-14,A,-1.00\n2026-05-15,B,oops\n2026-05-16,C,-3.00\n');
  expect(rows).toHaveLength(2);
  expect(bad).toMatchObject([{ line: 3, reason: 'No amount' }]);
});
