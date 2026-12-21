/* Toss webhook (PAYMENT_STATUS_CHANGED) for lecture orders.
   Catches what the browser flow can miss: a charge that went through while our
   server failed to record it, and refunds made directly in the Toss console.
   The body is only a hint: every payment is re-read from Toss with the secret key.
   Register https://metanomia.org/api/events/webhook in the Toss developer center. */
const { rpc } = require('../_lib/supa');
const { rest } = require('../_lib/staff');
const { sendConfirmation } = require('../_lib/mail');

const TOSS = 'https://api.tosspayments.com/v1/payments';
const tossAuth = () => 'Basic ' + Buffer.from(process.env.TOSS_SECRET_KEY + ':').toString('base64');

async function cancel(paymentKey, orderId, reason) {
  const res = await fetch(TOSS + '/' + encodeURIComponent(paymentKey) + '/cancel', {
    method: 'POST',
    headers: { Authorization: tossAuth(), 'Content-Type': 'application/json', 'Idempotency-Key': 'webhook-cancel-' + orderId },
    body: JSON.stringify({ cancelReason: reason })
  });
  if (!res.ok) throw new Error('cancel ' + orderId + ' ' + res.status + ' ' + (await res.text()));
}

async function confirmationMail(orderId) {
  const rows = await rest('registrations?order_id=eq.' + encodeURIComponent(orderId) +
    '&select=buyer_email,buyer_name,amount,events(title,starts_at,venue)');
  const r = rows[0];
  if (!r) return;
  await sendConfirmation({
    to: r.buyer_email, name: r.buyer_name, amount: r.amount, orderId,
    title: r.events.title, startsAt: r.events.starts_at, venue: r.events.venue,
    pageUrl: 'https://metanomia.org/ko/lecture-draft'
  });
}

// Returns a short word describing what was done, for the log and the response.
async function handlePayment(payment) {
  const orderId = payment.orderId;
  const rows = await rest('registrations?order_id=eq.' + encodeURIComponent(orderId) + '&select=status,amount,payment_key,refunded_amount');
  const r = rows[0];
  if (!r) return 'unknown_order';

  if (payment.status === 'DONE') {
    if (r.status === 'paid' && r.payment_key === payment.paymentKey) return 'already_recorded';
    if (payment.totalAmount !== r.amount) {
      await cancel(payment.paymentKey, orderId, '결제 금액 불일치로 자동 취소');
      return 'cancelled_amount_mismatch';
    }
    const settled = await rpc('settle_paid', {
      p_order: orderId, p_key: payment.paymentKey, p_method: payment.method || null, p_paid_at: payment.approvedAt || null
    });
    if (settled.ok) {
      if (settled.settled) await confirmationMail(orderId);
      return settled.settled ? 'recorded' : 'already_recorded';
    }
    // Our record says refunded while Toss shows the full charge: leave it for staff (see the log)
    // rather than guess how much to give back.
    if (settled.error === 'cancelled') return 'needs_review_refunded_order';
    // No seat, or the person already holds a seat: give the money back.
    await cancel(payment.paymentKey, orderId, settled.error === 'sold_out' ? '정원 마감으로 자동 취소' : '신청 처리 불가로 자동 취소');
    return 'cancelled_' + settled.error;
  }

  if ((payment.status === 'CANCELED' || payment.status === 'PARTIAL_CANCELED') && r.payment_key === payment.paymentKey) {
    const refunded = payment.totalAmount - payment.balanceAmount;
    if (r.status === 'cancelled' && r.refunded_amount === refunded) return 'already_recorded';
    const cancels = payment.cancels || [];
    const last = cancels[cancels.length - 1] || {};
    await rest('registrations?order_id=eq.' + encodeURIComponent(orderId), {
      method: 'PATCH',
      body: JSON.stringify({
        status: 'cancelled', refunded_amount: refunded,
        cancel_reason: last.cancelReason || '토스 상점관리자에서 취소', cancelled_at: last.canceledAt || new Date().toISOString()
      })
    });
    return 'refund_recorded';
  }
  return 'ignored_' + payment.status;
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ ok: false }); }
  const e = process.env;
  if (!(e.SUPABASE_URL && e.SUPABASE_SECRET_KEY && e.TOSS_SECRET_KEY)) return res.status(500).json({ ok: false, error: 'server_not_configured' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (error) { body = {}; } }
  const data = (body && body.data) || {};
  // Only lecture orders; other events and other products are acknowledged and left alone.
  if (!body || body.eventType !== 'PAYMENT_STATUS_CHANGED' || !String(data.orderId || '').startsWith('ev-') || !data.paymentKey) {
    return res.status(200).json({ ok: true, result: 'ignored' });
  }

  const tossRes = await fetch(TOSS + '/' + encodeURIComponent(data.paymentKey), { headers: { Authorization: tossAuth() } });
  if (tossRes.status === 404) return res.status(200).json({ ok: true, result: 'no_such_payment' });
  if (!tossRes.ok) return res.status(502).json({ ok: false, error: 'toss_lookup_failed' }); // Toss retries
  const payment = await tossRes.json();
  if (payment.orderId !== data.orderId) return res.status(200).json({ ok: true, result: 'order_mismatch' });

  const result = await handlePayment(payment);
  console.log('[events/webhook]', payment.orderId, payment.status, result);
  return res.status(200).json({ ok: true, result });
};
