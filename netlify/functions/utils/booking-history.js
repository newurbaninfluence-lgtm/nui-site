// booking-history.js — a running record on each booking (meetings.metadata.history) of every
// request, confirm, decline, reschedule and cancel: when it happened, who did it, and what it was before.
// Nothing is ever overwritten; the newest 50 entries are kept.
function addHistory(meta, action, by, extra) {
  const m = { ...(meta || {}) };
  const list = Array.isArray(m.history) ? m.history.slice(-49) : [];
  list.push({ at: new Date().toISOString(), action, by, ...(extra || {}) });
  m.history = list;
  return m;
}
module.exports = { addHistory };
