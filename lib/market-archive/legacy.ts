// One-time move of market archives from the `records` table into the market tables. Archives are moved when a watch
// is next read and by the scheduled refresh; delete this file once no `market-history` records remain.
//   version 1: every listing inside the `market-history` record
//   version 2: the `market-history` record plus one `ml:`/`mo:` record per listing (kinds market-listing/-similar/-offer)
import { and, eq, gte, inArray, lt, or, sql } from 'drizzle-orm';
import { records } from '../../db/schema';
import type { Fx, Model } from '../market';
import {
  archiveId,
  assembleRows,
  currentArchiveMatches,
  listingPrefix,
  offerPrefix,
  type ArchiveMeta,
  type MarketArchive,
} from './storage';
import { writeArchive, type Db } from './tables';

type LegacyMeta = (ArchiveMeta & { storage: 2 }) | (MarketArchive & { storage?: undefined });

const legacyMetaId = (owner: string, modelId: string) => `market:${owner}:${modelId}`;
const prefixRange = (prefix: string) => and(gte(records.id, prefix), lt(records.id, `${prefix}￿`));

async function legacyArchive(db: Db, owner: string, modelId: string): Promise<MarketArchive | undefined> {
  const row = await db
    .select({ payload: records.payload })
    .from(records)
    .where(eq(records.id, legacyMetaId(owner, modelId)))
    .get();
  if (!row) return undefined;
  const meta = JSON.parse(row.payload) as LegacyMeta;
  if (meta.storage !== 2) return meta;
  const aid = archiveId(owner, modelId);
  const rows = await db
    .select({ kind: records.kind, data: records.payload })
    .from(records)
    .where(and(eq(records.owner, owner), or(prefixRange(listingPrefix(aid)), prefixRange(offerPrefix(aid)))));
  const { storage: _s, live, liveOffers, ...rest } = meta;
  const of = (kinds: string[]) => rows.filter((r) => kinds.includes(r.kind));
  return {
    ...rest,
    listings: assembleRows(of(['market-listing', 'market-similar']), live, meta.fetchedAt),
    retailOffers: assembleRows(of(['market-offer']), liveOffers, meta.fetchedAt),
  };
}

/** Moves one watch's archive out of `records`; false when it has none there. Safe to repeat after an interruption. */
export async function moveLegacyArchive(
  db: Db,
  owner: string,
  model: Model,
  fx: () => Promise<Fx | null>,
): Promise<boolean> {
  const archive = await legacyArchive(db, owner, model.id);
  if (!archive) return false;
  await writeArchive(db, owner, model, currentArchiveMatches(archive, model), new Map(), await fx());
  const aid = archiveId(owner, model.id);
  await db
    .delete(records)
    .where(
      and(
        eq(records.owner, owner),
        or(
          inArray(records.id, [legacyMetaId(owner, model.id), `market-summary:${model.id}`]),
          prefixRange(listingPrefix(aid)),
          prefixRange(offerPrefix(aid)),
        ),
      ),
    );
  return true;
}

/** Watches still stored in `records`. */
export async function legacyWatches(db: Db, limit: number): Promise<{ owner: string; modelId: string }[]> {
  return db
    .select({ owner: records.owner, modelId: sql<string>`json_extract(${records.payload}, '$.modelId')` })
    .from(records)
    .where(eq(records.kind, 'market-history'))
    .limit(limit);
}
