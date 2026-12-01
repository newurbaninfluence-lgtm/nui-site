// crm-data.js — owner-only. Saved replies, follow-up reminders, and the inbox (new texts and emails).
// GET  → { replies, reminders, inbox }
// POST → { action: 'save_reply', id?, title, body } | { action: 'delete_reply', id }
//        { action: 'add_reminder', customer_key, customer_name, due_on, note }
//        { action: 'finish_reminder', id } | { action: 'delete_reminder', id }
//        { action: 'mark_read', ids: [uuid, ...] }
// Auth: X-Admin-Token. These tables have RLS on and no policies, so only this server key can touch them.
const { requireAdmin } = require('./utils/security');

const HEADERS = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function dbHeaders(key) {
  const h = { apikey: key };
  if (key.startsWith('eyJ')) h.Authorization = `Bearer ${key}`;
  return h;
}
function fail(code, msg) { return Object.assign(new Error(msg), { code }); }
const str = (v, n) => (v == null ? '' : String(v).trim().slice(0, n));
function intId(v) { const n = Number(v); if (!Number.isInteger(n) || n <= 0) throw fail(400, 'Missing id'); return n; }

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
  const ret = { Prefer: 'return=representation' };

  try {
    if (event.httpMethod === 'GET') {
      const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
      const [replies, reminders, inbox] = await Promise.all([
        db('saved_replies?select=*&order=sort_order.asc,id.asc'),
        db(`crm_reminders?select=*&or=(done.eq.false,done_at.gte.${weekAgo})&order=due_on.asc&limit=300`),
        db('communications?select=id,channel,subject,message,created_at,read,metadata,client_id&direction=eq.inbound&channel=in.(email,sms)&order=created_at.desc&limit=150'),
      ]);
      return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ replies, reminders, inbox }) };
    }

    const b = JSON.parse(event.body || '{}');

    if (b.action === 'save_reply') {
      const title = str(b.title, 80), body = str(b.body, 2000);
      if (!title || !body) throw fail(400, 'Give the reply a name and some text');
      if (b.id) {
        const rows = await db(`saved_replies?id=eq.${intId(b.id)}`, { method: 'PATCH', headers: ret, body: JSON.stringify({ title, body }) });
        return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ reply: rows[0] }) };
      }
      const rows = await db('saved_replies', { method: 'POST', headers: ret, body: JSON.stringify({ title, body, sort_order: 999 }) });
      return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ reply: rows[0] }) };
    }
    if (b.action === 'delete_reply') {
      await db(`saved_replies?id=eq.${intId(b.id)}`, { method: 'DELETE' });
      return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ ok: true }) };
    }

    if (b.action === 'add_reminder') {
      const customer_key = str(b.customer_key, 200), due_on = str(b.due_on, 10);
      if (!customer_key) throw fail(400, 'Missing customer');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(due_on)) throw fail(400, 'Pick a date');
      const rows = await db('crm_reminders', { method: 'POST', headers: ret, body: JSON.stringify({ customer_key, customer_name: str(b.customer_name, 200), due_on, note: str(b.note, 500) || null }) });
      return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ reminder: rows[0] }) };
    }
    if (b.action === 'finish_reminder') {
      const rows = await db(`crm_reminders?id=eq.${intId(b.id)}`, { method: 'PATCH', headers: ret, body: JSON.stringify({ done: true, done_at: new Date().toISOString() }) });
      return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ reminder: rows[0] }) };
    }
    if (b.action === 'delete_reminder') {
      await db(`crm_reminders?id=eq.${intId(b.id)}`, { method: 'DELETE' });
      return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ ok: true }) };
    }

    if (b.action === 'mark_read') {
      const ids = (Array.isArray(b.ids) ? b.ids : []).filter(i => UUID.test(String(i))).slice(0, 200);
      if (!ids.length) throw fail(400, 'Nothing to mark');
      await db(`communications?id=in.(${ids.join(',')})`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ read: true }) });
      return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ ok: true, marked: ids.length }) };
    }

    throw fail(400, 'Unknown action');
  } catch (e) {
    return { statusCode: e.code || 500, headers: HEADERS, body: JSON.stringify({ error: e.message || 'Something went wrong' }) };
  }
};
