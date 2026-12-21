// Payment, webhook, reminder and support tests.
// Run from the repo root: node tests/run.mjs
//
// Uses the real Supabase project from .env.local, with Toss and Resend replaced
// by fakes, so no card is charged and no email leaves. Everything the tests
// create is marked (event ids "test-...", users delivered+test...@resend.dev)
// and removed at the end by public.test_cleanup() (supabase/tests.sql).
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n')
  .filter((l) => /^[A-Z_]+=/.test(l))
  .map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^["']|["']$/g, '')]; }));
const STAFF = 'delivered+test-staff@resend.dev';
Object.assign(process.env, env, {
  RESEND_API_KEY: 're_test_fake', TOSS_SECRET_KEY: 'test_sk_fake', CRON_SECRET: 'test-cron',
  SUPPORT_EMAIL: STAFF, ADMIN_EMAILS: STAFF, MAIL_FROM: 'Metanomia Test <test@metanomia.org>'
});
const U = env.SUPABASE_URL, SK = env.SUPABASE_SECRET_KEY, PK = env.SUPABASE_PUBLISHABLE_KEY;
const T = Date.now();

// ---- fakes for Toss and Resend ------------------------------------------
const realFetch = globalThis.fetch;
const mails = [];            // every email the code tried to send
const cancels = [];          // paymentKeys the code asked Toss to cancel
const cancelBodies = {};     // paymentKey -> body of the cancel request
const tossPayments = {};     // paymentKey -> payment object returned by GET
let onConfirm = null;        // test hook for POST /payments/confirm
let failCancel = false;
let failMailTo = null;
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  if (u === 'https://api.resend.com/emails') {
    const body = JSON.parse(init.body);
    if (failMailTo && body.to.includes(failMailTo)) return new Response('{"message":"fake failure"}', { status: 500 });
    mails.push({ ...body, key: init.headers['Idempotency-Key'] });
    return new Response('{"id":"fake"}', { status: 200 });
  }
  if (u.startsWith('https://api.tosspayments.com/v1/payments')) {
    const rest = u.slice('https://api.tosspayments.com/v1/payments'.length);
    if (rest === '/confirm') return onConfirm(JSON.parse(init.body));
    if (rest.endsWith('/cancel')) {
      if (failCancel) return new Response('{"code":"FAKE"}', { status: 500 });
      const key = decodeURIComponent(rest.slice(1, -'/cancel'.length));
      cancels.push(key);
      cancelBodies[key] = JSON.parse(init.body);
      return new Response('{}', { status: 200 });
    }
    const p = tossPayments[decodeURIComponent(rest.slice(1))];
    return p ? new Response(JSON.stringify(p), { status: 200 }) : new Response('{"code":"NOT_FOUND_PAYMENT"}', { status: 404 });
  }
  return realFetch(url, init);
};

// ---- helpers -------------------------------------------------------------
const H = { apikey: SK, Authorization: 'Bearer ' + SK, 'Content-Type': 'application/json', Prefer: 'return=representation' };
const db = (path, init = {}) => realFetch(U + path, { ...init, headers: H }).then((r) => r.json());
const row = async (order) => (await db('/rest/v1/registrations?order_id=eq.' + order + '&select=*'))[0];
const call = (handler, req) => new Promise((resolve) => {
  const res = { setHeader() {}, status(c) { this.code = c; return this; }, json(o) { resolve({ code: this.code, body: o }); } };
  handler({ method: 'POST', headers: {}, ...req }, res).catch((e) => resolve({ code: 'THROW', body: String(e.message) }));
});
const sentTo = (to, word) => mails.filter((m) => m.to.includes(to) && (!word || (m.subject + (m.html || '') + (m.text || '')).includes(word)));
const alerts = (word) => mails.filter((m) => m.to.includes(STAFF) && m.subject.includes('[메타노미아 알림]') && m.subject.includes(word));

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (detail ? '  ' + JSON.stringify(detail).slice(0, 300) : '')); }
}

async function user(tag, fixedEmail) {
  const email = fixedEmail || 'delivered+test-' + tag + '-' + T + '@resend.dev';
  const password = 'T' + Math.random().toString(36).slice(2) + '!9a';
  const u = await db('/auth/v1/admin/users', { method: 'POST', body: JSON.stringify({ email, password, email_confirm: true, user_metadata: { full_name: '시험 ' + tag } }) });
  const tok = await realFetch(U + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: PK, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) }).then((r) => r.json());
  return { id: u.id, email, auth: { authorization: 'Bearer ' + tok.access_token } };
}

const reserve = require('../api/events/reserve.js');
const confirm = require('../api/events/confirm.js');
const webhook = require('../api/events/webhook.js');
const remind = require('../api/events/remind.js');
const submit = require('../api/support/submit.js');
const supportAdmin = require('../api/support/admin.js');
const cancelApi = require('../api/events/cancel.js');
const eventsAdmin = require('../api/events/admin.js');
const { policyRefund } = require('../api/_lib/refund.js');

const users = [];
try {
  const [tomorrowStart] = remind.tomorrowKst();
  const tomorrow10 = new Date(Date.parse(tomorrowStart) + 10 * 3600e3).toISOString();
  const EV = 'test-pay-' + T, HOOK = 'test-hook-' + T;
  await db('/rest/v1/events', { method: 'POST', body: JSON.stringify({ id: EV, title: '시험 강연', price: 60000, capacity: 3, starts_at: tomorrow10, venue: '시험 장소' }) });
  await db('/rest/v1/events', { method: 'POST', body: JSON.stringify({ id: HOOK, title: '웹훅 시험 강연', price: 60000, capacity: 2, starts_at: tomorrow10 }) });
  const [a, b, c, d, e] = [await user('a'), await user('b'), await user('c'), await user('d'), await user('e')];
  users.push(a, b, c, d, e);
  const done = (o, key, extra = {}) => ({ paymentKey: key, orderId: o, status: 'DONE', totalAmount: 60000, balanceAmount: 60000, method: '카드',
    approvedAt: new Date().toISOString(), receipt: { url: 'https://dashboard.tosspayments.com/receipt/' + key }, cancels: [], ...extra });

  console.log('Payment flow (reserve, confirm)');
  let r = await call(reserve, { body: { eventId: EV } });
  check('reserve without login is refused', r.code === 401, r);
  const order = (await call(reserve, { headers: a.auth, body: { eventId: EV } })).body;
  check('reserve holds a seat', order.ok && order.amount === 60000, order);
  r = await call(confirm, { headers: a.auth, body: { paymentKey: 'pk-a', orderId: order.orderId, amount: 1000 } });
  check('confirm with a changed amount is refused', r.code === 400 && r.body.error === 'amount_mismatch', r);
  onConfirm = (body) => new Response(JSON.stringify(done(body.orderId, body.paymentKey)), { status: 200 });
  r = await call(confirm, { headers: a.auth, body: { paymentKey: 'pk-a', orderId: order.orderId, amount: 60000 } });
  let reg = await row(order.orderId);
  check('confirm records the payment', r.code === 200 && reg.status === 'paid' && reg.payment_key === 'pk-a', { r, reg });
  check('confirm saves the receipt link', reg.receipt_url === 'https://dashboard.tosspayments.com/receipt/pk-a', reg.receipt_url);
  check('confirmation email carries the receipt link', sentTo(a.email, '신청이 완료').some((m) => m.html.includes('receipt/pk-a')), sentTo(a.email));
  r = await call(confirm, { headers: a.auth, body: { paymentKey: 'pk-a', orderId: order.orderId, amount: 60000 } });
  check('second confirm of the same order is refused', r.code === 409 && r.body.error === 'already_paid', r);

  // The charge goes through but the record cannot be written: the charge must be undone and staff told.
  const orderB = (await call(reserve, { headers: b.auth, body: { eventId: EV } })).body;
  onConfirm = async (body) => {
    await db('/rest/v1/registrations?order_id=eq.' + body.orderId, { method: 'PATCH', body: JSON.stringify({ status: 'expired' }) });
    return new Response(JSON.stringify(done(body.orderId, body.paymentKey)), { status: 200 });
  };
  r = await call(confirm, { headers: b.auth, body: { paymentKey: 'pk-b', orderId: orderB.orderId, amount: 60000 } });
  check('failed record cancels the charge', r.code === 500 && r.body.error === 'record_failed_cancelled' && cancels.includes('pk-b'), r);
  check('staff is alerted about the automatic cancel', alerts('결제 자동 취소').some((m) => m.subject.includes(orderB.orderId)));
  const orderC = (await call(reserve, { headers: c.auth, body: { eventId: EV } })).body;
  failCancel = true;
  r = await call(confirm, { headers: c.auth, body: { paymentKey: 'pk-c', orderId: orderC.orderId, amount: 60000 } });
  failCancel = false;
  check('staff is alerted when the automatic cancel also fails', alerts('자동 취소 실패').some((m) => m.subject.includes(orderC.orderId)), r);

  console.log('Toss webhook');
  const reg_ = (ev, u, o, status) => db('/rest/v1/registrations', { method: 'POST', body: JSON.stringify({
    event_id: ev, user_id: u.id, order_id: o, amount: 60000, status, hold_until: new Date(Date.now() - 3600e3).toISOString(), buyer_email: u.email, buyer_name: '시험' }) });
  const hook = (p) => { tossPayments[p.paymentKey] = p; return call(webhook, { body: { eventType: 'PAYMENT_STATUS_CHANGED', data: { paymentKey: p.paymentKey, orderId: p.orderId, status: p.status } } }); };
  const A = 'ev-test-A-' + T, B = 'ev-test-B-' + T, C = 'ev-test-C-' + T, D = 'ev-test-D-' + T;
  await reg_(HOOK, d, A, 'pending');
  r = await hook(done(A, 'kA'));
  reg = await row(A);
  check('missed payment is recorded', r.body.result === 'recorded' && reg.status === 'paid' && (reg.receipt_url || '').endsWith('/kA'), { r, reg });
  check('buyer gets the confirmation email', sentTo(d.email, '신청이 완료').length === 1);
  check('staff is told a missed payment was recorded', alerts('결제 누락분 자동 기록').some((m) => m.subject.includes(A)));
  r = await hook(done(A, 'kA'));
  check('repeated notice changes nothing', r.body.result === 'already_recorded', r);
  const mp = await db('/rest/v1/rpc/mark_paid', { method: 'POST', body: JSON.stringify({ p_order: A, p_key: 'kA', p_method: '카드', p_paid_at: null }) });
  check('late browser confirm of the same payment counts as success', mp.ok === true, mp);
  await reg_(HOOK, e, B, 'pending');
  r = await hook(done(B, 'kB', { totalAmount: 1000, balanceAmount: 1000 }));
  check('wrong amount is cancelled', r.body.result === 'cancelled_amount_mismatch' && cancels.includes('kB'), r);
  await reg_(HOOK, d, C, 'expired');
  r = await hook(done(C, 'kC'));
  check('second seat for the same person is cancelled', r.body.result === 'cancelled_already_registered' && cancels.includes('kC'), r);
  await db('/rest/v1/events?id=eq.' + HOOK, { method: 'PATCH', body: JSON.stringify({ capacity: 1 }) });
  await reg_(HOOK, e, D, 'expired');
  r = await hook(done(D, 'kD'));
  check('payment with no seat left is cancelled', r.body.result === 'cancelled_sold_out' && cancels.includes('kD'), r);
  check('staff is alerted about each automatic cancel', [B, C, D].every((o) => alerts('결제 자동 취소').some((m) => m.subject.includes(o))));
  r = await hook(done(A, 'kA', { status: 'PARTIAL_CANCELED', balanceAmount: 30000, cancels: [{ cancelReason: '상점관리자 환불', canceledAt: new Date().toISOString() }] }));
  reg = await row(A);
  check('refund made in the Toss console is recorded', r.body.result === 'refund_recorded' && reg.status === 'cancelled' && reg.refunded_amount === 30000, reg);
  r = await hook(done(A, 'kA'));
  check('paid notice for a refunded order is left for staff', r.body.result === 'needs_review_refunded_order' && !cancels.includes('kA'), r);
  check('staff is alerted to review it', alerts('결제 확인 필요').some((m) => m.subject.includes(A)));
  const E = 'ev-test-E-' + T;
  await db('/rest/v1/events?id=eq.' + HOOK, { method: 'PATCH', body: JSON.stringify({ capacity: 5 }) });
  await reg_(HOOK, e, E, 'pending');
  failCancel = true;
  r = await hook(done(E, 'kE', { totalAmount: 1 , balanceAmount: 1 }));
  failCancel = false;
  check('failed cancel asks Toss to retry and alerts staff', r.code === 500 && alerts('자동 취소 실패').some((m) => m.subject.includes(E)), r);
  r = await call(webhook, { body: { eventType: 'PAYMENT_STATUS_CHANGED', data: { paymentKey: 'x', orderId: 'other-1' } } });
  check('other products are ignored', r.body.result === 'ignored', r);
  r = await call(webhook, { body: { eventType: 'PAYMENT_STATUS_CHANGED', data: { paymentKey: 'nope', orderId: 'ev-x' } } });
  check('unknown payment is ignored', r.body.result === 'no_such_payment', r);
  r = await call(webhook, { body: { eventType: 'PAYMENT_STATUS_CHANGED', data: { paymentKey: 'kD', orderId: 'ev-forged' } } });
  check('notice naming the wrong order is ignored', r.body.result === 'order_mismatch', r);

  console.log('Day-before reminder');
  r = await call(remind, { headers: {} });
  check('reminder needs the cron secret', r.code === 401, r);
  // Tomorrow's paid seats now: buyer a (EV, receipt pk-a). Make b's mail fail.
  const B2 = 'ev-test-R-' + T;
  await reg_(EV, b, B2, 'paid');
  failMailTo = b.email;
  r = await call(remind, { headers: { authorization: 'Bearer test-cron' } });
  failMailTo = null;
  check('reminder goes to tomorrow\'s paid buyers', r.body.sent === 1 && r.body.failed === 1, r);
  check('reminder carries the receipt link', sentTo(a.email, '내일 강연').some((m) => m.html.includes('receipt/pk-a')));
  check('staff is alerted about the failed email', alerts('고객 메일 발송 실패').some((m) => m.subject.includes(B2)));
  r = await call(remind, { headers: { authorization: 'Bearer test-cron' } });
  check('next run sends only the one that failed', r.body.due === 1 && r.body.sent === 1, r);
  r = await call(remind, { headers: { authorization: 'Bearer test-cron' } });
  check('nobody gets it twice', r.body.due === 0, r);

  console.log('Refund policy');
  const at = (kstDate) => Date.parse(kstDate + 'T09:00:00+09:00');
  const lec = '2027-01-10T14:00:00+09:00';
  check('7 days before: full refund', policyRefund(60000, lec, at('2027-01-03')).amount === 60000);
  check('6 days before: half', policyRefund(60000, lec, at('2027-01-04')).amount === 30000);
  check('1 day before (late at night): half', policyRefund(60000, lec, Date.parse('2027-01-09T23:59:00+09:00')).amount === 30000);
  check('lecture day: no refund', policyRefund(60000, lec, at('2027-01-10')).error === 'no_refund');
  check('no lecture date: no automatic refund', policyRefund(60000, null).error === 'no_date');

  console.log('Notice email (staff)');
  const staff = await user('staff', STAFF);
  users.push(staff);
  r = await call(eventsAdmin, { headers: e.auth, body: { action: 'notice', eventId: EV, title: '장소 변경', body: '강연 장소가 바뀌었습니다.' } });
  check('only staff can send notices', r.code === 403, r);
  r = await call(eventsAdmin, { headers: staff.auth, body: { action: 'notice', eventId: EV, title: '장', body: '짧' } });
  check('empty notice is refused', r.code === 400 && r.body.error === 'bad_notice', r);
  r = await call(eventsAdmin, { headers: staff.auth, body: { action: 'notice', eventId: EV, title: '장소 변경 안내', body: '강연 장소가 바뀌었습니다.\n새 장소는 추후 안내합니다.', test: true } });
  check('test notice goes only to the staff member', r.body.total === 1 && sentTo(STAFF, '장소 변경 안내').length === 1, r);
  const before = mails.length;
  r = await call(eventsAdmin, { headers: staff.auth, body: { action: 'notice', eventId: EV, title: '장소 변경 안내', body: '강연 장소가 바뀌었습니다.\n새 장소는 추후 안내합니다.' } });
  const sent = mails.slice(before);
  check('notice goes to every paid registrant', r.body.total === 2 && r.body.sent === 2 && [a.email, b.email].every((m) => sent.some((x) => x.to.includes(m))), r);
  check('notice keeps line breaks and the lecture details', sent.every((m) => m.html.includes('바뀌었습니다.<br />') && m.html.includes('시험 장소')));
  await call(eventsAdmin, { headers: staff.auth, body: { action: 'notice', eventId: EV, title: '장소 변경 안내', body: '강연 장소가 바뀌었습니다.\n새 장소는 추후 안내합니다.' } });
  const again = mails.slice(before + 2);
  check('sending the same notice twice reuses the email keys', again.length === 2 && again.every((m) => sent.some((x) => x.key === m.key)));

  console.log('Self-cancel and staff refund');
  const regA = (await db('/rest/v1/registrations?event_id=eq.' + EV + '&user_id=eq.' + a.id + '&status=eq.paid&select=order_id'))[0];
  r = await call(cancelApi, { headers: e.auth, body: { orderId: regA.order_id } });
  check('nobody can cancel someone else\'s order', r.code === 404, r);
  r = await call(cancelApi, { headers: a.auth, body: { orderId: regA.order_id } });
  check('preview shows the policy refund (day before: 50%)', r.body.preview && r.body.refund === 30000 && r.body.rate === 50 && (await row(regA.order_id)).status === 'paid', r);
  r = await call(cancelApi, { headers: a.auth, body: { orderId: regA.order_id, confirm: true } });
  reg = await row(regA.order_id);
  check('cancel refunds half at Toss and records it', r.body.ok && cancelBodies['pk-a'].cancelAmount === 30000 && reg.status === 'cancelled' && reg.refunded_amount === 30000, { r, reg });
  check('buyer gets the cancellation email with the amount', sentTo(a.email, '취소되었습니다').some((m) => m.html.includes('30,000원')));
  r = await call(cancelApi, { headers: a.auth, body: { orderId: regA.order_id, confirm: true } });
  check('second cancel is refused', r.code === 409 && r.body.error === 'not_paid', r);
  const today = new Date(Date.now() + 60e3).toISOString();
  const LATE = 'test-late-' + T, EARLY = 'test-early-' + T;
  await db('/rest/v1/events', { method: 'POST', body: JSON.stringify({ id: LATE, title: '오늘 강연', price: 60000, capacity: 5, starts_at: today }) });
  await db('/rest/v1/events', { method: 'POST', body: JSON.stringify({ id: EARLY, title: '다음 주 강연', price: 60000, capacity: 5, starts_at: new Date(Date.now() + 8 * 86400e3).toISOString() }) });
  const paidReg = (ev, u, o, key) => db('/rest/v1/registrations', { method: 'POST', body: JSON.stringify({
    event_id: ev, user_id: u.id, order_id: o, amount: 60000, status: 'paid', payment_key: key, hold_until: new Date().toISOString(), buyer_email: u.email, buyer_name: '시험' }) });
  await paidReg(LATE, c, 'ev-test-L-' + T, 'kL');
  r = await call(cancelApi, { headers: c.auth, body: { orderId: 'ev-test-L-' + T, confirm: true } });
  check('lecture-day cancel is refused', r.code === 409 && r.body.error === 'no_refund' && !cancels.includes('kL'), r);
  await paidReg(EARLY, d, 'ev-test-F-' + T, 'kF');
  r = await call(cancelApi, { headers: d.auth, body: { orderId: 'ev-test-F-' + T, confirm: true } });
  check('a week ahead: full refund without a partial amount', r.body.refund === 60000 && cancelBodies.kF && cancelBodies.kF.cancelAmount === undefined, { r, body: cancelBodies.kF });
  await paidReg(EARLY, e, 'ev-test-S-' + T, 'kS');
  r = await call(eventsAdmin, { headers: staff.auth, body: { orderId: 'ev-test-S-' + T, amount: 10000, reason: '시험 환불' } });
  reg = await row('ev-test-S-' + T);
  check('staff refund still works', r.body.ok && cancelBodies.kS.cancelAmount === 10000 && reg.refunded_amount === 10000, { r, reg });
  check('staff refund also emails the buyer', sentTo(e.email, '취소되었습니다').some((m) => m.html.includes('10,000원')));

  console.log('Support inquiries');
  r = await call(submit, { body: { category: 'payment', message: '결제 문의입니다' } });
  check('inquiry without login is refused', r.code === 401, r);
  r = await call(submit, { headers: e.auth, body: { category: 'nope', message: '결제 문의입니다' } });
  check('unknown topic is refused', r.code === 400, r);
  r = await call(submit, { headers: e.auth, body: { category: 'payment', message: '짧' } });
  check('too short message is refused', r.code === 400, r);
  r = await call(submit, { headers: e.auth, body: { category: 'payment', message: '결제 문의입니다' } });
  check('inquiry is accepted', r.code === 200 && /^[0-9A-F]{8}$/.test(r.body.ref), r);
  check('customer gets a receipt and staff a notice', sentTo(e.email, r.body.ref).length === 1 && sentTo(STAFF, r.body.ref).length === 1);
  for (let i = 0; i < 4; i++) await call(submit, { headers: e.auth, body: { category: 'other', message: '반복 문의 ' + i } });
  r = await call(submit, { headers: e.auth, body: { category: 'other', message: '여섯 번째 문의' } });
  check('sixth inquiry in a day is refused', r.code === 429, r);
  r = await call(supportAdmin, { method: 'GET', headers: e.auth });
  check('non-staff cannot open the inquiry list', r.code === 403, r);
} catch (error) {
  fail++;
  console.log('  FAIL tests stopped early: ' + error.message);
} finally {
  const cleaned = await db('/rest/v1/rpc/test_cleanup', { method: 'POST', body: '{}' });
  for (const u of users) await realFetch(U + '/auth/v1/admin/users/' + u.id, { method: 'DELETE', headers: H });
  console.log('\nCleanup: ' + JSON.stringify(cleaned) + ', users ' + users.length);
}
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
