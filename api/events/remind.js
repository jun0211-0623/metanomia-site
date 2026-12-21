/* Daily Vercel cron (vercel.json, 09:00 KST): emails everyone with a paid seat
   for a lecture that starts tomorrow (Korea time). Each registration is sent
   once; reminded_at records it, so a rerun the same day sends nothing new. */
const { rest } = require('../_lib/staff');
const { sendReminder } = require('../_lib/mail');

const DAY = 86400000;
const KST = 9 * 3600000;

// Start and end of tomorrow in Korea, as ISO strings.
function tomorrowKst(now = Date.now()) {
  const startOfTodayKst = Math.floor((now + KST) / DAY) * DAY - KST;
  return [new Date(startOfTodayKst + DAY).toISOString(), new Date(startOfTodayKst + 2 * DAY).toISOString()];
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const e = process.env;
  // Vercel sends "Authorization: Bearer <CRON_SECRET>" to cron paths.
  if (!e.CRON_SECRET || req.headers.authorization !== 'Bearer ' + e.CRON_SECRET) return res.status(401).json({ ok: false });
  if (!(e.SUPABASE_URL && e.SUPABASE_SECRET_KEY)) return res.status(500).json({ ok: false, error: 'server_not_configured' });

  const [from, to] = tomorrowKst();
  const rows = await rest('registrations?status=eq.paid&reminded_at=is.null' +
    '&select=order_id,buyer_email,buyer_name,amount,receipt_url,events!inner(title,starts_at,venue)' +
    '&events.starts_at=gte.' + encodeURIComponent(from) + '&events.starts_at=lt.' + encodeURIComponent(to));

  let sent = 0, failed = 0;
  for (const r of rows) {
    const out = await sendReminder({
      to: r.buyer_email, name: r.buyer_name, amount: r.amount, orderId: r.order_id,
      title: r.events.title, startsAt: r.events.starts_at, venue: r.events.venue, receiptUrl: r.receipt_url,
      pageUrl: 'https://metanomia.org/ko/lecture-draft'
    });
    if (!out.ok) { failed++; continue; }
    await rest('registrations?order_id=eq.' + encodeURIComponent(r.order_id),
      { method: 'PATCH', body: JSON.stringify({ reminded_at: new Date().toISOString() }) });
    sent++;
  }
  console.log('[events/remind]', from, rows.length, 'due', sent, 'sent', failed, 'failed');
  return res.status(200).json({ ok: true, due: rows.length, sent, failed });
};

module.exports.tomorrowKst = tomorrowKst;
