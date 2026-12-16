/* Small helpers for the event API: who is signed in, and server-only RPC calls. */
async function getUser(req) {
  const auth = String(req.headers.authorization || '');
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token) return null;
  const res = await fetch(process.env.SUPABASE_URL + '/auth/v1/user', {
    headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY, Authorization: 'Bearer ' + token }
  });
  return res.ok ? res.json() : null;
}

async function rpc(name, args) {
  const res = await fetch(process.env.SUPABASE_URL + '/rest/v1/rpc/' + name, {
    method: 'POST',
    headers: { apikey: process.env.SUPABASE_SECRET_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(args)
  });
  if (!res.ok) throw new Error('rpc ' + name + ' ' + res.status + ' ' + (await res.text()));
  return res.json();
}

function configured() {
  const e = process.env;
  return !!(e.SUPABASE_URL && e.SUPABASE_PUBLISHABLE_KEY && e.SUPABASE_SECRET_KEY && e.TOSS_SECRET_KEY);
}

function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  try { return JSON.parse(req.body || '{}'); } catch (error) { return {}; }
}

module.exports = { getUser, rpc, configured, readBody };
