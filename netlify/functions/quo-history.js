// quo-history.js — pulls the past text conversation with one customer from Quo (OpenPhone).
// POST { phone } → { messages: [{ id, direction, message, created_at, status }] }
// Read-only and live: nothing is stored. Auth: X-Admin-Token. Keys come from Netlify env only
// (OPENPHONE_API_KEY, OPENPHONE_PHONE_NUMBER = the NUI business line's phoneNumberId).
const { requireAdmin } = require('./utils/security');

const HEADERS = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const reply = (code, body) => ({ statusCode: code, headers: HEADERS, body: JSON.stringify(body) });

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return reply(405, { error: 'POST only' });
  const auth = requireAdmin(event);
  if (!auth.authorized) return reply(401, { error: auth.error });

  const key = process.env.OPENPHONE_API_KEY;
  const lineId = process.env.OPENPHONE_PHONE_NUMBER;
  if (!key || !lineId) return reply(500, { error: 'Quo is not set up on the server' });

  let phone;
  try { phone = JSON.parse(event.body || '{}').phone; } catch (e) { return reply(400, { error: 'Bad request' }); }
  const d = String(phone || '').replace(/\D/g, '');
  const e164 = d.length === 10 ? '+1' + d : d.length === 11 && d[0] === '1' ? '+' + d : null;
  if (!e164) return reply(400, { error: 'Needs a 10-digit US phone number' });

  const out = [];
  let token = null;
  try {
    for (let page = 0; page < 5; page++) {          // up to ~500 messages
      const q = new URLSearchParams({ phoneNumberId: lineId, maxResults: '100' });
      q.append('participants', e164);
      if (token) q.set('pageToken', token);
      const r = await fetch('https://api.openphone.com/v1/messages?' + q, { headers: { Authorization: key } });
      if (!r.ok) return reply(502, { error: 'Quo said no (' + r.status + ')' });
      const j = await r.json();
      (j.data || []).forEach((m) => out.push({
        id: m.id, direction: m.direction === 'incoming' ? 'inbound' : 'outbound',
        message: m.text || '', created_at: m.createdAt, status: m.status || null,
      }));
      token = j.nextPageToken;
      if (!token) break;
    }
  } catch (e) { return reply(502, { error: 'Could not reach Quo' }); }
  return reply(200, { messages: out });
};
