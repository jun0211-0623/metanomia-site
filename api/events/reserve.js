/* Holds a seat for the signed-in user and returns the order to pay for. */
const crypto = require('crypto');
const { getUser, rpc, configured, readBody } = require('../_lib/supa');

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ ok: false, error: 'method_not_allowed' }); }
  if (!configured()) return res.status(500).json({ ok: false, error: 'server_not_configured' });

  const user = await getUser(req);
  if (!user || !user.id) return res.status(401).json({ ok: false, error: 'login_required' });

  const eventId = String(readBody(req).eventId || '');
  if (!eventId) return res.status(400).json({ ok: false, error: 'bad_request' });

  const meta = user.user_metadata || {};
  const orderId = 'ev-' + Date.now() + '-' + crypto.randomBytes(4).toString('hex');
  const result = await rpc('reserve_seat', {
    p_event: eventId, p_user: user.id, p_order: orderId,
    p_email: user.email || null, p_name: meta.full_name || meta.name || null
  });
  return res.status(result.ok ? 200 : 409).json(result);
};
