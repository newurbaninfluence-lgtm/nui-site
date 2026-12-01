// email-campaign-sender.js — sends group emails Faren queued on the Email page.
// Scheduled hourly. Only 10 AM–7 PM Detroit. 25 emails per run, oldest campaign first.
// Skips anyone who got any email from us in the last 2 days, so leads in the follow-up emails are not doubled up.
// Pause from Settings → Automations ("Group emails").
const nodemailer = require('nodemailer');

const SITE = 'https://newurbaninfluence.com';
const PER_RUN = 25;
function dbHeaders(key) { const h = { apikey: key, 'Content-Type': 'application/json' }; if (key.startsWith('eyJ')) h.Authorization = `Bearer ${key}`; return h; }
const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function detroitHour() { return Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Detroit', hour: 'numeric', hourCycle: 'h23' }).format(new Date())); }

function build(c, s, sendId) {
  const track = `${SITE}/.netlify/functions/email-track`;
  const name = s.first_name || 'there';
  const text = c.body.replace(/\{\{?\s*first_name\s*\}?\}/gi, name);
  const linked = esc(text).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${track}?cid=${s.contact_id}&id=${sendId}&url=${encodeURIComponent(u)}" style="color:#111">${u}</a>`);
  const paras = linked.split(/\n{2,}/).map((p) => `<p style="margin:0 0 16px;line-height:1.6">${p.replace(/\n/g, '<br>')}</p>`).join('');
  return {
    subject: c.subject.replace(/\{\{?\s*first_name\s*\}?\}/gi, name),
    text: text + `\n\nUnsubscribe: ${SITE}/.netlify/functions/unsubscribe?cid=${s.contact_id}`,
    html: `<div style="font-family:Arial,sans-serif;font-size:16px;color:#111;max-width:560px">${paras}` +
      `<p style="font-size:12px;color:#444;margin-top:28px">New Urban Influence, Detroit. <a href="${SITE}/.netlify/functions/unsubscribe?cid=${s.contact_id}" style="color:#444">Unsubscribe</a></p>` +
      `<img src="${track}?cid=${s.contact_id}&id=${sendId}" width="1" height="1" alt="" style="display:none"></div>`,
  };
}

exports.handler = async () => {
  if (await require('./utils/automation-switch').isPaused('email_campaigns')) return { statusCode: 200, body: JSON.stringify({ paused: true }) };
  const h = detroitHour();
  if (h < 10 || h >= 19) return { statusCode: 200, body: JSON.stringify({ skipped: 'outside hours' }) };
  const url = process.env.SUPABASE_URL || 'https://jcgvkyizoimwbolhfpta.supabase.co';
  const key = process.env.SUPABASE_SECRET_KEY_BACKOFFICE || process.env.SUPABASE_SERVICE_KEY;
  const user = process.env.HOSTINGER_EMAIL, pass = process.env.HOSTINGER_PASSWORD;
  if (!key || !user || !pass) return { statusCode: 500, body: JSON.stringify({ error: 'not configured' }) };
  const H = dbHeaders(key);
  const db = async (path, opts) => { const r = await fetch(`${url}/rest/v1/${path}`, { ...opts, headers: { ...H, ...(opts && opts.headers) } }); if (!r.ok) throw new Error(`db ${r.status}`); const t = await r.text(); return t ? JSON.parse(t) : null; };

  const camp = (await db('email_campaigns?status=in.(queued,sending)&select=*&order=queued_at.asc&limit=1'))[0];
  if (!camp) return { statusCode: 200, body: JSON.stringify({ sent: 0 }) };
  if (camp.status === 'queued') await db(`email_campaigns?id=eq.${camp.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'sending' }) });

  const batch = await db(`email_campaign_sends?campaign_id=eq.${camp.id}&status=eq.pending&select=*&order=id.asc&limit=300`);
  const ids = batch.map((s) => s.contact_id).filter(Boolean);
  const info = {};
  if (ids.length) (await db(`crm_contacts?id=in.(${ids.join(',')})&select=id,email_unsubscribed,email_bounced,last_broadcast_at`)).forEach((c) => { info[c.id] = c; });
  const tx = nodemailer.createTransport({ host: 'smtp.hostinger.com', port: 465, secure: true, auth: { user, pass } });
  const recent = Date.now() - 2 * 86400000;
  let sent = 0, skipped = 0;
  for (const s of batch) {
    if (sent >= PER_RUN) break;
    const c = info[s.contact_id];
    if (c && (c.email_unsubscribed || c.email_bounced)) { await db(`email_campaign_sends?id=eq.${s.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'skipped' }) }); skipped++; continue; }
    if (c && c.last_broadcast_at && new Date(c.last_broadcast_at).getTime() > recent) continue; // emailed lately, try next hour
    const log = await db('communications', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ channel: 'email', direction: 'outbound', subject: camp.subject, message: camp.subject, status: 'sent', metadata: { handler: 'email-campaign', campaign_id: camp.id, to: s.email, contact_id: s.contact_id } }) });
    const m = build(camp, s, log && log[0] && log[0].id);
    try {
      await tx.sendMail({ from: process.env.MAIL_FROM || user, to: s.email, subject: m.subject, text: m.text, html: m.html, headers: { 'List-Unsubscribe': `<${SITE}/.netlify/functions/unsubscribe?cid=${s.contact_id}>` } });
      await db(`email_campaign_sends?id=eq.${s.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'sent', sent_at: new Date().toISOString() }) });
      if (s.contact_id) await db(`crm_contacts?id=eq.${s.contact_id}`, { method: 'PATCH', body: JSON.stringify({ last_broadcast_at: new Date().toISOString(), last_broadcast_subject: m.subject }) });
      sent++;
    } catch (e) {
      await db(`email_campaign_sends?id=eq.${s.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'failed' }) });
      if (log && log[0]) await db(`communications?id=eq.${log[0].id}`, { method: 'PATCH', body: JSON.stringify({ status: 'failed' }) });
    }
  }
  const left = await db(`email_campaign_sends?campaign_id=eq.${camp.id}&status=eq.pending&select=id&limit=1`);
  const done = await db(`email_campaign_sends?campaign_id=eq.${camp.id}&status=eq.sent&select=id`);
  await db(`email_campaigns?id=eq.${camp.id}`, { method: 'PATCH', body: JSON.stringify(left.length ? { sent: done.length } : { sent: done.length, status: 'done', finished_at: new Date().toISOString() }) });
  await db('agent_logs', { method: 'POST', body: JSON.stringify({ agent_id: 'email_campaigns', status: 'success', metadata: { campaign: camp.id, sent, skipped } }) }).catch(() => {});
  return { statusCode: 200, body: JSON.stringify({ sent, skipped }) };
};
