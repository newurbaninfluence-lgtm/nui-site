'use strict';
const test = require('node:test');
const assert = require('node:assert');
process.env.SUPABASE_URL = 'https://db.test'; process.env.SUPABASE_SERVICE_KEY = 'key';
const fn = require('../netlify/functions/balance-reminders');
const now = Date.parse('2027-01-15T16:00:00Z');
const inv = (o) => ({ client_name: 'Client One', client_email: 'one@example.com', total: 1150, amount_paid: 383.33, items: [{ description: 'Site <build>' }], metadata: {}, ...o });

test('one entry per client, right balance, safe text', () => {
  const [c, ...rest] = fn.whoOwes([inv(), inv({ client_email: 'ONE@example.com', total: 100, amount_paid: 0 })], now);
  assert.equal(rest.length, 0);
  const mail = fn.buildEmail(c);
  assert.match(mail.subject, /\$866\.67$/);
  assert.match(mail.html, /\$383\.33 of \$1,150 paid so far/);
  assert.doesNotMatch(mail.html, /<build>/);
});
test('skips paid up, switched off, no email, and anyone emailed in the last 10 days', () => {
  assert.equal(fn.whoOwes([inv({ amount_paid: 1150 }), inv({ client_email: 'b@x.co', metadata: { reminders_off: true } }), inv({ client_email: null }),
    inv({ client_email: 'c@x.co', metadata: { last_balance_reminder: '2027-01-10T00:00:00Z' } })], now).length, 0);
  assert.equal(fn.whoOwes([inv({ metadata: { last_balance_reminder: '2027-01-01T16:00:00Z' } })], now).length, 1);
});
test('sends nothing until it is switched on', async () => {
  const seen = [];
  global.fetch = async (u) => { seen.push(u); return new Response('[]'); };
  assert.deepEqual(JSON.parse((await fn.handler({ headers: {} })).body), { off: true });
  assert.equal(seen.length, 1);
});
