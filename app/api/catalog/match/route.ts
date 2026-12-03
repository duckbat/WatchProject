import { z } from 'zod';
import { matchReferences } from '../../../../lib/catalog';
import { jsonError, readJsonBody, RequestError } from '../../../../lib/server/request';

const body = z.object({ texts: z.array(z.string().max(4000)).max(300) });

/** POST {texts: string[]} → for each text, catalog entries whose reference appears in it. */
export async function POST(req: Request) {
  let raw: unknown = null;
  try {
    raw = await readJsonBody(req, 1_300_000);
  } catch (e) {
    if (e instanceof RequestError && e.status === 413) return jsonError(413, 'Too much text at once.');
  }
  const input = body.safeParse(raw);
  if (!input.success) return jsonError(400, 'Send {texts: string[]} (up to 300).');
  return Response.json({ matches: input.data.texts.map((t) => matchReferences(t)) });
}
