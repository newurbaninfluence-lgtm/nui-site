// manage-booking.js — a client changes or cancels their own booking from the private link in their confirmation.
// GET  ?m=ID&t=TOKEN                          → { meeting: { name, date, time, status } }
// POST { m, t, action:'cancel' }              → cancels it
// POST { m, t, action:'reschedule', date, time } → moves it (saved booking hours, 30 minutes from other calls)
// The token is signed from the meeting id (see utils/call-invite), so a link only works for its own booking.
const invite = require('./utils/call-invite');
const hours = require('./utils/booking-hours');
const { detroitMs } = require('./utils/detroit-time');
const { addHistory } = require('./utils/booking-history');

const H = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const out = (c, o) => ({ statusCode: c, headers: H, body: JSON.stringify(o) });

exports.handler = async (event) => {
  const url = process.env.SUPABASE_URL || 'https://jcgvkyizoimwbolhfpta.supabase.co';
  const key = process.env.SUPABASE_SECRET_KEY_BACKOFFICE || process.env.SUPABASE_SERVICE_KEY;
  if (!key) return out(500, { error: 'Not set up yet' });
  const h = { apikey: key, 'Content-Type': 'application/json' };
  if (key.startsWith('eyJ')) h.Authorization = `Bearer ${key}`;
  try {
    const q = event.queryStringParameters || {};
    const b = event.httpMethod === 'POST' ? JSON.parse(event.body || '{}') : {};
    const id = Number(b.m || q.m), token = b.t || q.t;
    if (!Number.isInteger(id) || id <= 0 || !invite.checkToken(id, token)) return out(403, { error: 'This link is not valid. Text (248) 487-8747 and we will help.' });
    const rows = await fetch(`${url}/rest/v1/meetings?id=eq.${id}&select=id,client_name,date,time,status,zoom_link,metadata`, { headers: h }).then((r) => r.json());
    const m = Array.isArray(rows) && rows[0];
    if (!m) return out(404, { error: 'Booking not found' });
    const view = { name: m.client_name, date: m.date, time: m.time, status: m.status };
    if (event.httpMethod === 'GET') return out(200, { meeting: view });
    if (event.httpMethod !== 'POST') return out(405, {});
    // Confirmed calls and requests still waiting for approval can both be changed or canceled.
    if (!['scheduled', 'confirmed', 'pending'].includes(m.status)) return out(409, { error: m.status === 'canceled' ? 'This booking is already canceled.' : 'This booking can no longer be changed.' });
    const start = detroitMs(m.date, m.time);
    if (start != null && start < Date.now()) return out(409, { error: 'This call time has passed.' });
    const patch = { updated_at: new Date().toISOString() };
    const meta = { ...(m.metadata || {}) };
    if (b.action === 'cancel') {
      patch.status = 'canceled'; meta.canceled_by = 'client'; meta.canceled_at = patch.updated_at;
      Object.assign(meta, addHistory(meta, 'canceled', 'client', { date: m.date, time: m.time, was: m.status }));
    } else if (b.action === 'reschedule') {
      const date = String(b.date || ''), time = String(b.time || '');
      const ms = detroitMs(date, time);
      const why = ms == null ? 'Pick one of the times shown.' : await hours.problem(date, time);
      if (why) return out(400, { error: why });
      const day = await fetch(`${url}/rest/v1/meetings?date=eq.${date}&status=in.(scheduled,confirmed,pending)&id=neq.${id}&select=time`, { headers: h }).then((r) => r.json());
      if (Array.isArray(day) && invite.tooClose(day.map((d) => d.time), time)) return out(409, { error: 'That time was just taken. Pick another.' });
      patch.date = date; patch.time = time; meta.rescheduled_at = patch.updated_at;
      Object.assign(meta, addHistory(meta, 'rescheduled', 'client', { from: { date: m.date, time: m.time }, to: { date, time }, was: m.status }));
      const room = invite.roomFromLink(m.zoom_link);
      if (room) patch.zoom_link = invite.clientLink(room, date, time, m.client_name); // the call page shows the new time
      delete meta.rem24; delete meta.rem1; // reminders start over for the new time
    } else return out(400, { error: 'Unknown action' });
    patch.metadata = meta;
    const r = await fetch(`${url}/rest/v1/meetings?id=eq.${id}`, { method: 'PATCH', headers: { ...h, Prefer: 'return=representation' }, body: JSON.stringify(patch) });
    if (!r.ok) return out(500, { error: 'Could not save. Try again or text (248) 487-8747.' });
    const upd = (await r.json())[0] || {};
    return out(200, { ok: true, meeting: { name: upd.client_name, date: upd.date, time: upd.time, status: upd.status } });
  } catch (e) {
    console.error('[manage-booking]', e.message);
    return out(500, { error: 'Something went wrong. Text (248) 487-8747.' });
  }
};
