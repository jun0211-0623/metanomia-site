/* Staff-only: list registrations for an event, refund them, and email notices.
   Staff are the Google accounts listed in ADMIN_EMAILS (comma-separated). */
const { getUser, configured, readBody } = require('../_lib/supa');
const { isAdmin, rest } = require('../_lib/staff');
const crypto = require('crypto');
const { refundOrder } = require('../_lib/refund');
const { sendNotice } = require('../_lib/mail');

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

  return refundOrder(r, amount, reason);
}

// Email every paid registrant of an event (e.g. a change of time or venue).
// test: send only to the staff member who asked, to check the email first.
async function notice(body, user) {
  const eventId = String(body.eventId || '');
  const title = String(body.title || '').trim();
  const text = String(body.body || '').trim();
  if (title.length < 2 || title.length > 100 || text.length < 5 || text.length > 5000) return { ok: false, error: 'bad_notice' };
  const ev = (await rest('events?id=eq.' + encodeURIComponent(eventId) + '&select=title,starts_at,venue'))[0];
  if (!ev) return { ok: false, error: 'no_event' };
  const base = { noticeTitle: title, noticeBody: text, title: ev.title, startsAt: ev.starts_at, venue: ev.venue, pageUrl: 'https://metanomia.org/ko/lecture-draft' };
  if (body.test) {
    const out = await sendNotice({ ...base, to: user.email, name: '', orderId: '시험 발송' }, 'test-' + Date.now());
    return { ok: out.ok, total: 1, sent: out.ok ? 1 : 0, failed: out.ok ? [] : [user.email] };
  }
  // Same event and text gives the same id, so a double click or retry does not email anyone twice.
  const noticeId = crypto.createHash('sha256').update(eventId + '\n' + title + '\n' + text).digest('hex').slice(0, 16);
  const regs = await rest('registrations?event_id=eq.' + encodeURIComponent(eventId) + '&status=eq.paid&select=order_id,buyer_email,buyer_name');
  const failed = [];
  for (const r of regs) {
    const out = await sendNotice({ ...base, to: r.buyer_email, name: r.buyer_name, orderId: r.order_id }, noticeId);
    if (!out.ok) failed.push(r.buyer_email);
  }
  return { ok: true, total: regs.length, sent: regs.length - failed.length, failed };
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
    const body = readBody(req);
    const result = body.action === 'notice' ? await notice(body, user) : await refund(body);
    return res.status(result.ok ? 200 : 400).json(result);
  }
  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ ok: false, error: 'method_not_allowed' });
};
