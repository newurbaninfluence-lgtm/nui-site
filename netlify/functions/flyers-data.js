// flyers-data.js — owner-only NU Flyers orders and price list, worked from the NUI back office.
// nuiflyers.com is the storefront: customers order there and the order is saved in the shared
// database (flyer_orders). Everything after that happens here.
// GET  → { orders, prices }
// POST → { action: 'update_order', order_number, fields }   status, price, notes, event, contact
//        { action: 'mark_paid', order_number, method, paid_on } also records the payment in Money
//        { action: 'pay_link', order_number }                card pay link from nuiflyers.com checkout
//        { action: 'save_price', id, fields }                 edit one price-list item
//        { action: 'decide_change', order_number, charge }   after-approval change: free fix or $20
//        { action: 'decide_price', order_number, approve }   customer asked for a lower price
//        { action: 'upload_url', order_number, kind, ext }   signed upload for a proof or final file
//        { action: 'set_proof', order_number, path, type }   proof is up: customer sees it on their link
//        { action: 'set_final', order_number, path }         final file: unlocks for them once paid
//        { action: 'client_link', order_number }             the customer's personal order link
// Auth: X-Admin-Token, same as the rest of the back office.
const { requireAdmin } = require('./utils/security');

const HEADERS = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const STATUSES = ['new', 'in_progress', 'proof_sent', 'revision', 'delivered', 'canceled'];
const ORDER_TEXT = ['revision_notes', 'event_name', 'client_phone', 'client_email', 'client_name', 'event_venue'];
const PRICE_TEXT = ['name', 'note'];
const METHODS = ['Zelle', 'Cash App', 'Cash', 'Stripe', 'PayPal', 'Venmo', 'Check', 'Other'];
const FLYER_SITE = process.env.NU_FLYERS_URL || 'https://nuiflyers.com';

function dbHeaders(key) {
  const h = { apikey: key };
  if (key.startsWith('eyJ')) h.Authorization = `Bearer ${key}`;
  return h;
}
function fail(code, msg) { return Object.assign(new Error(msg), { code }); }
async function db(url, key, path, opts) {
  const r = await fetch(`${url}/rest/v1/${path}`, {
    ...opts,
    headers: { ...dbHeaders(key), 'Content-Type': 'application/json', ...(opts && opts.headers) },
  });
  if (!r.ok) throw fail(500, `Database error (${r.status})`);
  return r.status === 204 ? null : r.json();
}
function money(v) {
  if (v === '' || v == null) return null;
  const n = Math.round(Number(v) * 100) / 100;
  if (!Number.isFinite(n) || n < 0 || n > 100000) throw fail(400, 'Enter a price like 65 or 54.73');
  return n;
}
function day(v) {
  const s = String(v || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}
function enc(s) { return encodeURIComponent(s); }

async function getOrder(url, key, num) {
  if (!num || typeof num !== 'string') throw fail(400, 'Missing order number');
  const rows = await db(url, key, `flyer_orders?order_number=eq.${enc(num)}&select=*`);
  if (!rows.length) throw fail(404, 'Order not found');
  return rows[0];
}
async function patchOrder(url, key, num, patch) {
  patch.updated_at = new Date().toISOString();
  const rows = await db(url, key, `flyer_orders?order_number=eq.${enc(num)}`, {
    method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(patch),
  });
  return rows[0];
}

// Money is filed under the customer's name in the main customer list, so a flyer
// payment lands on the same person as their other payments ("Sterl (Sterling Sanford)"
// is filed as "Sterling Sanford").
async function moneyName(url, key, clientName) {
  const name = String(clientName || '').trim();
  if (!name) return 'NU Flyers customer';
  const all = await db(url, key, 'finance_customers?select=name,aliases&source=neq.merged');
  const low = name.toLowerCase();
  const inner = (name.match(/\(([^)]+)\)/) || [])[1];
  const hit = all.find(c => c.name.toLowerCase() === low) ||
    (inner && all.find(c => c.name.toLowerCase() === inner.trim().toLowerCase())) ||
    all.find(c => (c.aliases || []).some(a => String(a).toLowerCase() === low));
  return hit ? hit.name : name;
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'GET' && event.httpMethod !== 'POST') return { statusCode: 405, headers: HEADERS, body: '{}' };
  const auth = requireAdmin(event);
  if (!auth.authorized) return { statusCode: 401, headers: HEADERS, body: JSON.stringify({ error: auth.error }) };

  const url = process.env.SUPABASE_URL || 'https://jcgvkyizoimwbolhfpta.supabase.co';
  const key = process.env.SUPABASE_SECRET_KEY_BACKOFFICE || process.env.SUPABASE_SERVICE_KEY;
  if (!key) return { statusCode: 500, headers: HEADERS, body: JSON.stringify({ error: 'Database key is not set up' }) };
  const ok = (o) => ({ statusCode: 200, headers: HEADERS, body: JSON.stringify(o) });

  try {
    if (event.httpMethod === 'GET') {
      const [orders, prices] = await Promise.all([
        db(url, key, 'flyer_orders?select=order_number,client_id,client_name,client_phone,client_email,event_name,event_date,event_venue,event_description,presents,start_time,end_time,djs,hosts,tickets,booths,package,size,add_ons,status,total,list_total,amount_paid,requested_price,price_status,free_reward,change_pending,free_changes_used,paid_changes,approved_at,proof_image,proof_type,proof_sent_at,final_path,payment_status,payment_method,is_rush,revision_notes,created_at,updated_at&client_name=neq.Test%20Order&order=created_at.desc&limit=300'),
        db(url, key, 'flyer_price_items?select=*&order=sort.asc'),
      ]);
      return ok({ orders, prices, site: FLYER_SITE });
    }

    let body;
    try { body = JSON.parse(event.body || '{}'); } catch (e) { throw fail(400, 'Bad request'); }

    if (body.action === 'update_order') {
      await getOrder(url, key, body.order_number);
      const f = body.fields || {}, patch = {};
      if ('status' in f) {
        if (!STATUSES.includes(f.status)) throw fail(400, 'Pick a status from the list');
        patch.status = f.status;
      }
      if ('total' in f) patch.total = money(f.total);
      if ('event_date' in f) patch.event_date = day(f.event_date);
      for (const k of ORDER_TEXT) {
        if (k in f) { const v = f[k] == null ? '' : String(f[k]).trim().slice(0, 2000); patch[k] = v || null; }
      }
      if (!Object.keys(patch).length) throw fail(400, 'Nothing to save');
      return ok({ ok: true, order: await patchOrder(url, key, body.order_number, patch) });
    }

    if (body.action === 'mark_paid') {
      const o = await getOrder(url, key, body.order_number);
      if (o.payment_status === 'paid') throw fail(409, 'This order is already marked paid');
      if (!(Number(o.total) > 0)) throw fail(400, 'Set the price first, then mark it paid');
      const method = METHODS.includes(body.method) ? body.method : 'Other';
      const paid_on = day(body.paid_on) || new Date().toISOString().slice(0, 10);
      // Card payments from the site already come in through the Stripe import, so only
      // payments taken outside Stripe are added to Money here (no double counting).
      if (method !== 'Stripe') {
        await db(url, key, 'finance_payments', {
          method: 'POST', headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({
            paid_on, source: method, customer: await moneyName(url, key, o.client_name),
            amount: Math.round((Number(o.total) - Number(o.amount_paid || 0)) * 100) / 100, currency: 'USD', is_personal: false, name_pending: false,
            memo: `NU Flyers ${o.order_number}${o.event_name ? ' · ' + o.event_name : ''}`.slice(0, 500),
          }),
        });
      }
      const order = await patchOrder(url, key, o.order_number, { payment_status: 'paid', payment_method: method, amount_paid: Number(o.total) });
      return ok({ ok: true, order, addedToMoney: method !== 'Stripe' });
    }

    if (body.action === 'pay_link') {
      const o = await getOrder(url, key, body.order_number);
      if (o.payment_status === 'paid') throw fail(409, 'This order is already paid');
      if (!(Number(o.total) > 0)) throw fail(400, 'Set the price first');
      const r = await fetch(`${FLYER_SITE}/.netlify/functions/create-checkout`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orderNumber: o.order_number }),
      });
      const out = await r.json().catch(() => ({}));
      if (!r.ok || !out.url) throw fail(502, out.error || 'The pay link did not come back. Try again.');
      return ok({ ok: true, url: out.url });
    }

    if (body.action === 'decide_change') {
      const o = await getOrder(url, key, body.order_number);
      if (!o.change_pending) throw fail(409, 'No change is waiting on this order');
      const charge = !!body.charge, fee = 20;
      const patch = { change_pending: false,
        revision_notes: [o.revision_notes, (charge ? 'You charged $20 for this change.' : 'You made this change free.')].filter(Boolean).join('\n') };
      if (charge) {
        patch.paid_changes = (o.paid_changes || 0) + 1;
        patch.total = Number(o.total || 0) + fee;
        patch.list_total = Number(o.list_total || o.total || 0) + fee;
        if (o.payment_status === 'paid') patch.payment_status = 'pending';
      }
      return ok({ ok: true, order: await patchOrder(url, key, o.order_number, patch) });
    }

    if (body.action === 'decide_price') {
      const o = await getOrder(url, key, body.order_number);
      if (o.price_status !== 'requested') throw fail(409, 'No price request on this order');
      const list = Number(o.list_total || o.total || 0), ask = Number(o.requested_price);
      const patch = body.approve
        ? { total: ask, price_status: 'approved', counts_toward_free: list > 0 ? (list - ask) / list < 0.2 : true }
        : { price_status: 'declined' };
      return ok({ ok: true, order: await patchOrder(url, key, o.order_number, patch) });
    }

    if (body.action === 'upload_url') {
      const o = await getOrder(url, key, body.order_number);
      const kind = body.kind === 'final' ? 'final' : 'proof';
      const ext = String(body.ext || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'jpg';
      const bucket = kind === 'final' ? 'flyer-finals' : 'flyer-proofs';
      const path = `${o.order_number}/${kind}-${Date.now()}.${ext}`;
      const r = await fetch(`${url}/storage/v1/object/upload/sign/${bucket}/${path}`, { method: 'POST', headers: { ...dbHeaders(key), Authorization: `Bearer ${key}` } });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.url) throw fail(500, 'Could not start the upload');
      return ok({ ok: true, upload: `${url}/storage/v1${j.url}`, path, bucket,
        publicUrl: kind === 'proof' ? `${url}/storage/v1/object/public/${bucket}/${path}` : null });
    }

    if (body.action === 'set_proof') {
      const o = await getOrder(url, key, body.order_number);
      const path = String(body.path || '');
      if (!path.startsWith(o.order_number + '/')) throw fail(400, 'Bad file');
      return ok({ ok: true, order: await patchOrder(url, key, o.order_number, {
        proof_image: `${url}/storage/v1/object/public/flyer-proofs/${path}`, proof_type: body.type === 'video' ? 'video' : 'image',
        proof_sent_at: new Date().toISOString(), status: 'proof_sent', change_pending: false }) });
    }

    if (body.action === 'set_final') {
      const o = await getOrder(url, key, body.order_number);
      const path = String(body.path || '');
      if (!path.startsWith(o.order_number + '/')) throw fail(400, 'Bad file');
      return ok({ ok: true, order: await patchOrder(url, key, o.order_number, { final_path: path, status: 'delivered' }) });
    }

    if (body.action === 'client_link') {
      const o = await getOrder(url, key, body.order_number);
      if (!o.client_id) throw fail(400, 'This order is not tied to a customer yet');
      const rows = await db(url, key, `flyer_clients?id=eq.${o.client_id}&select=intake_token`);
      if (!rows.length || !rows[0].intake_token) throw fail(404, 'Customer link not found');
      return ok({ ok: true, url: `${FLYER_SITE}/o/${rows[0].intake_token}` });
    }

    if (body.action === 'save_price') {
      const id = String(body.id || '');
      if (!/^[a-z0-9_-]{1,40}$/.test(id)) throw fail(400, 'Missing item');
      const f = body.fields || {}, patch = {};
      for (const k of PRICE_TEXT) if (k in f) patch[k] = String(f[k] || '').trim().slice(0, 300) || null;
      if ('name' in patch && !patch.name) throw fail(400, 'The item needs a name');
      if ('price' in f) { patch.price = money(f.price); if (patch.price == null) throw fail(400, 'The item needs a price'); }
      if ('promo_price' in f) patch.promo_price = money(f.promo_price);
      if ('promo_ends' in f) patch.promo_ends = day(f.promo_ends) ? day(f.promo_ends) + 'T23:59:00-05:00' : null;
      if ('active' in f) patch.active = !!f.active;
      if (!Object.keys(patch).length) throw fail(400, 'Nothing to save');
      patch.updated_at = new Date().toISOString();
      const rows = await db(url, key, `flyer_price_items?id=eq.${enc(id)}`, {
        method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(patch),
      });
      if (!rows.length) throw fail(404, 'Item not found');
      return ok({ ok: true, price: rows[0] });
    }

    throw fail(400, 'Unknown action');
  } catch (e) {
    console.error('[flyers-data]', e.message);
    const code = e.code && e.code < 500 ? e.code : (e.code === 502 ? 502 : 500);
    return { statusCode: code, headers: HEADERS, body: JSON.stringify({ error: code < 500 || code === 502 ? e.message : 'Could not load flyer orders' }) };
  }
};
