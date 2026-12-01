// local-seo-data.js — owner-only. Business name/address/phone per client plus which directories they are listed on.
// GET ?client= → { clients, client, nap, listings }
// POST { action:'save_nap', client, name, address, phone, website, hours, category }
//      { action:'set_listing', client, directory, status, listing_url }
// Auth: X-Admin-Token.
const { requireAdmin } = require('./utils/security');

const HEADERS = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const OWN = 'New Urban Influence';
const STATUSES = ['not_started', 'submitted', 'live', 'fix'];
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
    const t = await r.text(); return t ? JSON.parse(t) : null;
  }
  const ok = (o) => ({ statusCode: 200, headers: HEADERS, body: JSON.stringify(o) });
  const getNap = async () => { const r = await db('nui_profile?key=eq.local_seo&select=value'); return (r[0] && r[0].value) || {}; };

  try {
    if (event.httpMethod === 'GET') {
      const client = str((event.queryStringParameters || {}).client, 120) || OWN;
      const [sites, all, listings] = await Promise.all([
        db('client_sites?select=client_name,site_name,domain,contact_phone&order=client_name.asc'),
        getNap(),
        db(`local_citations?client_key=eq.${encodeURIComponent(client)}&select=directory,status,listing_url,updated_at`),
      ]);
      const names = [OWN];
      sites.forEach((s) => { const n = s.client_name || s.site_name; if (n && !names.includes(n)) names.push(n); });
      let nap = all[client];
      if (!nap) {
        const s = sites.filter((x) => (x.client_name || x.site_name) === client)[0];
        nap = client === OWN ? { name: OWN, phone: '(248) 487-8747', website: 'https://newurbaninfluence.com', address: 'Detroit, MI' } : { name: client, phone: (s && s.contact_phone) || '', website: s && s.domain ? 'https://' + s.domain.replace(/^https?:\/\//, '') : '', address: '' };
        nap.unsaved = true;
      }
      return ok({ clients: names, client, nap, listings });
    }
    let b; try { b = JSON.parse(event.body || '{}'); } catch (e) { throw fail(400, 'Bad request'); }
    const client = str(b.client, 120);
    if (!client) throw fail(400, 'Pick a client');
    if (b.action === 'save_nap') {
      const all = await getNap();
      all[client] = { name: str(b.name, 150), address: str(b.address, 250), phone: str(b.phone, 40), website: str(b.website, 200), hours: str(b.hours, 300), category: str(b.category, 100) };
      if (!all[client].name) throw fail(400, 'Business name is needed');
      await db('nui_profile?on_conflict=key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ key: 'local_seo', value: all, updated_at: new Date().toISOString() }) });
      return ok({ saved: true });
    }
    if (b.action === 'set_listing') {
      const status = STATUSES.includes(b.status) ? b.status : 'not_started';
      const directory = str(b.directory, 80);
      if (!directory) throw fail(400, 'Missing directory');
      await db('local_citations?on_conflict=client_key,directory', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ client_key: client, directory, status, listing_url: str(b.listing_url, 400) || null, updated_at: new Date().toISOString() }) });
      return ok({ saved: true });
    }
    throw fail(400, 'Unknown action');
  } catch (e) {
    return { statusCode: e.code || 500, headers: HEADERS, body: JSON.stringify({ error: e.code ? e.message : 'Something went wrong' }) };
  }
};
