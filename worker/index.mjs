const initialQueue = { count: 8, status: 'open', updated_at: null, version: 0 };
const allowedStatuses = new Set(['open', 'break', 'closed']);
const members = ['count', 'status', 'updated_at', 'version'];

const updateStatement = `
  INSERT INTO queue (id, count, status, updated_at, version)
  VALUES (1, ?1, ?2, ?3, 1)
  ON CONFLICT (id) DO UPDATE SET
    count = CASE ?4
      WHEN 'delta' THEN max(0, min(999, queue.count + ?5))
      WHEN 'set' THEN ?5
      ELSE queue.count
    END,
    status = CASE WHEN ?4 = 'status' THEN ?2 ELSE queue.status END,
    updated_at = ?3,
    version = queue.version + 1
  RETURNING count, status, updated_at, version
`;

const sessionCookie = '__Host-queuecheck-staff';
const sessionLifetime = 8 * 60 * 60;
const loginWindow = 5 * 60_000;
const loginLimit = 12;
const idPattern = /^[a-z0-9][a-z0-9_-]{2,31}$/;
const encoder = new TextEncoder();

function canManageStaff(request, env) {
  const email = request.headers.get('oai-authenticated-user-email')?.trim().toLowerCase();
  const uid = request.headers.get('oai-authenticated-user-id');
  const addresses = (env.QUEUECHECK_STAFF_EMAILS ?? '').split(',').map(value => value.trim().toLowerCase());
  return Boolean(uid && email && addresses.includes(email));
}

function hex(bytes) {
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}

function randomHex(length) {
  return hex(crypto.getRandomValues(new Uint8Array(length)));
}

async function digest(value) {
  return hex(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
}

async function keyedDigest(env, value) {
  if (!env.QUEUECHECK_AUTH_PEPPER) throw new Error('Missing staff auth secret');
  const key = await crypto.subtle.importKey('raw', encoder.encode(env.QUEUECHECK_AUTH_PEPPER),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', key, encoder.encode(value));
}

async function hashPassword(env, password, salt) {
  const input = await keyedDigest(env, 'password:' + password);
  const key = await crypto.subtle.importKey('raw', input, 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', iterations: 100_000, salt: encoder.encode(salt),
  }, key, 256));
}

function equalHash(left, right) {
  let different = left.length ^ right.length;
  for (let index = 0; index < left.length; index++) different |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return different === 0;
}

function credentials(value) {
  const id = typeof value?.staffId === 'string' ? value.staffId.trim().toLowerCase() : '';
  const password = typeof value?.password === 'string' ? value.password : '';
  return { id, password };
}

async function tokenHash(request) {
  const cookie = (request.headers.get('cookie') ?? '').split(';')
    .map(value => value.trim()).find(value => value.startsWith(sessionCookie + '='));
  const token = cookie?.slice(sessionCookie.length + 1);
  return token && /^[a-f0-9]{64}$/.test(token) ? digest(token) : null;
}

async function staffSession(request, env) {
  const hash = await tokenHash(request);
  if (!hash) return null;
  return env.DB.prepare('SELECT staff_id FROM staff_sessions WHERE token_hash = ?1 AND expires_at > ?2')
    .bind(hash, Date.now()).first();
}

function cookie(token, lifetime) {
  return sessionCookie + '=' + token + '; Max-Age=' + lifetime + '; Path=/; HttpOnly; Secure; SameSite=Lax';
}

async function recordLoginAttempt(request, env) {
  const now = Date.now();
  const windowStart = Math.floor(now / loginWindow) * loginWindow;
  const address = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const clientKey = hex(await keyedDigest(env, 'login-client:' + address));
  await env.DB.prepare('DELETE FROM staff_login_limits WHERE window_start < ?1').bind(windowStart).run();
  const row = await env.DB.prepare(`
    INSERT INTO staff_login_limits (client_key, window_start, attempts) VALUES (?1, ?2, 1)
    ON CONFLICT (client_key) DO UPDATE SET
      attempts = CASE WHEN staff_login_limits.window_start = ?2 THEN staff_login_limits.attempts + 1 ELSE 1 END,
      window_start = ?2
    RETURNING attempts
  `).bind(clientKey, windowStart).first();
  return row.attempts <= loginLimit;
}

async function addStaff(request, env, body) {
  if (!canManageStaff(request, env)) return json({ error: 'Account management requires the site owner.' }, 403);
  const { id, password } = credentials(body);
  if (!idPattern.test(id) || password.length < 12 || password.length > 128) {
    return json({ error: 'Use a valid staff ID and a password of 12–128 characters.' }, 400);
  }
  const salt = randomHex(16);
  const passwordHash = await hashPassword(env, password, salt);
  const row = await env.DB.prepare(`
    INSERT INTO staff_accounts (staff_id, salt, password_hash) VALUES (?1, ?2, ?3)
    ON CONFLICT (staff_id) DO NOTHING RETURNING staff_id
  `).bind(id, salt, passwordHash).first();
  return row ? json({ staffId: row.staff_id }, 201) : json({ error: 'This staff ID already exists.' }, 409);
}

async function signInStaff(request, env, body) {
  if (!await recordLoginAttempt(request, env)) {
    return json({ error: 'Too many attempts. Try again in a few minutes.' }, 429);
  }
  const { id, password } = credentials(body);
  const failure = () => json({ error: 'Check your staff ID and password.' }, 401);
  if (!idPattern.test(id) || password.length < 12 || password.length > 128) return failure();
  const account = await env.DB.prepare('SELECT salt, password_hash FROM staff_accounts WHERE staff_id = ?1').bind(id).first();
  const actual = await hashPassword(env, password, account?.salt ?? '0'.repeat(32));
  if (!equalHash(actual, account?.password_hash ?? '0'.repeat(64)) || !account) return failure();

  const token = randomHex(32);
  const now = Date.now();
  const previous = await tokenHash(request);
  if (previous) await env.DB.prepare('DELETE FROM staff_sessions WHERE token_hash = ?1').bind(previous).run();
  await env.DB.prepare('DELETE FROM staff_sessions WHERE expires_at <= ?1').bind(now).run();
  await env.DB.prepare('INSERT INTO staff_sessions (token_hash, staff_id, expires_at) VALUES (?1, ?2, ?3)')
    .bind(await digest(token), id, now + sessionLifetime * 1000).run();
  return json({ staffId: id }, 200, { 'Set-Cookie': cookie(token, sessionLifetime) });
}

async function signOutStaff(request, env) {
  const hash = await tokenHash(request);
  if (hash) await env.DB.prepare('DELETE FROM staff_sessions WHERE token_hash = ?1').bind(hash).run();
  return json({ staffId: null }, 200, { 'Set-Cookie': cookie('', 0) });
}

function json(value, status = 200, headers = {}) {
  return Response.json(value, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers },
  });
}

function validChange(change) {
  if (!change || typeof change !== 'object') return false;
  const { action, value } = change;
  return (action === 'delta' && (value === -1 || value === 1)) ||
    (action === 'set' && Number.isInteger(value) && value >= 0 && value <= 999) ||
    (action === 'status' && allowedStatuses.has(value));
}

async function api(request, env, url) {
  const path = url.pathname;
  if (request.method === 'GET' && path === '/api/staff/session') {
    const session = await staffSession(request, env);
    return json({ staffId: session?.staff_id ?? null, canManage: canManageStaff(request, env) });
  }
  if (request.method === 'GET' && path === '/api/queue') {
    const row = await env.DB.prepare(`SELECT ${members.join(', ')} FROM queue WHERE id = 1`).first();
    return json(row ?? initialQueue);
  }

  const routes = ['/api/queue', '/api/staff/accounts', '/api/staff/sign-in', '/api/staff/sign-out'];
  if (!routes.includes(path)) return json({ error: 'Endpoint not found.' }, 404);
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed.' }, 405, { Allow: path === '/api/queue' ? 'GET, POST' : 'POST' });
  }
  if (request.headers.get('Origin') !== url.origin) {
    return json({ error: 'Invalid request origin.' }, 403);
  }
  if (request.headers.get('Content-Type')?.split(';')[0]?.trim() !== 'application/json') {
    return json({ error: 'Send an application/json request.' }, 415);
  }
  if (path === '/api/staff/sign-out') return signOutStaff(request, env);
  const change = await request.json().catch(() => null);
  if (path === '/api/staff/accounts') return addStaff(request, env, change);
  if (path === '/api/staff/sign-in') return signInStaff(request, env, change);
  if (!await staffSession(request, env)) return json({ error: 'Sign in to make changes.' }, 401);
  if (!validChange(change)) return json({ error: 'Invalid queue change.' }, 400);

  const { action, value } = change;
  const initialCount = action === 'delta' ? initialQueue.count + value :
    action === 'set' ? value : initialQueue.count;
  const status = action === 'status' ? value : initialQueue.status;
  const row = await env.DB.prepare(updateStatement)
    .bind(initialCount, status, new Date().toISOString(), action, action === 'status' ? null : value)
    .first();
  return json(row);
}

export function createWorker(assets) {
  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      if (url.pathname.startsWith('/api/')) {
        try {
          return await api(request, env, url);
        } catch (error) {
          console.error('QueueCheck request failed', error);
          return json({ error: 'Queue service temporarily unavailable.' }, 503);
        }
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
      }
      let pathname = url.pathname;
      if (['/', '/staff', '/staff/'].includes(pathname)) pathname = '/index.html';
      const asset = Object.hasOwn(assets, pathname) ? assets[pathname] : null;
      if (!asset) return new Response('Page not found', { status: 404 });
      const [contentType, body] = asset;
      return new Response(request.method === 'HEAD' ? null : body, {
        headers: {
          'Content-Type': contentType,
          'Cache-Control': pathname === '/index.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'strict-origin-when-cross-origin',
        },
      });
    },
  };
}
