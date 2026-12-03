import { and, eq, sql } from 'drizzle-orm';
import { env, waitUntil } from 'cloudflare:workers';
import { getDb } from '../../db';
import { records } from '../../db/schema';
import {
  baseReference,
  collectAuctionSources,
  collectPhillips,
  failureStatus,
  fetchLiveListings,
  FORUM_FEEDS,
  forumItemsNeedingPost,
  matchForumItems,
  type SourceStatus,
} from '../collectors';
import type { Model } from '../market';
import { forumArchive } from './forum-feeds';
import { moveLegacyArchive } from './legacy';
import { mergeListings, mergeOffers, reclassifyListings, type ArchivedListing } from './listings';
import { currentArchiveMatches, MATCHING_VERSION, rowKind, type MarketArchive } from './storage';
import {
  MARKET_OWNER,
  readFullArchive,
  readPageArchive,
  readSimilar,
  readWatch,
  writeArchive,
  type Db,
} from './tables';
import { getFx } from '../fx';
import { collectShops } from '../collectors/services/shops';
import { collectEbayNewOffers, type EbayUsage } from '../collectors/services/ebay';
import type { CollectorSecrets } from '../collectors/live';
import { addEbayCalls, ebayBlocked, ebayDay, ebayLimits } from './ebay-budget';

export { MARKET_OWNER };
export type { MarketArchive } from './storage';

export type CollectOptions = {
  /** Counts eBay calls against the background share of the daily budget. */
  background?: boolean;
  /** Serve a stored archive older than FRESH_MS at once and collect a newer one in the background. */
  revalidateInBackground?: boolean;
  /** Called before a collection the caller waits for (not background ones); throw to refuse it, e.g. rate limits. */
  beforeCollect?: () => Promise<void>;
};

const COLLECTOR_VERSION = 2;

// Stored prices are the source of truth: a watch is collected when first opened, then at most once a day per visit
// (popular watches by the daily scheduled refresh). A transient source failure retries after 2 minutes.
const FRESH_MS = 24 * 3_600_000,
  PARTIAL_CACHE_MS = 2 * 60_000;
/** Even a forced refresh reuses an archive younger than this, so repeated clicks cannot hammer ~40 source requests. */
const MIN_REFRESH_MS = 2 * 60_000;

export const fxRates = async () => (await getFx().catch(() => null))?.fx ?? null;

/** The watch row, after moving the watch out of the old `records` layout if it is still there. */
async function readMeta(db: Db, owner: string, model: Model) {
  const meta = await readWatch(db, owner, model.id);
  if (meta || !(await moveLegacyArchive(db, owner, model, fxRates))) return meta;
  return readWatch(db, owner, model.id);
}

/** The stored archive as the watch page sees it, without collecting (undefined if never collected). */
export async function readMarketArchive(model: Model, owner = MARKET_OWNER): Promise<MarketArchive | undefined> {
  const db = getDb(),
    meta = await readMeta(db, owner, model);
  return meta && currentArchiveMatches(await readPageArchive(db, owner, model, meta), model);
}

/** Other models stored for this watch ("Show similar listings"), never priced. */
export async function similarListings(model: Model, owner = MARKET_OWNER): Promise<ArchivedListing[]> {
  const db = getDb(),
    meta = await readMeta(db, owner, model);
  if (!meta) return [];
  const listings = await readSimilar(db, owner, model, meta);
  const current = meta.matchingVersion === MATCHING_VERSION ? listings : reclassifyListings(listings, model);
  return current.filter((l) => rowKind(l, model) === 'similar');
}

export async function watchMarket(
  model: Model,
  owner = MARKET_OWNER,
  refresh = false,
  opts: CollectOptions = {},
): Promise<MarketArchive> {
  const db = getDb();
  const meta = await readMeta(db, owner, model);
  const age = meta ? Date.now() - +new Date(meta.fetchedAt) : Infinity;
  const current = meta?.collectorVersion === COLLECTOR_VERSION;
  const page = async () => currentArchiveMatches(await readPageArchive(db, owner, model, meta!), model);
  // A matching change moves listings between this reference and "other models", which only a collection rewrites.
  if (
    meta &&
    current &&
    (age < MIN_REFRESH_MS ||
      (!refresh && meta.matchingVersion === MATCHING_VERSION && age < (meta.partial ? PARTIAL_CACHE_MS : FRESH_MS)))
  )
    return page();
  if (meta && current && !refresh && opts.revalidateInBackground) {
    const background = { ...opts, revalidateInBackground: false, beforeCollect: undefined };
    waitUntil(watchMarket(model, owner, true, background).catch(() => undefined));
    return { ...(await page()), refreshing: true };
  }
  await opts.beforeCollect?.();
  const lockId = `market-lock:${owner}:${model.id}`,
    lockPayload = JSON.stringify({ expiresAt: Date.now() + 120_000 });
  const lock = await db
    .insert(records)
    .values({ id: lockId, owner, kind: 'market-lock', payload: lockPayload })
    .onConflictDoUpdate({
      target: records.id,
      set: { payload: lockPayload },
      setWhere: sql`json_extract(${records.payload}, '$.expiresAt') < ${Date.now()}`,
    })
    .returning();
  if (!lock.length) {
    if (meta) return page();
    throw new Error('This watch is being collected. Try again shortly.');
  }
  try {
    const stored = meta ? await readFullArchive(db, owner, model, meta) : undefined;
    const previous = stored ? currentArchiveMatches(stored.archive, model) : undefined;
    // eBay is the one source with a daily call limit: check today's count first and count this run's calls.
    let ebaySkip: string | null = null;
    try {
      ebaySkip = ebayBlocked(await ebayDay(), ebayLimits(env), Boolean(opts.background));
    } catch {
      // Without the count, collect anyway rather than lose eBay.
    }
    const usage: EbayUsage = { calls: 0 };
    const secrets: CollectorSecrets = Object.assign(Object.create(env), { ebayUsage: usage });
    const [live, auction, moreAuctions, shops, newOffers, ...forums] = await Promise.allSettled([
      fetchLiveListings(model, secrets, undefined, { ebay: !ebaySkip }),
      collectPhillips(model),
      collectAuctionSources(model),
      collectShops(model),
      ebaySkip ? Promise.resolve({ listings: [], sources: [] }) : collectEbayNewOffers(model, secrets),
      ...FORUM_FEEDS.map(forumArchive),
    ]);
    const listings = live.status === 'fulfilled' ? live.value.listings : [];
    const sources: SourceStatus[] =
      live.status === 'fulfilled'
        ? live.value.sources
        : [
            {
              id: 'marketplaces',
              name: 'Marketplaces',
              status: 'error',
              count: 0,
              message: 'Marketplace check failed; retained observations are shown.',
            },
          ];
    if (moreAuctions.status === 'fulfilled') {
      listings.push(...moreAuctions.value.listings);
      sources.push(...moreAuctions.value.sources);
    } else
      sources.push({
        id: 'auctions',
        name: 'Additional auctions',
        status: 'error',
        count: 0,
        message: 'Auction checks failed; retained observations are shown.',
      });
    if (shops.status === 'fulfilled') {
      listings.push(...shops.value.listings);
      sources.push(...shops.value.sources);
    } else
      sources.push({
        id: 'shops',
        name: 'Watch shops',
        status: 'error',
        count: 0,
        message: 'Shop prices unavailable; previous observations retained.',
      });
    if (newOffers.status === 'fulfilled') sources.push(...newOffers.value.sources);
    if (auction.status === 'fulfilled') {
      listings.push(...auction.value.listings);
      sources.push(auction.value.source);
    } else
      sources.push({
        id: 'phillips',
        name: 'Phillips auctions',
        status: failureStatus(auction.reason),
        count: 0,
        message: auction.reason instanceof Error ? auction.reason.message : 'Auction results unavailable',
        searchUrl: `https://www.phillips.com/search?${new URLSearchParams({ search: baseReference(model.reference) })}`,
      });
    const threads: MarketArchive['threads'] = [];
    forums.forEach((forum, i) => {
      const feed = FORUM_FEEDS[i],
        searchUrl = feed.url.replace('/index.rss', '/');
      if (forum.status !== 'fulfilled')
        return sources.push({
          id: feed.id,
          name: feed.name,
          status: 'error',
          count: 0,
          message: 'Forum check failed; retained observations are shown.',
          searchUrl,
        });
      const { items, error } = forum.value;
      const matches = matchForumItems(
        items,
        model,
        feed.id,
        'country' in feed ? { country: feed.country, currency: feed.currency } : {},
      );
      listings.push(...matches);
      threads.push(
        ...forumItemsNeedingPost(items, model).map((it) => ({
          title: it.title,
          url: it.url,
          date: it.date,
          source: feed.name,
        })),
      );
      sources.push({
        id: feed.id,
        name: feed.name,
        count: matches.length,
        status: error?.status || 'ok',
        message: error?.message || `Matched ${items.length} archived sale threads.`,
        searchUrl,
      });
    });
    await addEbayCalls(usage.calls, Boolean(opts.background)).catch(() => undefined);
    // A skipped eBay check keeps the previous eBay chips and leaves eBay listings as they were (not "gone").
    if (ebaySkip)
      sources.push(
        ...(previous?.sources || []).filter((s) => s.id.startsWith('ebay')).map((s) => ({ ...s, message: ebaySkip })),
      );
    const wasArchived = new Map(
      [...(previous?.listings || []), ...(previous?.retailOffers || [])].map((l) => [l.url, l.archived]),
    );
    const unchecked = (l: ArchivedListing) =>
      ebaySkip && l.sourceId.startsWith('ebay') ? { ...l, archived: wasArchived.get(l.url) ?? l.archived } : l;
    const body: MarketArchive = {
      modelId: model.id,
      matchingVersion: MATCHING_VERSION,
      collectorVersion: COLLECTOR_VERSION,
      fetchedAt: new Date().toISOString(),
      // Only transient errors retry sooner; persistently blocked sources are reported without shortening the cache.
      partial: sources.some((s) => s.status === 'error'),
      listings: mergeListings(previous?.listings || [], listings).map(unchecked),
      retailOffers: mergeOffers(previous?.retailOffers || [], [
        ...(shops.status === 'fulfilled' ? shops.value.retailOffers : []),
        ...(newOffers.status === 'fulfilled' ? newOffers.value.listings : []),
      ]).map(unchecked),
      sources,
      threads,
      note: 'Complete-reference matches and same-reference listings that do not state the variant enter the market price; the latter are labelled. Similar models are separate. Missing listings retain their last observed status; disappearance never proves a sale.',
    };
    return await writeArchive(db, owner, model, body, stored?.rows ?? new Map(), await fxRates());
  } finally {
    await db.delete(records).where(and(eq(records.id, lockId), eq(records.payload, lockPayload)));
  }
}
