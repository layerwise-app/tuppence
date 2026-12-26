import { decodeFile, guessMapping, parseCsv, readRows, type Guess, type Mapping, type ReadResult } from '~/lib/csv';
import type { Currency } from '~/config/tuppence';
import { planImport, type Plan, type PlanInput } from '~/lib/importer';

export type Ask =
  | { type: 'open'; bytes: ArrayBuffer; isCard: boolean }
  | { type: 'preview'; mapping: Mapping; currency: Currency }
  | { type: 'plan'; mapping: Mapping; currency: Currency; input: Omit<PlanInput, 'rows'> };

export type Answer =
  | { type: 'open'; guess: Guess; head: string[][]; rowCount: number }
  | { type: 'preview'; head: string[][]; read: ReadResult; rowCount: number }
  | { type: 'plan'; plan: Plan; bad: ReadResult['bad']; lastBalance: number | null; rowCount: number }
  | { type: 'error'; message: string };

let text = '';

self.onmessage = (event: MessageEvent<Ask>) => {
  const ask = event.data;
  const reply = (answer: Answer) => self.postMessage(answer);
  try {
    if (ask.type === 'open') {
      text = decodeFile(new Uint8Array(ask.bytes));
      if (!text.trim()) return reply({ type: 'error', message: 'This file is empty.' });
      if (text.includes('\0') || (text.match(/\uFFFD/g)?.length ?? 0) > text.length / 20) return reply({ type: 'error', message: "This isn't a text file. Ask your bank for the CSV version." });
      const guess = guessMapping(text, { flipIfPositive: ask.isCard });
      reply({ type: 'open', guess, head: parseCsv(text, guess.mapping.delimiter, 12), rowCount: parseCsv(text, guess.mapping.delimiter).length });
    } else if (ask.type === 'preview') {
      const read = readRows(text, ask.mapping, ask.currency);
      reply({
        type: 'preview', head: parseCsv(text, ask.mapping.delimiter, 12), rowCount: read.rows.length,
        read: { rows: read.rows.slice(0, 6), bad: read.bad.slice(0, 20) }
      });
    } else {
      const read = readRows(text, ask.mapping, ask.currency);
      const plan = planImport({ ...ask.input, rows: read.rows });
      const newest = read.rows.length > 1 && read.rows[0]!.date >= read.rows[read.rows.length - 1]!.date ? read.rows[0] : read.rows[read.rows.length - 1];
      reply({ type: 'plan', plan, bad: read.bad.slice(0, 50), lastBalance: newest?.balance ?? null, rowCount: read.rows.length });
    }
  } catch {
    // The reason could hold a row of the file, so it stays out of the message.
    reply({ type: 'error', message: "This file couldn't be read. Check that it is a CSV file from your bank." });
  }
};
