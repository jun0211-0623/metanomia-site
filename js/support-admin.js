/* Staff page: customer inquiries, their status and an internal note.
   Access is checked on the server (ADMIN_EMAILS); see api/support/admin.js. */
import { signInWithGoogle } from '/js/auth.js';

const $ = (id) => document.getElementById(id);
const when = (s) => (s ? new Date(s).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' }) : '');
const CATS = { payment: '결제', refund: '취소·환불', receipt: '영수증·증빙', transfer: '참석자 변경', account: '계정·로그인', other: '기타' };
const STATES = { open: '미처리', answered: '답변 완료', closed: '종료' };

let session = null;
let rows = [];
let filter = 'open';

function msg(text, isError) {
  const el = $('admMsg');
  el.textContent = text;
  el.classList.toggle('is-error', !!isError);
  el.hidden = !text;
}

async function call(method, body) {
  const res = await fetch('/api/support/admin', {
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

function editor(q) {
  const box = document.createElement('form');
  box.className = 'adm__edit';
  const sel = document.createElement('select');
  sel.name = 'status';
  Object.entries(STATES).forEach(([v, label]) => sel.add(new Option(label, v, false, v === q.status)));
  const note = document.createElement('textarea');
  note.name = 'note';
  note.placeholder = '내부 메모 (고객에게 보이지 않음)';
  note.value = q.staff_note || '';
  const btn = document.createElement('button');
  btn.type = 'submit';
  btn.textContent = '저장';
  box.append(sel, note, btn);
  box.addEventListener('submit', async (e) => {
    e.preventDefault();
    btn.disabled = true;
    const out = await call('POST', { id: q.id, status: sel.value, note: note.value });
    btn.disabled = false;
    if (!out.ok) return msg('저장하지 못했어요. (' + out.error + ')', true);
    Object.assign(q, out.inquiry);
    msg('저장했어요.');
    render();
  });
  return box;
}

function render() {
  const count = (s) => rows.filter((q) => q.status === s).length;
  $('sumOpen').textContent = count('open') + '건';
  $('sumAnswered').textContent = count('answered') + '건';
  $('sumClosed').textContent = count('closed') + '건';
  $('sumAll').textContent = rows.length + '건';
  document.querySelectorAll('#admFilter button').forEach((b) => b.classList.toggle('is-on', b.dataset.f === filter));

  const body = $('admRows');
  body.innerHTML = '';
  const shown = filter === 'open' ? rows.filter((q) => q.status === 'open') : rows;
  shown.forEach((q) => {
    const tr = document.createElement('tr');
    const first = cell(tr, when(q.created_at));
    first.appendChild(document.createElement('br'));
    const ref = document.createElement('small');
    ref.textContent = q.id.slice(0, 8).toUpperCase();
    first.appendChild(ref);
    const cat = cell(tr, '');
    const tag = document.createElement('span');
    tag.className = 'tag' + (q.status === 'open' ? ' tag--open' : q.status === 'closed' ? ' tag--off' : '');
    tag.textContent = CATS[q.category] + ' · ' + STATES[q.status];
    cat.appendChild(tag);
    const who = cell(tr, q.name || '');
    who.appendChild(document.createElement('br'));
    const mail = document.createElement('a');
    mail.href = 'mailto:' + q.email + '?subject=' + encodeURIComponent('[메타노미아] 문의 답변 (' + q.id.slice(0, 8).toUpperCase() + ')');
    mail.textContent = q.email;
    who.appendChild(mail);
    cell(tr, q.order_id || '');
    const text = document.createElement('div'); // a div, since table cells ignore max-height
    text.className = 'msg' + (q.message.length > 120 ? ' is-clip' : '');
    text.textContent = q.message;
    text.title = q.message.length > 120 ? '눌러서 전체 보기' : '';
    text.addEventListener('click', () => text.classList.remove('is-clip'));
    cell(tr, '').appendChild(text);
    cell(tr, '').appendChild(editor(q));
    body.appendChild(tr);
  });
  $('admBody').hidden = false;
  if (!shown.length) msg(filter === 'open' ? '미처리 문의가 없어요.' : '아직 문의가 없어요.');
}

function csv() {
  const head = ['접수일', '접수 번호', '유형', '상태', '이름', '이메일', '주문 번호', '내용', '내부 메모', '최근 처리'];
  const lines = rows.map((q) => [when(q.created_at), q.id.slice(0, 8).toUpperCase(), CATS[q.category], STATES[q.status],
    q.name, q.email, q.order_id, q.message, q.staff_note, when(q.updated_at)]
    .map((v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"').join(','));
  const blob = new Blob(['﻿' + [head.join(','), ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = '문의-기록.csv';
  a.click();
}

async function load() {
  const data = await call('GET');
  if (!data.ok) {
    msg(data.error === 'not_admin' ? '운영진 계정만 볼 수 있어요.' : '문의를 불러오지 못했어요. (' + data.error + ')', true);
    return;
  }
  rows = data.inquiries;
  msg('');
  render();
}

$('admCsv').addEventListener('click', csv);
$('admFilter').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  filter = b.dataset.f;
  msg('');
  render();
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
