// lead-finder.js — owner-only. Finds local businesses on Google, checks their site, scores them, drafts a first message.
// Nothing here sends a message. Drafts wait for Faren's tap.
// GET  ?view=list&status=found|skip   → { leads }     GET ?view=searches → { searches }
// POST { action:'search', area, radius, types[], minRating, maxRating, minReviews, maxReviews, website, limit }
// POST { action:'analyze', ids:[uuid,...] }   (up to 4 at a time, site check + score + draft)
// POST { action:'save_search', ... } | { action:'delete_search', id } | { action:'run_saved', id }
// Auth: X-Admin-Token. Google key lives only in the GOOGLE_PLACES_API_KEY Netlify variable.
const { requireAdmin } = require('./utils/security');

const HEADERS = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FIELDS = 'places.id,places.displayName,places.formattedAddress,places.nationalPhoneNumber,places.websiteUri,places.rating,places.userRatingCount,places.reviews,places.primaryTypeDisplayName,places.location,nextPageToken';

function dbHeaders(key) { const h = { apikey: key }; if (key.startsWith('eyJ')) h.Authorization = `Bearer ${key}`; return h; }
function fail(code, msg) { return Object.assign(new Error(msg), { code }); }
const num = (v) => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v));

async function places(body, gkey, mask) {
  const r = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': gkey, 'X-Goog-FieldMask': mask || FIELDS },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const m = (j.error && j.error.message) || '';
    if (/API key|not valid|PERMISSION|blocked|disabled/i.test(m)) throw fail(502, 'Google turned down the request. Check that Places API (New) is on for this key.');
    throw fail(502, 'Google search failed' + (m ? ': ' + m.slice(0, 120) : ''));
  }
  return j;
}

async function siteCheck(site) {
  const out = { reachable: false };
  if (!site) return out;
  const u = /^https?:\/\//i.test(site) ? site : 'https://' + site;
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 4500);
    const r = await fetch(u, { signal: ctl.signal, redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0 (compatible; NUI-LeadCheck/1.0)' } });
    clearTimeout(t);
    const html = (await r.text()).slice(0, 200000);
    out.reachable = r.ok; out.status = r.status; out.https = (r.url || u).startsWith('https://');
    out.mobile = /<meta[^>]+name=["']viewport/i.test(html);
    const years = [...html.matchAll(/(?:©|&copy;|copyright)[^0-9]{0,20}((?:19|20)\d{2})/gi)].map((m) => Number(m[1]));
    out.copyright = years.length ? Math.max(...years) : null;
    out.builder = /wix\.com|wixstatic|squarespace|godaddy|weebly/i.test(html) ? (html.match(/wix|squarespace|godaddy|weebly/i) || [''])[0].toLowerCase() : '';
    out.booking = /book(ing)?|reserv|order online|opentable|toasttab|square\.site|doordash/i.test(html);
    out.form = /<form[\s>]/i.test(html);
    out.social = /instagram\.com|facebook\.com/i.test(html);
  } catch (e) { out.error = 'did not load'; }
  return out;
}

const COMPLAINTS = [
  [/slow|wait(ed|ing)?|long line|took forever/i, 'customers mention long waits'],
  [/hours|closed|couldn.?t find|wrong address|outdated|phone (number )?(is )?(wrong|disconnected)/i, 'reviews mention wrong or hard-to-find info'],
  [/menu|price|prices|website|online/i, 'reviews mention menu, prices or the website'],
  [/rude|unprofessional|ignored|no response|never (called|answered)/i, 'reviews mention poor communication'],
];

function score(p, site) {
  let pts = 0; const reasons = [];
  if (!p.website) { pts += 3; reasons.push('No website listed on Google'); }
  else if (site.error || site.reachable === false) { pts += 3; reasons.push('Website did not load'); }
  else {
    if (site.https === false) { pts += 1; reasons.push('Website is not secure (no https)'); }
    if (site.mobile === false) { pts += 2; reasons.push('Website is not built for phones'); }
    if (site.copyright && site.copyright <= new Date().getFullYear() - 3) { pts += 1; reasons.push('Website footer says ' + site.copyright + ', looks outdated'); }
    if (site.builder) { pts += 1; reasons.push('Built on a basic ' + site.builder + ' template'); }
    if (!site.booking) { pts += 1; reasons.push('No clear way to book or order online'); }
    if (!site.social) { pts += 1; reasons.push('Website does not link to social pages'); }
  }
  if (p.rating && p.rating < 4.2 && (p.review_count || 0) >= 20) { pts += 1; reasons.push('Rating is ' + p.rating + ' from ' + p.review_count + ' reviews'); }
  if ((p.review_count || 0) < 30) { pts += 1; reasons.push('Only ' + (p.review_count || 0) + ' Google reviews, hard to find'); }
  const text = (p.reviews || []).map((r) => (r.text && r.text.text) || r.text || '').join(' ');
  COMPLAINTS.forEach(([re, why]) => { if (text && re.test(text)) { pts += 1; reasons.push('Recent ' + why); } });
  const s = pts >= 5 ? 'hot' : pts >= 3 ? 'warm' : 'cold';
  return { score: s, rank: s === 'hot' ? 1 : s === 'warm' ? 2 : 3, reasons };
}

async function draftMessage(p, reasons, who) {
  const key = process.env.ANTHROPIC_API_KEY;
  const first = 'Hey, this is Faren with New Urban Influence here in Detroit.';
  const fallback = first + ' I came across ' + p.name + ' and noticed ' + (reasons[0] ? reasons[0].toLowerCase() : 'a few easy wins for your online presence') + '. Want me to send over a quick idea? No pressure.';
  if (!key) return fallback;
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001', max_tokens: 220,
        messages: [{ role: 'user', content: 'Write one first text message (under 300 characters) from Faren at New Urban Influence, a Detroit branding and web agency, to the owner of "' + p.name + '" (' + (p.category || 'local business') + '). ' +
          'About us: ' + (who || 'Branding, websites, signs, print and social for Detroit small businesses.') + ' ' +
          'What we noticed: ' + reasons.slice(0, 3).join('; ') + '. Mention exactly one specific thing we noticed, sound like a neighbor not a salesman, no emoji, no hype, end with a low-pressure question. Output only the message.' }],
      }),
    });
    const j = await r.json();
    const t = j.content && j.content[0] && j.content[0].text;
    return t ? t.trim().slice(0, 400) : fallback;
  } catch (e) { return fallback; }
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

  async function runSearch(b) {
    const gkey = process.env.GOOGLE_PLACES_API_KEY || process.env.GOOGLE_MAPS_API_KEY;
    if (!gkey) throw fail(500, 'Google key is not set up yet');
    const area = String(b.area || '').trim().slice(0, 120);
    if (!area) throw fail(400, 'Type a city, state or ZIP code');
    const types = (Array.isArray(b.types) && b.types.length ? b.types : ['restaurants']).map((t) => String(t).slice(0, 60)).slice(0, 4);
    const limit = Math.min(Math.max(Number(b.limit) || 40, 10), 60);
    let bias = null;
    if (/^\d{5}$/.test(area) && num(b.radius)) {
      const g = await places({ textQuery: area, pageSize: 1 }, gkey, 'places.location');
      const loc = g.places && g.places[0] && g.places[0].location;
      if (loc) bias = { circle: { center: { latitude: loc.latitude, longitude: loc.longitude }, radius: Math.min(num(b.radius) * 1609, 50000) } };
    }
    const found = []; const seen = new Set();
    for (const t of types) {
      let token = null;
      for (let page = 0; page < 3 && found.length < limit; page++) {
        const body = { textQuery: t + ' in ' + area, pageSize: 20 };
        if (bias) body.locationBias = bias;
        if (token) body.pageToken = token;
        const j = await places(body, gkey);
        for (const p of (j.places || [])) {
          if (seen.has(p.id)) continue; seen.add(p.id);
          const rating = p.rating == null ? null : Number(p.rating), rc = p.userRatingCount || 0;
          if (num(b.minRating) != null && (rating == null || rating < num(b.minRating))) continue;
          if (num(b.maxRating) != null && rating != null && rating > num(b.maxRating)) continue;
          if (num(b.minReviews) != null && rc < num(b.minReviews)) continue;
          if (num(b.maxReviews) != null && rc > num(b.maxReviews)) continue;
          if (b.website === 'none' && p.websiteUri) continue;
          if (b.website === 'has' && !p.websiteUri) continue;
          found.push({
            place_id: p.id, name: (p.displayName && p.displayName.text) || 'Unnamed', address: p.formattedAddress || null, phone: p.nationalPhoneNumber || null,
            website: p.websiteUri || null, rating, review_count: rc, category: (p.primaryTypeDisplayName && p.primaryTypeDisplayName.text) || t, area,
            reviews: (p.reviews || []).slice(0, 5).map((r) => ({ rating: r.rating, text: (r.text && r.text.text) || '', when: r.relativePublishTimeDescription || '' })),
          });
          if (found.length >= limit) break;
        }
        token = j.nextPageToken; if (!token) break;
      }
    }
    if (!found.length) return { added: 0, skipped: 0, leads: [] };
    // Leave out anyone already in the list or already one of ours.
    const ids = found.map((f) => f.place_id);
    const have = await db(`found_leads?place_id=in.(${ids.map((i) => '"' + i.replace(/"/g, '') + '"').join(',')})&select=place_id`);
    const haveSet = new Set(have.map((h) => h.place_id));
    const fresh = found.filter((f) => !haveSet.has(f.place_id));
    let rows = [];
    if (fresh.length) rows = await db('found_leads', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(fresh) });
    return { added: rows.length, skipped: found.length - rows.length, leads: rows };
  }

  try {
    if (event.httpMethod === 'GET') {
      const q = event.queryStringParameters || {};
      if (q.view === 'searches') return ok({ searches: await db('lead_searches?select=*&order=created_at.desc') });
      const st = q.status === 'skip' ? 'skip' : 'found';
      return ok({ leads: await db(`found_leads?status=eq.${st}&select=*&order=score_rank.asc,created_at.desc&limit=300`) });
    }
    const b = JSON.parse(event.body || '{}');
    if (b.action === 'search') return ok(await runSearch(b));
    if (b.action === 'analyze') {
      const ids = (Array.isArray(b.ids) ? b.ids : []).filter((i) => UUID.test(i)).slice(0, 4);
      if (!ids.length) throw fail(400, 'Nothing to check');
      const rows = await db(`found_leads?id=in.(${ids.join(',')})&select=*`);
      let who = '';
      try { const w = await db('nui_profile?key=eq.who_we_are&select=value'); who = (w[0] && w[0].value && w[0].value.summary) || ''; } catch (e) { who = ''; }
      const out = await Promise.all(rows.map(async (p) => {
        const site = await siteCheck(p.website);
        const s = score(p, site);
        const draft = await draftMessage(p, s.reasons, who);
        const upd = await db(`found_leads?id=eq.${p.id}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ site_check: site, reasons: s.reasons, score: s.score, score_rank: s.rank, draft }) });
        return upd[0];
      }));
      return ok({ leads: out });
    }
    if (b.action === 'save_search') {
      const name = String(b.name || b.area || '').trim().slice(0, 80);
      const area = String(b.area || '').trim().slice(0, 120);
      if (!area) throw fail(400, 'Type an area first');
      const row = { name: name || area, area, types: (b.types || []).slice(0, 4), filters: { radius: b.radius, minRating: b.minRating, maxRating: b.maxRating, minReviews: b.minReviews, maxReviews: b.maxReviews, website: b.website }, weekly: !!b.weekly };
      const r = await db('lead_searches', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(row) });
      return ok({ search: r[0] });
    }
    if (b.action === 'delete_search') {
      if (!UUID.test(String(b.id || ''))) throw fail(400, 'Missing search');
      await db(`lead_searches?id=eq.${b.id}`, { method: 'DELETE' });
      return ok({ ok: true });
    }
    if (b.action === 'run_saved') {
      if (!UUID.test(String(b.id || ''))) throw fail(400, 'Missing search');
      const s = (await db(`lead_searches?id=eq.${b.id}&select=*`))[0];
      if (!s) throw fail(404, 'Search not found');
      const res = await runSearch({ area: s.area, types: s.types, ...(s.filters || {}) });
      await db(`lead_searches?id=eq.${b.id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ last_run: new Date().toISOString() }) });
      return ok(res);
    }
    if (b.action === 'promote') {
      if (!UUID.test(String(b.id || ''))) throw fail(400, 'Missing lead');
      const p = (await db(`found_leads?id=eq.${b.id}&select=*`))[0];
      if (!p) throw fail(404, 'Lead not found');
      const row = { company: p.name, phone: p.phone, status: 'new_lead', source: 'lead_finder', notes: [p.address, p.website, p.reasons && p.reasons.length ? 'Why: ' + p.reasons.join('; ') : ''].filter(Boolean).join('\n'), metadata: { found_lead_id: p.id, draft: p.draft } };
      const c = await db('crm_contacts', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(row) });
      await db(`found_leads?id=eq.${b.id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status: 'promoted' }) });
      return ok({ contact: c[0] });
    }
    throw fail(400, 'Unknown action');
  } catch (e) {
    console.error('[lead-finder]', e.message);
    const code = e.code && e.code < 600 ? e.code : 500;
    return { statusCode: code, headers: HEADERS, body: JSON.stringify({ error: code < 500 || code === 502 ? e.message : 'Could not finish that search' }) };
  }
};
