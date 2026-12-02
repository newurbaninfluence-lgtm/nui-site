// utils/call-invite.js — the booking email a client gets for a video call, and the room link behind it.
// Used by save-booking (client booked on the public page) and send-call-invite (Faren taps Send).
const crypto = require('crypto');
const SITE = 'https://newurbaninfluence.com';
const { detroitMs } = require('./detroit-time');

// Each call is 15 minutes and we keep 15 minutes free after it, so two calls must start at least 30 minutes apart.
const CALL_MIN = 15, GAP_MIN = 15;
function clock(time) {
  const m = String(time || '').trim().match(/^(\d{1,2}):?(\d{2})?\s*(am|pm)?$/i);
  if (!m) return null;
  let h = Number(m[1]); const ap = (m[3] || '').toLowerCase();
  if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0;
  return h * 60 + Number(m[2] || 0);
}
function tooClose(takenTimes, time) {
  const t = clock(time); if (t == null) return false;
  return (takenTimes || []).some((x) => { const o = clock(x); return o != null && Math.abs(o - t) < CALL_MIN + GAP_MIN; });
}
// Booking hours (Detroit time), same as assets/js/booking-hours.js on the pages:
// Tuesday to Thursday, day starts 9:00 AM to 3:30 PM, night starts 11:00 PM to 1:30 AM (after midnight = Wed to Fri),
// on the half hour, and at least 3 hours from now.
const NOTICE_MIN = 180;
function slotProblem(date, time) {
  const t = clock(time), ms = detroitMs(date, time);
  if (t == null || ms == null || t % 30 !== 0) return 'Pick one of the times shown.';
  const w = new Date(String(date).slice(0, 10) + 'T12:00:00Z').getUTCDay();
  const day = t >= 9 * 60 && t <= 15 * 60 + 30 && w >= 2 && w <= 4;
  const late = t >= 23 * 60 && w >= 2 && w <= 4;
  const early = t <= 90 && w >= 3 && w <= 5;
  if (!day && !late && !early) return 'Calls are Tuesday to Thursday, 9 AM to 4 PM or 11 PM to 2 AM Detroit time.';
  if (ms < Date.now() + NOTICE_MIN * 60000) return 'Pick a time at least 3 hours from now.';
  return '';
}

// Private link to change or cancel one booking. Signed, so it cannot be guessed. Needs ADMIN_SECRET.
function manageToken(id) {
  const k = process.env.ADMIN_SECRET; if (!k || !id) return '';
  return crypto.createHmac('sha256', k).update('manage:' + id).digest('hex').slice(0, 32);
}
function manageLink(id) { const t = manageToken(id); return t ? `${SITE}/manage?m=${encodeURIComponent(id)}&t=${t}` : ''; }
function checkToken(id, t) {
  const e = manageToken(id), g = String(t || '');
  return !!e && e.length === g.length && crypto.timingSafeEqual(Buffer.from(e), Buffer.from(g));
}

// Calendar file (.ics) so the call lands on the client's own calendar.
function ics({ id, date, time, name, callUrl }) {
  const start = detroitMs(date, time); if (start == null) return null;
  const f = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const esc2 = (x) => String(x).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  const body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//New Urban Influence//Booking//EN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
    `UID:nui-${id || start}@newurbaninfluence.com`, `DTSTAMP:${f(Date.now())}`, `DTSTART:${f(start)}`, `DTEND:${f(start + CALL_MIN * 60000)}`,
    'SUMMARY:' + esc2('Call with Faren Young, New Urban Influence'),
    'DESCRIPTION:' + esc2(`Join here at your call time: ${callUrl}`), 'URL:' + callUrl, 'LOCATION:' + esc2(callUrl),
    'BEGIN:VALARM', 'TRIGGER:-PT15M', 'ACTION:DISPLAY', 'DESCRIPTION:Call with New Urban Influence in 15 minutes', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'];
  return { filename: 'nui-call.ics', content: body.join('\r\n'), contentType: 'text/calendar; charset=utf-8; method=PUBLISH' };
}

function makeRoom() {
  const b = crypto.randomBytes(8);
  let s = '';
  for (const x of b) s += (x % 36).toString(36);
  return 'NUI-' + s;
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// "Thursday, Dec 3 at 2:00 PM" from a YYYY-MM-DD date and a time string.
function whenText(date, time) {
  if (!date) return '';
  const d = new Date(String(date).slice(0, 10) + 'T12:00:00Z');
  if (isNaN(d)) return '';
  const day = d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });
  return time ? `${day} at ${time}` : day;
}

// The link the client opens: our branded page, which leads to the private room.
// Her first name rides along so the page can greet her by name.
function clientLink(room, date, time, name) {
  const w = whenText(date, time);
  const first = String(name || '').trim().split(/\s+/)[0].replace(/[^\p{L}'-]/gu, '').slice(0, 30);
  return `${SITE}/call?r=${encodeURIComponent(room)}${w ? '&when=' + encodeURIComponent(w) : ''}${first ? '&n=' + encodeURIComponent(first) : ''}`;
}

// The page Faren opens himself, as host (he can share his screen there).
function hostLink(room) { return `${SITE}/call?r=${encodeURIComponent(room)}&host=1`; }

function roomFromLink(link) {
  const m = /[?&]r=(NUI-[a-z0-9]{8})/.exec(String(link || ''));
  return m ? m[1] : null;
}

function build({ name, date, time, callUrl, brand, manageUrl }) {
  const first = String(name || '').trim().split(/\s+/)[0] || 'there';
  const when = whenText(date, time);
  const logo = (brand && brand.logo_url) || `${SITE}/logo-nav-cropped.png`;
  const phone = (brand && brand.company_phone) || '(248) 487-8747';
  const subject = when ? `Your call with New Urban Influence: ${when}` : 'Your call with New Urban Influence';
  const text = [
    `Hi ${first},`, '',
    when ? `Your call with Faren Young is booked for ${when} (Detroit time, Eastern).` : 'Your call with Faren Young is booked.', '',
    `Join here at your call time: ${callUrl}`, '',
    'It works on a phone or a computer. No account and no download. If you are early, wait in the room until Faren joins.', '',
    manageUrl ? `Need to change the time or cancel? ${manageUrl}` : `Need to change the time? Text ${phone}.`, `Questions? Text ${phone}.`, '', 'New Urban Influence'
  ].join('\n');
  const html = `<!doctype html><html><body style="margin:0;background:#ffffff;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#ffffff;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="560" cellspacing="0" cellpadding="0" style="max-width:560px;width:100%;font-family:Arial,Helvetica,sans-serif;color:#111111;">
<tr><td style="background:#000000;padding:20px 24px;border-radius:12px 12px 0 0;"><img src="${esc(logo)}" alt="New Urban Influence" height="34" style="display:block;height:34px;"></td></tr>
<tr><td style="border:1px solid #dddddd;border-top:0;border-radius:0 0 12px 12px;padding:28px 24px;">
<p style="margin:0 0 16px;font-size:17px;">Hi ${esc(first)},</p>
<p style="margin:0 0 6px;font-size:17px;">Your call with Faren Young is booked for:</p>
<p style="margin:0 0 4px;font-size:24px;font-weight:700;">${esc(when || 'the time we agreed on')}</p>
<p style="margin:0 0 24px;font-size:15px;">Detroit time (Eastern)</p>
<p style="margin:0 0 24px;"><a href="${esc(callUrl)}" style="display:inline-block;background:#D90429;color:#ffffff;text-decoration:none;font-weight:700;font-size:18px;padding:14px 28px;border-radius:10px;">Join the call</a></p>
<p style="margin:0 0 12px;font-size:16px;">Open that button at your call time. It works on a phone or a computer, with no account and no download. If you are early, wait in the room until Faren joins.</p>
<p style="margin:0 0 20px;font-size:16px;">If the button does not work, copy this link: <br><a href="${esc(callUrl)}" style="color:#111111;word-break:break-all;">${esc(callUrl)}</a></p>
<p style="margin:0 0 8px;font-size:16px;">${manageUrl ? `Need to change the time or cancel? <a href="${esc(manageUrl)}" style="color:#111111;font-weight:700;">Change or cancel your booking</a>.` : 'Need to change the time?'} Questions? Text ${esc(phone)}.</p>
<p style="margin:0;font-size:14px;">A calendar file is attached so the call lands on your calendar.</p>
</td></tr>
<tr><td style="padding:14px 4px;font-size:13px;color:#444444;">New Urban Influence. Designing Culture. Building Influence.</td></tr>
</table></td></tr></table></body></html>`;
  return { subject, text, html };
}

module.exports = { tooClose, slotProblem, manageLink, manageToken, checkToken, ics, CALL_MIN, makeRoom, whenText, clientLink, hostLink, roomFromLink, build, SITE };
