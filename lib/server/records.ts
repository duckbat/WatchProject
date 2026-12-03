import { and, eq, inArray } from 'drizzle-orm';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import { z } from 'zod';
import { records } from '../../db/schema';
import { countries, currencies, defaultSources } from '../market';
import { RequestError } from './request';

type Db = DrizzleD1Database<Record<string, unknown>>;

/** Kinds a user owns and sees in GET /api/records; market archives, locks and counters are internal. */
export const PERSONAL_KINDS = ['source', 'model', 'retail', 'favorite', 'owned', 'observation'] as const;
const REMOVABLE_KINDS = ['owned', 'observation', 'retail', 'favorite'];
export const MAX_RECORD_BYTES = 16_000;

const short = z.string().trim().min(1).max(160);
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const d = new Date(v + 'T00:00:00Z');
    return Number.isFinite(+d) && d.toISOString().slice(0, 10) === v && v <= new Date().toISOString().slice(0, 10);
  }, 'Use a valid date, today or earlier');
const currency = z.enum(currencies);
const url = z
  .string()
  .max(2000)
  .refine((v) => {
    if (!v) return true;
    try {
      return /^https?:$/.test(new URL(v).protocol);
    } catch {
      return false;
    }
  }, 'Use an HTTP or HTTPS link');
const price = z.number().finite().positive().max(1e9);

export const recordInput = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('source'),
    data: z.object({
      name: short,
      url,
      country: z.string().refine((v) => !v || v in countries),
      mode: z.literal('Manual observations'),
    }),
  }),
  z.object({
    kind: z.literal('model'),
    data: z.object({
      brand: short,
      name: short,
      reference: short,
      color: z.literal('#344d47'),
      size: z.string().max(40),
      imageUrl: url.optional(),
    }),
  }),
  z.object({
    kind: z.literal('retail'),
    data: z.object({
      modelId: short,
      price,
      currency,
      asOf: date,
      url: url.optional(),
      source: z.string().max(160).optional(),
    }),
  }),
  z.object({ kind: z.literal('favorite'), data: z.object({ modelId: short }) }),
  z.object({
    kind: z.literal('owned'),
    data: z.object({ modelId: short, cost: z.number().finite().min(0).max(1e9), currency, purchaseDate: date }),
  }),
  z.object({
    kind: z.literal('observation'),
    data: z.object({
      modelId: short,
      sourceId: short,
      country: z.string().refine((v) => v in countries),
      currency,
      price,
      status: z.enum(['asking', 'confirmed-sale', 'sold-asking']),
      observedAt: date,
      condition: z.enum(['used', 'new', 'unknown']),
      sellerType: z.enum(['private', 'dealer', 'unknown']),
      contents: z.enum(['full-set', 'watch-only', 'unknown']),
      url,
      title: z.string().max(500).optional(),
      collectedAt: z.iso.datetime().optional(),
    }),
  }),
]);
export type RecordInput = z.infer<typeof recordInput>;
export type StoredRecord = { id: string; kind: string; data: Record<string, unknown> };

const personalRows = (db: Db, owner: string) =>
  db
    .select()
    .from(records)
    .where(and(eq(records.owner, owner), inArray(records.kind, [...PERSONAL_KINDS])));

export async function listRecords(db: Db, owner: string): Promise<StoredRecord[]> {
  return (await personalRows(db, owner)).map((r) => ({ id: r.id, kind: r.kind, data: JSON.parse(r.payload) }));
}

/** Validates and saves one record for `owner`; referenced models and sources must be the catalog's or the owner's. */
export async function createRecord(
  db: Db,
  owner: string,
  body: unknown,
  isCatalogModel: (id: string) => boolean,
): Promise<StoredRecord> {
  const parsed = recordInput.safeParse(body);
  if (!parsed.success) throw new RequestError(400, parsed.error.issues[0].message);
  const { kind, data } = parsed.data;
  const mine = (await listRecords(db, owner)).filter((r) => ['model', 'source', kind].includes(r.kind));
  const has = (k: string, test: (r: StoredRecord) => boolean) => mine.some((r) => r.kind === k && test(r));
  if ('modelId' in data && !isCatalogModel(data.modelId) && !has('model', (r) => r.id === data.modelId))
    throw new RequestError(400, 'Choose a watch model first.');
  if (
    'sourceId' in data &&
    !defaultSources.some((s) => s.id === data.sourceId) &&
    !has('source', (r) => r.id === data.sourceId)
  )
    throw new RequestError(400, 'Choose a source first.');
  if (kind === 'favorite' && has('favorite', (r) => r.data.modelId === data.modelId))
    throw new RequestError(409, 'Already in your favourites.');
  if (
    kind === 'observation' &&
    data.url &&
    has('observation', (r) => r.data.url === data.url && r.data.observedAt === data.observedAt)
  )
    throw new RequestError(409, 'This listing is already recorded for this date.');
  const id = crypto.randomUUID();
  await db.insert(records).values({ id, owner, kind, payload: JSON.stringify(data) });
  return { id, kind, data };
}

/** Deletes one of the owner's removable records; another owner's id behaves like a missing one. */
export async function deleteRecord(db: Db, owner: string, id: string) {
  const mine = and(eq(records.id, id), eq(records.owner, owner));
  const row = await db.select({ kind: records.kind }).from(records).where(mine).get();
  if (!row || !REMOVABLE_KINDS.includes(row.kind)) throw new RequestError(400, 'Record cannot be removed here.');
  await db.delete(records).where(mine);
}
