'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');

process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test';
process.env.SUPABASE_URL = 'https://db.test';
process.env.SUPABASE_SERVICE_KEY = 'key';
const { handler } = require('../netlify/functions/stripe-webhook');
const { matchCustomer, detroitDate } = require('../netlify/functions/utils/stripe-ledger');

const customers = [
  { name: 'Client One (The Venue)', email: null, aliases: ['Venue'] },
  { name: 'Promoter Two', email: 'two@example.com', aliases: [] },
  { name: 'Client Three (Wellness)', email: null, aliases: ['client three'] },
  { name: 'Old Record', email: null, aliases: ['Partner Payer'] },
];
const receipts = [
  { name_on_receipt: 'Partner Payer', customer: 'Promoter Four' },
  { name_on_receipt: 'Client n Oen', customer: 'Client One (The Venue)' },
];

// Pretend database: only what the webhook touches, with a unique ref like the real index.
let ledger, failLedger;
const json = (body, status = 200) => new Response(body == null ? null : JSON.stringify(body), { status });
global.fetch = async (u, o = {}) => {
  const url = new URL(u), table = url.pathname.split('/').pop(), q = url.searchParams;
  if (table === 'finance_customers') return json(customers);
  if (table !== 'finance_payments') return json(o.method ? null : [], o.method ? 201 : 200);
  if (!o.method) return json(receipts);
  if (failLedger) return json({ message: 'down' }, 500);
  const body = JSON.parse(o.body);
  if (o.method === 'POST') { if (!ledger.some((r) => r.ref === body.ref)) ledger.push(body); }
  else ledger.filter((r) => `eq.${r.ref}` === q.get('ref') && r.name_pending).forEach((r) => Object.assign(r, body));
  return json(null, 201);
};
const send = (type, object) => {
  const body = JSON.stringify({ type, data: { object } }), t = 1;
  const v1 = crypto.createHmac('sha256', 'whsec_test').update(`${t}.${body}`).digest('hex');
  return handler({ httpMethod: 'POST', headers: { 'stripe-signature': `t=${t},v1=${v1}` }, body });
};
const intent = (id, cents, payer, extra) => send('payment_intent.succeeded', { id, amount_received: cents, currency: 'usd', created: 1797229600, charges: { data: [{ billing_details: payer }] }, ...extra });
const checkout = (id, cents, payer) => send('checkout.session.completed', { id: 'cs_1', mode: 'payment', payment_status: 'paid', payment_intent: id, amount_total: cents, customer_details: payer, metadata: {} });
test.beforeEach(() => { ledger = []; failLedger = false; });

test('subscription payment lands under the right client', async () => {
  await send('invoice.paid', { id: 'in_1', number: 'A-1', amount_paid: 65000, customer_name: 'client one', payment_intent: 'pi_sub', lines: { data: [] } });
  assert.equal(ledger.length, 1);
  assert.equal(ledger[0].customer, 'Client One (The Venue)');
  assert.equal(ledger[0].amount, 650);
  assert.equal(ledger[0].source, 'Stripe');
});

test('dashboard charge with no checkout is saved', async () => {
  await intent('pi_direct', 22000, { name: 'Client  n Oen' }, { description: 'Ad spend' });
  assert.deepEqual([ledger[0].customer, ledger[0].amount, ledger[0].memo], ['Client One (The Venue)', 220, 'Ad spend']);
});

test('same payment from two events and a retry counts once, in either order', async () => {
  const payer = { name: 'Promoter  Two ' };
  await checkout('pi_a', 6000, payer); await intent('pi_a', 6000, payer); await checkout('pi_a', 6000, payer);
  await intent('pi_b', 6000, payer); await checkout('pi_b', 6000, payer);
  assert.deepEqual(ledger.map((r) => r.ref), ['pi_a', 'pi_b']);
});

test('two real payments of the same amount both count', async () => {
  await checkout('pi_1', 6500, { name: 'Promoter Two' }); await checkout('pi_2', 6500, { name: 'Promoter Two' });
  assert.equal(ledger.length, 2);
});

test('nameless payment is marked name needed, then filled in', async () => {
  await intent('pi_n', 5000, {});
  assert.equal(ledger[0].name_pending, true);
  await checkout('pi_n', 5000, { name: 'Client Three' });
  assert.deepEqual([ledger.length, ledger[0].customer, ledger[0].name_pending], [1, 'Client Three (Wellness)', false]);
});

test('matching: past receipts beat old records, strangers are not guessed', () => {
  const m = (name, email) => matchCustomer({ name, email }, { receipts, customers });
  assert.equal(m('partner payer'), 'Promoter Four');
  assert.equal(m('Someone', 'TWO@example.com'), 'Promoter Two');
  assert.equal(m('Brand New Person'), null);
});

test('a failed save makes Stripe try again', async () => {
  failLedger = true;
  assert.equal((await intent('pi_f', 100, { name: 'x' })).statusCode, 500);
});

test('late-night payments keep the Detroit date', () => assert.equal(detroitDate('2026-12-09T02:21:19Z'), '2026-12-08'));
