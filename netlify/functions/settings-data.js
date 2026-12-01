// settings-data.js — owner-only. Who we are, the Automations list, and Alerts to my phone.
// GET  → { profile, automations, alerts }
// POST { action:'save_profile', summary, services, area, voice } | { action:'prefill_profile' }
//      { action:'set_paused', id, paused } | { action:'save_alerts', phone, kinds } | { action:'test_alert' }
// Auth: X-Admin-Token.
const { requireAdmin } = require('./utils/security');
const { sendToOwner } = require('./utils/phone-alert');

const HEADERS = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const REGISTRY = [
  { id: 'email_broadcast', name: 'Cold email sequence', what: 'Sends the cold follow-up emails to leads, one an hour between 10 AM and 7 PM Detroit time.', when: 'Hourly, 10 AM to 7 PM' },
  { id: 'monty_followup', name: 'Monty follow-up', what: 'Texts leads who went quiet and wakes up old leads.', when: 'Three times a day' },
  { id: 'booking_reminders', name: 'Call reminders', what: 'Texts people who booked a call, one reminder a day before and one an hour before.', when: 'Hourly check' },
  { id: 'email_campaigns', name: 'Group emails', what: 'Sends the group emails you approve on the Email page, 25 an hour from 10 AM to 7 PM.', when: 'Hourly, 10 AM to 7 PM' },
  { id: 'holiday_drip', name: 'Holiday emails', what: 'Sends holiday greetings to your email list.', when: 'Daily at 9 AM' },
  { id: 'promoter', name: 'Promoter', what: 'Posts promotional content to your social pages.', when: 'On a schedule' },
  { id: 'responder', name: 'Review responder', what: 'Checks Google reviews for ones that need a reply.', when: 'Every 4 hours' },
  { id: 'creator', name: 'Content creator', what: 'Writes a weekly batch of social posts.', when: 'Sundays' },
  { id: 'blogger', name: 'Blogger', what: 'Writes a new blog post with a voiceover.', when: 'Wednesdays' },
  { id: 'watchdog', name: 'Watchdog', what: 'Checks the other robots and the site, then reports problems.', when: 'Every few hours' },
  { id: 'billing_enforcer', name: 'Billing enforcer', what: 'Reminds website clients to pay and suspends sites that stay unpaid.', when: 'Daily', locked: true },
];
const ALERT_KINDS = ['new_text', 'missed_call'];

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
  const getKey = async (k) => { const r = await db(`nui_profile?key=eq.${k}&select=value`); return (r[0] && r[0].value) || {}; };
  const putKey = (k, v) => db('nui_profile?on_conflict=key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ key: k, value: v, updated_at: new Date().toISOString() }) });
  const ok = (o) => ({ statusCode: 200, headers: HEADERS, body: JSON.stringify(o) });

  try {
    if (event.httpMethod === 'GET') {
      const since = new Date(Date.now() - 30 * 86400000).toISOString();
      const [profile, auto, alerts, logs] = await Promise.all([
        getKey('who_we_are'), getKey('automations'), getKey('alerts'),
        db(`agent_logs?select=agent_id,status,created_at&created_at=gte.${since}&order=created_at.desc&limit=5000`),
      ]);
      const paused = Array.isArray(auto.paused) ? auto.paused : [];
      const by = {};
      logs.forEach((l) => { const b = by[l.agent_id] || (by[l.agent_id] = { runs: 0, bad: 0, last: l.created_at, lastStatus: l.status }); b.runs++; if (!['success', 'ok', 'completed', 'skipped'].includes(l.status)) b.bad++; });
      const automations = REGISTRY.map((a) => {
        const b = by[a.id];
        let state = 'Has not run in 30 days', tone = 'idle';
        if (b) { const ratio = b.bad / b.runs; if (ratio > 0.5) { state = `Needs attention. ${b.bad} of its last ${b.runs} runs had problems.`; tone = 'bad'; } else { state = `Working. ${b.runs} runs in the last 30 days.`; tone = 'good'; } }
        return { ...a, paused: paused.includes(a.id), last: b ? b.last : null, state, tone };
      });
      return ok({ profile, automations, alerts: { phone: alerts.phone || '', kinds: alerts.kinds || {} } });
    }

    const b = JSON.parse(event.body || '{}');
    if (b.action === 'save_profile') {
      await putKey('who_we_are', { summary: str(b.summary, 1500), services: str(b.services, 1500), area: str(b.area, 300), voice: str(b.voice, 600) });
      return ok({ ok: true });
    }
    if (b.action === 'prefill_profile') {
      const r = await fetch('https://newurbaninfluence.com/', { headers: { 'User-Agent': 'NUI-Settings/1.0' } });
      const html = await r.text();
      const pick = (re) => { const m = html.match(re); return m ? m[1].replace(/\s+/g, ' ').trim() : ''; };
      const desc = pick(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)/i) || pick(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description/i);
      const heads = [...html.matchAll(/<h[23][^>]*>([^<]{4,80})<\/h[23]>/gi)].map((m) => m[1].replace(/\s+/g, ' ').trim()).slice(0, 12);
      return ok({ profile: { summary: desc || pick(/<title>([^<]+)/i), services: heads.join(', '), area: 'Detroit, Michigan', voice: '' } });
    }
    if (b.action === 'set_paused') {
      const a = REGISTRY.filter((x) => x.id === b.id)[0];
      if (!a) throw fail(400, 'Unknown automation');
      if (a.locked) throw fail(400, 'This one always stays on');
      const cur = await getKey('automations');
      let list = Array.isArray(cur.paused) ? cur.paused.filter((x) => x !== a.id) : [];
      if (b.paused) list.push(a.id);
      await putKey('automations', { ...cur, paused: list });
      return ok({ ok: true });
    }
    if (b.action === 'save_alerts') {
      const phone = str(b.phone, 20).replace(/[^\d+]/g, '');
      if (phone && phone.replace(/\D/g, '').length < 10) throw fail(400, 'Enter your full phone number');
      const kinds = {}; ALERT_KINDS.forEach((k) => { kinds[k] = !!(b.kinds && b.kinds[k]); });
      await putKey('alerts', { phone, kinds });
      return ok({ ok: true });
    }
    if (b.action === 'test_alert') {
      const a = await getKey('alerts');
      if (!a.phone) throw fail(400, 'Save your phone number first');
      await sendToOwner(a.phone, 'Test alert from your NUI back office. Alerts are working.');
      return ok({ ok: true });
    }
    throw fail(400, 'Unknown action');
  } catch (e) {
    console.error('[settings-data]', e.message);
    const code = e.code && e.code < 500 ? e.code : 500;
    return { statusCode: code, headers: HEADERS, body: JSON.stringify({ error: code < 500 ? e.message : (/Quo/.test(e.message) ? e.message : 'Could not finish that') }) };
  }
};
