// sites-health.js — owner-only. For each client website: is it up, when the security certificate (SSL) and the
// domain run out, and what that client actually paid (from Money). Read-only.
// GET → { sites: { [id]: { up, code, ms, ssl_days, domain_days, paid30, paid365, last_paid } }, paid30_total }
const tls = require('tls');
const { requireAdmin } = require('./utils/security');

const HEADERS = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
function dbHeaders(key) { const h = { apikey: key }; if (key.startsWith('eyJ')) h.Authorization = `Bearer ${key}`; return h; }
const clean = (d) => String(d || '').replace(/^https?:\/\//, '').replace(/\/.*$/, '').trim().toLowerCase();
const days = (t) => (t ? Math.round((new Date(t).getTime() - Date.now()) / 86400000) : null);
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

function withTimeout(p, ms) { return Promise.race([p, new Promise((r) => setTimeout(() => r(null), ms))]); }

async function ping(host) {
  const t = Date.now();
  try {
    const r = await fetch(`https://${host}/`, { method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(8000) });
    return { up: r.status < 500, code: r.status, ms: Date.now() - t };
  } catch (e) { return { up: false, code: 0, ms: null }; }
}
function sslExpiry(host) {
  return new Promise((resolve) => {
    const s = tls.connect({ host, port: 443, servername: host, timeout: 6000 }, () => { const c = s.getPeerCertificate(); s.end(); resolve(c && c.valid_to ? days(c.valid_to) : null); });
    s.on('error', () => resolve(null)); s.on('timeout', () => { s.destroy(); resolve(null); });
  });
}
async function domainExpiry(host) {
  const root = host.replace(/^www\./, '');
  try {
    const r = await fetch(`https://rdap.org/domain/${root}`, { signal: AbortSignal.timeout(7000) });
    if (!r.ok) return null;
    const j = await r.json();
    const ev = (j.events || []).filter((e) => e.eventAction === 'expiration')[0];
    return ev ? days(ev.eventDate) : null;
  } catch (e) { return null; }
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'GET') return { statusCode: 405, headers: HEADERS, body: '{}' };
  const auth = requireAdmin(event);
  if (!auth.authorized) return { statusCode: 401, headers: HEADERS, body: JSON.stringify({ error: auth.error }) };
  const url = process.env.SUPABASE_URL || 'https://jcgvkyizoimwbolhfpta.supabase.co';
  const key = process.env.SUPABASE_SECRET_KEY_BACKOFFICE || process.env.SUPABASE_SERVICE_KEY;
  if (!key) return { statusCode: 500, headers: HEADERS, body: JSON.stringify({ error: 'Database key is not set up' }) };
  const H = dbHeaders(key);
  try {
    const since = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10);
    const [sr, pr] = await Promise.all([
      fetch(`${url}/rest/v1/client_sites?select=id,domain,client_name,site_name`, { headers: H }),
      fetch(`${url}/rest/v1/finance_payments?paid_on=gte.${since}&select=customer,amount,paid_on&limit=5000`, { headers: H }),
    ]);
    if (!sr.ok || !pr.ok) throw new Error('db');
    const sites = await sr.json(), pays = await pr.json();
    const d30 = Date.now() - 30 * 86400000;
    const out = {};
    let total30 = 0;
    await Promise.all(sites.map(async (s) => {
      const host = clean(s.domain);
      const who = norm(s.client_name);
      const mine = who.length >= 4 ? pays.filter((p) => { const c = norm(p.customer); return c && (c.includes(who) || who.includes(c)); }) : [];
      const paid30 = mine.filter((p) => new Date(p.paid_on).getTime() >= d30).reduce((a, p) => a + Number(p.amount || 0), 0);
      total30 += paid30;
      const last = mine.map((p) => p.paid_on).sort().pop() || null;
      const base = { paid30, paid365: mine.reduce((a, p) => a + Number(p.amount || 0), 0), last_paid: last };
      if (!host) { out[s.id] = { ...base, up: null }; return; }
      const [p, ssl, dom] = await Promise.all([ping(host), withTimeout(sslExpiry(host), 7000), withTimeout(domainExpiry(host), 8000)]);
      out[s.id] = { ...base, ...p, ssl_days: ssl, domain_days: dom };
    }));
    return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ sites: out, paid30_total: total30 }) };
  } catch (e) {
    return { statusCode: 500, headers: HEADERS, body: JSON.stringify({ error: 'Could not check the sites right now' }) };
  }
};
