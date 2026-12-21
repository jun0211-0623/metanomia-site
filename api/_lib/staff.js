/* Shared by the staff APIs: who counts as staff, and server-side table access. */
function isAdmin(user) {
  const list = String(process.env.ADMIN_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return !!(user && user.email && list.includes(user.email.toLowerCase()));
}

async function rest(path, init = {}) {
  const res = await fetch(process.env.SUPABASE_URL + '/rest/v1/' + path, {
    ...init,
    headers: { apikey: process.env.SUPABASE_SECRET_KEY, 'Content-Type': 'application/json', Prefer: 'return=representation', ...(init.headers || {}) }
  });
  if (!res.ok) throw new Error('rest ' + path + ' ' + res.status + ' ' + (await res.text()));
  return res.json();
}

module.exports = { isAdmin, rest };
