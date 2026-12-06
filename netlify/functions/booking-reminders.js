// booking-reminders.js — runs hourly. Texts people who booked a call, from the NUI business line (Quo):
// one reminder about 24 hours before and one about 1 hour before. Each is sent once (flagged on the meeting).
// Faren can pause it from Settings, Automations. No-show rebook texts are NOT automatic; they wait for his tap.
const { skipIfDuplicateSchedule } = require('./utils/primary-site');
const invite = require('./utils/call-invite');

const { detroitMs } = require('./utils/detroit-time');

exports.handler = async (event) => {
  const __dup = skipIfDuplicateSchedule(event, 'booking-reminders'); if (__dup) return __dup;
  if (await require('./utils/automation-switch').isPaused('booking_reminders')) return { statusCode: 200, body: JSON.stringify({ paused: true }) };

  const url = process.env.SUPABASE_URL || 'https://jcgvkyizoimwbolhfpta.supabase.co';
  const key = process.env.SUPABASE_SECRET_KEY_BACKOFFICE || process.env.SUPABASE_SERVICE_KEY;
  const qk = process.env.OPENPHONE_API_KEY, qn = process.env.OPENPHONE_PHONE_NUMBER;
  if (!key || !qk || !qn) return { statusCode: 200, body: JSON.stringify({ skipped: 'not set up' }) };
  const h = { apikey: key, 'Content-Type': 'application/json' };
  if (key.startsWith('eyJ')) h.Authorization = `Bearer ${key}`;

  const today = new Date().toISOString().slice(0, 10);
  const until = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  const r = await fetch(`${url}/rest/v1/meetings?status=in.(scheduled,confirmed)&date=gte.${today}&date=lte.${until}&select=id,client_name,client_phone,date,time,zoom_link,metadata`, { headers: h });
  if (!r.ok) return { statusCode: 500, body: JSON.stringify({ error: 'Could not read bookings' }) };
  const meetings = await r.json();
  const now = Date.now(); let sent = 0;

  for (const m of meetings) {
    const start = detroitMs(m.date, m.time); if (start == null) continue;
    const mins = (start - now) / 60000;
    const meta = m.metadata || {};
    const which = mins > 23 * 60 && mins <= 25 * 60 && !meta.rem24 ? 'rem24' : (mins > 30 && mins <= 90 && !meta.rem1 ? 'rem1' : null);
    if (!which) continue;
    const d = String(m.client_phone || '').replace(/\D/g, '');
    const to = d.length === 10 ? '+1' + d : (d.length === 11 && d[0] === '1' ? '+' + d : '');
    if (!to) continue;
    const first = String(m.client_name || '').trim().split(/\s+/)[0] || 'there';
    const when = invite.whenText(m.date, m.time);
    const text = which === 'rem24'
      ? `Hi ${first}, reminder from New Urban Influence: your call is tomorrow, ${when} (Detroit time).${m.zoom_link ? ' Join here: ' + m.zoom_link : ''} Need to change it? Text or call (248) 487-8747.`
      : `Hi ${first}, your New Urban Influence call starts in about an hour (${m.time}, Detroit time).${m.zoom_link ? ' Join here: ' + m.zoom_link : ''}`;
    // Mark first so a retry can never send twice.
    await fetch(`${url}/rest/v1/meetings?id=eq.${m.id}`, { method: 'PATCH', headers: { ...h, Prefer: 'return=minimal' }, body: JSON.stringify({ metadata: { ...meta, [which]: new Date().toISOString() } }) });
    try {
      const s = await fetch('https://api.openphone.com/v1/messages', { method: 'POST', headers: { Authorization: qk, 'Content-Type': 'application/json' }, body: JSON.stringify({ content: text, from: qn, to: [to] }) });
      if (!s.ok) throw new Error('Quo ' + s.status);
      sent++;
      await fetch(`${url}/rest/v1/communications`, { method: 'POST', headers: { ...h, Prefer: 'return=minimal' }, body: JSON.stringify({ channel: 'sms', direction: 'outbound', message: text, status: 'sent', metadata: { to, kind: 'call_reminder', meeting_id: m.id } }) }).catch(() => {});
    } catch (e) { console.warn('[booking-reminders]', e.message); }
  }
  return { statusCode: 200, body: JSON.stringify({ checked: meetings.length, sent }) };
};
