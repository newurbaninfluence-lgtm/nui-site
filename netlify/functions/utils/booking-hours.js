// Server side of the booking hours. The rules are in assets/js/booking-hours.js (shared with the pages);
// the saved hours are in nui_profile key 'booking_hours'. Read fresh on every call, so changes need no deploy.
const rules = require('../../../assets/js/booking-hours.js');

function db() {
  const url = process.env.SUPABASE_URL || 'https://jcgvkyizoimwbolhfpta.supabase.co';
  const key = process.env.SUPABASE_SECRET_KEY_BACKOFFICE || process.env.SUPABASE_SERVICE_KEY;
  const h = { apikey: key, 'Content-Type': 'application/json' };
  if (key && key.startsWith('eyJ')) h.Authorization = `Bearer ${key}`;
  return { url, key, h };
}
async function load() {
  try {
    const { url, key, h } = db(); if (!key) return rules.clean(null);
    const r = await fetch(`${url}/rest/v1/nui_profile?key=eq.booking_hours&select=value`, { headers: h });
    const rows = r.ok ? await r.json() : [];
    return rules.clean(rows[0] && rows[0].value);
  } catch (e) { return rules.clean(null); }
}
async function save(value) {
  const { url, key, h } = db(); if (!key) throw new Error('Database not set up');
  const v = rules.clean(value);
  const r = await fetch(`${url}/rest/v1/nui_profile?on_conflict=key`, { method: 'POST', headers: { ...h, Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ key: 'booking_hours', value: v, updated_at: new Date().toISOString() }) });
  if (!r.ok) throw new Error('Could not save hours: ' + r.status);
  return v;
}
async function problem(date, time) { return rules.problem(String(date || '').slice(0, 10), time, await load()); }
module.exports = { load, save, problem, rules };
