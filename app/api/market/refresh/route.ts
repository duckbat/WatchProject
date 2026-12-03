import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { findCatalogModel } from '../../../../lib/catalog';
import { MARKET_OWNER, readMarketArchive, watchMarket } from '../../../../lib/market-archive/watch-market';
import { runScheduledRefresh } from '../../../../lib/market-archive/scheduled-refresh';
import { hasBearerToken, jsonError } from '../../../../lib/server/request';

// Service endpoint for scripts and external schedulers: `Authorization: Bearer $REFRESH_TOKEN`.
// It only touches public catalog archives, never personal records.
const query = z.object({ modelId: z.string().min(1).max(160).optional() });

async function authorize(req: Request) {
  if (!env.REFRESH_TOKEN) return jsonError(503, 'REFRESH_TOKEN is not configured.');
  if (!(await hasBearerToken(req, env.REFRESH_TOKEN))) return jsonError(401, 'Missing or invalid token.');
  return null;
}

function catalogModel(req: Request) {
  const input = query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!input.success) return { error: jsonError(400, 'Invalid modelId.') };
  const { modelId } = input.data;
  if (modelId === undefined) return { model: undefined };
  const model = findCatalogModel(modelId);
  return model ? { model } : { error: jsonError(400, 'Choose a public catalog reference.') };
}

/** With ?modelId: collects that catalog watch now. Without: runs one step of the daily popular-watch plan. */
export async function POST(req: Request) {
  const denied = await authorize(req);
  if (denied) return denied;
  const { model, error } = catalogModel(req);
  if (error) return error;
  if (model) {
    try {
      const result = await watchMarket(model, MARKET_OWNER, true);
      return Response.json({ refreshed: 1, modelId: model.id, count: result.listings.length, partial: result.partial });
    } catch {
      return jsonError(503, 'Collection failed; the previous archive is retained.');
    }
  }
  const { refreshed, remaining } = await runScheduledRefresh(1);
  const [job] = refreshed;
  if (!job) return Response.json({ refreshed: 0, remaining: 0 });
  if ('error' in job) return Response.json({ error: job.error, modelId: job.modelId }, { status: 503 });
  return Response.json({ refreshed: 1, modelId: job.modelId, count: job.count, remaining, partial: job.partial });
}

/** The stored archive of one catalog watch, without collecting. */
export async function GET(req: Request) {
  const denied = await authorize(req);
  if (denied) return denied;
  const { model, error } = catalogModel(req);
  if (error) return error;
  if (!model) return jsonError(400, 'Choose a public catalog reference.');
  const archive = await readMarketArchive(model);
  return archive
    ? Response.json(archive, { headers: { 'Cache-Control': 'no-store' } })
    : jsonError(404, 'Reference has not been collected yet.');
}
