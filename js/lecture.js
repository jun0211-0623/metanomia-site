/* Offline lecture page: seats left, Google sign-in, seat hold, Toss payment.
   The server holds the seat and checks the price; see api/events/*.js. */
import { supabase, signInWithGoogle } from '/js/auth.js';

const TOSS_CLIENT_KEY = 'test_gck_docs_Ovk5rk1EwkEbP0W43n07xlzm'; // Toss public docs test key
// Until the Toss contract and live keys are in place, the real site shows the page but takes no registrations.
// Local and preview hosts stay open for testing. Set to true together with the live client key.
const SALES_READY = !location.hostname.endsWith('metanomia.org');
const EVENT_ID = document.querySelector('main[data-event]').dataset.event;

const $ = (id) => document.getElementById(id);
const won = (n) => n.toLocaleString('ko-KR') + '원';
const applyButtons = () => document.querySelectorAll('.js-ev-apply');

const MESSAGES = {
  sold_out: '정원이 모두 찼어요.',
  closed: '신청이 마감됐어요.',
  already_registered: '이미 신청하셨어요.',
  already_paid: '이미 결제된 신청이에요.',
  cancelled: '취소된 신청이에요. 다시 신청해 주세요.',
  no_event: '강연 정보를 찾을 수 없어요.',
  login_required: '로그인이 필요해요.'
};

function showStatus(text, kind) {
  const el = $('evStatus');
  el.textContent = text;
  el.classList.toggle('is-error', kind === 'error');
  el.classList.toggle('is-done', kind === 'done');
  el.hidden = false;
}

function setButtons(label, enabled) {
  applyButtons().forEach((b) => { b.textContent = label; b.disabled = !enabled; });
}

let session = null;
let registered = false;
let seatsLeft = null;
let mine = null;

async function loadSeats() {
  const { data, error } = await supabase.rpc('event_seats', { p_event: EVENT_ID });
  const row = !error && data && data[0];
  if (!row) { $('evSeatsText').textContent = '-'; return; }
  seatsLeft = Math.max(0, row.capacity - row.taken);
  $('evSeatsText').textContent = seatsLeft + ' / ' + row.capacity + '석';
  $('evSeatsBar').style.width = Math.min(100, (row.taken / row.capacity) * 100) + '%';
  if (!row.sales_open) seatsLeft = 0;
}

async function loadMine() {
  if (!session) return;
  const { data } = await supabase
    .from('registrations')
    .select('order_id, status, amount, paid_at, receipt_url')
    .eq('event_id', EVENT_ID)
    .eq('status', 'paid')
    .limit(1);
  registered = !!(data && data.length);
  $('evMine').hidden = !registered;
  if (!registered) return;
  mine = data[0];
  showStatus('신청이 완료된 강연이에요. ' + won(data[0].amount) + ' 결제', 'done');
  if (data[0].receipt_url) {
    const link = document.createElement('a');
    link.href = data[0].receipt_url; link.target = '_blank'; link.rel = 'noopener';
    link.textContent = '영수증 보기';
    $('evStatus').append(' ', link);
  }
}

function refreshButtons() {
  if (registered) return setButtons('신청 완료', false);
  if (!SALES_READY) return setButtons('결제 준비 중', false);
  if (seatsLeft === 0) return setButtons('마감', false);
  setButtons(session ? '신청하기' : '로그인하고 신청하기', true);
}

async function api(path, body) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token },
    body: JSON.stringify(body)
  });
  return res.json().catch(() => ({ ok: false, error: 'http_' + res.status }));
}

let widgets = null;
async function openPayment(order) {
  $('evModal').hidden = false;
  if (!widgets) {
    widgets = window.TossPayments(TOSS_CLIENT_KEY).widgets({ customerKey: session.user.id });
    await widgets.setAmount({ currency: 'KRW', value: order.amount });
    await Promise.all([
      widgets.renderPaymentMethods({ selector: '#payment-method', variantKey: 'DEFAULT' }),
      widgets.renderAgreement({ selector: '#agreement', variantKey: 'AGREEMENT' })
    ]);
  }
  const pay = $('evPay');
  pay.textContent = won(order.amount) + ' 결제하기';
  const agree = $('evAgree');
  pay.disabled = !agree.checked;
  agree.onchange = () => { pay.disabled = !agree.checked; };
  pay.onclick = () => {
    const meta = session.user.user_metadata || {};
    widgets.requestPayment({
      orderId: order.orderId,
      orderName: order.title,
      successUrl: location.origin + location.pathname,
      failUrl: location.origin + location.pathname,
      customerEmail: session.user.email,
      customerName: meta.full_name || meta.name || undefined
    });
  };
}

async function apply() {
  if (!SALES_READY) return;
  if (!session) return signInWithGoogle();
  setButtons('좌석 확인 중', false);
  const order = await api('/api/events/reserve', { eventId: EVENT_ID });
  if (!order.ok) {
    showStatus(MESSAGES[order.error] || '신청을 시작하지 못했어요. (' + order.error + ')', 'error');
    await loadSeats();
    refreshButtons();
    return;
  }
  await loadSeats();
  refreshButtons();
  await openPayment(order);
}

async function handleReturn() {
  const q = new URLSearchParams(location.search);
  if (q.get('code') && q.get('message')) {
    showStatus('결제가 취소되었거나 실패했어요. ' + q.get('message'), 'error');
    history.replaceState(null, '', location.pathname);
    return;
  }
  if (!q.get('paymentKey')) return;
  showStatus('결제를 확인하는 중이에요.');
  const data = await api('/api/events/confirm', {
    paymentKey: q.get('paymentKey'), orderId: q.get('orderId'), amount: Number(q.get('amount'))
  });
  history.replaceState(null, '', location.pathname);
  if (!data.ok) {
    const msg = data.error === 'record_failed_cancelled'
      ? '신청 기록 중 문제가 생겨 결제를 자동으로 취소했어요. 다시 시도해 주세요.'
      : (MESSAGES[data.error] || data.message || '결제를 확인하지 못했어요. (' + data.error + ')');
    showStatus(msg, 'error');
  }
}

// Self-cancel: the server works out the refund from the policy; the page only shows it.
const CANCEL_ERRORS = {
  no_refund: '강연 당일에는 취소·환불이 되지 않아요.',
  no_date: '강연 일정이 정해지기 전이라 바로 취소할 수 없어요. 고객지원으로 문의해 주세요.',
  not_paid: '이미 취소된 신청이에요.'
};
$('evCancel').addEventListener('click', async () => {
  const out = await api('/api/events/cancel', { orderId: mine.order_id });
  if (!out.ok) return showStatus(CANCEL_ERRORS[out.error] || '취소하지 못했어요. (' + out.error + ')', 'error');
  $('evCancelText').textContent = '지금 취소하면 ' + won(out.refund) + '(' + out.rate + '%)이 환불돼요. 취소하면 다시 신청해야 자리를 얻을 수 있어요.';
  $('evCancel').hidden = true;
  $('evCancelBox').hidden = false;
});
$('evCancelNo').addEventListener('click', () => { $('evCancelBox').hidden = true; $('evCancel').hidden = false; });
$('evCancelYes').addEventListener('click', async () => {
  const yes = $('evCancelYes');
  yes.disabled = true;
  yes.textContent = '처리 중';
  const out = await api('/api/events/cancel', { orderId: mine.order_id, confirm: true });
  yes.disabled = false;
  yes.textContent = '취소하고 환불받기';
  $('evCancelBox').hidden = true;
  $('evCancel').hidden = false;
  if (!out.ok) return showStatus(CANCEL_ERRORS[out.error] || '취소하지 못했어요. 고객지원으로 문의해 주세요. (' + (out.message || out.error) + ')', 'error');
  registered = false;
  mine = null;
  $('evMine').hidden = true;
  showStatus('신청을 취소했어요. ' + won(out.refund) + ' 환불이 진행되며, 안내 메일을 보냈어요.', 'done');
  await loadSeats();
  refreshButtons();
});

function closeModal() { $('evModal').hidden = true; }
$('evModalClose').addEventListener('click', closeModal);
$('evModal').addEventListener('click', (e) => { if (e.target === $('evModal')) closeModal(); });
applyButtons().forEach((b) => b.addEventListener('click', apply));

let started = false;
document.addEventListener('mn:auth', async (e) => {
  const next = e.detail.session;
  if (started && !!next === !!session) { session = next; return; }
  session = next;
  if (!started) {
    started = true;
    if (session) await handleReturn();
  }
  await Promise.all([loadSeats(), loadMine()]);
  refreshButtons();
});
