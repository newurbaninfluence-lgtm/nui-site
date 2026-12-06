// monty-context.js — everything Monty should know before answering one text.
//   brief(): the business brief Faren keeps up to date (nui_profile 'monty_brief', no deploy to change)
//            plus the live booking rules (nui_profile 'booking_hours').
//   person(contact, phone): who this person is to NUI — their bookings (with change record), website,
//            projects, orders, invoices, Faren's notes on them, and the recent texts and emails.
// Records are matched by phone, then email, then full name (client_sites are often filed by name only).
// Every lookup is best-effort: a failed table read leaves that part out, it never blocks a reply.
const hours = require('./booking-hours');

const BOOK_URL = 'https://newurbaninfluence.com/book';
const TZ = 'America/Detroit';

function dbClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  const h = { apikey: key, Authorization: `Bearer ${key}` };
  return async (path) => {
    try { const r = await fetch(`${url}/rest/v1/${path}`, { headers: h }); return r.ok ? await r.json() : []; } catch (e) { return []; }
  };
}
const enc = encodeURIComponent;
const money = (n) => (n == null || n === '' ? '' : '$' + Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 }));
const day = (d) => { if (!d) return ''; const x = new Date(String(d).slice(0, 10) + 'T12:00:00Z'); return x.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }); };
const ago = (iso) => { const n = Math.round((Date.now() - new Date(iso).getTime()) / 86400000); return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n + ' days ago'; };
const nowDetroit = () => new Date().toLocaleString('en-US', { timeZone: TZ, weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });

async function brief() {
  const db = dbClient();
  const rows = await db(`nui_profile?key=in.(monty_brief,booking_hours)&select=key,value`);
  const get = (k) => (rows.find((r) => r.key === k) || {}).value;
  const b = get('monty_brief');
  const text = typeof b === 'string' ? b : (b && b.text) || '';
  const h = hours.rules.clean(get('booking_hours'));
  return `RIGHT NOW in Detroit: ${nowDetroit()}. All times you give are Detroit time (Eastern).

BOOKING (live rules — never promise a time outside these):
${hours.rules.summary(h)}
Booking link (send this, nothing else): ${BOOK_URL}
New bookings from the link wait for Faren to confirm them. Someone who already has a call can move or cancel it from the "change or cancel" link in their confirmation text or email.
${text ? '\nBUSINESS BRIEF FROM FAREN (current — trust this over anything older):\n' + text : ''}`;
}

async function person(contact, phone, opts) {
  const withTexts = !(opts && opts.texts === false);
  const db = dbClient();
  const d10 = String(phone || '').replace(/\D/g, '').slice(-10);
  const name = contact ? [contact.first_name, contact.last_name].filter(Boolean).join(' ').trim() : '';
  const emails = new Set([contact && contact.email].filter(Boolean).map((e) => e.toLowerCase()));

  // Bookings by phone (last 30 days and everything upcoming).
  const since = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const meetings = d10.length === 10 ? await db(`meetings?client_phone=like.*${d10}&date=gte.${since}&select=id,date,time,status,service,notes,client_email,metadata&order=date.asc,time.asc&limit=10`) : [];
  meetings.forEach((m) => m.client_email && emails.add(m.client_email.toLowerCase()));

  const emailList = [...emails];
  const orEmail = (cols) => emailList.flatMap((e) => cols.map((c) => `${c}.ilike.${enc(e)}`));
  const orName = (col) => (name.includes(' ') ? [`${col}.ilike.${enc(name)}`] : []);

  const clientOr = [d10 ? `phone.like.*${d10}` : null, ...orEmail(['email']), ...orName('name')].filter(Boolean);
  const clients = clientOr.length ? await db(`clients?or=(${clientOr.join(',')})&select=id,name,company,status,current_service,service_started_at,notes&limit=3`) : [];
  const clientIds = clients.map((c) => c.id);

  const siteOr = [d10 ? `contact_phone.like.*${d10}` : null, ...orEmail(['client_email', 'contact_email']), ...orName('client_name'), ...clientIds.map((id) => `client_id.eq.${id}`)].filter(Boolean);
  const sites = siteOr.length ? await db(`client_sites?or=(${siteOr.join(',')})&select=site_name,domain,status,plan,billing_status,monthly_fee,next_due_date,notes&limit=3`) : [];

  const projects = clientIds.length ? await db(`projects?client_id=in.(${clientIds.join(',')})&select=name,status,due_date,description&order=updated_at.desc&limit=4`) : [];
  const orders = clientIds.length ? await db(`orders?client_id=in.(${clientIds.join(',')})&select=order_number,package_name,status,created_at&order=created_at.desc&limit=4`) : [];
  const invOr = [...clientIds.map((id) => `client_id.eq.${id}`), ...orEmail(['client_email'])];
  const invoices = invOr.length ? await db(`invoices?or=(${invOr.join(',')})&select=invoice_number,total,amount_paid,status,due_date&order=created_at.desc&limit=4`) : [];

  // Recent texts (both directions) and emails, oldest first.
  const plus = d10 ? `+1${d10}` : '';
  const texts = plus && withTexts ? await db(`communications?channel=eq.sms&or=(metadata->>to.eq.${enc(plus)},metadata->>from.eq.${enc(plus)})&select=direction,message,created_at,metadata&order=created_at.desc&limit=16`) : [];
  const mails = emailList.length ? await db(`communications?channel=eq.email&or=(${emailList.map((e) => `metadata->>to.ilike.${enc(e)}`).join(',')})&select=direction,subject,created_at&order=created_at.desc&limit=5`) : [];

  const out = [];
  const isClient = clients.length || sites.length || projects.length || orders.length;
  if (isClient) out.push('THIS IS AN EXISTING NUI CLIENT. Relationship mode: helpful and specific, no sales pitch.');
  else if (meetings.length) out.push('This person has booked a call with NUI.');

  if (contact && contact.notes) out.push('FAREN\'S NOTES ON THEM (current): ' + contact.notes);
  clients.forEach((c) => out.push(`Client record: ${c.name}${c.company ? ' (' + c.company + ')' : ''}, status ${c.status || 'n/a'}${c.current_service ? ', service: ' + c.current_service : ''}${c.notes ? '. Notes: ' + String(c.notes).slice(0, 400) : ''}`));
  sites.forEach((s) => out.push(`Website: ${s.site_name}${s.domain ? ' (' + s.domain + ')' : ''}, status ${s.status || 'n/a'}${s.plan ? ', plan ' + s.plan : ''}${s.notes ? '. Notes: ' + String(s.notes).slice(0, 400) : ''}`));
  projects.forEach((p) => out.push(`Project: ${p.name}, status ${p.status || 'n/a'}${p.due_date ? ', due ' + day(p.due_date) : ''}${p.description ? '. ' + String(p.description).slice(0, 200) : ''}`));
  orders.forEach((o) => out.push(`Order ${o.order_number || ''}: ${o.package_name || 'order'}, status ${o.status || 'n/a'} (placed ${ago(o.created_at)})`));
  invoices.forEach((i) => out.push(`Invoice ${i.invoice_number || ''}: total ${money(i.total)}, paid ${money(i.amount_paid || 0)}, status ${i.status || 'n/a'}${i.due_date ? ', due ' + day(i.due_date) : ''}`));

  if (meetings.length) {
    out.push('THEIR BOOKINGS (Detroit time):');
    meetings.forEach((m) => {
      const past = m.date < new Date().toLocaleDateString('en-CA', { timeZone: TZ });
      const word = { scheduled: 'booked', confirmed: 'booked and they confirmed', pending: 'requested, waiting for Faren to confirm', canceled: 'canceled', cancelled: 'canceled', declined: 'declined by Faren (asked to pick another time)', no_show: 'missed' }[m.status] || m.status;
      const hist = (m.metadata && Array.isArray(m.metadata.history) ? m.metadata.history : []).slice(-3).map((e) => e.action + (e.from ? ' from ' + day(e.from.date) + ' ' + e.from.time : '') + (e.note ? ' (' + e.note + ')' : '')).join('; ');
      const waiting = m.metadata && m.metadata.awaiting_client_confirm ? ' — we asked them to reply YES to confirm' : '';
      out.push(`- ${day(m.date)} at ${m.time}: ${word}${past ? ' (past)' : ''}${waiting}${m.notes ? '. Note: ' + String(m.notes).slice(0, 200) : ''}${hist ? '. History: ' + hist : ''}`);
    });
  }

  if (texts.length) {
    out.push('RECENT TEXTS (oldest first):');
    texts.reverse().forEach((t) => {
      const who = t.direction === 'outbound' ? ((t.metadata && t.metadata.handler) === 'team_manual' ? 'Faren' : (t.metadata && /monty/i.test(t.metadata.handler || '')) ? 'Monty (you)' : 'NUI') : 'Them';
      out.push(`${who} (${ago(t.created_at)}): ${String(t.message || '').slice(0, 300)}`);
    });
  }
  if (mails.length) out.push('RECENT EMAILS WE SENT THEM: ' + mails.reverse().map((m) => `"${m.subject || '(no subject)'}" ${ago(m.created_at)}`).join('; '));

  return { isClient: !!isClient, hasBooking: meetings.length > 0, text: out.join('\n') };
}

module.exports = { brief, person, BOOK_URL };
