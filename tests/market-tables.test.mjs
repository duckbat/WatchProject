import assert from 'node:assert/strict';
import { testD1 } from './helpers/d1.mjs';
import { lib } from './helpers/lib.mjs';

const tables = await lib('market-archive/tables');
const { moveLegacyArchive, legacyWatches } = await lib('market-archive/legacy');
const { mergeListings } = await lib('market-archive/listings');
const { MATCHING_VERSION } = await lib('market-archive/storage');
const { db, sqlite } = testD1();
const M = tables.MARKET_OWNER;

const model = { id: 'sub', brand: 'Rolex', reference: '124060-0001', name: 'Submariner No-Date 41 / Black' };
const listing = (n, title, extra = {}) => ({
  modelId: 'sub',
  sourceId: 'tori',
  country: 'FI',
  currency: 'EUR',
  status: 'asking',
  condition: 'used',
  sellerType: 'private',
  contents: 'unknown',
  url: `https://www.tori.fi/x/${n}`,
  title,
  price: 9000 + n,
  observedAt: '2026-11-08',
  collectedAt: '2026-11-08T10:00:00Z',
  match: 'reference',
  ...extra,
});
const ours = listing(1, 'Rolex Submariner 124060 2023');
const sold = listing(2, 'Rolex Submariner 124060 sold', { status: 'confirmed-sale', listedAt: '2026-10-01' });
const otherModel = listing(3, 'Rolex Datejust 126200 blue', { match: 'similar' });
const archive = (listings, fetchedAt) => ({
  modelId: 'sub',
  matchingVersion: MATCHING_VERSION,
  collectorVersion: 2,
  fetchedAt,
  partial: false,
  listings,
  retailOffers: [],
  sources: [{ id: 'tori', name: 'Tori', status: 'ok', count: 3 }],
  threads: [],
  note: '',
});
const day1 = '2026-11-08T10:00:00.000Z';

// A collection writes the watch row, one row per listing and the day's market price.
await tables.writeArchive(
  db,
  M,
  model,
  archive(mergeListings([], [ours, sold, otherModel], day1), day1),
  new Map(),
  null,
);
const meta = await tables.readWatch(db, M, 'sub');
assert.equal(meta.fetchedAt, day1);
const page = await tables.readPageArchive(db, M, model, meta);
assert.deepEqual(page.listings.map((l) => l.url).sort(), [ours.url, sold.url]);
assert.equal(page.listings.find((l) => l.url === ours.url).lastSeenAt, day1, 'live listings take the collection time');
assert.deepEqual(
  (await tables.readSimilar(db, M, model, meta)).map((l) => l.url),
  [otherModel.url],
);

// Listing columns can be queried with SQL.
const priced = sqlite
  .prepare("SELECT COUNT(*) n, MIN(price) lo FROM market_listings WHERE model_id = 'sub' AND kind = 'listing'")
  .get();
assert.deepEqual({ ...priced }, { n: 2, lo: 9001 });

// The next day a listing disappears and the price is recorded again: history keeps both days, cards show the latest.
const day2 = '2026-11-09T10:00:00.000Z';
const full = await tables.readFullArchive(db, M, model, meta);
const next = mergeListings(
  full.archive.listings,
  [{ ...ours, price: 8500, observedAt: '2026-11-09' }, otherModel],
  day2,
);
await tables.writeArchive(db, M, model, archive(next, day2), full.rows, null);
const gone = sqlite
  .prepare('SELECT archived, last_seen_at FROM market_listings WHERE id = ?')
  .get(`ml:${M}:sub:${sold.url}`);
assert.deepEqual({ ...gone }, { archived: 1, last_seen_at: day1 });
const days = await tables.dailyPrices(db, 'sub');
assert.deepEqual(
  days.map((d) => [d.day, d.count, d.sold]),
  [
    ['2026-11-08', 2, 1],
    ['2026-11-09', 2, 1],
  ],
);
assert.deepEqual((await tables.dailyPrices(db, 'sub', '2026-11-09')).length, 1);
assert.equal((await tables.latestPrices(db)).get('sub').priced, 2);
assert.deepEqual(await tables.collectedWatches(db, M), [{ modelId: 'sub', fetchedAt: day2 }]);

// Custom watches (a user's owner id) get no catalog market price.
await tables.writeArchive(
  db,
  'github:1',
  { ...model, id: 'mine' },
  { ...archive([ours], day1), modelId: 'mine' },
  new Map(),
  null,
);
assert.equal((await tables.dailyPrices(db, 'mine')).length, 0);

// Old layouts in `records` are moved into the tables and removed from `records`.
const legacyModel = { id: 'gmt', brand: 'Rolex', reference: '126710blnr', name: 'GMT-Master II / Black' };
const gmt = listing(4, 'Rolex GMT-Master II 126710BLNR', { modelId: 'gmt' });
const insert = sqlite.prepare('INSERT INTO records (id, owner, kind, payload) VALUES (?, ?, ?, ?)');
insert.run(
  `market:${M}:gmt`,
  M,
  'market-history',
  JSON.stringify({ ...archive([gmt], day1), modelId: 'gmt', matchingVersion: 5 }),
);
insert.run(`market-summary:gmt`, M, 'market-summary', '{}');
const v2 = { ...model, id: 'v2' };
insert.run(
  `market:${M}:v2`,
  M,
  'market-history',
  JSON.stringify({
    ...archive([], day1),
    modelId: 'v2',
    storage: 2,
    live: { [ours.url]: '2026-11-08' },
    liveOffers: {},
  }),
);
insert.run(
  `ml:${M}:v2:${ours.url}`,
  M,
  'market-listing',
  JSON.stringify({ ...ours, modelId: 'v2', observedAt: undefined }),
);
insert.run(`ml:${M}:v2:${sold.url}`, M, 'market-listing', JSON.stringify({ ...sold, modelId: 'v2', archived: true }));
assert.equal((await legacyWatches(db, 10)).length, 2);

const fx = async () => null;
assert.equal(await moveLegacyArchive(db, M, legacyModel, fx), true);
const moved = await tables.readWatch(db, M, 'gmt');
assert.equal(moved.matchingVersion, MATCHING_VERSION, 'moved archives are reclassified with current rules');
assert.deepEqual(
  (await tables.readPageArchive(db, M, legacyModel, moved)).listings.map((l) => l.url),
  [gmt.url],
);
assert.equal(await moveLegacyArchive(db, M, v2, fx), true);
const v2Page = await tables.readPageArchive(db, M, v2, await tables.readWatch(db, M, 'v2'));
assert.deepEqual(v2Page.listings.map((l) => [l.url, l.archived]).sort(), [
  [ours.url, false],
  [sold.url, true],
]);
assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM records WHERE owner = ? AND kind LIKE 'market-%'").get(M).n, 0);
assert.equal(await moveLegacyArchive(db, M, v2, fx), false, 'a moved watch is not moved twice');

console.log('Market table checks passed: rows per listing, daily prices kept per day, old records layouts moved.');
