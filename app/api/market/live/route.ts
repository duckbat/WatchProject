import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import { currentUser } from '../../../../lib/server/auth';
import { getDb } from '../../../../db';
import { records } from '../../../../db/schema';
import { findCatalogModel } from '../../../../lib/catalog';
import { MARKET_OWNER, similarListings, watchMarket } from '../../../../lib/market-archive/watch-market';
import { takeRateSlot } from '../../../../lib/server/rate-limit';
import { jsonError, RequestError } from '../../../../lib/server/request';

const schema = z.object({
  modelId: z.string().min(1).max(160),
  refresh: z.enum(['0', '1']).default('0'),
  similar: z.enum(['0', '1']).default('0'),
});
/** Collections a signed-in user (or a signed-out visitor's IP address) can start per minute; stored prices are not limited. */
const COLLECTIONS_PER_MINUTE = 12;
const ANONYMOUS_COLLECTIONS_PER_MINUTE = 4;
const noStore = { 'Cache-Control': 'no-store' };

export async function GET(req: Request) {
  // Market prices of catalog watches are public; custom watches and forced refreshes need an account.
  const user = await currentUser();
  const input = schema.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!input.success) return jsonError(400, 'Invalid watch.');
  const db = getDb();
  const catalogModel = findCatalogModel(input.data.modelId);
  let model = catalogModel;
  if (!model && user) {
    const custom = await db
      .select()
      .from(records)
      .where(and(eq(records.owner, user.userId), eq(records.kind, 'model'), eq(records.id, input.data.modelId)))
      .get();
    if (custom) model = { ...JSON.parse(custom.payload), id: custom.id };
  }
  if (!model) return user ? jsonError(404, 'Watch model not found.') : jsonError(401, 'Please sign in.');
  // Catalog watches share one public archive; a user's custom watches stay under their own owner id.
  const owner = catalogModel || !user ? MARKET_OWNER : user.userId;
  const limiter = user
    ? { key: user.userId, limit: COLLECTIONS_PER_MINUTE }
    : { key: `ip:${req.headers.get('cf-connecting-ip') || 'unknown'}`, limit: ANONYMOUS_COLLECTIONS_PER_MINUTE };
  if (input.data.similar === '1')
    return Response.json({ listings: await similarListings(model, owner) }, { headers: noStore });
  try {
    const data = await watchMarket(model, owner, Boolean(user) && input.data.refresh === '1', {
      revalidateInBackground: true,
      beforeCollect: async () => {
        if (!(await takeRateSlot(db, limiter.key, 'live', limiter.limit)))
          throw new RequestError(429, 'Too many price checks. Wait a minute and try again.');
      },
    });
    return Response.json(data, { headers: noStore });
  } catch (e) {
    if (e instanceof RequestError) return jsonError(e.status, e.message, { 'Retry-After': '60' });
    return jsonError(503, 'Could not refresh listings. Please retry shortly.');
  }
}
