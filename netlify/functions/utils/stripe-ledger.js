// stripe-ledger.js — puts every Stripe payment into the money list (finance_payments),
// which is what client pages and the Money screens read. Keyed on the Stripe payment
// id (ref, unique), so retries and overlapping events never count a payment twice.

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const norm = (s) => clean(s).toLowerCase();
const bare = (s) => norm(String(s || '').replace(/\([^)]*\)/g, ' '));
const PENDING = '(Stripe - name pending)';

// Date the client paid, in Detroit time.
function detroitDate(iso) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Detroit' }).format(iso ? new Date(iso) : new Date());
}

// Which customer a receipt belongs to. Past receipts win, because that is where a
// person paying for someone else (or a typo at checkout) has already been sorted out.
function matchCustomer({ name, email }, { receipts, customers }) {
  const n = norm(name), e = norm(email);
  for (const id of [n, e]) {
    const past = id && receipts.find((r) => norm(r.name_on_receipt) === id);
    if (past) return past.customer;
  }
  const byEmail = e && customers.find((c) => norm(c.email) === e || (c.aliases || []).some((a) => norm(a) === e));
  if (byEmail) return byEmail.name;
  if (!n) return null;
  const exact = customers.find((c) => norm(c.name) === n);
  if (exact) return exact.name;
  // "Alisha Peterson" → "Alisha Peterson (Ruut & Ryze Wellness)", only when one customer fits.
  const loose = customers.filter((c) => bare(c.name) === n || (c.aliases || []).some((a) => norm(a) === n));
  return loose.length === 1 ? loose[0].name : null;
}

async function recordLedgerPayment(url, key, p) {
  if (!p.paymentIntent || !p.cents || p.cents <= 0) return;
  const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  const call = async (path, opts = {}) => {
    const r = await fetch(`${url}/rest/v1/${path}`, { ...opts, headers: { ...headers, ...opts.headers } });
    if (!r.ok) throw new Error(`money list ${opts.method || 'GET'} failed (${r.status}): ${(await r.text()).slice(0, 200)}`);
    return opts.method ? null : r.json();
  };

  const [receipts, customers] = await Promise.all([
    call('finance_payments?select=customer,name_on_receipt&source=eq.Stripe&name_pending=is.false&name_on_receipt=not.is.null&order=paid_on.desc,id.desc&limit=1000'),
    call('finance_customers?select=name,email,aliases&source=neq.merged&limit=1000'),
  ]);
  const who = clean(p.name) || clean(p.email);
  const match = matchCustomer(p, { receipts, customers });
  // A new payer with only an email (or nothing) shows as "name needed" in Money.
  const named = { customer: match || who || PENDING, name_on_receipt: who || null, name_pending: !match && !clean(p.name) };

  await call('finance_payments?on_conflict=ref', {
    method: 'POST',
    headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
    body: JSON.stringify({
      paid_on: detroitDate(p.paidAt), source: 'Stripe', ...named, amount: p.cents / 100,
      currency: String(p.currency || 'usd').toUpperCase(),
      memo: clean(p.description).slice(0, 200) || null, ref: p.paymentIntent, is_personal: false,
    }),
  });
  // An earlier event may have saved this payment before Stripe told us who paid.
  if (!named.name_pending) {
    await call(`finance_payments?ref=eq.${encodeURIComponent(p.paymentIntent)}&name_pending=is.true`, {
      method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(named),
    });
  }
}

module.exports = { recordLedgerPayment, matchCustomer, detroitDate };
