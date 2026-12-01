// people-data.js — owner-only data for the People page.
// GET            → { people: [...], totals }   one row per contact with counts, unread, last message, group
// GET ?id=<uuid> → { thread: [...] }          every call, text and email for one contact, newest first
// POST { action: 'set_group', id, group }      group: client | promoter | hideaway | '' (clears it)
// POST { action: 'mark_read', id }             marks that contact's messages read
// POST { action: 'set_status', id, status }
// Auth: X-Admin-Token. Nothing here is public.
const { requireAdmin } = require('./utils/security');

const HEADERS = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GROUPS = ['client', 'promoter', 'hideaway'];
const STATUSES = ['new_lead', 'cold_lead', 'hot_lead', 'contacted', 'qualified', 'client', 'lost', 'unsubscribed'];

function dbHeaders(key) {
  const h = { apikey: key };
  if (key.startsWith('eyJ')) h.Authorization = `Bearer ${key}`;
  return h;
}
function fail(code, msg) { return Object.assign(new Error(msg), { code }); }
const digits = (s) => String(s || '').replace(/\D/g, '').slice(-10);
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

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
  async function all(path) {
    const out = [];
    for (let from = 0; from < 20000; from += 1000) {
      const r = await fetch(`${url}/rest/v1/${path}`, { headers: { ...dbHeaders(key), Range: `${from}-${from + 999}` } });
      if (!r.ok) throw fail(500, `Database error (${r.status})`);
      const rows = await r.json();
      out.push(...rows);
      if (rows.length < 1000) break;
    }
    return out;
  }

  try {
    if (event.httpMethod === 'POST') {
      const b = JSON.parse(event.body || '{}');
      if (!UUID.test(String(b.id || ''))) throw fail(400, 'Missing contact');
      if (b.action === 'set_group') {
        const g = b.group || '';
        if (g && !GROUPS.includes(g)) throw fail(400, 'Unknown group');
        const cur = await db(`crm_contacts?id=eq.${b.id}&select=metadata`);
        if (!cur.length) throw fail(404, 'Contact not found');
        const meta = { ...(cur[0].metadata || {}) };
        if (g) meta.group = g; else delete meta.group;
        await db(`crm_contacts?id=eq.${b.id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ metadata: meta, updated_at: new Date().toISOString() }) });
        return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ ok: true }) };
      }
      if (b.action === 'mark_read') {
        await db(`activity_log?contact_id=eq.${b.id}&read=eq.false`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ read: true }) });
        return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ ok: true }) };
      }
      if (b.action === 'set_status') {
        if (!STATUSES.includes(b.status)) throw fail(400, 'Unknown status');
        await db(`crm_contacts?id=eq.${b.id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status: b.status, updated_at: new Date().toISOString() }) });
        return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ ok: true }) };
      }
      throw fail(400, 'Unknown action');
    }

    const q = event.queryStringParameters || {};

    if (q.id) {
      if (!UUID.test(q.id)) throw fail(400, 'Bad id');
      const c = (await db(`crm_contacts?id=eq.${q.id}&select=id,email,phone`))[0];
      if (!c) throw fail(404, 'Contact not found');
      const acts = await db(`activity_log?contact_id=eq.${q.id}&select=id,type,direction,content,metadata,read,created_at&order=created_at.desc&limit=300`);
      let emails = [];
      const ors = [`metadata->>contact_id.eq.${q.id}`];
      if (c.email && /^[^\s,()]+@[^\s,()]+$/.test(c.email)) { ors.push(`metadata->>to.ilike.${c.email}`, `metadata->>from.ilike.*${c.email}*`); }
      emails = await db(`communications?channel=eq.email&or=(${ors.join(',')})&select=id,direction,subject,message,read,opened_at,metadata,created_at&order=created_at.desc&limit=100`);
      const thread = acts.map((a) => ({ id: a.id, kind: a.type, dir: a.direction, text: a.content, meta: a.metadata, unread: !a.read, at: a.created_at }))
        .concat(emails.map((e) => ({ id: e.id, kind: 'email', dir: e.direction, subject: e.subject, text: e.message, opened: e.opened_at, unread: e.direction === 'inbound' && !e.read, at: e.created_at })))
        .sort((x, y) => String(y.at).localeCompare(String(x.at)));
      return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ thread }) };
    }

    const [contacts, acts, mails, customers] = await Promise.all([
      all('crm_contacts?select=id,first_name,last_name,company,email,phone,status,source,sona_qualified,lead_score,created_at,last_activity_at,metadata,notes&order=created_at.desc'),
      all('activity_log?select=contact_id,type,direction,content,read,created_at&order=created_at.desc'),
      all('communications?channel=eq.email&select=direction,read,created_at,to:metadata->>to,cid:metadata->>contact_id&order=created_at.desc'),
      all('finance_customers?select=name,email,phone&order=name.asc'),
    ]);

    const byId = new Map();
    const byPhone = new Map(), byEmail = new Map();
    const stat = () => ({ calls: 0, texts: 0, emails: 0, unread: 0, last: null, lastText: '', lastKind: '', lastDir: '', hide: false, promo: false });
    contacts.forEach((c) => {
      byId.set(c.id, stat());
      if (digits(c.phone).length === 10) byPhone.set(digits(c.phone), c.id);
      if (c.email) byEmail.set(String(c.email).toLowerCase(), c.id);
    });
    for (const a of acts) {
      const s = byId.get(a.contact_id);
      if (!s) continue;
      const real = a.type === 'text' || a.type === 'call' || a.type === 'monty_chat';
      if (a.type === 'call') s.calls++;
      if (a.type === 'text') s.texts++;
      if (real && !s.last) { s.last = a.created_at; s.lastText = (a.content || '').slice(0, 90); s.lastKind = a.type; s.lastDir = a.direction; }
      if (a.read === false && a.direction === 'inbound' && (a.type === 'text' || a.type === 'monty_chat')) s.unread++;
      const t = (a.content || '').toLowerCase();
      if (a.type === 'text' && t.includes('hideaway')) s.hide = true;
      if (t.includes('promoter')) s.promo = true;
    }
    for (const m of mails) {
      const id = m.cid && byId.has(m.cid) ? m.cid : (m.to ? byEmail.get(String(m.to).toLowerCase()) : null);
      const s = id && byId.get(id);
      if (!s) continue;
      s.emails++;
      if (m.direction === 'inbound' && m.read === false) s.unread++;
      if (m.direction === 'inbound' && (!s.last || m.created_at > s.last)) { s.last = m.created_at; s.lastKind = 'email'; s.lastDir = 'inbound'; }
    }
    const custNames = new Set(customers.map((c) => norm(c.name)));
    const custPhones = new Set(customers.map((c) => digits(c.phone)).filter((d) => d.length === 10));
    const custEmails = new Set(customers.map((c) => String(c.email || '').toLowerCase()).filter(Boolean));

    const people = contacts.map((c) => {
      const s = byId.get(c.id);
      const name = [c.first_name, c.last_name].filter(Boolean).join(' ').trim();
      const forced = c.metadata && c.metadata.group;
      let group = 'other';
      if (GROUPS.includes(forced)) group = forced;
      else if (c.status === 'client' || (name && custNames.has(norm(name))) || custPhones.has(digits(c.phone)) || (c.email && custEmails.has(String(c.email).toLowerCase()))) group = 'client';
      else if (s.promo) group = 'promoter';
      else if (s.hide) group = 'hideaway';
      else if (!name) group = 'unknown';
      return {
        id: c.id, name, company: c.company, email: c.email, phone: c.phone, status: c.status, source: c.source,
        sona: c.sona_qualified === true, score: c.lead_score, created: c.created_at, active: c.last_activity_at,
        calls: s.calls, texts: s.texts, emails: s.emails, unread: s.unread,
        last: s.last, lastText: s.lastText, lastKind: s.lastKind, lastDir: s.lastDir, group,
      };
    });
    const totals = {
      people: people.length,
      unread: people.reduce((n, p) => n + p.unread, 0),
      calls: people.reduce((n, p) => n + p.calls, 0),
      texts: people.reduce((n, p) => n + p.texts, 0),
      emails: people.reduce((n, p) => n + p.emails, 0),
    };
    return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ people, totals }) };
  } catch (e) {
    console.error('[people-data]', e.message);
    const code = e.code && e.code < 500 ? e.code : 500;
    return { statusCode: code, headers: HEADERS, body: JSON.stringify({ error: code < 500 ? e.message : 'Could not load people' }) };
  }
};
