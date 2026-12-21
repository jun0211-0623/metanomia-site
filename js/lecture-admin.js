/* Staff page: registrations for one lecture, CSV export, refunds, notice emails.
   Access is checked on the server (ADMIN_EMAILS); see api/events/admin.js. */
import { signInWithGoogle } from '/js/auth.js';

const EVENT_ID = new URLSearchParams(location.search).get('event') || 'lecture-2027-01';
const $ = (id) => document.getElementById(id);
const won = (n) => (n || 0).toLocaleString('ko-KR') + '원';
const when = (s) => (s ? new Date(s).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' }) : '');

let session = null;
let rows = [];

function msg(text, isError) {
  const el = $('admMsg');
  el.textContent = text;
  el.classList.toggle('is-error', !!isError);
  el.hidden = !text;
}

async function call(method, body) {
  const res = await fetch('/api/events/admin' + (method === 'GET' ? '?eventId=' + encodeURIComponent(EVENT_ID) : ''), {
    method,
    headers: { Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });
  return res.json().catch(() => ({ ok: false, error: 'http_' + res.status }));
}

function cell(tr, text, cls) {
  const td = document.createElement('td');
  if (cls) td.className = cls;
  td.textContent = text;
  tr.appendChild(td);
  return td;
}

function render(data) {
  const ev = data.event;
  rows = data.registrations;
  $('admTitle').textContent = '신청자 명단: ' + (ev ? ev.title : EVENT_ID);
  const paid = rows.filter((r) => r.status === 'paid');
  $('sumCount').textContent = paid.length + '명';
  $('sumLeft').textContent = ev ? Math.max(0, ev.capacity - paid.length) + ' / ' + ev.capacity + '석' : '-';
  $('sumPaid').textContent = won(rows.reduce((s, r) => s + r.amount, 0));
  $('sumRefund').textContent = won(rows.reduce((s, r) => s + r.refunded_amount, 0));

  const body = $('admRows');
  body.innerHTML = '';
  rows.forEach((r, i) => {
    const tr = document.createElement('tr');
    cell(tr, String(i + 1));
    cell(tr, r.buyer_name || '');
    cell(tr, r.buyer_email || '');
    cell(tr, when(r.paid_at));
    cell(tr, r.method || '');
    cell(tr, won(r.amount), 'num');
    const st = cell(tr, '');
    const tag = document.createElement('span');
    tag.className = 'tag' + (r.status === 'paid' ? '' : ' tag--off');
    tag.textContent = r.status === 'paid' ? '참석 예정' : '취소 (' + won(r.refunded_amount) + ' 환불)';
    st.appendChild(tag);
    const act = cell(tr, '');
    if (r.status === 'paid') act.appendChild(refundForm(r));
    else act.textContent = r.cancel_reason || '';
    body.appendChild(tr);
  });
  $('admBody').hidden = false;
  msg(rows.length ? '' : '아직 신청자가 없어요.');
}

function refundForm(r) {
  const form = document.createElement('form');
  form.className = 'adm__refund';
  form.innerHTML = '<input name="amount" inputmode="numeric" /><input name="reason" placeholder="사유" /><button type="submit">환불</button>';
  form.amount.value = r.amount - r.refunded_amount;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button');
    if (btn.dataset.armed !== '1') { // second click confirms
      btn.dataset.armed = '1';
      btn.textContent = won(Number(form.amount.value)) + ' 환불 확인';
      return;
    }
    btn.disabled = true;
    btn.textContent = '처리 중';
    const out = await call('POST', { orderId: r.order_id, amount: form.amount.value, reason: form.reason.value });
    if (!out.ok) msg('환불하지 못했어요. ' + (out.message || out.error), true);
    else msg((r.buyer_name || r.buyer_email) + '님께 ' + won(Number(form.amount.value)) + ' 환불했어요.');
    await load(true);
  });
  return form;
}

function csv() {
  const head = ['번호', '이름', '이메일', '결제일', '수단', '금액', '상태', '환불액', '취소 사유'];
  const lines = rows.map((r, i) => [i + 1, r.buyer_name, r.buyer_email, when(r.paid_at), r.method, r.amount,
    r.status === 'paid' ? '참석 예정' : '취소', r.refunded_amount, r.cancel_reason]
    .map((v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"').join(','));
  const blob = new Blob(['﻿' + [head.join(','), ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = EVENT_ID + '-신청자.csv';
  a.click();
}

async function load(keepMsg) {
  const data = await call('GET');
  if (!data.ok) {
    msg(data.error === 'not_admin' ? '운영진 계정만 볼 수 있어요.' : '명단을 불러오지 못했어요. (' + data.error + ')', true);
    return;
  }
  const prev = $('admMsg').textContent;
  const prevError = $('admMsg').classList.contains('is-error');
  render(data);
  if (keepMsg) msg(prev, prevError);
}

$('admCsv').addEventListener('click', csv);

// Notice email to every paid registrant. The send button needs a second click that shows the count.
async function sendNotice(test) {
  const title = $('ntTitle').value.trim();
  const body = $('ntBody').value.trim();
  if (title.length < 2 || body.length < 5) return msg('공지 제목과 내용을 입력해 주세요.', true);
  const out = await call('POST', { action: 'notice', eventId: EVENT_ID, title, body, test });
  if (!out.ok) return msg('공지를 보내지 못했어요. (' + (out.message || out.error) + ')', true);
  if (test) return msg('내 메일로 시험 발송했어요. 받은 편지함에서 확인해 주세요.');
  msg(out.total + '명 중 ' + out.sent + '명에게 보냈어요.' + (out.failed.length ? ' 실패: ' + out.failed.join(', ') : ''), out.failed.length > 0);
}
$('ntTest').addEventListener('click', () => sendNotice(true));
$('ntSend').addEventListener('click', async () => {
  const btn = $('ntSend');
  const count = rows.filter((r) => r.status === 'paid').length;
  if (btn.dataset.armed !== '1') {
    btn.dataset.armed = '1';
    btn.textContent = count + '명에게 보내기 확인';
    return;
  }
  btn.dataset.armed = '';
  btn.disabled = true;
  btn.textContent = '보내는 중';
  await sendNotice(false);
  btn.disabled = false;
  btn.textContent = '신청자 전체에게 보내기';
});

let started = false;
document.addEventListener('mn:auth', (e) => {
  session = e.detail.session;
  if (started) return;
  started = true;
  if (!session) {
    msg('운영진 구글 계정으로 로그인해 주세요.');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn';
    b.textContent = '구글로 로그인';
    b.style.marginTop = '12px';
    b.addEventListener('click', signInWithGoogle);
    $('admMsg').after(b);
    return;
  }
  load();
});
