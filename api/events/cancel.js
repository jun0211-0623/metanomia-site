/* A buyer cancels their own paid registration from the lecture page.
   The refund follows the published policy (api/_lib/refund.js); the amount is
   always worked out here, never taken from the browser.
   POST { orderId }                 -> what the refund would be, nothing changes
   POST { orderId, confirm: true }  -> cancel and refund */
const { getUser, configured, readBody } = require('../_lib/supa');
const { rest } = require('../_lib/staff');
const { policyRefund, refundOrder } = require('../_lib/refund');

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ ok: false, error: 'method_not_allowed' }); }
  if (!configured()) return res.status(500).json({ ok: false, error: 'server_not_configured' });
  const user = await getUser(req);
  if (!user || !user.id) return res.status(401).json({ ok: false, error: 'login_required' });

  const body = readBody(req);
  const orderId = String(body.orderId || '');
  const r = (await rest('registrations?order_id=eq.' + encodeURIComponent(orderId) +
    '&user_id=eq.' + encodeURIComponent(user.id) + '&select=*'))[0];
  if (!r) return res.status(404).json({ ok: false, error: 'no_order' });
  if (r.status !== 'paid') return res.status(409).json({ ok: false, error: 'not_paid' });

  const ev = (await rest('events?id=eq.' + encodeURIComponent(r.event_id) + '&select=starts_at'))[0] || {};
  const policy = policyRefund(r.amount - r.refunded_amount, ev.starts_at);
  if (!policy.ok) return res.status(409).json(policy);
  if (!body.confirm) return res.status(200).json({ ok: true, preview: true, refund: policy.amount, rate: policy.rate });

  const out = await refundOrder(r, policy.amount, '신청자 취소(' + policy.rate + '% 환불)');
  return res.status(out.ok ? 200 : 400).json(out.ok ? { ok: true, refund: policy.amount, rate: policy.rate } : out);
};
