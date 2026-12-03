import { index, integer, primaryKey, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** Personal records, plus small internal rows (locks, counters, exchange rates, forum feeds). */
export const records = sqliteTable(
  'records',
  {
    id: text('id').primaryKey(),
    owner: text('owner').notNull(),
    kind: text('kind').notNull(),
    payload: text('payload').notNull(),
  },
  // Every personal and market query filters by owner (and usually kind); without it each query scans the table.
  (t) => [index('records_owner_kind').on(t.owner, t.kind)],
);

/** One row per collected watch: when it was last collected, source chips and which listings were live then. */
export const marketWatches = sqliteTable(
  'market_watches',
  {
    owner: text('owner').notNull(),
    modelId: text('model_id').notNull(),
    fetchedAt: text('fetched_at').notNull(),
    data: text('data').notNull(),
  },
  (t) => [primaryKey({ columns: [t.owner, t.modelId] })],
);

/**
 * Every listing and shop offer ever seen for a watch; rows are never deleted. `data` is the full listing; the other
 * columns copy fields from it for SQL. While a listing is live, its last-seen and observed dates are those of the
 * watch's last collection (market_watches), so the columns are null and unchanged listings are not rewritten.
 */
export const marketListings = sqliteTable(
  'market_listings',
  {
    id: text('id').primaryKey(),
    owner: text('owner').notNull(),
    modelId: text('model_id').notNull(),
    /** listing: this reference (any dial) · similar: another model · offer: a new-watch shop price. */
    kind: text('kind', { enum: ['listing', 'similar', 'offer'] }).notNull(),
    sourceId: text('source_id').notNull(),
    price: real('price').notNull(),
    currency: text('currency').notNull(),
    /** The price in EUR at the exchange rate of the day the row was written; null without a rate. */
    priceEur: real('price_eur'),
    status: text('status').notNull(),
    match: text('match').notNull(),
    country: text('country'),
    listedAt: text('listed_at'),
    firstSeenAt: text('first_seen_at'),
    lastSeenAt: text('last_seen_at'),
    observedAt: text('observed_at'),
    archived: integer('archived', { mode: 'boolean' }).notNull(),
    data: text('data').notNull(),
  },
  (t) => [index('market_listings_watch').on(t.owner, t.modelId, t.kind)],
);

/** The market price of a catalog watch on each day it was collected (the latest collection of the day wins). */
export const marketDaily = sqliteTable(
  'market_daily',
  {
    modelId: text('model_id').notNull(),
    day: text('day').notNull(),
    /** Median of the last 365 days, all dials, outliers excluded: the price shown on cards and search. */
    priceEur: real('price_eur'),
    /** Same over the last 90 days, which follows price moves sooner. */
    price90dEur: real('price_90d_eur'),
    lowEur: real('low_eur'),
    highEur: real('high_eur'),
    /** Prices in the 365-day median, and how many of them were sales. */
    count: integer('count').notNull(),
    sold: integer('sold').notNull(),
    /** Priced listings ever archived for the watch (search ranking). */
    priced: integer('priced').notNull(),
  },
  (t) => [primaryKey({ columns: [t.modelId, t.day] })],
);
