// calendar-data.js — owner-only. One feed for the Calendar: booked calls, follow-ups, website payments due,
// scheduled posts, and your own blocked time and reminders.
// GET ?from=YYYY-MM-DD&to=YYYY-MM-DD → { events: [{ id, date, time, kind, title, note, ref }] }
// POST { action:'add_event', title, kind:'block'|'reminder', date, time?, note? } | { action:'delete_event', id }
//      { action:'add_meeting', name, email?, phone?, service?, date, time, type:'video'|'phone' } → { meeting }  (no email goes out here)
//      { action:'no_show', id } | { action:'send_rebook', id }   (the rebook text only goes when you tap it)
//      { action:'confirm_booking', id } | { action:'decline_booking', id }   (public bookings wait as 'pending' until you tap one)
// Auth: X-Admin-Token.
const { requireAdmin } = require('./utils/security');

const HEADERS = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TZ = 'America/Detroit';

function dbHeaders(key) { const h = { apikey: key }; if (key.startsWith('eyJ')) h.Authorization = `Bearer ${key}`; return h; }
// Short plain-words record of what happened to a booking, for the calendar card.
function historyNote(meta) {
  const h = (meta && Array.isArray(meta.history)) ? meta.history : [];
  const moves = h.filter((e) => e.action === 'rescheduled'), last = h[h.length - 1];
  if (!last) return '';
  const words = { requested: 'requested', rebooked: 'booked again', confirmed: 'you confirmed', client_confirmed: 'they confirmed (texted YES)', declined: 'you declined', rescheduled: 'they moved it', canceled: 'they canceled' };
  const when = new Date(last.at).toLocaleString('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const from = last.action === 'rescheduled' && last.from ? ` from ${last.from.date} ${last.from.time}` : '';
  return `${moves.length ? 'Changed ' + moves.length + 'x. ' : ''}Last: ${words[last.action] || last.action}${from} (${when})`;
}
function fail(code, msg) { return Object.assign(new Error(msg), { code }); }
const str = (v, n) => (v == null ? '' : String(v).trim().slice(0, n));
function localParts(iso) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  const h = Number(p.hour);
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${((h + 11) % 12) + 1}:${p.minute} ${h >= 12 ? 'PM' : 'AM'}` };
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'GET' && event.httpMethod !== 'POST') return { statusCode: 405, headers: HEADERS, body: '{}' };
  const auth = requireAdmin(event);
  if (!auth.authorized) return { statusCode: 401, headers: HEADERS, body: JSON.stringify({ error: auth.error }) };
  const url = process.env.SUPABASE_URL || 'https://jcgvkyizoimwbolhfpta.supabase.co';
  const key = process.env.SUPABASE_SECRET_KEY_BACKOFFICE || process.env.SUPABASE_SERVICE_KEY;
  if (!key) return { statusCode: 500, headers: HEADERS, body: JSON.stringify({ error: 'Database key is not set up' }) };
  const json = { ...dbHeaders(key), 'Content-Type': 'application/json' };
  async function db(path, opts) {
    const r = await fetch(`${url}/rest/v1/${path}`, { ...opts, headers: { ...json, ...(opts && opts.headers) } });
    if (!r.ok) throw fail(500, `Database error (${r.status})`);
    return r.status === 204 ? null : r.json();
  }
  const ok = (o) => ({ statusCode: 200, headers: HEADERS, body: JSON.stringify(o) });

  try {
    if (event.httpMethod === 'GET') {
      const q = event.queryStringParameters || {};
      if (!DATE.test(q.from || '') || !DATE.test(q.to || '')) throw fail(400, 'Bad dates');
      const f = q.from, t = q.to;
      const fIso = `${f}T00:00:00Z`, tIso = `${t}T23:59:59Z`;
      const settle = (p) => p.catch(() => []);
      const [meet, rem, sites, posts, hpost, custom] = await Promise.all([
        settle(db(`meetings?date=gte.${f}&date=lte.${t}&select=id,client_name,client_phone,client_email,date,time,status,type,service,zoom_link,metadata&order=date.asc`)),
        settle(db(`crm_reminders?due_on=gte.${f}&due_on=lte.${t}&done=eq.false&select=id,customer_name,due_on,note`)),
        settle(db(`client_sites?select=id,site_name,client_name,next_due_date,monthly_fee,monthly_rate,list_price,billing_status&next_due_date=gte.${f}&next_due_date=lte.${t}`)),
        settle(db(`scheduled_posts?scheduled_for=gte.${fIso}&scheduled_for=lte.${tIso}&select=id,caption,platform,scheduled_for,status`)),
        settle(db(`hideaway_social_posts?scheduled_at=gte.${fIso}&scheduled_at=lte.${tIso}&select=id,caption,platforms,scheduled_at,status`)),
        settle(db(`cal_events?starts_at=gte.${fIso}&starts_at=lte.${tIso}&select=*`)),
      ]);
      const ev = [];
      meet.forEach((m) => ev.push({ id: m.id, kind: m.status === 'no_show' ? 'noshow' : m.status === 'pending' ? 'pending' : (m.status === 'canceled' || m.status === 'declined') ? 'canceled' : 'call', date: m.date, time: m.time || '', title: 'Call with ' + (m.client_name || 'new contact'), note: [m.service, m.client_phone, historyNote(m.metadata)].filter(Boolean).join(' · '), ref: { phone: m.client_phone || '', email: m.client_email || '', type: m.type === 'phone' ? 'phone' : 'video', status: m.status, link: m.zoom_link || '' } }));
      rem.forEach((r) => ev.push({ id: r.id, kind: 'followup', date: r.due_on, time: '', title: 'Follow up with ' + (r.customer_name || 'customer'), note: r.note || '' }));
      sites.forEach((s) => { const amt = Number(s.monthly_fee || s.monthly_rate || 0); ev.push({ id: s.id, kind: 'payment', date: s.next_due_date, time: '', title: 'Website payment due: ' + (s.client_name || s.site_name), note: (s.site_name || '') + (amt ? ' · $' + amt : '') }); });
      posts.forEach((p) => { const l = localParts(p.scheduled_for); ev.push({ id: p.id, kind: 'post', date: l.date, time: l.time, title: 'Post to ' + (p.platform || 'social'), note: String(p.caption || '').slice(0, 100) }); });
      hpost.forEach((p) => { const l = localParts(p.scheduled_at); ev.push({ id: p.id, kind: 'post', date: l.date, time: l.time, title: 'Hideaway post', note: String(p.caption || '').slice(0, 100) }); });
      custom.forEach((c) => { const l = localParts(c.starts_at); ev.push({ id: c.id, kind: c.kind === 'reminder' ? 'reminder' : 'block', date: l.date, time: c.all_day ? '' : l.time, title: c.title, note: c.note || '', own: true }); });
      // Free video plan: 24 client calls a month in our own call room (see call-token.js).
      let calls = null;
      if (process.env.JAAS_APP_ID) {
        const month = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date()).slice(0, 7) + '-01';
        const r = await fetch(`${url}/rest/v1/meetings?metadata->>jaas_joined_at=gte.${month}&select=id`, { headers: { ...json, Prefer: 'count=exact', Range: '0-0' } }).catch(() => null);
        if (r && r.ok) calls = { used: Number(String(r.headers.get('content-range') || '').split('/')[1] || 0), free: 24 };
      }
      return ok({ events: ev, calls });
    }

    const b = JSON.parse(event.body || '{}');
    if (b.action === 'add_event') {
      const title = str(b.title, 120); if (!title) throw fail(400, 'Give it a name');
      if (!DATE.test(str(b.date, 10))) throw fail(400, 'Pick a date');
      const kind = b.kind === 'reminder' ? 'reminder' : 'block';
      const tm = String(b.time || '').match(/^(\d{1,2}):(\d{2})$/);
      const ms = require('./utils/detroit-time').detroitMs(b.date, tm ? b.time : '12:00');
      if (ms == null) throw fail(400, 'Bad time');
      const row = await db('cal_events', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ title, kind, starts_at: new Date(ms).toISOString(), all_day: !tm, note: str(b.note, 500) || null }) });
      return ok({ event: row[0] });
    }
    if (b.action === 'add_meeting') {
      const name = str(b.name, 120); if (!name) throw fail(400, 'Add the client name');
      const email = str(b.email, 200).toLowerCase();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw fail(400, 'That email does not look right');
      const phone = str(b.phone, 40);
      if (!DATE.test(str(b.date, 10))) throw fail(400, 'Pick a date');
      const tm = String(b.time || '').match(/^(\d{1,2}):(\d{2})$/);
      if (!tm) throw fail(400, 'Pick a time');
      const h = Number(tm[1]);
      const time = `${((h + 11) % 12) + 1}:${tm[2]} ${h >= 12 ? 'PM' : 'AM'}`;
      const type = b.type === 'phone' ? 'phone' : 'zoom';
      if (type === 'phone' && !phone) throw fail(400, 'A phone call needs her phone number');
      const taken = await db(`meetings?date=eq.${b.date}&time=eq.${encodeURIComponent(time)}&status=in.(scheduled,confirmed,pending)&select=id`);
      if (taken.length) throw fail(409, `You already have a call at ${time} that day`);
      const invite = require('./utils/call-invite');
      const row = { client_name: name, client_email: email || null, client_phone: phone || null, service: str(b.service, 120) || null, type, date: b.date, time, status: 'scheduled', source: 'manual', created_at: new Date().toISOString() };
      if (type === 'zoom') row.zoom_link = invite.clientLink(invite.makeRoom(), b.date, time, name);
      const saved = await db('meetings', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(row) });
      return ok({ meeting: { id: saved[0].id, name, email, date: b.date, time, type: type === 'zoom' ? 'video' : 'phone', link: row.zoom_link || '' } });
    }
    if (b.action === 'delete_event') {
      if (!UUID.test(String(b.id || ''))) throw fail(400, 'Missing event');
      await db(`cal_events?id=eq.${b.id}`, { method: 'DELETE' });
      return ok({ ok: true });
    }
    if (b.action === 'confirm_booking' || b.action === 'decline_booking') {
      const id = Number(b.id); if (!Number.isInteger(id) || id <= 0) throw fail(400, 'Missing call');
      const m = (await db(`meetings?id=eq.${id}&select=id,client_name,client_phone,client_email,date,time,status,zoom_link,metadata`))[0];
      if (!m) throw fail(404, 'Call not found');
      if (m.status !== 'pending') throw fail(409, m.status === 'canceled' ? 'They already canceled this one.' : m.status === 'scheduled' ? 'This call is already confirmed.' : 'This booking is no longer waiting for approval.');
      const confirm = b.action === 'confirm_booking';
      const now = new Date().toISOString();
      const meta = require('./utils/booking-history').addHistory({ ...(m.metadata || {}), [confirm ? 'confirmed_at' : 'declined_at']: now }, confirm ? 'confirmed' : 'declined', 'owner', { date: m.date, time: m.time });
      const upd = await db(`meetings?id=eq.${id}&status=eq.pending`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ status: confirm ? 'scheduled' : 'declined', metadata: meta, updated_at: now }) });
      if (!upd || !upd.length) throw fail(409, 'This booking changed just now. Refresh and try again.');
      const notify = require('./utils/booking-notify');
      const log = (row) => db('communications', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(row) }).catch(() => {});
      const sent = confirm ? await notify.confirmed(m, log) : await notify.declined(m, log);
      return ok({ ok: true, status: confirm ? 'scheduled' : 'declined', textSent: sent.textSent, emailSent: sent.emailSent });
    }
    if (b.action === 'no_show' || b.action === 'send_rebook') {
      const id = Number(b.id); if (!Number.isInteger(id) || id <= 0) throw fail(400, 'Missing call');
      const m = (await db(`meetings?id=eq.${id}&select=id,client_name,client_phone,status`))[0];
      if (!m) throw fail(404, 'Call not found');
      if (b.action === 'no_show') { const mm = (await db(`meetings?id=eq.${id}&select=metadata`))[0] || {}; await db(`meetings?id=eq.${id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status: 'no_show', metadata: require('./utils/booking-history').addHistory(mm.metadata, 'no_show', 'owner') }) }); return ok({ ok: true }); }
      const d = String(m.client_phone || '').replace(/\D/g, '');
      const to = d.length === 10 ? '+1' + d : (d.length === 11 && d[0] === '1' ? '+' + d : '');
      if (!to) throw fail(400, 'No phone number on this booking');
      if (!process.env.OPENPHONE_API_KEY || !process.env.OPENPHONE_PHONE_NUMBER) throw fail(500, 'Quo is not set up');
      const first = String(m.client_name || '').trim().split(/\s+/)[0] || 'there';
      const text = `Hi ${first}, we missed you on our call. No problem. Pick a new time here: https://newurbaninfluence.com/book Questions? Text or call (248) 487-8747.`;
      const r = await fetch('https://api.openphone.com/v1/messages', { method: 'POST', headers: { Authorization: process.env.OPENPHONE_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ content: text, from: process.env.OPENPHONE_PHONE_NUMBER, to: [to] }) });
      if (!r.ok) throw fail(502, 'Quo would not send the text');
      await db('communications', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ channel: 'sms', direction: 'outbound', message: text, status: 'sent', metadata: { to, kind: 'rebook', meeting_id: id } }) }).catch(() => {});
      return ok({ ok: true });
    }
    throw fail(400, 'Unknown action');
  } catch (e) {
    console.error('[calendar-data]', e.message);
    const code = e.code && e.code < 600 ? e.code : 500;
    return { statusCode: code, headers: HEADERS, body: JSON.stringify({ error: code < 500 || code === 502 ? e.message : 'Could not load the calendar' }) };
  }
};
