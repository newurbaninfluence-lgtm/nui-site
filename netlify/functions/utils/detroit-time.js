// detroit-time.js — "2:30 PM" or "14:30" on a YYYY-MM-DD date, read as Detroit time, returned as a real instant (ms).
const TZ = 'America/Detroit';
function detroitMs(date, time) {
  const m = String(time || '').trim().match(/^(\d{1,2}):?(\d{2})?\s*(am|pm)?$/i);
  if (!m || !/^\d{4}-\d{2}-\d{2}/.test(String(date))) return null;
  let h = Number(m[1]); const min = Number(m[2] || 0); const ap = (m[3] || '').toLowerCase();
  if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0;
  const [y, mo, d] = String(date).slice(0, 10).split('-').map(Number);
  const want = Date.UTC(y, mo - 1, d, h, min);
  let guess = want;
  for (let i = 0; i < 2; i++) {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(guess));
    const g = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    guess += want - Date.UTC(Number(g.year), Number(g.month) - 1, Number(g.day), Number(g.hour), Number(g.minute));
  }
  return guess;
}
module.exports = { detroitMs };
