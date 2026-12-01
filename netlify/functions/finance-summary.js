// finance-summary.js — owner-only money data for /app/money.html
// GET  → { payments: [...], expenses: [...] } from finance_payments / finance_expenses
// Auth: X-Admin-Token (same as the rest of the back office). Tables have RLS on and no
// policies, so only this server-side key can read them.
const { requireAdmin } = require('./utils/security');

const HEADERS = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };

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

exports.handler = async (event) => {
  if (event.httpMethod !== 'GET') return { statusCode: 405, headers: HEADERS, body: '{}' };
  const auth = requireAdmin(event);
  if (!auth.authorized) return { statusCode: 401, headers: HEADERS, body: JSON.stringify({ error: auth.error }) };

  const url = process.env.SUPABASE_URL || 'https://jcgvkyizoimwbolhfpta.supabase.co';
  const key = process.env.SUPABASE_SECRET_KEY_BACKOFFICE || process.env.SUPABASE_SERVICE_KEY;
  if (!key) return { statusCode: 500, headers: HEADERS, body: JSON.stringify({ error: 'Database key not set' }) };

  try {
    const [payments, expenses] = await Promise.all([
      readAll(url, key, 'finance_payments', 'paid_on,source,customer,amount,currency,memo,is_personal,name_pending', 'paid_on.desc'),
      readAll(url, key, 'finance_expenses', 'spent_on,vendor,amount,account,category', 'spent_on.desc'),
    ]);
    return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ payments, expenses }) };
  } catch (e) {
    console.error('[finance-summary]', e.message);
    return { statusCode: 500, headers: HEADERS, body: JSON.stringify({ error: 'Could not load money data' }) };
  }
};
