// phone-alert.js — texts Faren's own phone when something he turned on happens.
// Settings → Alerts stores { phone, kinds: { new_text, missed_call, new_lead, robot_broken } } in nui_profile ('alerts').
// Nothing is sent unless he saved a number and switched that kind on. Never texts anyone else.

function dbConf() {
  const url = process.env.SUPABASE_URL || 'https://jcgvkyizoimwbolhfpta.supabase.co';
  const key = process.env.SUPABASE_SECRET_KEY_BACKOFFICE || process.env.SUPABASE_SERVICE_KEY;
  const h = { apikey: key || '' };
  if (key && key.startsWith('eyJ')) h.Authorization = `Bearer ${key}`;
  return { url, key, h };
}

async function getAlerts() {
  const { url, key, h } = dbConf();
  if (!key) return null;
  const r = await fetch(`${url}/rest/v1/nui_profile?key=eq.alerts&select=value`, { headers: h });
  if (!r.ok) return null;
  const rows = await r.json();
  return (rows[0] && rows[0].value) || null;
}

async function sendToOwner(phone, text) {
  const key = process.env.OPENPHONE_API_KEY, from = process.env.OPENPHONE_PHONE_NUMBER;
  if (!key || !from || !phone) throw new Error('Quo is not set up');
  const r = await fetch('https://api.openphone.com/v1/messages', {
    method: 'POST', headers: { Authorization: key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ content: String(text).slice(0, 300), from, to: [phone] }),
  });
  if (!r.ok) throw new Error('Quo refused the alert (' + r.status + ')');
}

// kind: new_text | missed_call | new_lead | robot_broken. otherPhone: the customer's number, so we never loop.
async function alertOwner(kind, text, otherPhone) {
  try {
    const a = await getAlerts();
    if (!a || !a.phone || !a.kinds || !a.kinds[kind]) return false;
    const d = (s) => String(s || '').replace(/\D/g, '').slice(-10);
    if (otherPhone && d(otherPhone) === d(a.phone)) return false;
    await sendToOwner(a.phone, text);
    return true;
  } catch (e) { console.warn('[phone-alert]', e.message); return false; }
}

module.exports = { alertOwner, sendToOwner, getAlerts };
