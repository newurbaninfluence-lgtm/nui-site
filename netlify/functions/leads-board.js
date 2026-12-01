// leads-board.js — owner-only. Feeds the Leads board.
// GET  → { cards: [...], found: [...], summary, hidden }   cards are real contacts placed in a stage automatically
// POST { action: 'set_stage', id, stage }                  stage: new | talking | booked | quote | won | lost | archived | auto
// POST { action: 'set_stage_many', ids, stage }            same, for up to 100 cards at once (used by Archive all lost)
// POST { action: 'found_stage', id, stage }                found leads: found | skip | promote
// Auth: X-Admin-Token. Moving a card only changes where it shows on the board; it never edits status or sends anything.
const { requireAdmin } = require('./utils/security');

const HEADERS = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STAGES = ['new', 'talking', 'booked', 'quote', 'won', 'lost', 'archived'];
const SHOWN_STATUS = ['new_lead', 'hot_lead', 'contacted', 'qualified', 'client', 'lost'];

function dbHeaders(key) {
  const h = { apikey: key };
  if (key.startsWith('eyJ')) h.Authorization = `Bearer ${key}`;
  return h;
}
function fail(code, msg) { return Object.assign(new Error(msg), { code }); }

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

  try {
    if (event.httpMethod === 'POST') {
      const b = JSON.parse(event.body || '{}');
      if (b.action === 'set_stage_many') {
        const ids = Array.isArray(b.ids) ? b.ids.filter((x) => UUID.test(String(x))).slice(0, 100) : [];
        if (!ids.length) throw fail(400, 'Missing cards');
        if (b.stage !== 'auto' && !STAGES.includes(b.stage)) throw fail(400, 'Unknown stage');
        const rows = await db(`crm_contacts?id=in.(${ids.join(',')})&select=id,metadata`);
        const at = new Date().toISOString();
        for (const r of rows) {
          const meta = { ...(r.metadata || {}) };
          if (b.stage === 'auto') { delete meta.stage; delete meta.stage_at; } else { meta.stage = b.stage; meta.stage_at = at; }
          await db(`crm_contacts?id=eq.${r.id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ metadata: meta }) });
        }
        return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ ok: true, changed: rows.length }) };
      }
      if (!UUID.test(String(b.id || ''))) throw fail(400, 'Missing card');
      if (b.action === 'set_stage') {
        if (b.stage !== 'auto' && !STAGES.includes(b.stage)) throw fail(400, 'Unknown stage');
        const cur = await db(`crm_contacts?id=eq.${b.id}&select=metadata`);
        if (!cur.length) throw fail(404, 'Not found');
        const meta = { ...(cur[0].metadata || {}) };
        if (b.stage === 'auto') { delete meta.stage; delete meta.stage_at; } else { meta.stage = b.stage; meta.stage_at = new Date().toISOString(); }
        await db(`crm_contacts?id=eq.${b.id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ metadata: meta }) });
        return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ ok: true }) };
      }
      if (b.action === 'found_stage') {
        if (!['found', 'skip'].includes(b.stage)) throw fail(400, 'Unknown stage');
        await db(`found_leads?id=eq.${b.id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status: b.stage }) });
        return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ ok: true }) };
      }
      throw fail(400, 'Unknown action');
    }

    const list = encodeURIComponent('(' + SHOWN_STATUS.join(',') + ')');
    const [contacts, acts, hiddenRows, foundRaw] = await Promise.all([
      db(`crm_contacts?status=in.${list}&source=neq.test&select=id,first_name,last_name,company,phone,email,status,source,sona_qualified,lead_score,created_at,last_activity_at,metadata&order=created_at.desc&limit=600`),
      db('activity_log?type=in.(text,call,monty_chat)&select=contact_id,type,direction,content,created_at&order=created_at.desc&limit=4000'),
      db('crm_contacts?status=in.(cold_lead,unsubscribed)&select=id&limit=2000'),
      db('found_leads?status=eq.found&select=*&order=score_rank.asc,created_at.desc&limit=200').catch(() => []),
    ]);
    const last = new Map(), outbound = new Set();
    for (const a of acts) {
      if (!last.has(a.contact_id)) last.set(a.contact_id, a);
      if (a.direction === 'outbound') outbound.add(a.contact_id);
    }
    const now = Date.now();
    const cards = contacts.map((c) => {
      const l = last.get(c.id);
      const meta = c.metadata || {};
      let stage = STAGES.includes(meta.stage) ? meta.stage : null;
      let manual = !!stage;
      if (!stage) {
        if (c.status === 'client') stage = 'won';
        else if (c.status === 'lost') stage = 'lost';
        else if (c.status === 'contacted' || c.status === 'qualified' || outbound.has(c.id) || (l && l.direction === 'inbound' && l.type === 'text')) stage = 'talking';
        else stage = 'new';
      }
      const lastAt = (l && l.created_at) || c.last_activity_at || c.created_at;
      const days = Math.floor((now - new Date(lastAt).getTime()) / 86400000);
      const name = [c.first_name, c.last_name].filter(Boolean).join(' ').trim() || c.company || '';
      return {
        id: c.id, name, company: c.company, phone: c.phone, email: c.email, source: c.source, hot: c.status === 'hot_lead' || c.sona_qualified === true,
        stage, manual, lastAt, days, waiting: !!(l && l.direction === 'inbound'), lastKind: l ? l.type : '', lastDir: l ? l.direction : '', lastText: l ? String(l.content || '').slice(0, 90) : '',
        stale: (stage === 'new' || stage === 'talking') && days >= 7,
      };
    });
    const open = cards.filter((c) => c.stage === 'new' || c.stage === 'talking');
    const summary = {
      newCount: cards.filter((c) => c.stage === 'new').length,
      waiting: open.filter((c) => c.waiting).length,
      quiet: open.filter((c) => c.stale).length,
    };
    return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ cards, found: foundRaw, summary, hidden: hiddenRows.length }) };
  } catch (e) {
    console.error('[leads-board]', e.message);
    const code = e.code && e.code < 500 ? e.code : 500;
    return { statusCode: code, headers: HEADERS, body: JSON.stringify({ error: code < 500 ? e.message : 'Could not load the board' }) };
  }
};
