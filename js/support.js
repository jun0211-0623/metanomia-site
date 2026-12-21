/* Support page: inquiry form for signed-in visitors. The server stores the
   inquiry and sends the emails; see api/support/submit.js. */
import { signInWithGoogle } from '/js/auth.js';

const ko = document.documentElement.lang === 'ko';
const T = ko ? {
  signIn: '구글로 로그인하고 문의하기',
  needLogin: '문의하려면 먼저 로그인해 주세요.',
  who: (e) => '보내는 사람: ' + e,
  sending: '보내는 중',
  send: '문의 보내기',
  short: '문의 내용을 5자 이상 적어 주세요.',
  done: (ref) => '문의가 접수되었습니다. 접수 번호 ' + ref + '. 접수 확인 메일을 보냈고, 영업일 기준 2일 안에 답변드립니다.',
  errors: { too_many: '오늘은 문의를 더 보낼 수 없습니다. 메일로 연락해 주세요.', login_required: '로그인이 풀렸습니다. 다시 로그인해 주세요.' },
  fail: '보내지 못했습니다. 잠시 뒤 다시 시도하거나 메일로 연락해 주세요.'
} : {
  signIn: 'Sign in with Google to contact us',
  needLogin: 'Please sign in first to send a message.',
  who: (e) => 'From: ' + e,
  sending: 'Sending',
  send: 'Send message',
  short: 'Please write at least 5 characters.',
  done: (ref) => 'Your inquiry has been received (reference ' + ref + '). We have emailed you a confirmation and will reply within 2 business days.',
  errors: { too_many: 'You cannot send more messages today. Please email us instead.', login_required: 'You have been signed out. Please sign in again.' },
  fail: 'We could not send your message. Please try again later or email us.'
};

const $ = (id) => document.getElementById(id);
const form = $('ask');
let session = null;

function status(text, isError) {
  const el = $('spStatus');
  el.textContent = text;
  el.classList.toggle('is-error', !!isError);
  el.hidden = !text;
}

function render() {
  const signedIn = !!(session && session.user);
  $('spSignedIn').hidden = !signedIn;
  $('spLogin').hidden = signedIn;
  if (signedIn) $('spWho').textContent = T.who(session.user.email);
  else $('spLogin').textContent = T.signIn;
}

$('spLogin').addEventListener('click', () => {
  history.replaceState(null, '', location.pathname + '#ask');
  signInWithGoogle();
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!session) return status(T.needLogin, true);
  const message = form.message.value.trim();
  if (message.length < 5) return status(T.short, true);
  const btn = $('spSend');
  btn.disabled = true;
  btn.textContent = T.sending;
  status('');
  try {
    const res = await fetch('/api/support/submit', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ category: form.category.value, orderId: form.orderId.value, message, lang: ko ? 'ko' : 'en' })
    });
    const out = await res.json().catch(() => ({ ok: false }));
    if (out.ok) {
      form.message.value = '';
      form.orderId.value = '';
      status(T.done(out.ref));
    } else {
      status(T.errors[out.error] || T.fail, true);
    }
  } catch (error) {
    status(T.fail, true);
  }
  btn.disabled = false;
  btn.textContent = T.send;
});

document.addEventListener('mn:auth', (e) => {
  session = e.detail.session;
  render();
});
