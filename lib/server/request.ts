export class RequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const jsonError = (status: number, error: string, headers?: HeadersInit) =>
  Response.json({ error }, { status, headers });

/**
 * Reads a JSON body, counting the bytes actually received instead of trusting Content-Length.
 * Throws RequestError 413 above `maxBytes` and 400 for invalid JSON.
 */
export async function readJsonBody(req: Request, maxBytes: number): Promise<unknown> {
  const declared = Number(req.headers.get('content-length'));
  if (declared > maxBytes) throw new RequestError(413, 'Request too large.');
  if (!req.body) throw new RequestError(400, 'Missing request body.');
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new RequestError(413, 'Request too large.');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) {
    bytes.set(c, offset);
    offset += c.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new RequestError(400, 'Invalid JSON body.');
  }
}

/** Constant-time check of an `Authorization: Bearer <token>` header. No configured token means no access. */
export async function hasBearerToken(req: Request, token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const given = req.headers.get('authorization') || '';
  const hash = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [a, b] = await Promise.all([hash(given), hash(`Bearer ${token}`)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
