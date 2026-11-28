'use strict';
const crypto = require('crypto');
const { PRESETS, normalizeScopes } = require('./mcp-scopes');

const env = (k) => process.env[k] || '';
const enc = encodeURIComponent;

async function sb(path, { method = 'GET', body, prefer } = {}) {
  const r = await fetch(env('SUPABASE_URL') + '/rest/v1/' + path, {
    method,
    headers: { apikey: env('SUPABASE_SERVICE_KEY'), Authorization: 'Bearer ' + env('SUPABASE_SERVICE_KEY'), 'Content-Type': 'application/json', ...(prefer ? { Prefer: prefer } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const t = await r.text();
  if (!r.ok) throw new Error('db ' + r.status);
  return t ? JSON.parse(t) : null;
}

// Opaque tokens, stored only as HMAC-SHA256(pepper). Fails closed without a pepper.
const hash = (v) => {
  const p = env('MCP_OAUTH_PEPPER');
  if (p.length < 32) throw new Error('oauth not configured');
  return crypto.createHmac('sha256', p).update(String(v)).digest('hex');
};
const rand = (prefix, n = 32) => prefix + crypto.randomBytes(n).toString('base64url');
const nowIso = () => new Date().toISOString();
const inSecs = (s) => new Date(Date.now() + s * 1000).toISOString();

const baseUrl = (event) => (env('MCP_PUBLIC_BASE_URL') || ('https://' + ((event && event.headers && (event.headers['x-forwarded-host'] || event.headers.host)) || 'newurbaninfluence.com'))).replace(/\/$/, '');

// Exact-match allowlist of redirect URIs (no patterns, no domain-only checks).
const allowedRedirects = () => env('MCP_REDIRECT_URIS').split(',').map((s) => s.trim()).filter(Boolean);
const redirectOk = (uri) => typeof uri === 'string' && allowedRedirects().includes(uri);

async function oauthEnabled() {
  const r = await sb('mcp_settings?select=value&key=eq.oauth_enabled');
  return !!(r && r[0] && r[0].value === 'true');
}

async function audit(client_id, event, detail) {
  try { await sb('mcp_audit', { method: 'POST', body: { client_id: client_id || null, event, detail: detail ? String(detail).slice(0, 300) : null } }); } catch (e) { /* best effort */ }
}

// Returns {client_id, scopes} for a valid OAuth access token, else null.
async function verifyAccessToken(token) {
  if (!/^nui_at_[A-Za-z0-9_-]{20,}$/.test(token || '')) return null;
  try {
    if (!(await oauthEnabled())) return null;
    const rows = await sb(`mcp_tokens?select=client_id,scopes,expires_at,revoked_at&kind=eq.access&token_hash=eq.${hash(token)}`);
    const t = rows && rows[0];
    if (!t || t.revoked_at || new Date(t.expires_at) <= new Date()) return null;
    const c = await sb(`mcp_clients?select=revoked_at&client_id=eq.${enc(t.client_id)}`);
    if (!c[0] || c[0].revoked_at) return null;
    return { type: 'oauth', client_id: t.client_id, scopes: normalizeScopes(t.scopes) };
  } catch (e) { return null; }
}

const presetScopes = (p) => normalizeScopes(PRESETS[p] || []);

module.exports = { env, enc, sb, hash, rand, nowIso, inSecs, baseUrl, redirectOk, allowedRedirects, oauthEnabled, audit, verifyAccessToken, presetScopes };
