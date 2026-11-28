'use strict';
// MCP OAuth admin. Env: SUPABASE_URL, SUPABASE_SERVICE_KEY, MCP_OAUTH_PEPPER (must match the target deployment).
//   node scripts/mcp-admin.js connect-code [minutes=10]  -> enables OAuth, prints a one-time code
//   node scripts/mcp-admin.js disable                    -> kill switch OFF (all OAuth tokens stop instantly)
//   node scripts/mcp-admin.js enable
//   node scripts/mcp-admin.js revoke-all                 -> revoke every client + token
//   node scripts/mcp-admin.js status
const crypto = require('crypto');
const { SUPABASE_URL, SUPABASE_SERVICE_KEY, MCP_OAUTH_PEPPER } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) throw new Error('missing Supabase env');
const db = (p, o = {}) => fetch(SUPABASE_URL + '/rest/v1/' + p, { method: o.method || 'GET', headers: { apikey: SUPABASE_SERVICE_KEY, Authorization: 'Bearer ' + SUPABASE_SERVICE_KEY, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: o.body ? JSON.stringify(o.body) : undefined }).then((r) => r.text()).then((x) => (x ? JSON.parse(x) : null));
const flag = (v) => db('mcp_settings?key=eq.oauth_enabled', { method: 'PATCH', body: { value: String(v) } });
const now = () => new Date().toISOString();
(async () => {
  const [cmd, arg] = process.argv.slice(2);
  if (cmd === 'connect-code') {
    if (!MCP_OAUTH_PEPPER) throw new Error('missing MCP_OAUTH_PEPPER');
    const code = crypto.randomBytes(5).toString('hex').toUpperCase();
    await db('mcp_connect_codes', { method: 'POST', body: { code_hash: crypto.createHmac('sha256', MCP_OAUTH_PEPPER).update(code).digest('hex'), preset: 'wording-only', expires_at: new Date(Date.now() + (Number(arg) || 10) * 60000).toISOString() } });
    await flag(true);
    console.log('OAuth enabled. One-time connect code (expires in ' + (Number(arg) || 10) + ' min): ' + code);
  } else if (cmd === 'disable') { await flag(false); console.log('OAuth DISABLED'); }
  else if (cmd === 'enable') { await flag(true); console.log('OAuth enabled'); }
  else if (cmd === 'revoke-all') { await db('mcp_clients?revoked_at=is.null', { method: 'PATCH', body: { revoked_at: now() } }); await db('mcp_tokens?revoked_at=is.null', { method: 'PATCH', body: { revoked_at: now() } }); await flag(false); console.log('All clients + tokens revoked, OAuth disabled'); }
  else if (cmd === 'status') {
    const [s, c, t, a] = await Promise.all([db('mcp_settings?select=value&key=eq.oauth_enabled'), db('mcp_clients?select=client_id,client_name,revoked_at'), db('mcp_tokens?select=kind&revoked_at=is.null&expires_at=gt.' + now()), db('mcp_audit?select=at,event,client_id&order=id.desc&limit=8')]);
    console.log('enabled:', s[0].value, '| clients:', c.length, '| live tokens:', t.length); a.forEach((x) => console.log(' ', x.at, x.event, x.client_id || ''));
  } else console.log('usage: connect-code | enable | disable | revoke-all | status');
})().catch((e) => { console.error(e.message); process.exit(1); });
