import { z } from 'zod';
import { getDb } from '../../../db';
import { findCatalogModel } from '../../../lib/catalog';
import { currentUser } from '../../../lib/server/auth';
import { createRecord, deleteRecord, listRecords, MAX_RECORD_BYTES } from '../../../lib/server/records';
import { jsonError, readJsonBody, RequestError } from '../../../lib/server/request';

const noStore = { 'Cache-Control': 'no-store' };
const deleteQuery = z.object({ id: z.string().min(1).max(200) });

const failure = (e: unknown, fallback: string) =>
  e instanceof RequestError ? jsonError(e.status, e.message) : jsonError(500, fallback);

export async function GET() {
  const user = await currentUser();
  if (!user) return jsonError(401, 'Please sign in to access your tracker.');
  return Response.json(await listRecords(getDb(), user.userId), { headers: noStore });
}

export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return jsonError(401, 'Please sign in.');
  try {
    const body = await readJsonBody(req, MAX_RECORD_BYTES);
    const saved = await createRecord(getDb(), user.userId, body, (id) => Boolean(findCatalogModel(id)));
    return Response.json(saved, { status: 201 });
  } catch (e) {
    return failure(e, 'Could not save. Please retry.');
  }
}

export async function DELETE(req: Request) {
  const user = await currentUser();
  if (!user) return jsonError(401, 'Please sign in.');
  const input = deleteQuery.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!input.success) return jsonError(400, 'Missing record');
  try {
    await deleteRecord(getDb(), user.userId, input.data.id);
    return Response.json({ ok: true });
  } catch (e) {
    return failure(e, 'Could not remove. Please retry.');
  }
}
