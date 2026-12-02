// When people can book a call with Faren (Detroit time). Same rules run on the server in utils/call-invite.js.
// Tuesday to Thursday. Day calls start 9:00 AM to 3:30 PM. Night calls start 11:00 PM to 1:30 AM,
// so the after-midnight part lands on Wednesday, Thursday and Friday. Every call needs 3 hours notice.
window.NuiHours = (function () {
  var NOTICE_MIN = 180;
  var DAY = ['9:00 AM','9:30 AM','10:00 AM','10:30 AM','11:00 AM','11:30 AM','12:00 PM','12:30 PM','1:00 PM','1:30 PM','2:00 PM','2:30 PM','3:00 PM','3:30 PM'];
  var LATE = ['11:00 PM','11:30 PM'];
  var EARLY = ['12:00 AM','12:30 AM','1:00 AM','1:30 AM'];
  function dow(d) { return new Date(d + 'T12:00:00Z').getUTCDay(); }
  // Groups for one calendar date, in time order.
  function groups(d) {
    var w = dow(d), g = [];
    if (w >= 3 && w <= 5) g.push({ label: 'After midnight (' + ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][w - 1] + ' night)', slots: EARLY });
    if (w >= 2 && w <= 4) { g.push({ label: 'Daytime', slots: DAY }); g.push({ label: 'Late night', slots: LATE }); }
    return g;
  }
  function detroitMs(date, time) {
    var m = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(time || ''); if (!m) return null;
    var h = +m[1] % 12 + (/pm/i.test(m[3]) ? 12 : 0), p = date.split('-').map(Number);
    var want = Date.UTC(p[0], p[1] - 1, p[2], h, +m[2]), g = want;
    for (var i = 0; i < 2; i++) {
      var o = {}; new Intl.DateTimeFormat('en-US', { timeZone: 'America/Detroit', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(g)).forEach(function (x) { o[x.type] = x.value; });
      g += want - Date.UTC(+o.year, +o.month - 1, +o.day, +o.hour, +o.minute);
    }
    return g;
  }
  function soonEnough(d, t) { var ms = detroitMs(d, t); return ms != null && ms >= Date.now() + NOTICE_MIN * 60000; }
  function openSlots(d) { var out = []; groups(d).forEach(function (g) { g.slots.forEach(function (s) { if (soonEnough(d, s)) out.push(s); }); }); return out; }
  return { groups: groups, openSlots: openSlots, soonEnough: soonEnough, NOTICE_MIN: NOTICE_MIN };
})();
