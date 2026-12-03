import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { jsonError, readJsonBody, RequestError } from '../../../../lib/server/request';

const notification = z.object({ metadata: z.object({ topic: z.literal('MARKETPLACE_ACCOUNT_DELETION') }) });

// eBay keeps a new production keyset disabled until the app answers Marketplace Account Deletion notifications.
// DuckWatch stores listing titles, prices and links, never eBay usernames or user IDs, so there is nothing to
// delete: the endpoint only proves ownership (GET challenge) and acknowledges notifications (POST).
// Register EBAY_DELETION_ENDPOINT (this route's public HTTPS URL, exactly) and EBAY_VERIFICATION_TOKEN on
// developer.ebay.com → Alerts & Notifications.
export async function GET(req: Request) {
  const challengeCode = new URL(req.url).searchParams.get('challenge_code');
  const token = env.EBAY_VERIFICATION_TOKEN,
    endpoint = env.EBAY_DELETION_ENDPOINT;
  if (!token || !endpoint)
    return Response.json(
      { error: 'EBAY_VERIFICATION_TOKEN and EBAY_DELETION_ENDPOINT are not configured.' },
      { status: 503 },
    );
  if (!challengeCode || challengeCode.length > 256)
    return Response.json({ error: 'Missing challenge_code.' }, { status: 400 });
  // eBay hashes challengeCode + verificationToken + endpoint, in that order, with SHA-256 (hex).
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(challengeCode + token + endpoint));
  const challengeResponse = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return Response.json({ challengeResponse }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: Request) {
  // eBay's notification is under 1 KB.
  let body: unknown = null;
  try {
    body = await readJsonBody(req, 16_384);
  } catch (e) {
    if (e instanceof RequestError && e.status === 413) return jsonError(413, 'Notification too large.');
  }
  if (!notification.safeParse(body).success)
    return Response.json({ error: 'Not an account deletion notification.' }, { status: 400 });
  return new Response(null, { status: 204 });
}
