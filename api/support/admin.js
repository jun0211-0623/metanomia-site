/* Staff-only: list inquiries and record how each was handled. Staff = ADMIN_EMAILS. */
const { getUser, readBody } = require('../_lib/supa');
const { isAdmin, rest } = require('../_lib/staff');

const STATUSES = ['open', 'answered', 'closed'];

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const e = process.env;
  if (!(e.SUPABASE_URL && e.SUPABASE_PUBLISHABLE_KEY && e.SUPABASE_SECRET_KEY)) return res.status(500).json({ ok: false, error: 'server_not_configured' });
  const user = await getUser(req);
  if (!user || !user.id) return res.status(401).json({ ok: false, error: 'login_required' });
  if (!isAdmin(user)) return res.status(403).json({ ok: false, error: 'not_admin' });

  if (req.method === 'GET') {
    const rows = await rest('inquiries?select=id,email,name,category,order_id,message,status,staff_note,created_at,updated_at&order=created_at.desc&limit=500');
    return res.status(200).json({ ok: true, inquiries: rows });
  }
  if (req.method === 'POST') {
    const body = readBody(req);
    const id = String(body.id || '');
    const patch = { updated_at: new Date().toISOString() };
    if (body.status != null) {
      if (!STATUSES.includes(body.status)) return res.status(400).json({ ok: false, error: 'bad_status' });
      patch.status = body.status;
    }
    if (body.note != null) patch.staff_note = String(body.note).slice(0, 2000);
    if (!/^[0-9a-f-]{36}$/.test(id)) return res.status(400).json({ ok: false, error: 'bad_request' });
    const rows = await rest('inquiries?id=eq.' + id, { method: 'PATCH', body: JSON.stringify(patch) });
    if (!rows.length) return res.status(404).json({ ok: false, error: 'not_found' });
    return res.status(200).json({ ok: true, inquiry: rows[0] });
  }
  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ ok: false, error: 'method_not_allowed' });
};
