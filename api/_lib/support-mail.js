/* Support emails through Resend: a receipt to the customer and a notice to staff.
   Never throws: a failed email must not lose a stored inquiry. */
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nl = (s) => esc(s).replace(/\r?\n/g, '<br />');

const SUPPORT = () => process.env.SUPPORT_EMAIL || 'jun@btcmobick.org';

const LABELS = {
  ko: { payment: '결제', refund: '취소·환불', receipt: '영수증·증빙', transfer: '참석자 변경', account: '계정·로그인', other: '기타' },
  en: { payment: 'Payment', refund: 'Cancellation and refund', receipt: 'Receipts', transfer: 'Change of attendee', account: 'Account and sign-in', other: 'Other' }
};

function frame(label, title, inner) {
  return '<div style="background:#f5f5f2;padding:32px 16px;font-family:Pretendard,-apple-system,\'Apple SD Gothic Neo\',sans-serif;">' +
    '<div style="max-width:560px;margin:0 auto;background:#fff;">' +
    '<div style="background:#000;padding:24px 28px;"><span style="color:#C8FF34;font-size:20px;font-weight:700;">Metanomia</span></div>' +
    '<div style="padding:28px;">' +
    '<p style="margin:0 0 6px;font-size:12px;font-weight:700;letter-spacing:.12em;color:#4d6b00;">' + label + '</p>' +
    '<h1 style="margin:0 0 16px;font-size:22px;color:#151515;">' + title + '</h1>' + inner + '</div></div></div>';
}

function table(rows) {
  return '<table style="width:100%;border-collapse:collapse;font-size:15px;margin:0 0 20px;">' + rows.map(([k, v]) =>
    '<tr><td style="padding:10px 0;border-bottom:1px solid #e5e5e0;color:#666a72;width:96px;vertical-align:top;">' + k +
    '</td><td style="padding:10px 0;border-bottom:1px solid #e5e5e0;color:#151515;">' + v + '</td></tr>').join('') + '</table>';
}

async function send(body, key) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { ok: false, skipped: true };
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json', 'Idempotency-Key': key },
      body: JSON.stringify({ from: process.env.MAIL_FROM || 'Metanomia <lecture@metanomia.org>', ...body })
    });
    if (!res.ok) console.error('[support-mail] send failed', res.status, await res.text());
    return { ok: res.ok };
  } catch (error) {
    console.error('[support-mail] send error', error);
    return { ok: false };
  }
}

function receipt(q, lang) {
  const en = lang === 'en';
  const L = LABELS[en ? 'en' : 'ko'];
  const ref = q.id.slice(0, 8).toUpperCase();
  const rows = [[en ? 'Reference' : '접수 번호', esc(ref)], [en ? 'Topic' : '문의 유형', esc(L[q.category])]];
  if (q.order_id) rows.push([en ? 'Order no.' : '주문 번호', esc(q.order_id)]);
  rows.push([en ? 'Message' : '문의 내용', nl(q.message)]);
  const lead = en
    ? 'We have received your inquiry. We will reply to this email address within 5 business days (Korean business days).'
    : (q.name ? esc(q.name) + '님, ' : '') + '문의가 접수되었습니다. 영업일 기준 5일 안에 이 메일 주소로 답변드립니다.';
  const fine = en
    ? 'To add details, reply to this email. Business days exclude weekends and Korean public holidays.'
    : '내용을 덧붙이려면 이 메일에 회신해 주세요. 영업일은 주말과 공휴일을 제외한 날입니다.';
  return send({
    to: [q.email],
    reply_to: SUPPORT(),
    subject: en ? '[Metanomia] We received your inquiry (' + ref + ')' : '[메타노미아] 문의가 접수되었습니다 (' + ref + ')',
    html: frame(en ? 'SUPPORT' : 'SUPPORT', en ? 'Inquiry received' : '문의가 접수되었습니다',
      '<p style="margin:0 0 20px;font-size:15px;line-height:1.7;color:#151515;">' + lead + '</p>' + table(rows) +
      '<p style="margin:0;font-size:13px;line-height:1.7;color:#666a72;">' + fine + '</p>')
  }, 'inq-receipt-' + q.id);
}

function notice(q, adminUrl) {
  const ref = q.id.slice(0, 8).toUpperCase();
  const rows = [['접수 번호', esc(ref)], ['유형', esc(LABELS.ko[q.category])], ['보낸 사람', esc((q.name || '') + ' <' + q.email + '>')]];
  if (q.order_id) rows.push(['주문 번호', esc(q.order_id)]);
  rows.push(['내용', nl(q.message)]);
  return send({
    to: [SUPPORT()],
    reply_to: q.email,
    subject: '[문의 접수] ' + LABELS.ko[q.category] + ' · ' + (q.name || q.email) + ' (' + ref + ')',
    html: frame('NEW INQUIRY', '새 문의가 접수되었습니다',
      table(rows) + '<p style="margin:0 0 16px;font-size:14px;line-height:1.7;color:#151515;">이 메일에 회신하면 고객에게 바로 답변이 갑니다. 답변 후 관리 화면에서 상태를 바꿔 주세요.</p>' +
      '<a href="' + esc(adminUrl) + '" style="display:inline-block;background:#C8FF34;color:#000;text-decoration:none;font-weight:600;padding:12px 20px;">문의 관리 화면</a>')
  }, 'inq-notice-' + q.id);
}

module.exports = { receipt, notice, LABELS, send, SUPPORT };
