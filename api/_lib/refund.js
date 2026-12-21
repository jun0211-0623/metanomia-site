/* Refunds for lecture orders, shared by the staff page and buyer self-cancel:
   the cancellation policy, the Toss cancel, the record, and the buyer's email. */
const { rest } = require('./staff');
const { sendCancellation } = require('./mail');

const TOSS = 'https://api.tosspayments.com/v1/payments';
const DAY = 86400000;
const KST = 9 * 3600000;
const kstDay = (t) => Math.floor((t + KST) / DAY);

// Policy on the lecture page and in the terms (제9조), counted in Korea calendar days:
// 7 or more days before the lecture date, full; 1 to 6 days before, 50%; the day itself, none.
function policyRefund(amount, startsAt, now = Date.now()) {
  if (!startsAt) return { ok: false, error: 'no_date' };
  const days = kstDay(Date.parse(startsAt)) - kstDay(now);
  if (days >= 7) return { ok: true, amount, rate: 100, days };
  if (days >= 1) return { ok: true, amount: Math.floor(amount / 2), rate: 50, days };
  return { ok: false, error: 'no_refund', days };
}

// r: the registration row. Cancels `amount` at Toss, then records it and emails the buyer.
async function refundOrder(r, amount, reason) {
  const left = r.amount - r.refunded_amount;
  if (!(amount > 0) || amount > left) return { ok: false, error: 'bad_amount', left };
  const tossRes = await fetch(TOSS + '/' + encodeURIComponent(r.payment_key) + '/cancel', {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(process.env.TOSS_SECRET_KEY + ':').toString('base64'),
      'Content-Type': 'application/json',
      'Idempotency-Key': 'refund-' + r.order_id + '-' + r.refunded_amount + '-' + amount
    },
    body: JSON.stringify(amount === left && r.refunded_amount === 0 ? { cancelReason: reason } : { cancelReason: reason, cancelAmount: amount })
  });
  const payment = await tossRes.json();
  if (!tossRes.ok) return { ok: false, error: payment.code || 'cancel_failed', message: payment.message };

  // Refunding gives the seat back; any refund means the person no longer attends.
  const refunded = r.refunded_amount + amount;
  await rest('registrations?order_id=eq.' + encodeURIComponent(r.order_id), {
    method: 'PATCH',
    body: JSON.stringify({ status: 'cancelled', refunded_amount: refunded, cancel_reason: reason, cancelled_at: new Date().toISOString() })
  });
  const ev = (await rest('events?id=eq.' + encodeURIComponent(r.event_id) + '&select=title,starts_at,venue'))[0] || {};
  await sendCancellation({
    to: r.buyer_email, name: r.buyer_name, amount: r.amount, orderId: r.order_id, refunded: amount,
    title: ev.title, startsAt: ev.starts_at, venue: ev.venue, receiptUrl: r.receipt_url,
    pageUrl: 'https://metanomia.org/ko/lecture-draft'
  });
  return { ok: true, orderId: r.order_id, refunded };
}

module.exports = { policyRefund, refundOrder };
