// email-data.js — owner-only data for the Email page.
// GET → { automations, stats, sequences, holidays, groups, campaigns }
// POST { action:'save_step', id, subject, body_html, active } | { action:'save_holiday', id, subject, heading, body, cta }
//      { action:'save_campaign', id?, name, subject, body, group_key } | { action:'queue_campaign', id }
//      { action:'cancel_campaign', id } | { action:'delete_campaign', id }
// Nothing here sends email. A queued group email is sent in small batches by email-campaign-sender.
// Auth: X-Admin-Token.
const { requireAdmin } = require('./utils/security');

const HEADERS = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const BASE = 'email=not.is.null&email=neq.&email_unsubscribed=eq.false&email_bounced=eq.false';
const GROUPS = [
  { key: 'bravo', name: 'Bravo Graphix customers', filter: 'or=(source.ilike.*bravo*,tags.cs.{bravo})' },
  { key: 'new_leads', name: 'New leads', filter: 'status=eq.new_lead' },
  { key: 'hot', name: 'Hot leads', filter: 'status=in.(hot_lead,qualified)' },
  { key: 'clients', name: 'Clients', filter: 'status=eq.client' },
  { key: 'all', name: 'Everyone on the list', filter: '' },
];
const AUTOS = [
  { id: 'email_broadcast', name: 'Follow-up emails to leads', what: 'Each lead gets 5 to 6 emails over about 2 weeks, picked for their type of business. A click stops the emails and texts you.', handler: 'client-email-broadcast' },
  { id: 'holiday_drip', name: 'Holiday and date reminders', what: 'Sends a greeting before each holiday so clients plan their promos early.', handler: 'holiday-drip' },
  { id: 'email_campaigns', name: 'Group emails', what: 'Sends the group emails you approve below, 25 at a time each hour from 10 AM to 7 PM.', handler: 'email-campaign' },
];
function dbHeaders(key) { const h = { apikey: key }; if (key.startsWith('eyJ')) h.Authorization = `Bearer ${key}`; return h; }
function fail(code, msg) { return Object.assign(new Error(msg), { code }); }
const str = (v, n) => (v == null ? '' : String(v).trim().slice(0, n));
const isId = (v) => /^[0-9a-f-]{36}$/i.test(String(v || ''));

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
    const t = await r.text();
    return t ? JSON.parse(t) : null;
  }
  async function count(path) {
    const r = await fetch(`${url}/rest/v1/${path}`, { method: 'HEAD', headers: { ...json, Prefer: 'count=exact', Range: '0-0' } });
    const m = (r.headers.get('content-range') || '').split('/')[1];
    return Number(m) || 0;
  }
  const ok = (o) => ({ statusCode: 200, headers: HEADERS, body: JSON.stringify(o) });

  try {
    if (event.httpMethod === 'GET') {
      const since = new Date(Date.now() - 30 * 86400000).toISOString();
      const [auto, sends, opens, clicks, steps, holidays, campaigns, ...groupCounts] = await Promise.all([
        db('nui_profile?key=eq.automations&select=value'),
        Promise.all([''].concat(AUTOS.map((a) => a.handler)).map((h) => count(`communications?channel=eq.email&direction=eq.outbound&created_at=gte.${since}${h ? '&metadata->>handler=eq.' + h : ''}&select=id`))),
        count(`activity_log?type=eq.email_opened&created_at=gte.${since}&select=id`),
        count(`activity_log?type=eq.email_clicked&created_at=gte.${since}&select=id`),
        db('drip_emails?select=id,sequence_id,industry,position,delay_days,subject,body_html,active,cta_text&order=sequence_id.asc,position.asc'),
        db('holiday_drip_templates?select=*&order=week_number.asc'),
        db('email_campaigns?select=*&order=created_at.desc&limit=30'),
        ...GROUPS.map((g) => count(`crm_contacts?${BASE}${g.filter ? '&' + g.filter : ''}&select=id`)),
      ]);
      const paused = (auto[0] && auto[0].value && auto[0].value.paused) || [];
      const sequences = {};
      steps.forEach((s) => { (sequences[s.sequence_id] = sequences[s.sequence_id] || { id: s.sequence_id, industry: s.industry, steps: [] }).steps.push(s); });
      return ok({
        automations: AUTOS.map((a, i) => ({ ...a, paused: paused.includes(a.id), sent30: sends[i + 1] })),
        stats: { sent: sends[0], opened: opens, clicked: clicks },
        sequences: Object.values(sequences),
        holidays,
        groups: GROUPS.map((g, i) => ({ key: g.key, name: g.name, count: groupCounts[i] })),
        campaigns,
      });
    }

    let b; try { b = JSON.parse(event.body || '{}'); } catch (e) { throw fail(400, 'Bad request'); }

    if (b.action === 'save_step') {
      if (!isId(b.id)) throw fail(400, 'Missing email');
      const subject = str(b.subject, 200), body = str(b.body_html, 20000);
      if (!subject || !body) throw fail(400, 'Subject and message are both needed');
      await db(`drip_emails?id=eq.${b.id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ subject, body_html: body, active: b.active !== false }) });
      return ok({ saved: true });
    }
    if (b.action === 'save_holiday') {
      const wk = Number(b.week_number); if (!wk) throw fail(400, 'Missing email');
      await db(`holiday_drip_templates?week_number=eq.${wk}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ subject: str(b.subject, 200), heading: str(b.heading, 200), body: str(b.body, 20000), cta: str(b.cta, 100), updated_at: new Date().toISOString() }) });
      return ok({ saved: true });
    }
    if (b.action === 'save_campaign') {
      const row = { name: str(b.name, 120) || 'Group email', subject: str(b.subject, 200), body: str(b.body, 20000), group_key: str(b.group_key, 30) };
      if (!row.subject || !row.body) throw fail(400, 'Subject and message are both needed');
      if (!GROUPS.some((g) => g.key === row.group_key)) throw fail(400, 'Pick who it goes to');
      if (b.id) {
        if (!isId(b.id)) throw fail(400, 'Bad id');
        const cur = await db(`email_campaigns?id=eq.${b.id}&select=status`);
        if (!cur[0] || cur[0].status !== 'draft') throw fail(400, 'Only drafts can be changed');
        await db(`email_campaigns?id=eq.${b.id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(row) });
        return ok({ saved: true, id: b.id });
      }
      const r = await db('email_campaigns', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(row) });
      return ok({ saved: true, id: r[0].id });
    }
    if (b.action === 'queue_campaign') {
      if (!isId(b.id)) throw fail(400, 'Bad id');
      const c = (await db(`email_campaigns?id=eq.${b.id}&select=*`))[0];
      if (!c || c.status !== 'draft') throw fail(400, 'This email was already sent or queued');
      const g = GROUPS.filter((x) => x.key === c.group_key)[0];
      const people = await db(`crm_contacts?${BASE}${g.filter ? '&' + g.filter : ''}&select=id,email,first_name&limit=5000`);
      const seen = new Set(), rows = [];
      people.forEach((p) => { const e = String(p.email).trim().toLowerCase(); if (e.includes('@') && !seen.has(e)) { seen.add(e); rows.push({ campaign_id: c.id, contact_id: p.id, email: e, first_name: p.first_name || null }); } });
      if (!rows.length) throw fail(400, 'Nobody in that group has an email');
      for (let i = 0; i < rows.length; i += 500) await db('email_campaign_sends?on_conflict=campaign_id,email', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify(rows.slice(i, i + 500)) });
      await db(`email_campaigns?id=eq.${c.id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status: 'queued', total: rows.length, queued_at: new Date().toISOString() }) });
      return ok({ queued: rows.length });
    }
    if (b.action === 'cancel_campaign') {
      if (!isId(b.id)) throw fail(400, 'Bad id');
      await db(`email_campaign_sends?campaign_id=eq.${b.id}&status=eq.pending`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status: 'cancelled' }) });
      await db(`email_campaigns?id=eq.${b.id}&status=in.(queued,sending)`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status: 'stopped', finished_at: new Date().toISOString() }) });
      return ok({ stopped: true });
    }
    if (b.action === 'delete_campaign') {
      if (!isId(b.id)) throw fail(400, 'Bad id');
      await db(`email_campaigns?id=eq.${b.id}&status=eq.draft`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      return ok({ deleted: true });
    }
    throw fail(400, 'Unknown action');
  } catch (e) {
    return { statusCode: e.code || 500, headers: HEADERS, body: JSON.stringify({ error: e.code ? e.message : 'Something went wrong' }) };
  }
};
