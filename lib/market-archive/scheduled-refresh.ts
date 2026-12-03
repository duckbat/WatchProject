import { and, eq, sql } from 'drizzle-orm';
import { getDb } from '../../db';
import { records } from '../../db/schema';
import { findCatalogModel } from '../catalog';
import type { Model } from '../market';
import { legacyWatches, moveLegacyArchive } from './legacy';
import { planRefresh, type ArchiveAge } from './refresh-plan';
import { collectedWatches, type Db } from './tables';
import { fxRates, MARKET_OWNER, watchMarket } from './watch-market';

export * from './refresh-plan';

/**
 * Moves up to `limit` archives from the old `records` layout into the market tables (legacy.ts). Archives that cannot
 * be moved (a watch no longer in the catalog, a deleted custom watch) stay in `records` and are skipped, so they never
 * block the others; they are counted in `stuck` for the log.
 */
async function moveLegacyArchives(db: Db, limit: number) {
  let moved = 0,
    stuck = 0;
  for (const { owner, modelId } of await legacyWatches(db, limit * 20)) {
    if (moved >= limit) break;
    try {
      const custom =
        owner === MARKET_OWNER
          ? undefined
          : await db
              .select({ payload: records.payload })
              .from(records)
              .where(and(eq(records.owner, owner), eq(records.kind, 'model'), eq(records.id, modelId)))
              .get();
      const model: Model | undefined = custom
        ? { ...JSON.parse(custom.payload), id: modelId }
        : findCatalogModel(modelId);
      if (model && (await moveLegacyArchive(db, owner, model, fxRates))) moved++;
      else stuck++;
    } catch (e) {
      stuck++;
      console.error(JSON.stringify({ event: 'legacy-move-failed', owner, modelId, message: String(e) }));
    }
  }
  return { moved, stuck };
}

/** One scheduled run: refreshes up to `limit` due popular watches one after another (each is ~40 source requests). */
export async function runScheduledRefresh(limit = 1) {
  const db = getDb();
  const legacy = await moveLegacyArchives(db, 5);
  const archives: ArchiveAge[] = await collectedWatches(db, MARKET_OWNER);
  const failures = await db.all<ArchiveAge>(sql`
    SELECT json_extract(payload, '$.modelId') AS modelId, json_extract(payload, '$.at') AS fetchedAt
    FROM records WHERE owner = ${MARKET_OWNER} AND kind = 'refresh-failure'`);
  const { jobs, due } = planRefresh(
    archives.filter((a) => typeof a.modelId === 'string'),
    limit,
    Date.now(),
    failures.filter((f) => typeof f.modelId === 'string'),
  );
  const refreshed = [];
  for (const job of jobs) {
    try {
      const result = await watchMarket(job.model, MARKET_OWNER, true, { background: true });
      refreshed.push({
        modelId: job.model.id,
        reference: job.model.reference,
        count: result.listings.length,
        partial: result.partial,
      });
    } catch (e) {
      const message = e instanceof Error ? e.message.slice(0, 300) : 'unknown error';
      // Remembered so the plan waits REFRESH_AFTER_MS before trying this watch again.
      const payload = JSON.stringify({ modelId: job.model.id, at: new Date().toISOString(), message });
      await db
        .insert(records)
        .values({ id: `refresh-failure:${job.model.id}`, owner: MARKET_OWNER, kind: 'refresh-failure', payload })
        .onConflictDoUpdate({ target: records.id, set: { payload } })
        .catch(() => undefined);
      refreshed.push({
        modelId: job.model.id,
        reference: job.model.reference,
        error: `Collection failed; the previous archive is retained. ${message}`,
      });
    }
  }
  return { refreshed, remaining: due - jobs.length, legacy };
}
