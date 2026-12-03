import assert from 'node:assert/strict';
import { lib } from './helpers/lib.mjs';
const { planRefresh, popularModels, POPULAR_COUNT, REFRESH_AFTER_MS } = await lib('market-archive/refresh-plan');
const { ebayBlocked, ebayLimits, EBAY_CALLS_PER_REFRESH } = await lib('market-archive/ebay-limits');
const { allModels } = await lib('catalog');

// Every popular reference resolves to one catalog model; a collected dial is preferred over the first dial.
const popular = popularModels(new Set());
assert.equal(popular.length, POPULAR_COUNT);
assert.equal(new Set(popular.map((m) => m.id)).size, POPULAR_COUNT);
const datejust = allModels.filter((m) => m.brand === 'Rolex' && m.reference.startsWith('126200-'));
const viewedDial = datejust.at(-1);
assert(popularModels(new Set([viewedDial.id])).some((m) => m.id === viewedDial.id));
assert(popular.some((m) => m.brand === 'Omega') && popular.some((m) => m.brand === 'Tudor'));

const now = Date.parse('2026-11-09T12:00:00Z');
const iso = (msAgo) => new Date(now - msAgo).toISOString();
const sub = popular.find((m) => m.reference.startsWith('124060'));
const speedmaster = popular.find((m) => m.reference === '310.30.42.50.01.001');
const niche = allModels.find((m) => m.brand === 'Sinn');
const fresh = popular.map((m) => ({ modelId: m.id, fetchedAt: iso(60_000) }));
const withAge = (id, msAgo) => [...fresh.filter((a) => a.modelId !== id), { modelId: id, fetchedAt: iso(msAgo) }];

// Popular watches older than a day are due, most overdue first; niche (non-popular) archives are never scheduled.
let plan = planRefresh(
  [
    ...withAge(sub.id, REFRESH_AFTER_MS + 1).filter((a) => a.modelId !== speedmaster.id),
    { modelId: speedmaster.id, fetchedAt: iso(REFRESH_AFTER_MS * 3) },
    { modelId: niche.id, fetchedAt: iso(REFRESH_AFTER_MS * 10) },
  ],
  5,
  now,
);
assert.deepEqual(
  plan.jobs.map((j) => j.model.id),
  [speedmaster.id, sub.id],
);
assert.equal(plan.due, 2);

// Watches refreshed within the day wait; never-collected popular watches are all due; the batch limit applies.
assert.equal(planRefresh(fresh, 5, now).jobs.length, 0);
assert.equal(planRefresh(withAge(sub.id, REFRESH_AFTER_MS - 60_000), 5, now).jobs.length, 0);
plan = planRefresh([], 2, now);
assert.equal(plan.jobs.length, 2);
assert.equal(plan.due, POPULAR_COUNT);

// A watch whose refresh failed recently waits; the next due watch is taken instead.
plan = planRefresh(
  [
    ...fresh.filter((a) => a.modelId !== sub.id && a.modelId !== speedmaster.id),
    { modelId: sub.id, fetchedAt: iso(REFRESH_AFTER_MS * 2) },
    { modelId: speedmaster.id, fetchedAt: iso(REFRESH_AFTER_MS * 2) },
  ],
  1,
  now,
  [{ modelId: sub.id, fetchedAt: iso(60_000) }],
);
assert.deepEqual(
  plan.jobs.map((j) => j.model.id),
  [speedmaster.id],
);

// eBay budget: background refreshes stop at their share; page views stop near the daily limit.
const limits = ebayLimits({});
assert.deepEqual(limits, { daily: 4800, background: 3000 });
assert(POPULAR_COUNT * EBAY_CALLS_PER_REFRESH <= limits.background, 'one daily round of popular watches fits');
assert.deepEqual(ebayLimits({ EBAY_DAILY_CALLS: '2000', EBAY_BACKGROUND_CALLS: '5000' }), {
  daily: 2000,
  background: 2000,
});
assert.equal(ebayBlocked({ date: 'd', calls: 0, background: 0 }, limits, true), null);
assert.match(
  ebayBlocked({ date: 'd', calls: 3000, background: 3000 - EBAY_CALLS_PER_REFRESH + 1 }, limits, true),
  /background/,
);
assert.equal(
  ebayBlocked({ date: 'd', calls: 3000, background: 3000 }, limits, false),
  null,
  'page views can still use the rest',
);
assert.match(
  ebayBlocked({ date: 'd', calls: 4800 - EBAY_CALLS_PER_REFRESH + 1, background: 0 }, limits, false),
  /used up/,
);
console.log(`Scheduled refresh checks passed: ${POPULAR_COUNT} popular watches daily, niche watches on demand.`);
