import assert from 'node:assert/strict';
import { testD1 } from './helpers/d1.mjs';
import { lib } from './helpers/lib.mjs';

const { readJsonBody, hasBearerToken, RequestError } = await lib('server/request');
const { takeRateSlot } = await lib('server/rate-limit');

// Body size is counted from the bytes received, whatever Content-Length claims.
const streamed = (text, headers = {}) =>
  new Request('https://x.test/', { method: 'POST', body: text, headers, duplex: 'half' });
assert.deepEqual(await readJsonBody(streamed('{"a":1}'), 100), { a: 1 });
const lying = new Request('https://x.test/', {
  method: 'POST',
  duplex: 'half',
  body: new ReadableStream({
    start(c) {
      c.enqueue(new TextEncoder().encode(`{"a":"${'x'.repeat(500)}"}`));
      c.close();
    },
  }),
});
await assert.rejects(readJsonBody(lying, 100), (e) => e instanceof RequestError && e.status === 413);
await assert.rejects(readJsonBody(streamed('{"a":', {}), 100), (e) => e instanceof RequestError && e.status === 400);
await assert.rejects(
  readJsonBody(streamed('{}', { 'content-length': '999999' }), 100),
  (e) => e instanceof RequestError && e.status === 413,
);

// The refresh token must match exactly; no configured token means no access.
const withAuth = (v) => new Request('https://x.test/', { headers: v ? { authorization: v } : {} });
assert.equal(await hasBearerToken(withAuth('Bearer s3cret'), 's3cret'), true);
assert.equal(await hasBearerToken(withAuth('Bearer s3cre'), 's3cret'), false);
assert.equal(await hasBearerToken(withAuth(null), 's3cret'), false);
assert.equal(await hasBearerToken(withAuth('Bearer '), ''), false);
assert.equal(await hasBearerToken(withAuth('Bearer undefined'), undefined), false);

// Rate limit: 12 collections per user per minute, counted separately for each user.
const { db } = testD1();
const taken = [];
for (let i = 0; i < 13; i++) taken.push(await takeRateSlot(db, 'github:1', 'live', 12));
assert.deepEqual(
  taken.map((ok, i) => [i + 1, ok]).filter(([, ok]) => !ok),
  [[13, false]],
);
assert.equal(await takeRateSlot(db, 'google:2', 'live', 12), true);
assert.equal(await takeRateSlot(db, 'github:1', 'collect', 1), true);
assert.equal(await takeRateSlot(db, 'github:1', 'collect', 1), false);

console.log('Server checks passed: body size, refresh token, per-user rate limits.');
