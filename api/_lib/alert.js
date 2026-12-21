/* Email to staff when a payment needs a person to look at it: an automatic
   cancel, a payment that could not be matched, or a customer email that failed.
   Without this these cases only reach the server log. Never throws. */
const { send, SUPPORT } = require('./support-mail');

const TITLES = {
  late_recorded: '결제 누락분 자동 기록',
  auto_cancelled: '결제 자동 취소',
  needs_review: '결제 확인 필요',
  cancel_failed: '자동 취소 실패(직접 취소 필요)',
  mail_failed: '고객 메일 발송 실패',
  mismatch: '결제 대조 불일치'
};

async function alertStaff(kind, orderId, lines) {
  console.error('[alert]', kind, orderId, lines.join(' | '));
  try {
    return await send({
      to: [SUPPORT()],
      subject: '[메타노미아 알림] ' + (TITLES[kind] || kind) + ': ' + orderId,
      text: ['주문 번호: ' + orderId].concat(lines, ['', '관리자 화면: https://metanomia.org/ko/lecture-admin', '토스페이먼츠 상점관리자: https://app.tosspayments.com']).join('\n')
    }, 'alert-' + kind + '-' + orderId);
  } catch (error) {
    console.error('[alert] failed', error);
    return { ok: false };
  }
}

module.exports = { alertStaff };
