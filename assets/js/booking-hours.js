// When people can book a call with Faren (Detroit time). One file for the booking pages and the server.
// The hours themselves live in the database (nui_profile key 'booking_hours'), so changing them never needs a deploy:
// change them from the back office MCP (get_booking_hours / set_booking_hours) or the database.
// Shape: { days: [2,3,4] (0=Sun), windows: [{ label, start: '9:00 AM', last: '3:30 PM' }, ...],
//          notice_hours: 3, same_day_times: ['12:00 PM'], recommended: '12:00 PM', blocked_dates: ['2026-12-24'] }
// same_day_times: from tomorrow on, every open time can be booked; TODAY (Detroit date) only these times can.
//   [] = no same-day calls at all. Faren is up and ready at noon Detroit time, so that is the same-day slot.
// recommended: the time the booking page highlights as the best one to pick.
// A window whose last start is earlier than its first (11:00 PM to 1:30 AM) runs past midnight:
// the after-midnight times show on the next date, under "After midnight (Tuesday night)".
(function (root) {
  var DEFAULT = {
    days: [2, 3, 4],
    windows: [{ label: 'Daytime', start: '9:00 AM', last: '3:30 PM' }, { label: 'Late night', start: '11:00 PM', last: '1:30 AM' }],
    notice_hours: 3,
    same_day_times: ['12:00 PM'],
    recommended: '12:00 PM',
    blocked_dates: []
  };
  var NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  function clock(t) { var m = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(String(t || '').trim()); return m ? (+m[1] % 12 + (/pm/i.test(m[3]) ? 12 : 0)) * 60 + +m[2] : null; }
  function label(min) { var h = Math.floor(min / 60), m = min % 60; return (h % 12 || 12) + ':' + (m < 10 ? '0' : '') + m + ' ' + (h < 12 ? 'AM' : 'PM'); }
  function shift(d, n) { var x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
  function dow(d) { return new Date(d + 'T12:00:00Z').getUTCDay(); }
  function clean(h) {
    h = h || {};
    var out = {
      days: Array.isArray(h.days) ? h.days.map(Number).filter(function (x) { return x >= 0 && x <= 6; }) : DEFAULT.days,
      windows: Array.isArray(h.windows) ? h.windows.filter(function (w) { return w && clock(w.start) != null && clock(w.last) != null; }) : DEFAULT.windows,
      notice_hours: h.notice_hours != null && !isNaN(+h.notice_hours) ? +h.notice_hours : DEFAULT.notice_hours,
      same_day_times: Array.isArray(h.same_day_times) ? h.same_day_times.filter(function (t) { return clock(t) != null; }).map(function (t) { return label(clock(t)); }) : DEFAULT.same_day_times,
      recommended: h.recommended === '' ? '' : (clock(h.recommended) != null ? label(clock(h.recommended)) : DEFAULT.recommended),
      blocked_dates: Array.isArray(h.blocked_dates) ? h.blocked_dates.filter(function (x) { return /^\d{4}-\d{2}-\d{2}$/.test(x); }) : []
    };
    return out;
  }
  function range(a, b) { var s = []; for (var m = a; m <= b; m += 30) s.push(label(m)); return s; }
  // Groups of start times for one calendar date, in time order.
  function groups(d, hours) {
    var H = clean(hours), w = dow(d), prev = shift(d, -1), early = [], rest = [];
    var on = H.days.indexOf(w) >= 0 && H.blocked_dates.indexOf(d) < 0;
    var prevOn = H.days.indexOf(dow(prev)) >= 0 && H.blocked_dates.indexOf(prev) < 0;
    H.windows.forEach(function (win) {
      var a = clock(win.start), b = clock(win.last);
      if (b >= a) { if (on) rest.push({ label: win.label || 'Open times', slots: range(a, b) }); return; }
      if (prevOn) early.push({ label: 'After midnight (' + NAMES[dow(prev)] + ' night)', slots: range(0, b) });
      if (on) rest.push({ label: win.label || 'Night', slots: range(a, 23 * 60 + 30) });
    });
    return early.concat(rest);
  }
  function detroitMs(date, time) {
    var t = clock(time); if (t == null || !/^\d{4}-\d{2}-\d{2}$/.test(String(date).slice(0, 10))) return null;
    var p = String(date).slice(0, 10).split('-').map(Number), want = Date.UTC(p[0], p[1] - 1, p[2], Math.floor(t / 60), t % 60), g = want;
    for (var i = 0; i < 2; i++) {
      var o = {}; new Intl.DateTimeFormat('en-US', { timeZone: 'America/Detroit', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(g)).forEach(function (x) { o[x.type] = x.value; });
      g += want - Date.UTC(+o.year, +o.month - 1, +o.day, +o.hour, +o.minute);
    }
    return g;
  }
  function detroitToday() { var o = {}; new Intl.DateTimeFormat('en-US', { timeZone: 'America/Detroit', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(Date.now())).forEach(function (x) { o[x.type] = x.value; }); return o.year + '-' + o.month + '-' + o.day; }
  function soonEnough(d, t, hours) {
    var H = clean(hours), ms = detroitMs(d, t);
    if (ms == null || ms < Date.now() + H.notice_hours * 3600000) return false;
    // Today (Detroit date) only the same-day times are open; tomorrow on, everything is. After-midnight slots count by their real date.
    var day = String(d).slice(0, 10);
    return day > detroitToday() || H.same_day_times.indexOf(label(clock(t))) >= 0;
  }
  function openSlots(d, hours) { var out = []; groups(d, hours).forEach(function (g) { g.slots.forEach(function (s) { if (soonEnough(d, s, hours)) out.push(s); }); }); return out; }
  // Plain-words reason a time can't be booked, or '' when it can.
  function problem(d, t, hours) {
    var ok = false; groups(d, hours).forEach(function (g) { if (g.slots.indexOf(label(clock(t) == null ? -1 : clock(t))) >= 0 && clock(t) != null) ok = true; });
    if (!ok) return 'That time is not open. Pick one of the times shown.';
    if (!soonEnough(d, t, hours)) { var S = clean(hours).same_day_times; return String(d).slice(0, 10) <= detroitToday() && detroitMs(d, t) >= Date.now() + clean(hours).notice_hours * 3600000 ? (S.length ? 'For a call today, pick ' + S.join(' or ') + '. Any open time tomorrow or later works.' : 'Pick a time tomorrow or later.') : 'Pick a time at least ' + clean(hours).notice_hours + ' hours from now.'; }
    return '';
  }
  function summary(hours) {
    var H = clean(hours);
    return 'Calls: ' + H.days.map(function (x) { return NAMES[x]; }).join(', ') + '. ' + H.windows.map(function (w) { return (w.label || 'Open') + ' starts ' + w.start + ' to ' + w.last; }).join('; ') + '. At least ' + H.notice_hours + ' hours notice. Same day: ' + (H.same_day_times.length ? 'only ' + H.same_day_times.join(', ') : 'none') + '; any open time from tomorrow on.' + (H.recommended ? ' Recommended time: ' + H.recommended + '.' : '') + (H.blocked_dates.length ? ' Blocked: ' + H.blocked_dates.join(', ') + '.' : '');
  }
  var api = { DEFAULT: DEFAULT, clean: clean, groups: groups, openSlots: openSlots, soonEnough: soonEnough, problem: problem, summary: summary, clock: clock };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    // Pages: load the saved hours once; everything else waits on NuiHours.ready.
    var current = DEFAULT;
    api.ready = fetch('/.netlify/functions/save-booking?hours=1').then(function (r) { return r.json(); }).then(function (j) { if (j && j.hours) current = j.hours; }).catch(function () {});
    root.NuiHours = {
      ready: api.ready,
      groups: function (d) { return groups(d, current); },
      openSlots: function (d) { return openSlots(d, current); },
      summary: function () { return summary(current); },
      recommended: function () { return clean(current).recommended; },
      isToday: function (d) { return String(d).slice(0, 10) === detroitToday(); },
      sameDayTimes: function () { return clean(current).same_day_times; }
    };
  }
})(typeof window !== 'undefined' ? window : this);
