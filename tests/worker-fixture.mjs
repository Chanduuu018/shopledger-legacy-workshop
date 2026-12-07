import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

export function createTestEnvironment() {
  const database = new DatabaseSync(':memory:');
  const migrations = new URL('../drizzle/', import.meta.url);
  for (const name of readdirSync(migrations).filter(name => name.endsWith('.sql')).sort()) {
    database.exec(readFileSync(new URL(name, migrations), 'utf8'));
  }
  return {
    DB: {
      prepare(sql) {
        // SQLite's Node adapter does not bind numeric placeholders positionally.
        const statement = database.prepare(sql.replace(/\?(\d+)/g, (_match, index) => '$arg' + index));
        return {
          first: async () => statement.get(),
          bind: (...values) => {
            const parameters = Object.fromEntries(values.map((value, index) => ['$arg' + (index + 1), value]));
            return { first: async () => statement.get(parameters), run: async () => statement.run(parameters) };
          },
        };
      },
    },
    QUEUECHECK_STAFF_EMAILS: 'owner@example.test',
    QUEUECHECK_AUTH_PEPPER: 'fixture-only-secret',
  };
}
