import { getDb } from '../../db';
import type { MarketSummary } from './summary';
import { latestPrices } from './tables';

/** Per-watch market summaries for search ranking and card prices, read at most every 10 minutes per isolate. */
let cached: { at: number; summaries: Map<string, MarketSummary> } | null = null;

export async function marketSummaries(): Promise<Map<string, MarketSummary>> {
  if (cached && Date.now() - cached.at < 600_000) return cached.summaries;
  try {
    cached = { at: Date.now(), summaries: await latestPrices(getDb()) };
  } catch {
    // Search still works without the database; it just loses ranking and card prices. Retry in a minute.
    cached = { at: Date.now() - 540_000, summaries: cached?.summaries || new Map() };
  }
  return cached.summaries;
}

/** Priced observations per watch (search ranking). */
export async function marketPopularity(): Promise<Map<string, number>> {
  return new Map([...(await marketSummaries())].map(([id, s]) => [id, s.priced]));
}
