// A D1Database stand-in over node:sqlite with the migrations in db/migrations applied, for Drizzle in tests.
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/d1';

function statement(sqlite, sql, params = []) {
  const prepared = () => sqlite.prepare(sql);
  return {
    bind: (...values) => statement(sqlite, sql, values),
    all: async () => ({ results: prepared().all(...params), success: true, meta: {} }),
    raw: async () => {
      const s = prepared();
      s.setReturnArrays(true);
      return s.all(...params);
    },
    run: async () => {
      const { changes } = prepared().run(...params);
      return { results: [], success: true, meta: { changes } };
    },
    first: async () => prepared().get(...params) ?? null,
  };
}

export function testD1() {
  const sqlite = new DatabaseSync(':memory:');
  for (const file of readdirSync('db/migrations')
    .filter((f) => f.endsWith('.sql'))
    .sort())
    sqlite.exec(readFileSync(`db/migrations/${file}`, 'utf8').replaceAll('--> statement-breakpoint', ''));
  const binding = {
    prepare: (sql) => statement(sqlite, sql),
    batch: async (list) => Promise.all(list.map((s) => s.all())),
    exec: async (sql) => sqlite.exec(sql),
  };
  return { sqlite, db: drizzle(binding) };
}
