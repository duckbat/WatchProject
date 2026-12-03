// How a watch's market archive maps to the market tables (db/schema.ts). Pure functions: tables.ts does the I/O.
//   market_watches   one row per watch: collection time, source chips, which listings were live
//   market_listings  `ml:<owner>:<modelId>:<key>` a listing (this reference or another model)
//                    `mo:<owner>:<modelId>:<key>` a new-watch shop/dealer offer with its daily price history
//   market_daily     the watch's market price per day
// Nothing is deleted: a listing row stays when the listing disappears (archived) and keeps its earlier prices.
import type { marketListings } from '../../db/schema';
import type { SourceStatus } from '../collectors/core/result';
import { convertPrice, type Fx, type Model } from '../market';
import { namesBaseReference, reclassifyListings, type ArchivedListing } from './listings';

/** Bumped when matching rules change: older archives are reclassified when read and rewritten by the next collection. */
export const MATCHING_VERSION = 8;

export type MarketArchive = {
  modelId: string;
  matchingVersion?: number;
  collectorVersion?: number;
  fetchedAt: string;
  partial: boolean;
  /** This reference's listings (other models: see otherSimilar). */
  listings: ArchivedListing[];
  retailOffers?: ArchivedListing[];
  sources: SourceStatus[];
  threads: { title: string; url: string; date: string; source: string }[];
  note: string;
  /** Other-model listings stored for this watch, fetched separately ("Show similar listings"). */
  otherSimilar?: number;
  /** Served from the archive while a newer collection runs in the background; ask again shortly. */
  refreshing?: boolean;
};

/** market_watches.data. live/liveOffers: key → observedAt of every listing/offer the last collection returned. */
export type ArchiveMeta = Omit<MarketArchive, 'listings' | 'retailOffers' | 'refreshing'> & {
  live: Record<string, string>;
  liveOffers: Record<string, string>;
  otherSimilar: number;
};

export type RowKind = 'listing' | 'similar' | 'offer';
export type ListingRow = typeof marketListings.$inferInsert & { kind: RowKind };
export type StoredRow = { id: string; kind: string; data: string };

export const archiveId = (owner: string, modelId: string) => `${owner}:${modelId}`;
export const listingPrefix = (aid: string) => `ml:${aid}:`;
export const offerPrefix = (aid: string) => `mo:${aid}:`;

export const listingKey = (l: Pick<ArchivedListing, 'canonicalUrl' | 'url'>) => l.canonicalUrl || l.url;

export function rowKind(l: ArchivedListing, model: Model): RowKind {
  return namesBaseReference(l, model) ? 'listing' : 'similar';
}

export function currentArchiveMatches(archive: MarketArchive, model: Model): MarketArchive {
  return archive.matchingVersion === MATCHING_VERSION
    ? archive
    : {
        ...archive,
        matchingVersion: MATCHING_VERSION,
        listings: reclassifyListings(archive.listings, model),
        retailOffers: reclassifyListings(archive.retailOffers || [], model),
      };
}

/**
 * The stored form of a listing. A live listing's collection-time fields come from the watch row (the last
 * collection), so a listing seen again unchanged is not rewritten on every refresh.
 */
export function storedForm(l: ArchivedListing, live: boolean): ArchivedListing {
  if (!live) return { ...l, archived: true };
  const rest: Partial<ArchivedListing> = { ...l };
  delete rest.archived;
  delete rest.lastSeenAt;
  delete rest.observedAt;
  delete rest.collectedAt;
  return rest as ArchivedListing;
}

/** Rebuilds listings from their stored form: live ones take the last collection's time and their observedAt. */
export function assembleRows(
  rows: Pick<StoredRow, 'data'>[],
  live: Record<string, string>,
  fetchedAt: string,
): ArchivedListing[] {
  return rows.map((row) => {
    const l = JSON.parse(row.data) as ArchivedListing;
    const observedAt = live[listingKey(l)];
    return observedAt === undefined
      ? { ...l, archived: true }
      : { ...l, archived: false, lastSeenAt: fetchedAt, observedAt, collectedAt: fetchedAt };
  });
}

function listingRow(id: string, owner: string, modelId: string, kind: RowKind, stored: ArchivedListing, fx: Fx | null) {
  return {
    id,
    owner,
    modelId,
    kind,
    sourceId: stored.sourceId,
    price: stored.price,
    currency: stored.currency,
    priceEur: convertPrice(stored.price, stored.currency, 'EUR', fx),
    status: stored.status,
    match: stored.match,
    country: stored.country ?? null,
    listedAt: stored.listedAt ?? null,
    firstSeenAt: stored.firstSeenAt ?? null,
    lastSeenAt: stored.lastSeenAt ?? null,
    observedAt: stored.observedAt ?? null,
    archived: Boolean(stored.archived),
    data: JSON.stringify(stored),
  } satisfies ListingRow;
}

export type ArchiveWrites = {
  meta: ArchiveMeta;
  upserts: ListingRow[];
  deletes: string[];
  listings: ArchivedListing[];
};

/**
 * The rows to write for a freshly merged archive: new listings, changed ones, listings that went live or archived,
 * and listings that moved between this reference and "other models" after a matching change. Previous rows whose key
 * no longer exists (a listing re-keyed by a URL migration) are deleted; their data lives on under the new key.
 * `listings` is what the watch page receives: this reference's listings, without other models.
 */
export function planArchiveWrites(
  owner: string,
  model: Model,
  archive: MarketArchive,
  previousRows: Map<string, Pick<StoredRow, 'kind' | 'data'>>,
  fx: Fx | null = null,
): ArchiveWrites {
  const aid = archiveId(owner, model.id);
  const live: Record<string, string> = {},
    liveOffers: Record<string, string> = {};
  const upserts: ListingRow[] = [],
    keep = new Set<string>(),
    page: ArchivedListing[] = [];
  let otherSimilar = 0;
  const put = (id: string, kind: RowKind, l: ArchivedListing, isLive: boolean) => {
    keep.add(id);
    const stored = storedForm(l, isLive);
    const before = previousRows.get(id);
    if (!before || before.kind !== kind || before.data !== JSON.stringify(stored))
      upserts.push(listingRow(id, owner, model.id, kind, stored, fx));
  };
  for (const l of archive.listings) {
    const key = listingKey(l),
      kind = rowKind(l, model),
      isLive = !l.archived;
    if (isLive) live[key] = l.observedAt;
    if (kind === 'similar') otherSimilar++;
    else page.push(l);
    put(listingPrefix(aid) + key, kind, l, isLive);
  }
  for (const o of archive.retailOffers || []) {
    const key = listingKey(o),
      isLive = !o.archived;
    if (isLive) liveOffers[key] = o.observedAt;
    put(offerPrefix(aid) + key, 'offer', o, isLive);
  }
  const deletes = [...previousRows.keys()].filter((id) => !keep.has(id));
  const rest: Partial<MarketArchive> = { ...archive };
  delete rest.listings;
  delete rest.retailOffers;
  delete rest.refreshing;
  const meta = {
    ...(rest as Omit<MarketArchive, 'listings' | 'retailOffers' | 'refreshing'>),
    live,
    liveOffers,
    otherSimilar,
  } as ArchiveMeta;
  return { meta, upserts, deletes, listings: page };
}

/** The archive the watch page gets from a watch row and its listing rows. */
export function archiveFromMeta(
  meta: ArchiveMeta,
  listings: ArchivedListing[],
  retailOffers: ArchivedListing[],
): MarketArchive {
  const rest: Partial<ArchiveMeta> = { ...meta };
  delete rest.live;
  delete rest.liveOffers;
  return { ...(rest as Omit<ArchiveMeta, 'live' | 'liveOffers'>), listings, retailOffers };
}
