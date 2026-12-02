// call-token.js — lets a video call run inside our own /call page (Jitsi as a Service, 8x8 free plan).
// POST { room, host? } → { jaas: { appId, room, jwt, name } } or { fallback: true, reason }
//   host (with X-Admin-Token): Faren, as host, can share his screen. Any NUI room.
//   client (no token): only for a room on a booked meeting, from the day before to the day after the call.
// Free plan guard: the 8x8 free plan covers 25 people a month (Faren + 24 clients). Once 24 client calls have
// been joined this month, clients get { fallback: true } and the page opens the call on meet.jit.si instead,
// which is free with no limit. So this never costs money.
// Env: JAAS_APP_ID, JAAS_KEY_ID (the key's id from the 8x8 page), JAAS_PRIVATE_KEY (64-char unlock code for utils/jaas-key.enc.json, or the key file text).
// With those not set yet, everyone gets { fallback: true } and calls work exactly as before.
const crypto = require('crypto');
const { requireAdmin } = require('./utils/security');

const HEADERS = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const ROOM = /^NUI-[a-z0-9]{8}$/;
const FREE_CLIENTS = 24;
const TZ = 'America/Detroit';

function b64u(x) { return Buffer.from(x).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_'); }
function sign(appId, keyId, pem, user, room, moderator) {
  const now = Math.floor(Date.now() / 1000);
  const head = { alg: 'RS256', typ: 'JWT', kid: keyId.includes('/') ? keyId : `${appId}/${keyId}` };
  const body = {
    aud: 'jitsi', iss: 'chat', sub: appId, room, nbf: now - 10, exp: now + 4 * 3600,
    context: {
      user: { id: user.id, name: user.name, email: user.email || '', avatar: '', moderator: moderator ? 'true' : 'false' },
      // Paid extras stay off so the free plan never bills.
      features: { livestreaming: 'false', recording: 'false', transcription: 'false', 'outbound-call': 'false', 'sip-outbound-call': 'false' }
    }
  };
  const data = `${b64u(JSON.stringify(head))}.${b64u(JSON.stringify(body))}`;
  const sig = crypto.createSign('RSA-SHA256').update(data).sign(pem);
  return `${data}.${b64u(sig)}`;
}
// The 8x8 private key is too big for Netlify's 4KB function settings limit, so it ships encrypted
// in utils/jaas-key.enc.json and JAAS_PRIVATE_KEY holds only the 64-character unlock code.
// (A full PEM in JAAS_PRIVATE_KEY still works too.)
let _pem = null;
function jaasKey() {
  if (_pem !== null) return _pem;
  const v = String(process.env.JAAS_PRIVATE_KEY || '');
  if (v.includes('PRIVATE KEY')) return (_pem = v.replace(/\\n/g, '\n'));
  try {
    if (!/^[0-9a-f]{64}$/i.test(v)) return (_pem = '');
    const e = require('./utils/jaas-key.enc.json');
    const d = crypto.createDecipheriv('aes-256-gcm', Buffer.from(v, 'hex'), Buffer.from(e.iv, 'base64'));
    d.setAuthTag(Buffer.from(e.tag, 'base64'));
    _pem = Buffer.concat([d.update(Buffer.from(e.data, 'base64')), d.final()]).toString('utf8');
  } catch (err) { console.error('[call-token] key unlock failed'); _pem = ''; }
  return _pem;
}
function detroitToday() { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date()); }
function shift(ymd, n) { const d = new Date(ymd + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, headers: HEADERS, body: '{}' };
  const ok = (o) => ({ statusCode: 200, headers: HEADERS, body: JSON.stringify(o) });
  try {
    const b = JSON.parse(event.body || '{}');
    const room = String(b.room || '');
    if (!ROOM.test(room)) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'This link is not valid' }) };

    const appId = process.env.JAAS_APP_ID, keyId = process.env.JAAS_KEY_ID;
    const pem = jaasKey();
    if (!appId || !keyId || !pem.includes('PRIVATE KEY')) return ok({ fallback: true, reason: 'not_set_up' });

    if (b.host) {
      const auth = requireAdmin(event);
      if (!auth.authorized) return { statusCode: 401, headers: HEADERS, body: JSON.stringify({ error: 'Sign in to the back office first' }) };
      return ok({ jaas: { appId, room, name: 'Faren Young', jwt: sign(appId, keyId, pem, { id: 'nui-faren', name: 'Faren Young' }, '*', true) } });
    }

    const url = process.env.SUPABASE_URL || 'https://jcgvkyizoimwbolhfpta.supabase.co';
    const key = process.env.SUPABASE_SECRET_KEY_BACKOFFICE || process.env.SUPABASE_SERVICE_KEY;
    if (!key) return ok({ fallback: true, reason: 'no_db' });
    const h = { apikey: key, 'Content-Type': 'application/json' };
    if (key.startsWith('eyJ')) h.Authorization = `Bearer ${key}`;

    const rows = await fetch(`${url}/rest/v1/meetings?zoom_link=like.*r%3D${room}*&select=id,client_name,client_email,date,status,metadata&limit=1`, { headers: h }).then((r) => (r.ok ? r.json() : []));
    const m = Array.isArray(rows) && rows[0];
    if (!m) return ok({ fallback: true, reason: 'no_meeting' });
    const today = detroitToday();
    if (m.status === 'canceled' || !m.date || m.date < shift(today, -1) || m.date > shift(today, 1)) return ok({ fallback: true, reason: 'not_today' });

    const meta = m.metadata || {};
    if (!meta.jaas_joined_at) {
      // A client counts once a month on the free plan. Stop at 24 so Faren's own seat keeps it at 25.
      const month = today.slice(0, 7) + '-01';
      const used = await fetch(`${url}/rest/v1/meetings?metadata->>jaas_joined_at=gte.${month}&select=id`, { headers: { ...h, Prefer: 'count=exact', Range: '0-0' } });
      const total = Number(String(used.headers.get('content-range') || '').split('/')[1] || 0);
      if (total >= FREE_CLIENTS) return ok({ fallback: true, reason: 'free_limit' });
      await fetch(`${url}/rest/v1/meetings?id=eq.${m.id}`, { method: 'PATCH', headers: { ...h, Prefer: 'return=minimal' }, body: JSON.stringify({ metadata: { ...meta, jaas_joined_at: new Date().toISOString() } }) });
    }
    const name = String(m.client_name || 'Guest').slice(0, 60);
    return ok({ jaas: { appId, room, name, jwt: sign(appId, keyId, pem, { id: 'nui-meeting-' + m.id, name, email: m.client_email || '' }, '*', false) } });
  } catch (e) {
    console.error('[call-token]', e.message);
    return ok({ fallback: true, reason: 'error' });
  }
};
