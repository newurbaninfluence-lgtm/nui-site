'use strict';
// OAuth 2.1 authorization server for the NUI MCP bridge (ChatGPT connector).
// Routes (via netlify.toml redirects, ?r=): prm, asm, register, authorize, token, revoke.
const crypto = require('crypto');
const A = require('./utils/mcp-auth');
const { SCOPES } = require('./utils/mcp-scopes');

const J = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' };
const json = (code, obj, extra) => ({ statusCode: code, headers: { ...J, ...(extra || {}) }, body: JSON.stringify(obj) });
const oerr = (code, error, desc) => json(code, { error, error_description: desc });
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const html = (code, body) => ({ statusCode: code, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https://chatgpt.com https://chat.openai.com; frame-ancestors 'none'" }, body });

// tiny in-memory throttle (per warm instance)
const hits = new Map();
const throttle = (k, max = 20, ms = 60000) => { const n = Date.now(); const a = (hits.get(k) || []).filter((t) => n - t < ms); a.push(n); hits.set(k, a); return a.length > max; };
const ip = (e) => (e.headers && (e.headers['x-nf-client-connection-ip'] || e.headers['x-forwarded-for'])) || 'x';
const parseForm = (e) => { const raw = e.isBase64Encoded ? Buffer.from(e.body || '', 'base64').toString() : (e.body || ''); const ct = (e.headers['content-type'] || ''); if (ct.includes('json')) { try { return JSON.parse(raw); } catch { return {}; } } return Object.fromEntries(new URLSearchParams(raw)); };
const s256 = (v) => crypto.createHash('sha256').update(v).digest('base64url');
const safeEq = (a, b) => { const x = Buffer.from(String(a)); const y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

function metadata(event, which) {
  const base = A.baseUrl(event);
  if (which === 'prm') return json(200, { resource: base + '/mcp', authorization_servers: [base], scopes_supported: Object.keys(SCOPES), bearer_methods_supported: ['header'], resource_name: 'NUI back office' });
  return json(200, {
    issuer: base, authorization_endpoint: base + '/oauth/authorize', token_endpoint: base + '/oauth/token',
    registration_endpoint: base + '/oauth/register', revocation_endpoint: base + '/oauth/revoke',
    response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'],
    scopes_supported: Object.keys(SCOPES), authorization_response_iss_parameter_supported: true
  });
}

async function register(event) {
  if (throttle('reg' + ip(event), 10)) return oerr(429, 'slow_down', 'Too many requests');
  if (!(await A.oauthEnabled())) return oerr(503, 'temporarily_unavailable', 'Disabled');
  const b = parseForm(event);
  const uris = Array.isArray(b.redirect_uris) ? b.redirect_uris : [];
  if (!uris.length || uris.length > 3 || !uris.every(A.redirectOk)) { await A.audit(null, 'register_denied', 'redirect not allowlisted'); return oerr(400, 'invalid_redirect_uri', 'redirect_uri not allowed'); }
  const client_id = A.rand('nui_c_', 18);
  await A.sb('mcp_clients', { method: 'POST', body: { client_id, client_name: String(b.client_name || 'ChatGPT').slice(0, 80), redirect_uris: uris, preset: 'wording-only' } });
  await A.audit(client_id, 'register', uris.join(' '));
  return json(201, { client_id, client_name: b.client_name || 'ChatGPT', redirect_uris: uris, grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' });
}

async function loadClient(client_id, redirect_uri) {
  if (!client_id || !A.redirectOk(redirect_uri)) return null;
  const r = await A.sb(`mcp_clients?select=*&client_id=eq.${A.enc(client_id)}`);
  const c = r && r[0];
  if (!c || c.revoked_at || !c.redirect_uris.includes(redirect_uri)) return null;
  return c;
}

const page = (p, msg) => html(msg ? 400 : 200, `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Connect to NUI</title>
<body style="font:16px system-ui;max-width:420px;margin:12vh auto;padding:0 20px;color:#111">
<h2>Connect ChatGPT to NUI</h2><p>This lets ChatGPT read and edit <b>website wording only</b>. Enter your one-time connect code to approve.</p>${msg ? `<p style="color:#b00"><b>${esc(msg)}</b></p>` : ''}
<form method=post>${['client_id', 'redirect_uri', 'state', 'code_challenge', 'scope', 'resource'].map((k) => `<input type=hidden name=${k} value="${esc(p[k])}">`).join('')}
<input name=connect_code autocomplete=off autofocus required style="width:100%;padding:12px;font-size:18px;box-sizing:border-box"><br><br>
<button style="padding:12px 20px;font-size:16px;background:#111;color:#fff;border:0">Approve</button></form></body>`);

async function authorize(event) {
  const isPost = event.httpMethod === 'POST';
  const p = isPost ? parseForm(event) : (event.queryStringParameters || {});
  const [enabled, c] = await Promise.all([A.oauthEnabled(), loadClient(p.client_id, p.redirect_uri)]);
  if (!enabled) return html(503, '<p>Temporarily unavailable.</p>');
  if (!c) return html(400, '<p>Invalid client or redirect URI.</p>'); // never redirect to an unvalidated URI
  const back = (q) => ({ statusCode: 302, headers: { Location: p.redirect_uri + (p.redirect_uri.includes('?') ? '&' : '?') + new URLSearchParams({ ...q, ...(p.state ? { state: p.state } : {}), iss: A.baseUrl(event) }), 'Cache-Control': 'no-store' }, body: '' });
  if (p.response_type && p.response_type !== 'code' && !isPost) return back({ error: 'unsupported_response_type' });
  if (!p.code_challenge || p.code_challenge.length < 43 || (p.code_challenge_method && p.code_challenge_method !== 'S256' && !isPost)) return back({ error: 'invalid_request', error_description: 'PKCE S256 required' });
  const resource = p.resource || '';
  if (resource && resource.replace(/\/$/, '') !== A.baseUrl(event) + '/mcp') return back({ error: 'invalid_target' });
  if (!isPost) return page(p);
  if (throttle('auth' + ip(event), 8)) return page(p, 'Too many attempts. Wait a minute.');
  const code = String(p.connect_code || '').trim();
  const chash = code ? A.hash(code) : null;
  const used = chash ? await A.sb(`mcp_connect_codes?select=preset&code_hash=eq.${chash}&used_at=is.null&expires_at=gt.${A.enc(A.nowIso())}`) : [];
  if (!used || !used.length) { await A.audit(c.client_id, 'connect_code_denied'); return page(p, 'Invalid or expired connect code.'); }
  const scopes = A.presetScopes(used[0].preset || c.preset);
  const authCode = A.rand('nui_ac_');
  await Promise.all([
    A.sb('mcp_auth_codes', { method: 'POST', body: { code_hash: A.hash(authCode), client_id: c.client_id, redirect_uri: p.redirect_uri, code_challenge: p.code_challenge, scopes, resource: resource || null, connect_code_hash: chash, expires_at: A.inSecs(300) } }),
    A.audit(c.client_id, 'authorize_ok', scopes.join(' '))
  ]);
  return back({ code: authCode });
}

async function issue(client_id, scopes, family) {
  const at = A.rand('nui_at_'), rt = A.rand('nui_rt_');
  await A.sb('mcp_tokens', { method: 'POST', body: [
    { token_hash: A.hash(at), kind: 'access', family, client_id, scopes, expires_at: A.inSecs(3600) },
    { token_hash: A.hash(rt), kind: 'refresh', family, client_id, scopes, expires_at: A.inSecs(30 * 86400) }] });
  return json(200, { access_token: at, token_type: 'Bearer', expires_in: 3600, refresh_token: rt, scope: scopes.join(' ') });
}

const revokeFamily = (family) => A.sb(`mcp_tokens?family=eq.${A.enc(family)}&revoked_at=is.null`, { method: 'PATCH', body: { revoked_at: A.nowIso() } });

async function token(event) {
  if (event.httpMethod !== 'POST') return oerr(405, 'invalid_request', 'POST only');
  if (throttle('tok' + ip(event), 30)) return oerr(429, 'slow_down', 'Too many requests');
  if (!(await A.oauthEnabled())) return oerr(503, 'temporarily_unavailable', 'Disabled');
  const b = parseForm(event);
  if (b.grant_type === 'authorization_code') {
    if (!b.code || !b.code_verifier || !/^[A-Za-z0-9._~-]{43,128}$/.test(b.code_verifier)) return oerr(400, 'invalid_request', 'code and code_verifier required');
    const rows = await A.sb(`mcp_auth_codes?select=*&code_hash=eq.${A.hash(b.code)}`);
    const r = rows && rows[0];
    if (!r || r.used_at || new Date(r.expires_at) <= new Date()) return oerr(400, 'invalid_grant', 'Invalid code');
    const claimed = await A.sb(`mcp_auth_codes?code_hash=eq.${A.hash(b.code)}&used_at=is.null`, { method: 'PATCH', body: { used_at: A.nowIso() }, prefer: 'return=representation' });
    if (!claimed.length) return oerr(400, 'invalid_grant', 'Invalid code');
    if (b.client_id !== r.client_id || b.redirect_uri !== r.redirect_uri || !safeEq(s256(b.code_verifier), r.code_challenge)) { await A.audit(r.client_id, 'token_denied', 'pkce/redirect/client mismatch'); return oerr(400, 'invalid_grant', 'Verification failed'); }
    if (b.resource && b.resource.replace(/\/$/, '') !== A.baseUrl(event) + '/mcp') return oerr(400, 'invalid_target', 'resource mismatch');
    const cc = r.connect_code_hash ? await A.sb(`mcp_connect_codes?code_hash=eq.${r.connect_code_hash}&used_at=is.null&expires_at=gt.${A.enc(A.nowIso())}`, { method: 'PATCH', body: { used_at: A.nowIso() }, prefer: 'return=representation' }) : [];
    if (!cc.length) { await A.audit(r.client_id, 'token_denied', 'connect code already redeemed/expired'); return oerr(400, 'invalid_grant', 'Connect code already used or expired'); }
    await A.audit(r.client_id, 'token_issued');
    return issue(r.client_id, r.scopes, A.rand('f_', 12));
  }
  if (b.grant_type === 'refresh_token') {
    const rows = b.refresh_token ? await A.sb(`mcp_tokens?select=*&kind=eq.refresh&token_hash=eq.${A.hash(b.refresh_token)}`) : [];
    const t = rows && rows[0];
    if (!t || (b.client_id && b.client_id !== t.client_id)) return oerr(400, 'invalid_grant', 'Invalid refresh token');
    if (t.used_at || t.revoked_at) { await revokeFamily(t.family); await A.audit(t.client_id, 'refresh_reuse_revoked_family'); return oerr(400, 'invalid_grant', 'Token reuse detected'); }
    if (new Date(t.expires_at) <= new Date()) return oerr(400, 'invalid_grant', 'Expired');
    const c = await A.sb(`mcp_clients?select=revoked_at&client_id=eq.${A.enc(t.client_id)}`);
    if (!c[0] || c[0].revoked_at) return oerr(400, 'invalid_grant', 'Client revoked');
    const claimed = await A.sb(`mcp_tokens?token_hash=eq.${t.token_hash}&used_at=is.null`, { method: 'PATCH', body: { used_at: A.nowIso() }, prefer: 'return=representation' });
    if (!claimed.length) { await revokeFamily(t.family); return oerr(400, 'invalid_grant', 'Token reuse detected'); }
    await A.audit(t.client_id, 'token_refreshed');
    return issue(t.client_id, t.scopes, t.family);
  }
  return oerr(400, 'unsupported_grant_type', 'Unsupported');
}

async function revoke(event) {
  if (event.httpMethod !== 'POST') return oerr(405, 'invalid_request', 'POST only');
  const b = parseForm(event);
  if (b.token) {
    const rows = await A.sb(`mcp_tokens?select=family,client_id&token_hash=eq.${A.hash(b.token)}`);
    if (rows && rows[0]) { await revokeFamily(rows[0].family); await A.audit(rows[0].client_id, 'revoked'); }
  }
  return { statusCode: 200, headers: J, body: '' }; // RFC 7009: always 200
}

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: { ...J, 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' }, body: '' };
  const path = String(event.path || '');
  const r = (event.queryStringParameters || {}).r || (/\/\.well-known\/oauth-protected-resource/.test(path) ? 'prm' : /\/\.well-known\/oauth-authorization-server/.test(path) ? 'asm' : (path.match(/\/oauth\/(register|authorize|token|revoke)\/?$/) || [])[1]);
  try {
    if (r === 'prm' || r === 'asm') return metadata(event, r);
    if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) return oerr(500, 'server_error', 'Not configured');
    if (r === 'register' && event.httpMethod === 'POST') return await register(event);
    if (r === 'authorize') return await authorize(event);
    if (r === 'token') return await token(event);
    if (r === 'revoke') return await revoke(event);
    return oerr(404, 'not_found', 'Unknown route');
  } catch (e) {
    return oerr(500, 'server_error', 'Internal error');
  }
};
