/* Confirms a Toss payment after the buyer returns from the payment window,
   then records the purchase against the signed-in Google account. */
const PRODUCTS = require('../_lib/products');

const TOSS_CONFIRM = 'https://api.tosspayments.com/v1/payments/confirm';

function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  try { return JSON.parse(req.body || '{}'); } catch (error) { return {}; }
}

async function getUser(supabaseUrl, publishableKey, accessToken) {
  const res = await fetch(supabaseUrl + '/auth/v1/user', {
    headers: { apikey: publishableKey, Authorization: 'Bearer ' + accessToken }
  });
  if (!res.ok) return null;
  return res.json();
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'method_not_allowed' });
  }

  const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY, TOSS_SECRET_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || !SUPABASE_SECRET_KEY || !TOSS_SECRET_KEY) {
    return res.status(500).json({ ok: false, error: 'server_not_configured' });
  }

  const auth = String(req.headers.authorization || '');
  const accessToken = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  const user = accessToken ? await getUser(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, accessToken) : null;
  if (!user || !user.id) return res.status(401).json({ ok: false, error: 'login_required' });

  const body = readBody(req);
  const paymentKey = String(body.paymentKey || '');
  const orderId = String(body.orderId || '');
  const amount = Number(body.amount);
  const product = PRODUCTS[String(body.productId || '')];
  if (!paymentKey || !orderId || !product) {
    return res.status(400).json({ ok: false, error: 'bad_request' });
  }
  if (amount !== product.amount) {
    return res.status(400).json({ ok: false, error: 'amount_mismatch' });
  }

  const tossRes = await fetch(TOSS_CONFIRM, {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(TOSS_SECRET_KEY + ':').toString('base64'),
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ paymentKey, orderId, amount })
  });
  const payment = await tossRes.json();
  if (!tossRes.ok) {
    return res.status(400).json({ ok: false, error: payment.code || 'payment_failed', message: payment.message });
  }

  const insert = await fetch(SUPABASE_URL + '/rest/v1/purchases?on_conflict=order_id', {
    method: 'POST',
    headers: {
      apikey: SUPABASE_SECRET_KEY,
      'Content-Type': 'application/json',
      Prefer: 'resolution=ignore-duplicates,return=minimal'
    },
    body: JSON.stringify({
      user_id: user.id,
      product_id: String(body.productId),
      order_id: payment.orderId,
      payment_key: payment.paymentKey,
      amount: payment.totalAmount,
      status: payment.status,
      method: payment.method || null,
      approved_at: payment.approvedAt || null
    })
  });
  if (!insert.ok) {
    console.error('[payments/confirm] record failed', insert.status, await insert.text());
    return res.status(500).json({ ok: false, error: 'record_failed', paymentKey: payment.paymentKey });
  }

  return res.status(200).json({ ok: true, orderId: payment.orderId, amount: payment.totalAmount, method: payment.method });
};
