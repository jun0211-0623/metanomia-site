/* Signed-in visitors send an inquiry: stored, acknowledged by email, and forwarded to staff.
   Sign-in is required so that the reply address is verified and the form cannot mail strangers. */
const { getUser, readBody } = require('../_lib/supa');
const { rest } = require('../_lib/staff');
const { receipt, notice, LABELS } = require('../_lib/support-mail');

const DAILY_LIMIT = 5;

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ ok: false, error: 'method_not_allowed' }); }
  const e = process.env;
  if (!(e.SUPABASE_URL && e.SUPABASE_PUBLISHABLE_KEY && e.SUPABASE_SECRET_KEY)) return res.status(500).json({ ok: false, error: 'server_not_configured' });

  const user = await getUser(req);
  if (!user || !user.id || !user.email) return res.status(401).json({ ok: false, error: 'login_required' });

  const body = readBody(req);
  const category = String(body.category || '');
  const message = String(body.message || '').trim();
  const orderId = String(body.orderId || '').trim().slice(0, 80);
  const lang = body.lang === 'en' ? 'en' : 'ko';
  if (!LABELS.ko[category]) return res.status(400).json({ ok: false, error: 'bad_category' });
  if (message.length < 5 || message.length > 3000) return res.status(400).json({ ok: false, error: 'bad_message' });

  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const recent = await rest('inquiries?user_id=eq.' + user.id + '&created_at=gte.' + encodeURIComponent(since) + '&select=id');
  if (recent.length >= DAILY_LIMIT) return res.status(429).json({ ok: false, error: 'too_many' });

  const meta = user.user_metadata || {};
  const [q] = await rest('inquiries', {
    method: 'POST',
    body: JSON.stringify({ user_id: user.id, email: user.email, name: meta.full_name || meta.name || null, category, order_id: orderId || null, message })
  });

  await Promise.all([receipt(q, lang), notice(q, 'https://metanomia.org/ko/support-admin')]);
  return res.status(200).json({ ok: true, ref: q.id.slice(0, 8).toUpperCase() });
};
