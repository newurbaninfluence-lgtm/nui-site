'use strict';
// Live e2e against a preview URL. Env: BASE, ADMIN_SECRET, SUPABASE_URL, SUPABASE_SERVICE_KEY, MCP_OAUTH_PEPPER, REDIR
// Writes only to site_id=mcp-preview-test (preview must set MCP_FORCE_SITE_ID). Never prints secrets.
const crypto = require('crypto');
const { BASE, ADMIN_SECRET, SUPABASE_URL, SUPABASE_SERVICE_KEY, MCP_OAUTH_PEPPER, REDIR } = process.env;
for (const k of ['BASE', 'ADMIN_SECRET', 'SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'MCP_OAUTH_PEPPER', 'REDIR']) if (!process.env[k]) throw new Error('missing env ' + k);
let pass = 0, fail = 0;
const t = (name, ok, extra) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' :: ' + (extra || ''))); };
const H = (x) => crypto.createHmac('sha256', MCP_OAUTH_PEPPER).update(x).digest('hex');
const db = (p, o = {}) => fetch(SUPABASE_URL + '/rest/v1/' + p, { method: o.method || 'GET', headers: { apikey: SUPABASE_SERVICE_KEY, Authorization: 'Bearer ' + SUPABASE_SERVICE_KEY, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: o.body ? JSON.stringify(o.body) : undefined }).then((r) => r.text()).then((x) => (x ? JSON.parse(x) : null));
const setFlag = (v) => db('mcp_settings?key=eq.oauth_enabled', { method: 'PATCH', body: { value: String(v) } });
const mcp = (tok, method, params, id = 1) => fetch(BASE + '/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ jsonrpc: '2.0', id, method, params }) });
const form = (path, body) => fetch(BASE + path, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) });
const b64 = (b) => b.toString('base64url');

async function connect(clientId, scope) {
  const verifier = b64(crypto.randomBytes(40)), challenge = b64(crypto.createHash('sha256').update(verifier).digest());
  const cc = 'cc-' + crypto.randomBytes(9).toString('hex');
  await db('mcp_connect_codes', { method: 'POST', body: { code_hash: H(cc), preset: 'wording-only', expires_at: new Date(Date.now() + 600000).toISOString() } });
  const p = { client_id: clientId, redirect_uri: REDIR, state: 's1', code_challenge: challenge, scope, resource: BASE + '/mcp', connect_code: cc };
  const r = await form('/oauth/authorize', p);
  const loc = r.headers.get('location') || '';
  const u = loc ? new URL(loc) : null;
  return { verifier, loc, u, code: u && u.searchParams.get('code'), r, cc, p };
}

(async () => {
  await setFlag(true);
  try {
    // discovery
    for (const p of ['/.well-known/oauth-protected-resource', '/.well-known/oauth-authorization-server']) {
      const r = await fetch(BASE + p); const ct = r.headers.get('content-type') || '';
      t('discovery JSON ' + p, r.status === 200 && ct.includes('json') && !!(await r.json()).issuer + 1);
    }
    const asm = await (await fetch(BASE + '/.well-known/oauth-authorization-server')).json();
    t('asm: S256 only + iss param', asm.code_challenge_methods_supported.join() === 'S256' && asm.authorization_response_iss_parameter_supported === true);
    t('SPA still serves site root', (await fetch(BASE + '/')).headers.get('content-type').includes('html'));

    // unauthorized
    let r = await fetch(BASE + '/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    t('no token => 401 + resource_metadata', r.status === 401 && (r.headers.get('www-authenticate') || '').includes('resource_metadata'));
    r = await mcp('nui_at_' + 'x'.repeat(40), 'tools/list');
    t('garbage oauth token => 401', r.status === 401);

    // admin regression (Claude path)
    r = await mcp(ADMIN_SECRET, 'tools/list');
    const names = ((await r.json()).result || {}).tools?.map((x) => x.name) || [];
    t('admin tools/list unchanged (7 tools)', r.status === 200 && names.length === 7, names.join());

    // registration: exact redirect only
    r = await fetch(BASE + '/oauth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ redirect_uris: ['https://evil.example/cb'], client_name: 'x' }) });
    t('DCR rejects non-allowlisted redirect', r.status === 400);
    r = await fetch(BASE + '/oauth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ redirect_uris: [REDIR + '/x'], client_name: 'x' }) });
    t('DCR rejects prefix/near-match redirect', r.status === 400);
    r = await fetch(BASE + '/oauth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ redirect_uris: [REDIR], client_name: 'e2e' }) });
    const client = await r.json(); t('DCR ok for exact redirect', r.status === 201 && !!client.client_id);

    // authorize negatives
    r = await fetch(BASE + '/oauth/authorize?' + new URLSearchParams({ client_id: client.client_id, redirect_uri: 'https://evil.example/cb', response_type: 'code', code_challenge: 'a'.repeat(43), code_challenge_method: 'S256' }), { redirect: 'manual' });
    t('authorize: bad redirect never redirects', r.status === 400 && !r.headers.get('location'));
    let bad = await connect(client.client_id, 'site:read'); // valid baseline used below
    r = await form('/oauth/authorize', { ...bad.p, connect_code: 'wrong-code' });
    t('authorize: wrong connect code denied', r.status === 400 && !r.headers.get('location'));
    r = await form('/oauth/authorize', { ...bad.p, code_challenge: 'short' });
    t('authorize: weak PKCE challenge rejected', (r.headers.get('location') || '').includes('error='));
    const again = await form('/oauth/authorize', { ...bad.p, connect_code: bad.cc });
    t('authorize retry with same code is safe (browser retry)', again.status === 302 && !!new URL(again.headers.get('location')).searchParams.get('code'));
    const first = await form('/oauth/token', { grant_type: 'authorization_code', code: bad.code, redirect_uri: REDIR, client_id: client.client_id, code_verifier: bad.verifier });
    t('first redemption succeeds', first.status === 200);
    const second = await form('/oauth/token', { grant_type: 'authorization_code', code: new URL(again.headers.get('location')).searchParams.get('code'), redirect_uri: REDIR, client_id: client.client_id, code_verifier: bad.verifier });
    t('connect code single-use at redemption (2nd auth code refused)', second.status === 400);
    const tA = Date.now(); await form('/oauth/authorize', { ...bad.p, connect_code: 'nope' }); const ms = Date.now() - tA;
    t('authorize latency < 2500ms (was ~3500)', ms < 2500, ms + 'ms');

    // full flow
    const f = await connect(client.client_id, 'site:read site:write');
    t('authorize ok: code + state + iss', !!f.code && f.u.searchParams.get('state') === 's1' && f.u.searchParams.get('iss') === BASE, f.loc.slice(0, 40));
    r = await form('/oauth/token', { grant_type: 'authorization_code', code: f.code, redirect_uri: REDIR, client_id: client.client_id, code_verifier: 'z'.repeat(50) });
    t('token: wrong PKCE verifier rejected', r.status === 400);
    const f2 = await connect(client.client_id);
    r = await form('/oauth/token', { grant_type: 'authorization_code', code: f2.code, redirect_uri: REDIR + '?x=1', client_id: client.client_id, code_verifier: f2.verifier });
    t('token: redirect mismatch rejected', r.status === 400);
    const f3 = await connect(client.client_id);
    r = await form('/oauth/token', { grant_type: 'authorization_code', code: f3.code, redirect_uri: REDIR, client_id: client.client_id, code_verifier: f3.verifier });
    const tok = await r.json(); t('token: exchange ok (1h access)', r.status === 200 && tok.expires_in === 3600 && !!tok.refresh_token);
    r = await form('/oauth/token', { grant_type: 'authorization_code', code: f3.code, redirect_uri: REDIR, client_id: client.client_id, code_verifier: f3.verifier });
    t('token: auth code single-use', r.status === 400);

    // authorization / scopes
    r = await mcp(tok.access_token, 'tools/list'); const tl = (await r.json()).result.tools.map((x) => x.name).sort();
    t('oauth sees only wording tools', r.status === 200 && tl.join() === 'list_site_edits,save_site_edit', tl.join());
    r = await mcp(tok.access_token, 'tools/call', { name: 'read_table', arguments: { table: 'invoices' } }); let j = await r.json();
    t('oauth cannot call admin tools', !!j.error, JSON.stringify(j).slice(0, 80));
    r = await mcp(tok.access_token, 'tools/call', { name: 'update_client', arguments: { site_id: 'x', changes: {} } }); j = await r.json();
    t('oauth cannot call update_client', !!j.error);
    const save = async (args) => (await (await mcp(tok.access_token, 'tools/call', { name: 'save_site_edit', arguments: args })).json()).result;
    let s = await save({ page: '/', selector: 'h1', action: 'text', value: 'E2E wording', note: 'e2e', enabled: false, site_id: 'newurbaninfluence' });
    t('oauth text edit saved (site pinned to test id)', !s.isError, s.content[0].text.slice(0, 80));
    const rows = await db('site_edits?select=id,site_id,note&note=eq.e2e');
    t('write landed in mcp-preview-test, NOT production site', rows.length > 0 && rows.every((x) => x.site_id === 'mcp-preview-test'), JSON.stringify(rows).slice(0, 80));
    t('production site untouched by e2e', (await db('site_edits?select=id&site_id=eq.newurbaninfluence&note=eq.e2e')).length === 0);
    for (const a of [{ action: 'html', value: '<b>x</b>' }, { action: 'css', value: 'a{color:red}' }, { action: 'text', value: '<script>x</script>' }]) {
      s = await save({ page: '/', selector: 'h1', note: 'e2e', enabled: false, ...a }); t('oauth blocked: ' + a.action + ' ' + a.value.slice(0, 12), s.isError === true);
    }

    // refresh rotation + reuse detection
    r = await form('/oauth/token', { grant_type: 'refresh_token', refresh_token: tok.refresh_token, client_id: client.client_id });
    const tok2 = await r.json(); t('refresh rotates tokens', r.status === 200 && tok2.refresh_token !== tok.refresh_token);
    r = await form('/oauth/token', { grant_type: 'refresh_token', refresh_token: tok.refresh_token, client_id: client.client_id });
    t('refresh reuse detected', r.status === 400);
    r = await mcp(tok2.access_token, 'tools/list'); t('reuse revokes whole family', r.status === 401);

    // expiry
    const f4 = await connect(client.client_id);
    const t4 = await (await form('/oauth/token', { grant_type: 'authorization_code', code: f4.code, redirect_uri: REDIR, client_id: client.client_id, code_verifier: f4.verifier })).json();
    t('fresh token works', (await mcp(t4.access_token, 'tools/list')).status === 200);
    await db('mcp_tokens?token_hash=eq.' + H(t4.access_token), { method: 'PATCH', body: { expires_at: new Date(Date.now() - 1000).toISOString() } });
    t('expired token rejected', (await mcp(t4.access_token, 'tools/list')).status === 401);

    // revocation
    const f5 = await connect(client.client_id);
    const t5 = await (await form('/oauth/token', { grant_type: 'authorization_code', code: f5.code, redirect_uri: REDIR, client_id: client.client_id, code_verifier: f5.verifier })).json();
    t('token works before revoke', (await mcp(t5.access_token, 'tools/list')).status === 200);
    r = await form('/oauth/revoke', { token: t5.refresh_token }); t('revoke endpoint 200', r.status === 200);
    t('revoked access token rejected', (await mcp(t5.access_token, 'tools/list')).status === 401);
    r = await form('/oauth/token', { grant_type: 'refresh_token', refresh_token: t5.refresh_token, client_id: client.client_id });
    t('revoked refresh token rejected', r.status === 400);

    // client revocation + kill switch
    const f6 = await connect(client.client_id);
    const t6 = await (await form('/oauth/token', { grant_type: 'authorization_code', code: f6.code, redirect_uri: REDIR, client_id: client.client_id, code_verifier: f6.verifier })).json();
    await setFlag(false);
    t('kill switch blocks oauth immediately', (await mcp(t6.access_token, 'tools/list')).status === 401);
    t('kill switch does NOT affect admin (Claude)', (await mcp(ADMIN_SECRET, 'tools/list')).status === 200);
    await setFlag(true);
    t('re-enabled token works again', (await mcp(t6.access_token, 'tools/list')).status === 200);
    await db('mcp_clients?client_id=eq.' + client.client_id, { method: 'PATCH', body: { revoked_at: new Date().toISOString() } });
    t('revoked client blocks its tokens', (await mcp(t6.access_token, 'tools/list')).status === 401);
  } finally {
    await setFlag(false);
    await db('site_edits?site_id=eq.mcp-preview-test&note=eq.e2e', { method: 'DELETE' });
  }
  console.log(`\n${pass} passed, ${fail} failed (kill switch left OFF, test rows removed)`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('E2E crashed:', e.message); process.exit(2); });
