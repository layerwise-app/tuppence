import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

type Value = string | number | null;

/** The parts of Cloudflare D1 that Drizzle uses, over Node's own SQLite. */
export function d1() {
  const database = new DatabaseSync(':memory:');
  database.exec('PRAGMA foreign_keys = ON');
  for (const folder of readdirSync('drizzle').sort())
    for (const part of readFileSync(`drizzle/${folder}/migration.sql`, 'utf8').split('--> statement-breakpoint'))
      database.exec(part);

  const statement = (query: string, values: Value[] = []) => {
    const run = () => {
      const prepared = database.prepare(query);
      const results = prepared.all(...values);
      return { results, success: true, meta: {} };
    };
    return {
      bind: (...next: Value[]) => statement(query, next),
      all: async () => run(),
      run: async () => run(),
      first: async () => run().results[0] ?? null,
      raw: async () => {
        const prepared = database.prepare(query);
        prepared.setReturnArrays(true);
        return prepared.all(...values);
      },
      now: run
    };
  };
  return {
    prepare: (query: string) => statement(query),
    batch: async (statements: ReturnType<typeof statement>[]) => {
      database.exec('BEGIN');
      try {
        const results = statements.map((s) => s.now());
        database.exec('COMMIT');
        return results;
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    },
    database
  };
}
