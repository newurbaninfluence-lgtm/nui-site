// booking-notify.js — the texts and emails a client gets about a booking from the public page.
//   requested(m) → "we got your request, waiting for approval" (no call link yet)
//   confirmed(m) → "you're booked" with the call link, change/cancel link and calendar file
//   declined(m)  → "that time won't work, pick another"
// Texts go from the NUI business line (Quo). Each send is logged to communications.
// log(row) is passed in by the caller so this file never needs a database key of its own.
const invite = require('./call-invite');
const { getBrand, getTransporter, getFromAddress } = require('./agency-brand');

const PHONE = '(248) 487-8747';
const first = (name) => String(name || '').trim().split(/\s+/)[0] || 'there';
function e164(p) {
  const d = String(p || '').replace(/\D/g, '');
  return d.length === 10 ? '+1' + d : (d.length === 11 && d[0] === '1' ? '+' + d : '');
}

async function text(m, body, kind, log) {
  const to = e164(m.client_phone);
  if (!to || !process.env.OPENPHONE_API_KEY || !process.env.OPENPHONE_PHONE_NUMBER) return false;
  try {
    const r = await fetch('https://api.openphone.com/v1/messages', {
      method: 'POST',
      headers: { Authorization: process.env.OPENPHONE_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: body, to: [to], from: process.env.OPENPHONE_PHONE_NUMBER })
    });
    if (!r.ok) throw new Error('Quo ' + r.status);
    await log({ channel: 'sms', direction: 'outbound', message: body, status: 'sent', metadata: { to, kind, meeting_id: m.id }, created_at: new Date().toISOString() });
    return true;
  } catch (e) { console.warn('[booking-notify] text failed:', e.message); return false; }
}

async function email(m, mail, kind, log, attachments) {
  if (!m.client_email) return false;
  try {
    const brand = await getBrand(null);
    await getTransporter(brand).sendMail({ from: getFromAddress(brand), to: m.client_email, subject: mail.subject, html: mail.html, text: mail.text, attachments: attachments || [] });
    await log({ channel: 'email', direction: 'outbound', subject: mail.subject, message: mail.text, metadata: { to: m.client_email, kind, meeting_id: m.id }, created_at: new Date().toISOString() });
    return true;
  } catch (e) { console.warn('[booking-notify] email failed:', e.message); return false; }
}

function plainMail(subject, lines) {
  const safe = lines.map((l) => String(l).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])));
  const html = `<!doctype html><html><body style="margin:0;background:#ffffff;"><div style="max-width:520px;margin:0 auto;padding:32px 24px;font:16px/1.6 -apple-system,Helvetica,Arial,sans-serif;color:#111;">`
    + safe.map((l) => `<p style="margin:0 0 14px;">${l}</p>`).join('') + `</div></body></html>`;
  return { subject, text: lines.join('\n\n'), html };
}

async function requested(m, log) {
  const when = invite.whenText(m.date, m.time);
  const manage = invite.manageLink(m.id);
  const sms = `Hi ${first(m.client_name)}, we got your request for a call with New Urban Influence on ${when} (Detroit time). It's waiting for approval. You'll get a text with your call link once it's confirmed.${manage ? ' Change or cancel: ' + manage : ''} Questions? Text or call ${PHONE}.`;
  const mail = plainMail(`Request received: ${when}`, [
    `Hi ${first(m.client_name)},`,
    `We got your request for a call with New Urban Influence on ${when} (Detroit time).`,
    `It's waiting for approval. Once it's confirmed you'll get your call link by text and email.`,
    manage ? `Need to change or cancel? ${manage}` : '',
    `Questions? Text or call ${PHONE}.`
  ].filter(Boolean));
  const [textSent, emailSent] = await Promise.all([text(m, sms, 'booking_request', log), email(m, mail, 'booking_request', log)]);
  return { textSent, emailSent };
}

async function confirmed(m, log) {
  const when = invite.whenText(m.date, m.time);
  const manage = invite.manageLink(m.id);
  let emailSent = false;
  if (m.client_email && m.zoom_link) {
    const brand = await getBrand(null).catch(() => null);
    const mail = invite.build({ name: m.client_name, date: m.date, time: m.time, callUrl: m.zoom_link, brand, manageUrl: manage });
    const cal = invite.ics({ id: m.id, date: m.date, time: m.time, callUrl: m.zoom_link });
    emailSent = await email(m, mail, 'call_invite', log, cal ? [cal] : []);
  }
  const link = m.zoom_link ? ` Join the call here: ${m.zoom_link}` : '';
  const sms = `Hi ${first(m.client_name)}, you're confirmed with New Urban Influence on ${when} (Detroit time).${link}${manage ? ' Change or cancel: ' + manage : ''} Questions? Text or call ${PHONE}.`;
  const textSent = await text(m, sms, 'call_invite', log);
  return { textSent, emailSent };
}

async function declined(m, log) {
  const when = invite.whenText(m.date, m.time);
  const sms = `Hi ${first(m.client_name)}, sorry, ${when} won't work on our end. Please pick another time here: ${invite.SITE}/book Questions? Text or call ${PHONE}.`;
  const mail = plainMail('Please pick another time', [
    `Hi ${first(m.client_name)},`,
    `Sorry, ${when} won't work on our end.`,
    `Please pick another time here: ${invite.SITE}/book`,
    `Questions? Text or call ${PHONE}.`
  ]);
  const [textSent, emailSent] = await Promise.all([text(m, sms, 'booking_declined', log), email(m, mail, 'booking_declined', log)]);
  return { textSent, emailSent };
}

// Statuses that hold a time slot: booked calls (scheduled, or confirmed by the client) and requests waiting for approval.
const HOLDS = 'in.(scheduled,confirmed,pending)';

module.exports = { requested, confirmed, declined, HOLDS };
