// social-data.js — owner-only. Social calendar with one calendar per client, saved in the database.
// GET ?client=<key>&from=YYYY-MM-DD&to=YYYY-MM-DD → { posts, clients }
// POST { action:'save_post', id?, client_key, caption, platform, image_url?, date, time }  (saved as a draft)
//      { action:'approve', id } | { action:'unapprove', id } | { action:'delete', id }
//      { action:'fill_drafts', client_key, days }   (writes DRAFTS only; nothing posts until you approve each one)
// Only approved posts for New Urban Influence go to the live posting job (status 'scheduled'). Other clients' approved
// posts are marked 'approved' so they are never posted to the wrong page; they show a Copy button instead.
// Auth: X-Admin-Token.
const { requireAdmin } = require('./utils/security');
const { detroitMs } = require('./utils/detroit-time');

const HEADERS = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const OWN = 'New Urban Influence';
const PLATFORMS = ['instagram', 'facebook', 'both'];

function dbHeaders(key) { const h = { apikey: key }; if (key.startsWith('eyJ')) h.Authorization = `Bearer ${key}`; return h; }
function fail(code, msg) { return Object.assign(new Error(msg), { code }); }
const str = (v, n) => (v == null ? '' : String(v).trim().slice(0, n));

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
  const enc = encodeURIComponent;

  async function clients() {
    const rows = await db('client_sites?select=client_name,site_name&status=eq.active');
    const set = new Set([OWN]);
    rows.forEach((r) => { const n = r.client_name || r.site_name; if (n) set.add(n); });
    return [...set].sort((a, b) => (a === OWN ? -1 : b === OWN ? 1 : a.localeCompare(b)));
  }

  try {
    if (event.httpMethod === 'GET') {
      const q = event.queryStringParameters || {};
      if (!DATE.test(q.from || '') || !DATE.test(q.to || '')) throw fail(400, 'Bad dates');
      const c = str(q.client, 120) || OWN;
      const filter = c === OWN ? `or=(client_key.eq.${enc(OWN)},client_key.is.null)` : `client_key=eq.${enc(c)}`;
      const posts = await db(`scheduled_posts?${filter}&scheduled_for=gte.${q.from}T00:00:00Z&scheduled_for=lte.${q.to}T23:59:59Z&select=id,client_key,caption,platform,image_url,scheduled_for,status,posted_at,error&order=scheduled_for.asc`);
      return ok({ posts, clients: await clients(), client: c });
    }

    const b = JSON.parse(event.body || '{}');
    if (b.action === 'save_post') {
      const caption = str(b.caption, 2200); if (!caption) throw fail(400, 'Write the caption first');
      if (!DATE.test(str(b.date, 10))) throw fail(400, 'Pick a date');
      const ms = detroitMs(b.date, /^\d{1,2}:\d{2}$/.test(str(b.time, 5)) ? b.time : '10:00'); if (ms == null) throw fail(400, 'Bad time');
      const row = { client_key: str(b.client_key, 120) || OWN, caption, platform: PLATFORMS.includes(b.platform) ? b.platform : 'both', image_url: str(b.image_url, 500) || null, scheduled_for: new Date(ms).toISOString(), status: 'draft', source: 'social_calendar' };
      if (b.id) {
        if (!UUID.test(String(b.id))) throw fail(400, 'Bad post');
        const cur = (await db(`scheduled_posts?id=eq.${b.id}&select=status`))[0];
        if (!cur) throw fail(404, 'Post not found');
        if (cur.status === 'posted') throw fail(400, 'That post already went out');
        const r = await db(`scheduled_posts?id=eq.${b.id}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(row) });
        return ok({ post: r[0] });
      }
      const r = await db('scheduled_posts', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(row) });
      return ok({ post: r[0] });
    }
    if (b.action === 'approve' || b.action === 'unapprove' || b.action === 'delete') {
      if (!UUID.test(String(b.id || ''))) throw fail(400, 'Bad post');
      const p = (await db(`scheduled_posts?id=eq.${b.id}&select=id,status,client_key`))[0];
      if (!p) throw fail(404, 'Post not found');
      if (p.status === 'posted') throw fail(400, 'That post already went out');
      if (b.action === 'delete') { await db(`scheduled_posts?id=eq.${b.id}`, { method: 'DELETE' }); return ok({ ok: true }); }
      const live = !p.client_key || p.client_key === OWN;
      const status = b.action === 'approve' ? (live ? 'scheduled' : 'approved') : 'draft';
      await db(`scheduled_posts?id=eq.${b.id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status }) });
      return ok({ ok: true, status });
    }
    if (b.action === 'fill_drafts') {
      const c = str(b.client_key, 120) || OWN;
      const days = Math.min(Math.max(Number(b.days) || 14, 3), 30);
      const k = process.env.ANTHROPIC_API_KEY;
      let who = '';
      try { const w = await db('nui_profile?key=eq.who_we_are&select=value'); who = (w[0] && w[0].value && (w[0].value.summary + ' ' + (w[0].value.services || ''))) || ''; } catch (e) { who = ''; }
      const today = new Date(); const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + 1));
      const end = new Date(start.getTime() + days * 86400000);
      const filter = c === OWN ? `or=(client_key.eq.${enc(OWN)},client_key.is.null)` : `client_key=eq.${enc(c)}`;
      const have = await db(`scheduled_posts?${filter}&scheduled_for=gte.${start.toISOString()}&scheduled_for=lt.${end.toISOString()}&select=scheduled_for`);
      const taken = new Set(have.map((h) => h.scheduled_for.slice(0, 10)));
      const slots = [];
      for (let i = 0; i < days; i += 2) { const d = new Date(start.getTime() + i * 86400000); const ds = d.toISOString().slice(0, 10); if (!taken.has(ds)) slots.push(ds); }
      if (!slots.length) return ok({ added: 0 });
      let ideas = [];
      if (k) {
        try {
          const r = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST', headers: { 'x-api-key': k, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
            body: JSON.stringify({ model: 'claude-haiku-4-5-20251001', max_tokens: 1800, messages: [{ role: 'user', content: `Write ${slots.length} different Instagram/Facebook captions for the Detroit business "${c}". ${c === OWN ? 'About us: ' + who : ''} Plain, friendly, no emoji, no hashtags spam (max 3 hashtags), each under 300 characters, each a different angle (behind the scenes, tip, local pride, offer, question). Return only a JSON array of ${slots.length} strings.` }] }),
          });
          const j = await r.json(); const t = j.content && j.content[0] && j.content[0].text; const m = t && t.match(/\[[\s\S]*\]/);
          if (m) ideas = JSON.parse(m[0]).filter((x) => typeof x === 'string');
        } catch (e) { ideas = []; }
      }
      if (!ideas.length) throw fail(502, 'Could not write the drafts right now. Try again in a minute.');
      const rows = slots.slice(0, ideas.length).map((d, i) => ({ client_key: c, caption: String(ideas[i]).slice(0, 2200), platform: 'both', scheduled_for: new Date(detroitMs(d, '10:00')).toISOString(), status: 'draft', source: 'social_calendar' }));
      const r = await db('scheduled_posts', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(rows) });
      return ok({ added: r.length });
    }
    throw fail(400, 'Unknown action');
  } catch (e) {
    console.error('[social-data]', e.message);
    const code = e.code && e.code < 600 ? e.code : 500;
    return { statusCode: code, headers: HEADERS, body: JSON.stringify({ error: code < 500 || code === 502 ? e.message : 'Could not load social posts' }) };
  }
};
