const { skipIfDuplicateSchedule } = require('./utils/primary-site');
// balance-reminders.js — Netlify Scheduled Function (1st and 15th)
// Emails each client one friendly note listing what they still owe on open invoices.
//
//   • OFF until nui_profile key 'balance_reminders' is {"on": true}.
//   • Only invoices with status sent/overdue and money left; metadata.reminders_off skips one.
//   • At most one email per client every 10 days, even if the job runs twice.
//   • Never charges, never suspends. Email only.
const { sbHeaders, sendEmail } = require('./site-reminders').helpers;
const { maskEmail } = require('./utils/log-safe');

const GAP_DAYS = 10;
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const money = (n) => '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
const left = (i) => Math.round((Number(i.total || 0) - Number(i.amount_paid || 0)) * 100) / 100;

// One entry per client email, with every open invoice on it.
function whoOwes(invoices, now) {
  const by = {};
  for (const i of invoices) {
    const meta = i.metadata || {}, email = String(i.client_email || '').trim().toLowerCase();
    if (!email || left(i) <= 0 || meta.reminders_off) continue;
    by[email] = by[email] || { email, name: i.client_name, invoices: [] };
    by[email].invoices.push(i);
  }
  return Object.values(by).filter((c) => !c.invoices.some((i) => {
    const last = Date.parse((i.metadata || {}).last_balance_reminder || '');
    return last && now - last < GAP_DAYS * 86400000;
  }));
}

function buildEmail(client) {
  const first = String(client.name || 'there').replace(/\(.*?\)/g, '').trim().split(/\s+/)[0];
  const total = client.invoices.reduce((t, i) => t + left(i), 0);
  const rows = client.invoices.map((i) => {
    const what = (i.items || []).map((x) => x.description).filter(Boolean).join(', ') || `Invoice ${i.invoice_number}`;
    const paid = Number(i.amount_paid || 0);
    const url = /^https:\/\//.test((i.metadata || {}).pay_url || '') ? i.metadata.pay_url : null;
    return `<tr><td style="padding:12px 0;border-top:1px solid #ddd;">${esc(what)}${paid ? `<br><span style="color:#444;">${money(paid)} of ${money(i.total)} paid so far. Thank you.</span>` : ''}${url ? `<br><a href="${esc(url)}" style="color:#D90429;font-weight:700;">Pay this one</a>` : ''}</td><td style="padding:12px 0;border-top:1px solid #ddd;text-align:right;font-weight:700;vertical-align:top;">${money(left(i))}</td></tr>`;
  }).join('');
  return {
    subject: `Your balance with New Urban Influence: ${money(total)}`,
    html: `<div style="font-family:-apple-system,Arial,sans-serif;max-width:560px;margin:0 auto;color:#111;font-size:16px;line-height:1.6;padding:24px;">
<p>Hi ${esc(first)},</p>
<p>Thanks for working with us. Here's a quick note on what's still open on your account, so it's easy to keep track of.</p>
<table style="width:100%;border-collapse:collapse;font-size:16px;">${rows}
<tr><td style="padding:12px 0;border-top:2px solid #111;font-weight:700;">Balance</td><td style="padding:12px 0;border-top:2px solid #111;text-align:right;font-weight:700;">${money(total)}</td></tr></table>
<p>If you'd rather split it up, reply with what works for you and we'll set the dates. If you already paid, let us know and we'll fix it on our side.</p>
<p>Faren Young<br>New Urban Influence<br>(248) 487-8747</p></div>`,
  };
}

exports.handler = async (event) => {
  const dup = skipIfDuplicateSchedule(event, 'balance-reminders'); if (dup) return dup;
  const url = process.env.SUPABASE_URL;
  const db = async (path, opts = {}) => {
    const r = await fetch(`${url}/rest/v1/${path}`, { ...opts, headers: { ...sbHeaders(), ...opts.headers } });
    if (!r.ok) throw new Error(`${path.split('?')[0]} ${opts.method || 'GET'} failed (${r.status})`);
    return opts.method ? null : r.json();
  };
  const [setting] = await db('nui_profile?key=eq.balance_reminders&select=value');
  if (!setting || !setting.value || setting.value.on !== true) return { statusCode: 200, body: JSON.stringify({ off: true }) };

  const now = Date.now(), out = { emailed: 0, errors: 0 };
  const open = await db('invoices?status=in.(sent,overdue)&select=id,invoice_number,client_name,client_email,items,total,amount_paid,metadata&limit=500');
  for (const client of whoOwes(open, now)) {
    try {
      const { subject, html } = buildEmail(client);
      await sendEmail(client.email, subject, html);
      out.emailed++;
      for (const i of client.invoices) {
        await db(`invoices?id=eq.${i.id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ metadata: { ...(i.metadata || {}), last_balance_reminder: new Date(now).toISOString() } }) });
      }
      console.log(`balance reminder emailed → ${maskEmail(client.email)}`);
    } catch (e) { out.errors++; console.error('balance-reminders:', e.message); }
  }
  return { statusCode: 200, body: JSON.stringify(out) };
};
module.exports.whoOwes = whoOwes;
module.exports.buildEmail = buildEmail;
