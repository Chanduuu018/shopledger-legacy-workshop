import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWorker } from '../worker/index.mjs';
import { createTestEnvironment } from './worker-fixture.mjs';

const origin = 'https://queuecheck.example.test';
const worker = createWorker({});
const staffHeaders = {
  'oai-authenticated-user-id': 'staff-id',
  'oai-authenticated-user-email': 'staff@example.test',
};
function update(env, change, headers = staffHeaders, requestOrigin = origin) {
  return worker.fetch(new Request(origin + '/api/queue', {
    method: 'POST',
    headers: { ...headers, Origin: requestOrigin, 'Content-Type': 'application/json' },
    body: JSON.stringify(change),
  }), env);
}

test('queue reads are anonymous; writes require an allowed account and same origin', async () => {
  const env = createTestEnvironment();
  const result = await worker.fetch(new Request(origin + '/api/queue'), env);
  assert.equal((await result.json()).count, 8);
  assert.equal(result.headers.get('cache-control'), 'no-store');
  const delta = { action: 'delta', value: 1 };
  assert.equal((await update(env, delta, {})).status, 401);
  assert.equal((await update(env, delta, { ...staffHeaders, 'oai-authenticated-user-email': 'student@example.test' })).status, 403);
  assert.equal((await update(env, delta, staffHeaders, 'https://other.example.test')).status, 403);
  assert.equal((await update(env, { action: 'set', value: 1.5 })).status, 400);
  assert.equal((await update(env, { action: 'status', value: 'unknown' })).status, 400);
  assert.equal((await worker.fetch(new Request(origin + '/api/queue'), env).then(reply => reply.json())).count, 8);
});

test('staff writes persist, concurrent increments accumulate, and counts are bounded', async () => {
  const env = createTestEnvironment();
  const updateResponses = await Promise.all(Array.from({ length: 5 }, () => update(env, { action: 'delta', value: 1 })));
  assert.ok(updateResponses.every(reply => reply.ok));
  const paused = await update(env, { action: 'status', value: 'break' }).then(reply => reply.json());
  assert.equal(paused.count, 13);
  assert.equal(paused.status, 'break');
  assert.equal(paused.version, 6);
  assert.ok(paused.updated_at);
  await update(env, { action: 'set', value: 0 });
  assert.equal((await update(env, { action: 'delta', value: -1 }).then(reply => reply.json())).count, 0);
  await update(env, { action: 'set', value: 999 });
  assert.equal((await update(env, { action: 'delta', value: 1 }).then(reply => reply.json())).count, 999);
  const result = await worker.fetch(new Request(origin + '/api/queue'), env);
  assert.equal((await result.json()).status, 'break');
});
