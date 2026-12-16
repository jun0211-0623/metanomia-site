/* Payment test page: Google sign-in + Toss Payments widget (test keys).
   The server re-checks the price and confirms the payment; see api/payments/confirm.js. */
import { supabase, signInWithGoogle } from '/js/auth.js';

const TOSS_CLIENT_KEY = 'test_gck_docs_Ovk5rk1EwkEbP0W43n07xlzm'; // Toss public docs test key
const PRODUCT = { id: 'test-video', name: '테스트 상품 (결제 시험용)', amount: 1000 };

const $ = (id) => document.getElementById(id);
const won = (n) => n.toLocaleString('ko-KR') + '원';

function showStatus(text, isError) {
  const el = $('storeStatus');
  el.textContent = text;
  el.classList.toggle('is-error', !!isError);
  el.hidden = false;
}

async function handleReturn(session) {
  const q = new URLSearchParams(location.search);
  if (q.get('code') && q.get('message')) {
    showStatus('결제가 취소되었거나 실패했어요: ' + q.get('message'), true);
    history.replaceState(null, '', location.pathname);
    return;
  }
  if (!q.get('paymentKey')) return;
  showStatus('결제를 확인하는 중이에요...');
  const res = await fetch('/api/payments/confirm', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token },
    body: JSON.stringify({
      paymentKey: q.get('paymentKey'),
      orderId: q.get('orderId'),
      amount: Number(q.get('amount')),
      productId: q.get('product')
    })
  });
  const data = await res.json().catch(() => ({}));
  history.replaceState(null, '', location.pathname);
  if (data.ok) showStatus('결제가 완료됐어요. ' + won(data.amount) + (data.method ? ' (' + data.method + ')' : ''));
  else showStatus('결제 확인에 실패했어요: ' + (data.message || data.error || res.status), true);
}

async function loadPurchases() {
  const { data, error } = await supabase
    .from('purchases')
    .select('order_id, amount, method, created_at')
    .order('created_at', { ascending: false });
  const list = $('purchaseList');
  list.innerHTML = '';
  if (error || !data || !data.length) { list.hidden = true; return; }
  for (const p of data) {
    const li = document.createElement('li');
    const when = new Date(p.created_at).toLocaleString('ko-KR');
    li.innerHTML = '<span></span><span></span>';
    li.children[0].textContent = when + (p.method ? ' · ' + p.method : '');
    li.children[1].textContent = won(p.amount);
    list.appendChild(li);
  }
  list.hidden = false;
}

async function renderWidget(user) {
  const widgets = window.TossPayments(TOSS_CLIENT_KEY).widgets({ customerKey: user.id });
  await widgets.setAmount({ currency: 'KRW', value: PRODUCT.amount });
  await Promise.all([
    widgets.renderPaymentMethods({ selector: '#payment-method', variantKey: 'DEFAULT' }),
    widgets.renderAgreement({ selector: '#agreement', variantKey: 'AGREEMENT' })
  ]);
  const btn = $('payButton');
  btn.disabled = false;
  btn.addEventListener('click', () => {
    const meta = user.user_metadata || {};
    widgets.requestPayment({
      orderId: 'mn-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
      orderName: PRODUCT.name,
      successUrl: location.origin + '/store-test?product=' + PRODUCT.id,
      failUrl: location.origin + '/store-test',
      customerEmail: user.email,
      customerName: meta.full_name || meta.name || undefined
    });
  });
}

let started = false;
async function start(session) {
  if (started) return;
  started = true;
  $('productName').textContent = PRODUCT.name;
  $('productPrice').textContent = won(PRODUCT.amount);
  if (!session) {
    $('signinBox').hidden = false;
    $('storeSignin').addEventListener('click', signInWithGoogle);
    return;
  }
  await handleReturn(session);
  await loadPurchases();
  $('payBox').hidden = false;
  await renderWidget(session.user);
}

document.addEventListener('mn:auth', (e) => {
  const session = e.detail.session;
  if (started && session) return;
  if (started && !session) { location.reload(); return; }
  start(session);
});
