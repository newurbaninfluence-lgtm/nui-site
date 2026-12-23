// finance-summary.js — owner-only money + customer-history data for the back office
// GET  → { payments, expenses, customers, invoices } from the finance_* tables
// POST → { action: 'add_payment', paid_on, customer, amount, source, memo }  or  { action: 'update_customer', id, fields: { name?, phone?, email?, notes?, company? } }
// Auth: X-Admin-Token (same as the rest of the back office). Tables have RLS on and no
// policies, so only this server-side key can read or write them.
const { requireAdmin } = require('./utils/security');

const HEADERS = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const EDITABLE = ['name', 'phone', 'email', 'notes', 'company'];

function dbHeaders(key) {
  const h = { apikey: key };
  if (key.startsWith('eyJ')) h.Authorization = `Bearer ${key}`; // legacy JWT keys only
  return h;
}

async function readAll(url, key, table, cols, order) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const r = await fetch(`${url}/rest/v1/${table}?select=${cols}&order=${order}`, {
      headers: { ...dbHeaders(key), Range: `${from}-${from + 999}` },
    });
    if (!r.ok) throw new Error(`${table} read failed (${r.status})`);
    const rows = await r.json();
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

async function updateCustomer(url, key, body) {
  const id = Number(body.id);
  if (!Number.isInteger(id) || id <= 0) throw Object.assign(new Error('Missing customer id'), { code: 400 });
  const patch = {};
  for (const f of EDITABLE) {
    if (body.fields && Object.prototype.hasOwnProperty.call(body.fields, f)) {
      const v = body.fields[f] == null ? null : String(body.fields[f]).trim().slice(0, 2000);
      patch[f] = v === '' ? null : v;
    }
  }
  if ('name' in patch && !patch.name) throw Object.assign(new Error('Name is required'), { code: 400 });
  if (!Object.keys(patch).length) throw Object.assign(new Error('Nothing to save'), { code: 400 });
  patch.updated_at = new Date().toISOString();

  const old = await fetch(`${url}/rest/v1/finance_customers?id=eq.${id}&select=name`, { headers: dbHeaders(key) }).then(r => r.json());
  if (!Array.isArray(old) || !old.length) throw Object.assign(new Error('Customer not found'), { code: 404 });
  const r = await fetch(`${url}/rest/v1/finance_customers?id=eq.${id}`, {
    method: 'PATCH',
    headers: { ...dbHeaders(key), 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify(patch),
  });
  if (!r.ok) throw Object.assign(new Error(r.status === 409 ? 'Another customer already has that name' : `Save failed (${r.status})`), { code: r.status === 409 ? 409 : 500 });
  // A rename carries the customer's payment and invoice history with it.
  if (patch.name && patch.name !== old[0].name) {
    const enc = encodeURIComponent(old[0].name);
    await Promise.all(['finance_payments', 'finance_invoices'].map(t =>
      fetch(`${url}/rest/v1/${t}?customer=eq.${enc}`, {
        method: 'PATCH',
        headers: { ...dbHeaders(key), 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ customer: patch.name }),
      })));
  }
  return (await r.json())[0];
}


const SOURCES = ['Cash App', 'Zelle', 'Stripe', 'Cash', 'Check', 'Venmo', 'PayPal', 'GCash', 'Bank', 'Other'];

async function addPayment(url, key, body) {
  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000) throw Object.assign(new Error('Enter an amount above zero'), { code: 400 });
  const paid_on = String(body.paid_on || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paid_on)) throw Object.assign(new Error('Pick the date it was paid'), { code: 400 });
  const customer = String(body.customer || '').trim().slice(0, 200);
  if (!customer) throw Object.assign(new Error('Pick who paid'), { code: 400 });
  const source = SOURCES.includes(body.source) ? body.source : 'Other';
  const row = { paid_on, source, customer, amount: Math.round(amount * 100) / 100, currency: 'USD',
    memo: body.memo ? String(body.memo).trim().slice(0, 500) : null, is_personal: false, name_pending: false };
  const r = await fetch(`${url}/rest/v1/finance_payments`, {
    method: 'POST',
    headers: { ...dbHeaders(key), 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify(row),
  });
  if (!r.ok) throw Object.assign(new Error(`Save failed (${r.status})`), { code: 500 });
  return (await r.json())[0];
}

// Start here: the work log (done / waiting / problem / decision) and NU Flyers orders.
// Open items always come back; closed ones only from the last 14 days.
async function readStartHere(url, key) {
  const since = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10);
  const get = async (path) => {
    const r = await fetch(`${url}/rest/v1/${path}`, { headers: dbHeaders(key) });
    if (!r.ok) throw new Error(`${path.split('?')[0]} read failed (${r.status})`);
    return r.json();
  };
  const [work, flyerOrders] = await Promise.all([
    get(`work_items?select=id,day,client,kind,title,details,status,closed_at&or=(status.eq.open,day.gte.${since})&order=day.desc,id.desc&limit=300`),
    get(`flyer_orders?select=order_number,client_name,event_name,event_date,total,status,payment_status,created_at&client_name=neq.Test%20Order&order=created_at.desc&limit=50`),
  ]);
  return { work, flyerOrders };
}

// The monthly goal card: what comes in every month now, what is about to start
// (nui_profile.money_goal), and who still owes on an invoice.
async function readGoal(url, key) {
  const get = async (path) => {
    const r = await fetch(`${url}/rest/v1/${path}`, { headers: dbHeaders(key) });
    if (!r.ok) throw new Error(`${path.split('?')[0]} read failed (${r.status})`);
    return r.json();
  };
  const [saved, sites, open] = await Promise.all([
    get('nui_profile?key=eq.money_goal&select=value'),
    get('client_sites?select=client_name,monthly_fee&status=eq.active&billing_status=eq.active&monthly_fee=gt.0'),
    get('invoices?select=client_name,total,amount_paid&status=in.(sent,overdue)&order=created_at.desc&limit=200'),
  ]);
  if (!saved.length) return null;
  const sum = (rows, name, value) => Object.values(rows.reduce((m, r) => {
    const k = r[name] || 'No name';
    m[k] = m[k] || { client: k, amount: 0 };
    m[k].amount = Math.round((m[k].amount + value(r)) * 100) / 100;
    return m;
  }, {})).filter((x) => x.amount > 0).sort((a, b) => b.amount - a.amount);
  const paying = sum(sites, 'client_name', (r) => Number(r.monthly_fee));
  return {
    goal: Number(saved[0].value.goal), coming: saved[0].value.coming || [], paying,
    now: paying.reduce((t, p) => t + p.amount, 0),
    owed: sum(open, 'client_name', (r) => Number(r.total || 0) - Number(r.amount_paid || 0)),
  };
}

async function closeWork(url, key, body) {
  const id = Number(body.id);
  if (!Number.isInteger(id) || id <= 0) throw Object.assign(new Error('Missing item id'), { code: 400 });
  const r = await fetch(`${url}/rest/v1/work_items?id=eq.${id}`, {
    method: 'PATCH',
    headers: { ...dbHeaders(key), 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({ status: 'closed', closed_at: new Date().toISOString() }),
  });
  if (!r.ok) throw Object.assign(new Error(`Save failed (${r.status})`), { code: 500 });
  const rows = await r.json();
  if (!rows.length) throw Object.assign(new Error('Item not found'), { code: 404 });
  return rows[0];
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'GET' && event.httpMethod !== 'POST') return { statusCode: 405, headers: HEADERS, body: '{}' };
  const auth = requireAdmin(event);
  if (!auth.authorized) return { statusCode: 401, headers: HEADERS, body: JSON.stringify({ error: auth.error }) };

  const url = process.env.SUPABASE_URL || 'https://jcgvkyizoimwbolhfpta.supabase.co';
  const key = process.env.SUPABASE_SECRET_KEY_BACKOFFICE || process.env.SUPABASE_SERVICE_KEY;
  if (!key) return { statusCode: 500, headers: HEADERS, body: JSON.stringify({ error: 'Database key not set' }) };

  try {
    if (event.httpMethod === 'POST') {
      let body;
      try { body = JSON.parse(event.body || '{}'); } catch (e) { return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'Bad request' }) }; }
      if (body.action === 'add_payment') {
        const payment = await addPayment(url, key, body);
        return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ ok: true, payment }) };
      }
      if (body.action === 'close_work') {
        const item = await closeWork(url, key, body);
        return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ ok: true, item }) };
      }
      if (body.action !== 'update_customer') return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'Unknown action' }) };
      const customer = await updateCustomer(url, key, body);
      return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ ok: true, customer }) };
    }
    const [payments, expenses, customers, invoices, startHere, goal] = await Promise.all([
      readAll(url, key, 'finance_payments', 'paid_on,source,customer,amount,currency,memo,is_personal,name_pending', 'paid_on.desc'),
      readAll(url, key, 'finance_expenses', 'spent_on,vendor,amount,account,category', 'spent_on.desc'),
      readAll(url, key, 'finance_customers', 'id,name,company,email,phone,address,aliases,notes,source,kind', 'name.asc'),
      readAll(url, key, 'finance_invoices', 'customer,source,invoice_no,invoiced_on,items,total,paid,written_off,status,note', 'invoiced_on.desc'),
      // Start here must never take the money screens down with it.
      readStartHere(url, key).catch(e => { console.error('[finance-summary] start here', e.message); return { work: [], flyerOrders: [], error: true }; }),
      readGoal(url, key).catch(e => { console.error('[finance-summary] goal', e.message); return null; }),
    ]);
    return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ payments, expenses, customers: customers.filter(c => c.source !== 'merged'), invoices, startHere, goal }) };
  } catch (e) {
    console.error('[finance-summary]', e.message);
    const code = e.code && e.code < 500 ? e.code : 500;
    return { statusCode: code, headers: HEADERS, body: JSON.stringify({ error: code < 500 ? e.message : 'Could not load money data' }) };
  }
};
