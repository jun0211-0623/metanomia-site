/* Registration confirmation email through Resend. Never throws: a failed
   email must not undo a paid registration. */
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const { alertStaff } = require('./alert');
const won = (n) => Number(n).toLocaleString('ko-KR') + '원';

function when(iso) {
  if (!iso) return '추후 안내';
  return new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'long', timeStyle: 'short' });
}

function html({ name, title, startsAt, venue, amount, orderId, pageUrl, receiptUrl }, kind) {
  const remind = kind === 'remind';
  const row = (k, v) => '<tr><td style="padding:10px 0;border-bottom:1px solid #e5e5e0;color:#666a72;width:96px;">' + k +
    '</td><td style="padding:10px 0;border-bottom:1px solid #e5e5e0;color:#151515;">' + v + '</td></tr>';
  return '<div style="background:#f5f5f2;padding:32px 16px;font-family:Pretendard,-apple-system,\'Apple SD Gothic Neo\',sans-serif;">' +
    '<div style="max-width:560px;margin:0 auto;background:#fff;">' +
    '<div style="background:#000;padding:24px 28px;"><span style="color:#C8FF34;font-size:20px;font-weight:700;">Metanomia</span></div>' +
    '<div style="padding:28px;">' +
    '<p style="margin:0 0 6px;font-size:12px;font-weight:700;letter-spacing:.12em;color:#4d6b00;">' + (remind ? 'REMINDER' : 'REGISTRATION') + '</p>' +
    '<h1 style="margin:0 0 16px;font-size:22px;color:#151515;">' + (remind ? '내일 강연이 열립니다' : '강연 신청이 완료되었습니다') + '</h1>' +
    '<p style="margin:0 0 20px;font-size:15px;line-height:1.7;color:#151515;">' + esc(name || '') + (name ? '님, ' : '') +
    (remind ? '신청하신 메타노미아 강연이 내일 열립니다. 일시와 장소를 다시 확인해 주세요.</p>' : '메타노미아 강연에 신청해 주셔서 감사합니다. 신청 내용은 아래와 같습니다.</p>') +
    '<table style="width:100%;border-collapse:collapse;font-size:15px;margin-bottom:24px;">' +
    row('강연', esc(title)) + row('일시', esc(when(startsAt))) + row('장소', esc(venue || '추후 안내')) +
    row('결제 금액', esc(won(amount))) + row('주문 번호', esc(orderId)) +
    (receiptUrl ? row('영수증', '<a href="' + esc(receiptUrl) + '" style="color:#151515;">카드 전표·영수증 보기</a>') : '') + '</table>' +
    '<a href="' + esc(pageUrl) + '" style="display:inline-block;background:#C8FF34;color:#000;text-decoration:none;font-weight:600;padding:12px 20px;">강연 페이지에서 확인하기</a>' +
    '<p style="margin:24px 0 0;font-size:13px;line-height:1.7;color:#666a72;">취소·환불: 강연 7일 전까지 전액, 6일 전부터 1일 전까지 50%, 당일 환불 불가. ' +
    '메타노미아 사정으로 취소되거나 일시·장소가 바뀌면 전액 환불합니다. 강연 전날까지 참석자 변경을 신청할 수 있습니다.</p>' +
    '</div></div></div>';
}

async function send(info, kind) {
  const key = process.env.RESEND_API_KEY;
  if (!key || !info.to) return { ok: false, skipped: true };
  const remind = kind === 'remind';
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', 'Idempotency-Key': (remind ? 'remind-' : 'confirm-') + info.orderId },
      body: JSON.stringify({
        from: process.env.MAIL_FROM || 'Metanomia <lecture@metanomia.org>',
        to: [info.to],
        subject: (remind ? '[메타노미아] 내일 강연 안내: ' : '[메타노미아] 강연 신청이 완료되었습니다: ') + info.title,
        html: html(info, kind)
      })
    });
    if (!res.ok) {
      const detail = res.status + ' ' + (await res.text()).slice(0, 300);
      console.error('[mail] send failed', detail);
      await alertStaff('mail_failed', info.orderId, ['메일 종류: ' + (remind ? '강연 전날 안내' : '신청 확인'), '받는 사람: ' + info.to, '오류: ' + detail]);
    }
    return { ok: res.ok };
  } catch (error) {
    console.error('[mail] send error', error);
    await alertStaff('mail_failed', info.orderId, ['메일 종류: ' + (remind ? '강연 전날 안내' : '신청 확인'), '받는 사람: ' + info.to, '오류: ' + String(error.message || error)]);
    return { ok: false };
  }
}

const sendConfirmation = (info) => send(info, 'confirm');
const sendReminder = (info) => send(info, 'remind');

module.exports = { sendConfirmation, sendReminder };
