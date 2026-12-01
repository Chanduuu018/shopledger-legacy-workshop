import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

export function createTestEnvironment() {
  const database = new DatabaseSync(':memory:');
  database.exec(readFileSync(new URL('../worker/migrations/0001_queue.sql', import.meta.url), 'utf8'));
  return {
    DB: {
      prepare(sql) {
        // SQLite's Node adapter does not bind numeric placeholders positionally.
        const statement = database.prepare(sql.replace(/\?(\d+)/g, (_match, index) => '$arg' + index));
        return {
          first: async () => statement.get(),
          bind: (...values) => ({
            first: async () => statement.get(Object.fromEntries(values.map((value, index) => ['$arg' + (index + 1), value]))),
          }),
        };
      },
    },
    QUEUECHECK_STAFF_EMAILS: 'staff@example.test',
  };
}
