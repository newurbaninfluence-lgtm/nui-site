// send-call-invite.js — owner-only. Prepares and sends the booking email for a video call on the calendar.
// POST { meeting_id, action }
//   'link'     make sure the meeting has its private call link, return { callUrl, hostUrl }
//   'preview'  return the email exactly as the client would get it (nothing is sent)
//   'send'     send it to the client's email and note it on the meeting
// Auth: X-Admin-Token. Nothing here sends on its own: every send is a tap by Faren.
const { requireAdmin } = require('./utils/security');
const { getBrand, getTransporter, getFromAddress } = require('./utils/agency-brand');
const invite = require('./utils/call-invite');

const HEADERS = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };

function dbHeaders(key) {
  const h = { apikey: key };
  if (key.startsWith('eyJ')) h.Authorization = `Bearer ${key}`;
  return h;
}
function fail(code, msg) { return Object.assign(new Error(msg), { code }); }

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, headers: HEADERS, body: '{}' };
  const auth = requireAdmin(event);
  if (!auth.authorized) return { statusCode: 401, headers: HEADERS, body: JSON.stringify({ error: auth.error }) };

  const url = process.env.SUPABASE_URL || 'https://jcgvkyizoimwbolhfpta.supabase.co';
  const key = process.env.SUPABASE_SECRET_KEY_BACKOFFICE || process.env.SUPABASE_SERVICE_KEY;
  if (!key) return { statusCode: 500, headers: HEADERS, body: JSON.stringify({ error: 'Database key is not set up' }) };
  const json = { ...dbHeaders(key), 'Content-Type': 'application/json' };

  try {
    const body = JSON.parse(event.body || '{}');
    const id = Number(body.meeting_id);
    if (!Number.isInteger(id) || id <= 0) throw fail(400, 'Missing meeting');
    const rows = await fetch(`${url}/rest/v1/meetings?id=eq.${id}&select=*`, { headers: json }).then(r => r.json());
    if (!Array.isArray(rows) || !rows.length) throw fail(404, 'Meeting not found');
    const m = rows[0];

    let link = m.zoom_link;
    if (!invite.roomFromLink(link)) {
      link = invite.clientLink(invite.makeRoom(), m.date, m.time, m.client_name);
      const r = await fetch(`${url}/rest/v1/meetings?id=eq.${id}`, { method: 'PATCH', headers: { ...json, Prefer: 'return=minimal' }, body: JSON.stringify({ zoom_link: link, updated_at: new Date().toISOString() }) });
      if (!r.ok) throw fail(500, 'Could not save the call link');
    }
    const hostUrl = invite.hostLink(invite.roomFromLink(link));

    if (body.action === 'link') return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ callUrl: link, hostUrl }) };

    if (!m.client_email) throw fail(400, 'This client has no email yet. Add one first.');
    const brand = await getBrand(null);
    const mail = invite.build({ name: m.client_name, date: m.date, time: m.time, callUrl: link, brand, manageUrl: invite.manageLink(m.id) });
    const cal = invite.ics({ id: m.id, date: m.date, time: m.time, callUrl: link });

    if (body.action === 'preview') {
      return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ to: m.client_email, subject: mail.subject, text: mail.text, html: mail.html, callUrl: link, hostUrl }) };
    }

    if (body.action === 'send') {
      await getTransporter(brand).sendMail({ from: getFromAddress(brand), to: m.client_email, subject: mail.subject, html: mail.html, text: mail.text, attachments: cal ? [cal] : [] });
      const now = new Date().toISOString();
      await fetch(`${url}/rest/v1/meetings?id=eq.${id}`, { method: 'PATCH', headers: { ...json, Prefer: 'return=minimal' }, body: JSON.stringify({ metadata: { ...(m.metadata || {}), invite_sent_at: now }, updated_at: now }) }).catch(() => {});
      await fetch(`${url}/rest/v1/communications`, { method: 'POST', headers: { ...json, Prefer: 'return=minimal' }, body: JSON.stringify({ channel: 'email', direction: 'outbound', subject: mail.subject, message: mail.text, metadata: { to: m.client_email, kind: 'call_invite', meeting_id: id }, created_at: now }) }).catch(() => {});
      return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ sent: true, to: m.client_email }) };
    }

    throw fail(400, 'Unknown action');
  } catch (e) {
    const smtp = /SMTP_NOT_CONFIGURED/.test(e.message || '');
    return { statusCode: smtp ? 503 : (e.code || 500), headers: HEADERS, body: JSON.stringify({ error: smtp ? 'Email sending is not set up on the server yet' : (e.message || 'Something went wrong') }) };
  }
};
