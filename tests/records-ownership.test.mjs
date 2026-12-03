import assert from 'node:assert/strict';
import { testD1 } from './helpers/d1.mjs';
import { lib } from './helpers/lib.mjs';

const { createRecord, deleteRecord, listRecords } = await lib('server/records');
const { RequestError } = await lib('server/request');
const { db, sqlite } = testD1();
const catalog = (id) => id === 'rolex-124060';
const alice = 'github:1',
  bob = 'google:2';
const today = new Date().toISOString().slice(0, 10);
const observation = (owner, extra = {}) =>
  createRecord(
    db,
    owner,
    {
      kind: 'observation',
      data: {
        modelId: 'rolex-124060',
        sourceId: 'tori',
        country: 'FI',
        currency: 'EUR',
        price: 9000,
        status: 'asking',
        observedAt: today,
        condition: 'used',
        sellerType: 'private',
        contents: 'unknown',
        url: 'https://www.tori.fi/item/1',
        ...extra,
      },
    },
    catalog,
  );
const rejects = (promise, status) => assert.rejects(promise, (e) => e instanceof RequestError && e.status === status);

// Each user lists only their own records.
const aliceObs = await observation(alice);
const aliceModel = await createRecord(
  db,
  alice,
  { kind: 'model', data: { brand: 'Sinn', name: '556', reference: '556.010', color: '#344d47', size: '38 mm' } },
  catalog,
);
await createRecord(db, bob, { kind: 'favorite', data: { modelId: 'rolex-124060' } }, catalog);
assert.deepEqual((await listRecords(db, alice)).map((r) => r.id).sort(), [aliceObs.id, aliceModel.id].sort());
assert.deepEqual(
  (await listRecords(db, bob)).map((r) => r.kind),
  ['favorite'],
);

// Bob cannot delete Alice's record; it behaves like a missing one and stays in place.
await rejects(deleteRecord(db, bob, aliceObs.id), 400);
assert.equal((await listRecords(db, alice)).length, 2);
await deleteRecord(db, alice, aliceObs.id);
assert.equal((await listRecords(db, alice)).length, 1);

// Bob cannot reference Alice's custom watch model; Alice can.
const onCustom = { kind: 'favorite', data: { modelId: aliceModel.id } };
await rejects(createRecord(db, bob, onCustom, catalog), 400);
await createRecord(db, alice, onCustom, catalog);

// Duplicate checks are per user: the same listing on the same day is a conflict only for the same owner.
await observation(bob);
await rejects(observation(bob), 409);
await observation(alice);

// Internal rows under a user's owner id (market archives, locks, counters) are never listed.
sqlite
  .prepare("INSERT INTO records (id, owner, kind, payload) VALUES (?, ?, ?, '{}'), (?, ?, ?, '1')")
  .run('market:github:1:x', alice, 'market-history', 'rate:live:github:1:1', alice, 'rate-limit');
assert(
  (await listRecords(db, alice)).every((r) =>
    ['source', 'model', 'retail', 'favorite', 'owned', 'observation'].includes(r.kind),
  ),
);
await rejects(deleteRecord(db, alice, 'market:github:1:x'), 400);

// Validation: unknown kinds, invalid dates and non-HTTP links are refused.
await rejects(createRecord(db, alice, { kind: 'market-history', data: {} }, catalog), 400);
await rejects(observation(alice, { observedAt: '2999-01-01' }), 400);
await rejects(observation(alice, { url: 'javascript:alert(1)' }), 400);

console.log('Record ownership checks passed: listing, deleting and referencing are scoped to the owner.');
