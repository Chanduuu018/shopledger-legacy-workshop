import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWorker } from '../worker/index.mjs';
import { createTestEnvironment } from './worker-fixture.mjs';

const origin = 'https://queuecheck.example.test';
const worker = createWorker({});
const ownerHeaders = {
  'oai-authenticated-user-id': 'owner-id',
  'oai-authenticated-user-email': 'owner@example.test',
};
const account = { staffId: 'admin01', password: 'fixture password only' };
function post(env, path, body, headers = {}, requestOrigin = origin) {
  return worker.fetch(new Request(origin + path, {
    method: 'POST',
    headers: { ...headers, Origin: requestOrigin, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }), env);
}
const update = (env, change, headers, requestOrigin) => post(env, '/api/queue', change, headers, requestOrigin);

async function staffHeaders(env, owner = ownerHeaders) {
  assert.equal((await post(env, '/api/staff/accounts', account, owner)).status, 201);
  const login = await post(env, '/api/staff/sign-in', account);
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie');
  assert.match(cookie, /; HttpOnly; Secure; SameSite=Lax/);
  return { Cookie: cookie.split(';', 1)[0] };
}

test('a staff ID and password establish a private session and sign-out revokes it', async () => {
  const env = createTestEnvironment();
  assert.equal((await post(env, '/api/staff/accounts', account)).status, 403);
  const headers = await staffHeaders(env);
  assert.equal((await post(env, '/api/staff/accounts', account, ownerHeaders)).status, 409);
  assert.equal((await post(env, '/api/staff/sign-in', { ...account, password: 'wrong fixture password' })).status, 401);
  const session = await worker.fetch(new Request(origin + '/api/staff/session', { headers }), env);
  assert.deepEqual(await session.json(), { staffId: account.staffId, canManage: false });
  assert.equal((await post(env, '/api/staff/sign-out', {}, headers)).status, 200);
  assert.equal((await update(env, { action: 'delta', value: 1 }, headers)).status, 401);
});

test('queue reads are anonymous and writes require a staff session and same origin', async () => {
  const env = createTestEnvironment();
  const result = await worker.fetch(new Request(origin + '/api/queue'), env);
  assert.equal((await result.json()).count, 8);
  assert.equal(result.headers.get('cache-control'), 'no-store');
  const delta = { action: 'delta', value: 1 };
  assert.equal((await update(env, delta)).status, 401);
  assert.equal((await update(env, delta, ownerHeaders)).status, 401);
  const headers = await staffHeaders(env);
  assert.equal((await update(env, delta, headers, 'https://other.example.test')).status, 403);
  assert.equal((await update(env, { action: 'set', value: 1.5 }, headers)).status, 400);
  assert.equal((await update(env, { action: 'status', value: 'unknown' }, headers)).status, 400);
});

test('staff writes persist, concurrent increments accumulate, and counts are bounded', async () => {
  const env = createTestEnvironment();
  const headers = await staffHeaders(env);
  const responses = await Promise.all(Array.from({ length: 5 }, () => update(env, { action: 'delta', value: 1 }, headers)));
  assert.ok(responses.every(reply => reply.ok));
  const paused = await update(env, { action: 'status', value: 'break' }, headers).then(reply => reply.json());
  assert.equal(paused.count, 13);
  assert.equal(paused.status, 'break');
  assert.equal(paused.version, 6);
  assert.ok(paused.updated_at);
  await update(env, { action: 'set', value: 0 }, headers);
  assert.equal((await update(env, { action: 'delta', value: -1 }, headers).then(reply => reply.json())).count, 0);
  await update(env, { action: 'set', value: 999 }, headers);
  assert.equal((await update(env, { action: 'delta', value: 1 }, headers).then(reply => reply.json())).count, 999);
});

test('too many sign-in attempts are throttled', async () => {
  const env = createTestEnvironment();
  for (let attempt = 0; attempt < 12; attempt++) {
    assert.equal((await post(env, '/api/staff/sign-in', {})).status, 401);
  }
  assert.equal((await post(env, '/api/staff/sign-in', {})).status, 429);
});
