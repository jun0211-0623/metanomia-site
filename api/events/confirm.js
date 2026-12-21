/* Charges the held seat through Toss and marks the registration paid.
   If the charge succeeds but recording fails, the charge is cancelled. */
const { getUser, rpc, configured, readBody } = require('../_lib/supa');
const { sendConfirmation } = require('../_lib/mail');
const { alertStaff } = require('../_lib/alert');
const { rest } = require('../_lib/staff');

const TOSS = 'https://api.tosspayments.com/v1/payments';
const tossAuth = () => 'Basic ' + Buffer.from(process.env.TOSS_SECRET_KEY + ':').toString('base64');

async function mailInfo(orderId, req) {
  try {
    const res = await fetch(process.env.SUPABASE_URL + '/rest/v1/registrations?order_id=eq.' + encodeURIComponent(orderId) +
      '&select=buyer_email,buyer_name,amount,receipt_url,events(title,starts_at,venue)', { headers: { apikey: process.env.SUPABASE_SECRET_KEY } });
    const r = (await res.json())[0];
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    const proto = req.headers['x-forwarded-proto'] || (String(host).startsWith('localhost') ? 'http' : 'https');
    return {
      to: r.buyer_email, name: r.buyer_name, amount: r.amount, orderId,
      title: r.events.title, startsAt: r.events.starts_at, venue: r.events.venue, receiptUrl: r.receipt_url,
      pageUrl: proto + '://' + host + '/ko/lecture-draft'
    };
  } catch (error) {
    console.error('[events/confirm] mail info failed', error);
    return {};
  }
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ ok: false, error: 'method_not_allowed' }); }
  if (!configured()) return res.status(500).json({ ok: false, error: 'server_not_configured' });

  const user = await getUser(req);
  if (!user || !user.id) return res.status(401).json({ ok: false, error: 'login_required' });

  const body = readBody(req);
  const paymentKey = String(body.paymentKey || '');
  const orderId = String(body.orderId || '');
  const amount = Number(body.amount);
  if (!paymentKey || !orderId) return res.status(400).json({ ok: false, error: 'bad_request' });

  const claim = await rpc('claim_seat', { p_order: orderId, p_user: user.id });
  if (!claim.ok) return res.status(409).json(claim);
  if (amount !== claim.amount) return res.status(400).json({ ok: false, error: 'amount_mismatch' });

  const tossRes = await fetch(TOSS + '/confirm', {
    method: 'POST',
    headers: { Authorization: tossAuth(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ paymentKey, orderId, amount })
  });
  const payment = await tossRes.json();
  if (!tossRes.ok) return res.status(400).json({ ok: false, error: payment.code || 'payment_failed', message: payment.message });

  let marked;
  try {
    marked = await rpc('mark_paid', {
      p_order: orderId, p_key: payment.paymentKey, p_method: payment.method || null, p_paid_at: payment.approvedAt || null
    });
  } catch (error) {
    marked = { ok: false, error: String(error.message || error) };
  }
  if (!marked.ok) {
    console.error('[events/confirm] record failed, cancelling', orderId, marked.error);
    const cancelled = await fetch(TOSS + '/' + encodeURIComponent(payment.paymentKey) + '/cancel', {
      method: 'POST',
      headers: { Authorization: tossAuth(), 'Content-Type': 'application/json', 'Idempotency-Key': 'cancel-' + orderId },
      body: JSON.stringify({ cancelReason: '신청 기록 실패로 자동 취소' })
    }).then((r) => r.ok, (e) => { console.error('[events/confirm] cancel failed', orderId, e); return false; });
    await alertStaff(cancelled ? 'auto_cancelled' : 'cancel_failed', orderId, [
      '결제 금액: ' + payment.totalAmount + '원', '기록 실패 사유: ' + marked.error,
      cancelled ? '신청 기록에 실패해 결제를 자동 취소함.' : '신청 기록과 자동 취소가 모두 실패함. 토스 상점관리자에서 직접 취소 필요.'
    ]);
    return res.status(500).json({ ok: false, error: 'record_failed_cancelled' });
  }

  if (payment.receipt && payment.receipt.url) {
    await rest('registrations?order_id=eq.' + encodeURIComponent(orderId), { method: 'PATCH', body: JSON.stringify({ receipt_url: payment.receipt.url }) })
      .catch((e) => console.error('[events/confirm] receipt save failed', orderId, e));
  }
  await sendConfirmation(await mailInfo(orderId, req));
  return res.status(200).json({ ok: true, orderId, amount: payment.totalAmount, method: payment.method, title: claim.title });
};
