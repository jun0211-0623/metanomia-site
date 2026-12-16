/* Staff-only: list registrations for an event and refund them.
   Staff are the Google accounts listed in ADMIN_EMAILS (comma-separated). */
const { getUser, configured, readBody } = require('../_lib/supa');

const TOSS = 'https://api.tosspayments.com/v1/payments';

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

async function list(eventId) {
  const [events, regs] = await Promise.all([
    rest('events?id=eq.' + encodeURIComponent(eventId) + '&select=*'),
    rest('registrations?event_id=eq.' + encodeURIComponent(eventId) +
      '&status=in.(paid,cancelled)&select=order_id,status,amount,refunded_amount,buyer_name,buyer_email,method,paid_at,cancelled_at,cancel_reason&order=paid_at.asc')
  ]);
  return { ok: true, event: events[0] || null, registrations: regs };
}

async function refund(body) {
  const orderId = String(body.orderId || '');
  const reason = String(body.reason || '').trim() || '고객 요청';
  const rows = await rest('registrations?order_id=eq.' + encodeURIComponent(orderId) + '&select=*');
  const r = rows[0];
  if (!r) return { ok: false, error: 'no_order' };
  if (r.status !== 'paid') return { ok: false, error: 'not_paid' };
  const left = r.amount - r.refunded_amount;
  const amount = body.amount == null || body.amount === '' ? left : Math.floor(Number(body.amount));
  if (!(amount > 0) || amount > left) return { ok: false, error: 'bad_amount', left };

  const tossRes = await fetch(TOSS + '/' + encodeURIComponent(r.payment_key) + '/cancel', {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(process.env.TOSS_SECRET_KEY + ':').toString('base64'),
      'Content-Type': 'application/json',
      'Idempotency-Key': 'refund-' + orderId + '-' + r.refunded_amount + '-' + amount
    },
    body: JSON.stringify(amount === left && r.refunded_amount === 0 ? { cancelReason: reason } : { cancelReason: reason, cancelAmount: amount })
  });
  const payment = await tossRes.json();
  if (!tossRes.ok) return { ok: false, error: payment.code || 'cancel_failed', message: payment.message };

  // Refunding gives the seat back; any refund means the person no longer attends.
  const refunded = r.refunded_amount + amount;
  await rest('registrations?order_id=eq.' + encodeURIComponent(orderId), {
    method: 'PATCH',
    body: JSON.stringify({ status: 'cancelled', refunded_amount: refunded, cancel_reason: reason, cancelled_at: new Date().toISOString() })
  });
  return { ok: true, orderId, refunded };
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!configured()) return res.status(500).json({ ok: false, error: 'server_not_configured' });
  const user = await getUser(req);
  if (!user || !user.id) return res.status(401).json({ ok: false, error: 'login_required' });
  if (!isAdmin(user)) return res.status(403).json({ ok: false, error: 'not_admin' });

  if (req.method === 'GET') {
    const eventId = new URL(req.url, 'http://x').searchParams.get('eventId') || '';
    if (!eventId) return res.status(400).json({ ok: false, error: 'bad_request' });
    return res.status(200).json(await list(eventId));
  }
  if (req.method === 'POST') {
    const result = await refund(readBody(req));
    return res.status(result.ok ? 200 : 400).json(result);
  }
  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ ok: false, error: 'method_not_allowed' });
};
