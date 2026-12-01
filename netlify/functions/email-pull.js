// email-pull.js — owner-only. Catches new email from the business mailbox and files it with the customer.
// POST → reads the mailbox over IMAP, saves each new email to the communications table
//        (channel email, direction inbound), and skips anything already saved.
// Uses the same mailbox login the back office already sends from (HOSTINGER_EMAIL / HOSTINGER_PASSWORD).
// Nothing is deleted or changed in the mailbox: it is read-only. Run when the Inbox opens.
const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');
const { requireAdmin } = require('./utils/security');

const HEADERS = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const MAX_PER_PULL = 25;          // newest-last, so the next pull continues where this one stopped
const MAX_SIZE = 2.5 * 1024 * 1024; // bigger emails (attachments) are noted, not downloaded
const BUDGET_MS = 8000;

function dbHeaders(key) {
  const h = { apikey: key };
  if (key.startsWith('eyJ')) h.Authorization = `Bearer ${key}`;
  return h;
}

// Keep what the person wrote, drop the quoted older thread under it.
function cleanBody(text) {
  let t = String(text || '').replace(/\r/g, '').trim();
  t = t.split(/\n\s*On .{8,140} wrote:\s*\n/)[0];
  t = t.split(/\n\s*-{2,}\s*Original Message\s*-{2,}/i)[0];
  t = t.split(/\n\s*From:\s.+\n\s*Sent:\s/)[0];
  return t.trim().slice(0, 8000);
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, headers: HEADERS, body: '{}' };
  const auth = requireAdmin(event);
  if (!auth.authorized) return { statusCode: 401, headers: HEADERS, body: JSON.stringify({ error: auth.error }) };

  const user = process.env.HOSTINGER_EMAIL;
  const pass = process.env.HOSTINGER_PASSWORD;
  const url = process.env.SUPABASE_URL || 'https://jcgvkyizoimwbolhfpta.supabase.co';
  const key = process.env.SUPABASE_SECRET_KEY_BACKOFFICE || process.env.SUPABASE_SERVICE_KEY;
  if (!user || !pass) return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ ok: false, error: 'The mailbox login is not set up on the server yet.' }) };
  if (!key) return { statusCode: 500, headers: HEADERS, body: JSON.stringify({ error: 'Database key is not set up' }) };
  const json = { ...dbHeaders(key), 'Content-Type': 'application/json' };
  const started = Date.now();

  // Start two days before the newest email already saved (or 30 days back the first time).
  let since = new Date(Date.now() - 30 * 86400000);
  try {
    const last = await fetch(`${url}/rest/v1/communications?channel=eq.email&direction=eq.inbound&metadata->>source=eq.imap&select=created_at&order=created_at.desc&limit=1`, { headers: json }).then(r => r.json());
    if (Array.isArray(last) && last[0]) since = new Date(new Date(last[0].created_at).getTime() - 2 * 86400000);
  } catch (e) { /* first run or lookup failed: use the 30 day window */ }

  const client = new ImapFlow({ host: process.env.IMAP_HOST || 'imap.hostinger.com', port: 993, secure: true, auth: { user, pass }, logger: false, socketTimeout: 15000 });
  const rows = [];
  let checked = 0;
  try {
    await client.connect();
    const lock = await client.getMailboxLock('INBOX');
    try {
      const uids = (await client.search({ since }, { uid: true })) || [];
      const pick = uids.sort((a, b) => a - b).slice(-MAX_PER_PULL);
      checked = pick.length;
      // Which of these did we already save?
      const infos = [];
      for await (const m of client.fetch(pick, { uid: true, envelope: true, size: true, internalDate: true }, { uid: true })) infos.push(m);
      const ids = infos.map(m => 'imap:' + (m.envelope.messageId || m.uid)).filter(Boolean);
      let have = new Set();
      if (ids.length) {
        const enc = ids.map(i => '"' + i.replace(/"/g, '') + '"').join(',');
        const ex = await fetch(`${url}/rest/v1/communications?external_id=in.(${encodeURIComponent(enc)})&select=external_id`, { headers: json }).then(r => r.json()).catch(() => []);
        if (Array.isArray(ex)) have = new Set(ex.map(x => x.external_id));
      }
      for (const m of infos) {
        if (Date.now() - started > BUDGET_MS) break;
        const extId = 'imap:' + (m.envelope.messageId || m.uid);
        if (have.has(extId)) continue;
        const from = (m.envelope.from && m.envelope.from[0]) || {};
        const fromAddr = String(from.address || '').toLowerCase();
        if (!fromAddr || fromAddr === user.toLowerCase()) continue;
        const toAddr = ((m.envelope.to && m.envelope.to[0] && m.envelope.to[0].address) || user).toLowerCase();
        let body = '', files = [];
        if (m.size <= MAX_SIZE) {
          const full = await client.fetchOne(m.uid, { source: true }, { uid: true });
          const parsed = await simpleParser(full.source);
          body = cleanBody(parsed.text || (parsed.html ? String(parsed.html).replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ') : ''));
          files = (parsed.attachments || []).map(a => a.filename).filter(Boolean).slice(0, 10);
        } else {
          body = '(This email is large because of attachments. Open it in your mail to see the files.)';
        }
        rows.push({
          channel: 'email', direction: 'inbound', subject: m.envelope.subject || '(no subject)', message: body || '(no text)',
          external_id: extId, status: 'received', read: false,
          metadata: { from: fromAddr, from_name: from.name || null, to: toAddr, source: 'imap', attachments: files },
          created_at: new Date(m.internalDate || Date.now()).toISOString()
        });
      }
    } finally { lock.release(); }
    await client.logout();
  } catch (e) {
    try { await client.close(); } catch (x) { /* ignore */ }
    const msg = /auth|credential|login/i.test(e.message || '') ? 'The mailbox rejected the sign-in.' : 'Could not reach the mailbox: ' + (e.message || 'unknown error');
    return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ ok: false, error: msg }) };
  }

  if (rows.length) {
    const r = await fetch(`${url}/rest/v1/communications`, { method: 'POST', headers: { ...json, Prefer: 'return=minimal' }, body: JSON.stringify(rows) });
    if (!r.ok) return { statusCode: 500, headers: HEADERS, body: JSON.stringify({ ok: false, error: `Could not save the emails (${r.status})` }) };
  }
  return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ ok: true, checked, saved: rows.length }) };
};
