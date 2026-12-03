# Price data and API

How DuckWatch finds watch prices, when it refreshes them, how they are stored and which endpoints expose them.

## How prices are fetched

```
                 ┌──────────── cron, every 5 min (wrangler.jsonc) ────────────┐
                 │ runScheduledRefresh → planRefresh: most overdue popular     │
                 │ watch older than 24 h (66 references, lib/market-archive/   │
                 │ refresh-plan.ts). Each popular watch ≈ once a day.          │
                 └──────────────────────────────┬──────────────────────────────┘
                                                ▼
user opens a watch ─► GET /api/market/live ─► watchMarket() ─► collectors (≈40 requests, in parallel)
                                                │                     │
                                                ▼                     ▼
                         D1 market_watches / market_listings / market_daily ◄── merge with stored archive
```

| Situation | What happens |
| --- | --- |
| Popular watch (curated list in `refresh-plan.ts`) | Collected by the cron once a day, with eBay, whether or not anyone opens it. |
| Niche watch opened for the first time | Collected immediately (the page waits ~5–10 s) and saved. |
| Niche watch opened again, data < 24 h old | Served from D1, no collection. |
| Niche watch opened again, data ≥ 24 h old | Stored data is shown at once; a new collection runs in the background and the page fetches again ~15 s later. |
| A source failed temporarily | That archive is retried after 2 minutes instead of 24 h. Bot walls (401/403/429) count as "blocked" and do not shorten the cache. |
| **Refresh** button | Collects now (at most once per 2 minutes per watch). |

Niche watches are never refreshed in the background, so the scheduled work stays bounded no matter how many watches people open. The constants are `FRESH_MS` / `PARTIAL_CACHE_MS` / `MIN_REFRESH_MS` in `lib/market-archive/watch-market.ts` and `REFRESH_AFTER_MS` in `refresh-plan.ts`.

A D1 lock (`market-lock:*`) makes sure only one collection per watch runs at a time, across all Worker isolates.

## Storage

Schema: `db/schema.ts`, migrations: `db/migrations/`. Market data has its own tables; `records` keeps personal data and small internal rows.

| Table | Key | One row per | Contents |
| --- | --- | --- | --- |
| `market_watches` | `(owner, model_id)` | collected watch | `fetched_at`, plus JSON `data`: source chips, forum threads, which listings were live in the last collection. |
| `market_listings` | `id` = `ml:` / `mo:` `<owner>:<modelId>:<url>` | listing or shop offer ever seen | Columns for SQL (`kind`, `source_id`, `price`, `currency`, `price_eur`, `status`, `match`, `country`, `listed_at`, `first_seen_at`, `last_seen_at`, `observed_at`, `archived`) plus the full listing in `data`. `kind`: `listing` (this reference, any dial), `similar` (another model), `offer` (new-watch shop price with daily history). |
| `market_daily` | `(model_id, day)` | catalog watch per collected day | `price_eur` (1-year median, all dials, outliers excluded: the card price), `price_90d_eur`, `low_eur`, `high_eur`, `count`, `sold`, `priced`. The latest collection of a day wins. |
| `records` | `id` | record | `owner` + `kind` + JSON `payload`, indexed on `(owner, kind)`. |

| `records` owner | Kinds | Contents |
| --- | --- | --- |
| `__market__` | `ebay-usage`, `refresh-failure`, `fx`, `market-lock` | Counters, failed scheduled refreshes, exchange rates, collection locks. |
| `__feed__` | `feed:*`, `feed-check*` | Forum RSS threads archived as they are read (feeds only show the newest 20–100 threads). |
| a user id (`github:123`, `google:456`) | `owned`, `observation`, `retail`, `favorite`, `source`, `model` | Personal records. Every query filters by owner. |
| a user id | `rate-limit` | Per-minute request counters. |

Catalog watches are stored under the owner `__market__`; a user's custom watches under their own id (no `market_daily` rows).

Nothing observed is deleted: a listing that disappears is kept as archived ("last observed", never assumed sold), a price change keeps the earlier prices in `priceChanges` (also plotted in the price history chart), and shop offers keep up to ten years of daily prices. While a listing is live, its `last_seen_at` / `observed_at` columns are null and the watch row holds them, so an unchanged listing is not rewritten on every collection. Row planning: `lib/market-archive/storage.ts`; queries: `lib/market-archive/tables.ts`.

`market_daily` starts on the day a watch is first collected with this schema (or moved, see below): past days cannot be reconstructed. Example queries:

```sql
-- Recorded market price of a watch over the last year
SELECT day, price_eur, price_90d_eur, count FROM market_daily
WHERE model_id = 'ref-b796f40e88a10f45effc' AND day >= date('now', '-1 year') ORDER BY day;

-- Listings of a watch that were on sale during 2025
SELECT source_id, price, currency, first_seen_at, last_seen_at FROM market_listings
WHERE model_id = 'ref-b796f40e88a10f45effc' AND kind = 'listing'
  AND first_seen_at < '2026-01-01' AND (archived = 0 OR last_seen_at >= '2025-01-01');
```

**Moving older data.** Before Dec 2026 market archives lived in `records` (kinds `market-history`, `market-listing`, `market-similar`, `market-offer`, `market-summary`). `lib/market-archive/legacy.ts` moves a watch into the new tables the first time it is read, and the cron moves up to 5 per run. Delete `legacy.ts` once `SELECT COUNT(*) FROM records WHERE kind = 'market-history'` returns 0.

## Sources

One file per source under `lib/collectors/services/`; each returns listings plus a source status and never throws (one broken site never hides the others).

| Source | File | Access | Notes |
| --- | --- | --- | --- |
| Tori.fi, FINN.no, Blocket, DBA | `recommerce.ts` | Public search pages (structured data) | Shared platform. Item pages give the last-edited date. |
| eBay (listings, new-watch offers) | `ebay.ts` | Browse API, app keys | eBay US, GB, DE + `EBAY_MARKETPLACE` for listings; US, DE, FR, IT, HK, SG for new offers. Seller's own currency kept. |
| eBay sold prices | `ebay.ts` | Marketplace Insights API | Only once eBay approves the app. Until then: the Save to DuckWatch button on eBay's sold-items search. |
| WatchRecon | `watchrecon.ts` | Public search | Index of ~15 forums' sale sections (mostly r/Watchexchange). |
| r/Watchexchange | `reddit.ts` | Reddit API (optional keys) | Public RSS is closed; without keys posts arrive via WatchRecon. |
| WatchUSeek, Kellofoorumi, Klocksnack, Tidssonen | `forums.ts`, `lib/market-archive/forum-feeds.ts` | Public RSS | Read at most every 30 minutes, archived. Local currencies and sold/wanted markers recognised. |
| Kellotux | `kellotux.ts` | Public API | Used listings; seller-reported sold prices labelled as such. |
| Huuto.net | `huuto.ts` | Official public API | Closed items with a public purchase marker only. |
| Laatukellot, Keskisen Kello | `shops/` | Public search endpoints | New-watch shop offers (kept apart from used prices and MSRP). |
| Auctionet, Antiquorum, Christie's, Phillips | `auctions/` | Public result pages / APIs | Only realised sale prices. Phillips answers 403 since Nov 2026 and is shown as blocked. |
| Chrono24, Facebook groups | `chrono24.ts` | none | Bot wall / no API: linked only. Prices are saved with the Save to DuckWatch bookmarklet. |

All fetches go to fixed provider URLs (`core/http.ts`): no redirects, 15 s timeout, 3 MB response cap, 30-minute per-isolate backoff after 403/429. User-supplied URLs are never fetched by the server.

### eBay budget

eBay's free tier allows ~5,000 Browse calls a day. Calls are counted per UTC day in D1 (`ebay-usage:<date>`). A refresh uses ~12 calls (17 with Marketplace Insights). The daily popular round (66 × ~12 ≈ 800 calls) must stay within the background share; defaults are 3,000 background / 4,800 total (`EBAY_BACKGROUND_CALLS`, `EBAY_DAILY_CALLS`). When a limit is reached, the last eBay listings are kept and the eBay chip says so.

### eBay keys

1. Create an app at developer.ebay.com and a **Production** keyset.
2. eBay keeps the keyset disabled until Marketplace Account Deletion is answered. Deploy first, set `EBAY_DELETION_ENDPOINT` (the exact public URL of `/api/ebay/account-deletion`) and `EBAY_VERIFICATION_TOKEN` (32–80 chars), enter both on eBay and press *Send Test Notification*. DuckWatch stores no eBay user data, so the endpoint only acknowledges.
3. Set `EBAY_CLIENT_ID` / `EBAY_CLIENT_SECRET`. `npm run ebay:check` tests the keys in `.dev.vars` without printing them.

## Matching and the market price

- **Exact**: the listing names the complete catalog reference (`126200-0001`).
- **Same reference**: names the base reference (`126200`) and no conflicting dial colour/style. Labelled "dial not stated". Most Rolex/Tudor listings are this kind.
- **Similar**: same model line only. Shown on request, never priced.
- Wanted ads, parts and bracelet sales are dropped; titles that only describe the bracelet are kept.
- Market price = median (or mean) of asking and sold prices in the chosen currency, region and period. Cross-posts (same title and price within 21 days) count once; far-off prices are removed by median absolute deviation (≥5 prices).
- Other currencies are converted with ECB reference rates (`lib/fx.ts`, Frankfurter as fallback); saved records keep the original currency.

Matching lives in `lib/collectors/matching/`, statistics in `lib/metrics.ts`.

## API

Sign-in is Auth.js (`/api/auth/*`, GitHub and Google; the first sign-in creates the account). Its sign-in and error pages redirect to the in-app dialog (`/?signin=1`). "User" endpoints return 401 without a session and only ever read or write the caller's own records.

| Endpoint | Access | Purpose |
| --- | --- | --- |
| `GET /api/catalog?q=&brand=&page=&limit=&group=&currency=` | public | Catalog search (24 per page), ranked by market data. |
| `GET /api/catalog?ids=a,b` · `?variants=<id>` · `?popular=1&limit=&offset=` · `?facets=brands` | public | Cards by id, dial variants, most tracked, brand list. |
| `POST /api/catalog/match` `{texts: string[]}` | public | Catalog references named in free text (≤300 texts, 1.3 MB). |
| `GET /api/fx` | public | ECB rates. |
| `GET /api/photo?url=` | public | Same-origin copy of a catalog photo (known hosts only). |
| `GET /api/me` | public | Current user, or `null`. |
| `GET /api/market/history?modelId=&since=YYYY-MM-DD` | public | Recorded market price per day of a catalog watch (`market_daily`), oldest first. |
| `GET /api/market/live?modelId=&refresh=0\|1&similar=0\|1` | public for catalog watches; user for custom watches and `refresh=1` | Stored archive for a watch; collects when missing or stale (see above). Collections: 12 per user, or 4 per IP address when signed out, per minute (429 with `Retry-After`). |
| `GET /api/market?modelId=&region=&currency=&basis=&statistic=&days=` | user | Summary of the user's own saved observations. |
| `GET /api/market/collect` | public | List of on-demand collectors (credential status is not disclosed). |
| `POST /api/market/collect` `{modelId, provider, marketplace}` | user | One provider's candidates for review; nothing is saved. 1 per user per minute. |
| `GET/POST/DELETE /api/records` | user | Personal records (16 KB body limit, validated with Zod). |
| `POST /api/market/refresh[?modelId=]` | `Authorization: Bearer $REFRESH_TOKEN` | Collect one catalog watch now, or run one step of the popular plan. Disabled when `REFRESH_TOKEN` is unset. |
| `GET /api/market/refresh?modelId=` | bearer token | Stored archive of a catalog watch, without collecting. |
| `GET/POST /api/ebay/account-deletion` | eBay | Marketplace Account Deletion challenge and notifications. |

Request bodies are read with a byte counter (`lib/server/request.ts`), so a wrong `Content-Length` cannot bypass the size limits.

## Changes made to the fetch flow (Dec 2026)

- The cron used to refresh 45 popular Rolex references every 6 h **and every watch anyone had ever opened** every 6 h. With one watch per 5-minute run it could not keep up once more than ~25 niche watches had been viewed. Now: 66 popular references across brands once a day; niche watches only when someone opens them.
- Watch pages used to recollect after 20 minutes (and on every view after that, in the background). Stored data is now considered fresh for 24 h.
- The 12-per-minute limit documented for `/api/market/live` was not implemented; it now applies to requests that start a collection.
- `scripts/seed-popular.mjs` was removed: its references are part of the daily popular list.
- Market prices no longer need an account. A signed-out visitor can still start a collection for a watch nobody has opened yet (4 per minute per IP address); everything else they see comes from D1.
- Market data moved from JSON rows in `records` to `market_watches`, `market_listings` (SQL columns) and `market_daily` (a price snapshot per watch per day). Card prices are read from `market_daily`. Shop price history grew from 400 days to ten years.

## Possible next improvements (not done)

- **First open of a niche watch waits for ~40 source requests.** It could return immediately and let the page poll, as background refreshes already do.
- **Blocked sources are retried on every collection.** Their blocked state is only remembered per isolate for 30 minutes; storing it in D1 for a day would save requests and time.
- **The popular list is curated by hand.** It could be derived from the most opened or most tracked watches.
- **Subrequest limits.** One collection makes ~40 outbound requests. Workers Free allows 50 per invocation, so a paid plan gives headroom, and more sources would need splitting across invocations (for example with Queues).
