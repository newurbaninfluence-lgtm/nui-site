// automation-switch.js — one shared on/off check for scheduled robots.
// Faren flips a switch on the Automations list; that writes the robot's id into
// nui_profile (key 'automations') under `paused`. Each scheduled function asks here first.
// If anything goes wrong reading the switch, the robot runs as before (it never gets stuck off).

async function pausedList() {
  const url = process.env.SUPABASE_URL || 'https://jcgvkyizoimwbolhfpta.supabase.co';
  const key = process.env.SUPABASE_SECRET_KEY_BACKOFFICE || process.env.SUPABASE_SERVICE_KEY;
  if (!key) return [];
  const h = { apikey: key };
  if (key.startsWith('eyJ')) h.Authorization = `Bearer ${key}`;
  const r = await fetch(`${url}/rest/v1/nui_profile?key=eq.automations&select=value`, { headers: h });
  if (!r.ok) return [];
  const rows = await r.json();
  const v = rows[0] && rows[0].value;
  return Array.isArray(v && v.paused) ? v.paused : [];
}

async function isPaused(id) {
  try { return (await pausedList()).includes(id); } catch (e) { return false; }
}

module.exports = { isPaused, pausedList };
