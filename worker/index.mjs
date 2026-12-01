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

function identity(request, env) {
  const uid = request.headers.get('oai-authenticated-user-id');
  const email = request.headers.get('oai-authenticated-user-email');
  const addresses = (env.QUEUECHECK_STAFF_EMAILS ?? '').split(',').map(value => value.trim().toLowerCase());
  const signedIn = Boolean(uid && email);
  return { signedIn, staff: signedIn && addresses.includes(email.trim().toLowerCase()) };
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
  if (url.pathname === '/api/staff/session' && request.method === 'GET') {
    return json(identity(request, env));
  }
  if (url.pathname !== '/api/queue') return json({ error: 'Endpoint not found.' }, 404);

  if (request.method === 'GET') {
    const row = await env.DB.prepare(`SELECT ${members.join(', ')} FROM queue WHERE id = 1`).first();
    return json(row ?? initialQueue);
  }
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed.' }, 405, { Allow: 'GET, POST' });
  }
  const account = identity(request, env);
  if (!account.signedIn) return json({ error: 'Sign in to make changes.' }, 401);
  if (!account.staff) return json({ error: 'Staff access required.' }, 403);
  if (request.headers.get('Origin') !== url.origin) {
    return json({ error: 'Invalid request origin.' }, 403);
  }
  if (request.headers.get('Content-Type')?.split(';')[0]?.trim() !== 'application/json') {
    return json({ error: 'Send an application/json request.' }, 415);
  }

  const change = await request.json().catch(() => null);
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
