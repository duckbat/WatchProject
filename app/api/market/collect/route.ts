import { z } from 'zod';
import { env } from 'cloudflare:workers';
import { and, eq } from 'drizzle-orm';
import { getDb } from '../../../../db';
import { records } from '../../../../db/schema';
import { findCatalogModel } from '../../../../lib/catalog';
import { collectPrices, CollectorError } from '../../../../lib/collectors';
import { currentUser } from '../../../../lib/server/auth';
import { takeRateSlot } from '../../../../lib/server/rate-limit';
import { jsonError, readJsonBody, RequestError } from '../../../../lib/server/request';

const schema = z.object({
  modelId: z.string().min(1).max(160),
  provider: z.enum(['tori', 'ebay', 'chrono24', 'reddit', 'facebook']),
  marketplace: z.enum(['EBAY_DE', 'EBAY_US', 'EBAY_GB', 'EBAY_FR', 'EBAY_IT', 'EBAY_ES']).default('EBAY_DE'),
});
const noStore = { 'Cache-Control': 'no-store' };

/** Which on-demand collectors exist. Whether server credentials are configured is not disclosed. */
export async function GET() {
  return Response.json(
    {
      providers: [
        {
          id: 'tori',
          type: 'public structured data',
          coverage: 'First search page; exact brand/reference matches only',
        },
        { id: 'ebay', type: 'Browse API', coverage: 'Up to 200 active listings on one eBay site' },
        { id: 'chrono24', status: 'blocked' },
        { id: 'reddit', status: 'not_configured' },
        { id: 'facebook', status: 'not_configured' },
      ],
    },
    { headers: noStore },
  );
}

/** Collects price candidates from one provider for review; nothing is saved until the user saves a candidate. */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return jsonError(401, 'Please sign in.');
  try {
    const input = schema.safeParse(await readJsonBody(req, 4_000));
    if (!input.success) return jsonError(400, 'Choose a valid provider, watch model and eBay marketplace.');
    const db = getDb();
    let model = findCatalogModel(input.data.modelId);
    if (!model) {
      const custom = await db
        .select()
        .from(records)
        .where(and(eq(records.owner, user.userId), eq(records.kind, 'model'), eq(records.id, input.data.modelId)))
        .get();
      if (custom) model = { ...JSON.parse(custom.payload), id: custom.id };
    }
    if (!model) return jsonError(404, 'Watch model not found.');
    if (!(await takeRateSlot(db, user.userId, 'collect', 1)))
      return Response.json(
        { error: 'Wait one minute between collection requests.', code: 'rate_limited' },
        { status: 429, headers: { 'Retry-After': '60' } },
      );
    const candidates = await collectPrices(input.data.provider, model, env, input.data.marketplace);
    return Response.json(
      {
        candidates,
        coverage: 'One search page. Exact brand and reference matches only. Active asking prices; no sold history.',
        collectedAt: new Date().toISOString(),
      },
      { headers: noStore },
    );
  } catch (e) {
    if (e instanceof RequestError) return jsonError(e.status, e.message);
    if (e instanceof CollectorError)
      return Response.json(
        { error: e.message, code: e.code },
        { status: e.code === 'credentials_required' || e.code === 'unsupported_source' ? 422 : 502 },
      );
    console.error(JSON.stringify({ event: 'collect-failed', message: e instanceof Error ? e.message : String(e) }));
    return Response.json(
      { error: 'Collection failed or timed out. No observations were imported.', code: 'collection_failed' },
      { status: 502 },
    );
  }
}
