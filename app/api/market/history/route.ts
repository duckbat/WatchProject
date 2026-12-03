import { z } from 'zod';
import { getDb } from '../../../../db';
import { findCatalogModel } from '../../../../lib/catalog';
import { dailyPrices } from '../../../../lib/market-archive/tables';
import { jsonError } from '../../../../lib/server/request';

const query = z.object({
  modelId: z.string().min(1).max(160),
  since: z.iso.date().optional(),
});

/** A catalog watch's recorded market price per day (EUR), oldest first. Public, like catalog card prices. */
export async function GET(req: Request) {
  const input = query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!input.success) return jsonError(400, 'Invalid modelId or since (YYYY-MM-DD).');
  if (!findCatalogModel(input.data.modelId)) return jsonError(404, 'Watch model not found.');
  const days = await dailyPrices(getDb(), input.data.modelId, input.data.since);
  return Response.json(
    {
      modelId: input.data.modelId,
      currency: 'EUR',
      days: days.map(({ modelId: _m, ...d }) => d),
    },
    { headers: { 'Cache-Control': 'public, max-age=300' } },
  );
}
