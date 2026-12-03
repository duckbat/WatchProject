import { and, eq, like, ne, sql } from 'drizzle-orm';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import { records } from '../../db/schema';

type Db = DrizzleD1Database<Record<string, unknown>>;

/**
 * Takes one slot of `limit` per minute for this owner, atomically in D1 so concurrent isolates share the count.
 * Returns false when the minute's slots are used up.
 */
export async function takeRateSlot(db: Db, owner: string, name: string, limit: number): Promise<boolean> {
  const prefix = `rate:${name}:${owner}:`;
  const id = `${prefix}${Math.floor(Date.now() / 60_000)}`;
  const row = await db
    .insert(records)
    .values({ id, owner, kind: 'rate-limit', payload: '1' })
    .onConflictDoUpdate({ target: records.id, set: { payload: sql`CAST(${records.payload} AS INTEGER) + 1` } })
    .returning({ payload: records.payload })
    .get();
  const count = Number(row?.payload);
  // The first request of a minute clears the owner's earlier minutes.
  if (count === 1)
    await db
      .delete(records)
      .where(
        and(
          eq(records.owner, owner),
          eq(records.kind, 'rate-limit'),
          like(records.id, `${prefix}%`),
          ne(records.id, id),
        ),
      )
      .catch(() => undefined);
  return count <= limit;
}
