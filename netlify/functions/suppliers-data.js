// suppliers-data.js — owner-only suppliers (printers) and the prices they charge NUI.
// GET  → { suppliers: [{ ...supplier, prices: [...] }] }
// POST → { action: 'save_supplier', id, fields }          edit contact details
//        { action: 'save_price', id?, supplier_id, fields }  add or edit a cost price
//        { action: 'delete_price', id }
// Auth: X-Admin-Token. Tables have RLS on and no policies: only this server key reads them.
const { requireAdmin } = require('./utils/security');

const HEADERS = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const SUPPLIER_FIELDS = ['name', 'contact_name', 'email', 'phone', 'address', 'website', 'order_url', 'how_to_order', 'notes'];
const PRICE_FIELDS = ['item', 'qty', 'cost', 'note'];

function dbHeaders(key) {
  const h = { apikey: key };
  if (key.startsWith('eyJ')) h.Authorization = `Bearer ${key}`;
  return h;
}
function fail(code, msg) { return Object.assign(new Error(msg), { code }); }
function clean(fields, allowed) {
  const out = {};
  for (const f of allowed) {
    if (fields && Object.prototype.hasOwnProperty.call(fields, f)) {
      const v = fields[f] == null ? null : String(fields[f]).trim().slice(0, 2000);
      out[f] = v === '' ? null : v;
    }
  }
  return out;
}
async function db(url, key, path, opts) {
  const r = await fetch(`${url}/rest/v1/${path}`, {
    ...opts,
    headers: { ...dbHeaders(key), 'Content-Type': 'application/json', ...(opts && opts.headers) },
  });
  if (!r.ok) throw fail(r.status === 409 ? 409 : 500, r.status === 409 ? 'That name is already used' : `Database error (${r.status})`);
  return r.status === 204 ? null : r.json();
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'GET' && event.httpMethod !== 'POST') return { statusCode: 405, headers: HEADERS, body: '{}' };
  const auth = requireAdmin(event);
  if (!auth.authorized) return { statusCode: 401, headers: HEADERS, body: JSON.stringify({ error: auth.error }) };

  const url = process.env.SUPABASE_URL || 'https://jcgvkyizoimwbolhfpta.supabase.co';
  const key = process.env.SUPABASE_SECRET_KEY_BACKOFFICE || process.env.SUPABASE_SERVICE_KEY;
  if (!key) return { statusCode: 500, headers: HEADERS, body: JSON.stringify({ error: 'Database key is not set up' }) };

  try {
    if (event.httpMethod === 'GET') {
      const [suppliers, prices] = await Promise.all([
        db(url, key, 'suppliers?select=*&order=sort_order.asc,name.asc'),
        db(url, key, 'supplier_prices?select=*&order=sort_order.asc,id.asc'),
      ]);
      suppliers.forEach(s => { s.prices = prices.filter(p => p.supplier_id === s.id); });
      return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ suppliers }) };
    }

    const body = JSON.parse(event.body || '{}');

    if (body.action === 'save_supplier') {
      const id = Number(body.id);
      if (!Number.isInteger(id) || id <= 0) throw fail(400, 'Missing supplier');
      const patch = clean(body.fields, SUPPLIER_FIELDS);
      if ('name' in patch && !patch.name) throw fail(400, 'Name is required');
      if (!Object.keys(patch).length) throw fail(400, 'Nothing to save');
      patch.updated_at = new Date().toISOString();
      const rows = await db(url, key, `suppliers?id=eq.${id}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(patch) });
      return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ supplier: rows[0] }) };
    }

    if (body.action === 'save_price') {
      const patch = clean(body.fields, PRICE_FIELDS);
      if ('cost' in patch && patch.cost !== null) {
        const n = Number(String(patch.cost).replace(/[$,]/g, ''));
        if (!isFinite(n) || n < 0) throw fail(400, 'Cost must be a number');
        patch.cost = n;
      }
      if (body.id) {
        const id = Number(body.id);
        if (!Number.isInteger(id) || id <= 0) throw fail(400, 'Missing price');
        if ('item' in patch && !patch.item) throw fail(400, 'Item is required');
        const rows = await db(url, key, `supplier_prices?id=eq.${id}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(patch) });
        return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ price: rows[0] }) };
      }
      const sid = Number(body.supplier_id);
      if (!Number.isInteger(sid) || sid <= 0) throw fail(400, 'Missing supplier');
      if (!patch.item) throw fail(400, 'Item is required');
      const rows = await db(url, key, 'supplier_prices', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ ...patch, supplier_id: sid, sort_order: 999 }) });
      return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ price: rows[0] }) };
    }

    if (body.action === 'delete_price') {
      const id = Number(body.id);
      if (!Number.isInteger(id) || id <= 0) throw fail(400, 'Missing price');
      await db(url, key, `supplier_prices?id=eq.${id}`, { method: 'DELETE' });
      return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ ok: true }) };
    }

    throw fail(400, 'Unknown action');
  } catch (e) {
    return { statusCode: e.code || 500, headers: HEADERS, body: JSON.stringify({ error: e.message || 'Something went wrong' }) };
  }
};
