// Calendar: Today, Week and Month. Calls, follow-ups, website payments due, posts, holidays and your own blocked time.
(function () {
  var S = { view: 'today', cursor: new Date(), events: [], loading: true, err: '', msg: '', add: false, sel: null };
  var KINDS = { call: 'Call', noshow: 'No show', followup: 'Follow up', payment: 'Payment due', post: 'Post', block: 'Blocked', reminder: 'Reminder', holiday: 'Holiday', local: 'Detroit' };
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"'`]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c]; }); }
  function token() { try { return localStorage.getItem('nui_admin_token') || ''; } catch (e) { return ''; } }
  function call(body, qs) {
    var o = body ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token() }, body: JSON.stringify(body) } : { headers: { 'X-Admin-Token': token() } };
    return fetch('/.netlify/functions/calendar-data' + (qs || ''), o).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong'); return j; }); });
  }
  function ymd(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function addDays(d, n) { var x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); return x; }
  function nthDow(y, m, dow, n) { var d = new Date(y, m, 1); var off = (dow - d.getDay() + 7) % 7; return new Date(y, m, 1 + off + (n - 1) * 7); }
  function lastDow(y, m, dow) { var d = new Date(y, m + 1, 0); return new Date(y, m, d.getDate() - ((d.getDay() - dow + 7) % 7)); }
  function easter(y) { var a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1; return new Date(y, mo - 1, da); }
  function holidays(y) {
    var out = [], add = function (d, t, k) { out.push({ id: 'h' + ymd(d) + t, kind: k || 'holiday', date: ymd(d), time: '', title: t, note: '' }); };
    add(new Date(y, 0, 1), "New Year's Day"); add(nthDow(y, 0, 1, 3), 'Martin Luther King Jr. Day'); add(new Date(y, 1, 14), "Valentine's Day"); add(nthDow(y, 1, 1, 3), "Presidents' Day");
    add(new Date(y, 2, 17), "St. Patrick's Day"); add(easter(y), 'Easter'); add(nthDow(y, 4, 0, 2), "Mother's Day"); add(lastDow(y, 4, 1), 'Memorial Day'); add(new Date(y, 5, 19), 'Juneteenth');
    add(nthDow(y, 5, 0, 3), "Father's Day"); add(new Date(y, 6, 4), 'Fourth of July'); add(nthDow(y, 8, 1, 1), 'Labor Day'); add(new Date(y, 9, 31), 'Halloween');
    var tg = nthDow(y, 10, 4, 4); add(tg, 'Thanksgiving'); add(addDays(tg, 1), 'Black Friday'); add(new Date(y, 11, 25), 'Christmas'); add(new Date(y, 11, 31), "New Year's Eve");
    var mem = lastDow(y, 4, 1); add(addDays(mem, -2), 'Movement festival weekend begins (usual timing)', 'local');
    add(nthDow(y, 7, 6, 3), 'Woodward Dream Cruise (usual timing)', 'local'); add(addDays(nthDow(y, 8, 1, 1), -3), 'Detroit Jazz Festival begins (usual timing)', 'local'); add(tg, "America's Thanksgiving Parade, Detroit", 'local');
    return out;
  }
  function range() {
    var c = S.cursor, a, b;
    if (S.view === 'month') { a = new Date(c.getFullYear(), c.getMonth(), 1); a = addDays(a, -a.getDay()); b = addDays(a, 41); }
    else if (S.view === 'week') { a = addDays(c, -c.getDay()); b = addDays(a, 6); }
    else { a = new Date(c.getFullYear(), c.getMonth(), c.getDate()); b = addDays(a, 6); }
    return [a, b];
  }
  function css() {
    if (document.getElementById('calCss')) return;
    var s = document.createElement('style'); s.id = 'calCss';
    s.textContent = [
      '.cal{color:#fff}.cal h2{margin:0;font-size:26px;font-weight:700;color:#fff}',
      '.cal-top{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:0 0 14px;justify-content:space-between}',
      '.cal-nav{display:flex;gap:8px;align-items:center;flex-wrap:wrap}',
      '.cal-b{background:transparent;border:1px solid rgba(255,255,255,.4);color:#fff;border-radius:8px;padding:9px 14px;cursor:pointer;font:inherit;font-size:15px}.cal-b.on{background:#fff;color:#111;border-color:#fff}',
      '.cal-go{background:#fff;color:#111;border:0;border-radius:8px;padding:10px 18px;cursor:pointer;font:inherit;font-weight:700;font-size:15px}',
      '.cal-t{font-size:20px;font-weight:600;color:#fff;min-width:190px;text-align:center}',
      '.cal-day{background:#141414;border:1px solid rgba(255,255,255,.2);border-radius:10px;padding:12px;margin:0 0 10px}',
      '.cal-day h3{margin:0 0 8px;font-size:17px;color:#fff}.cal-day.today{border-color:#fff}',
      '.cal-ev{display:flex;gap:10px;align-items:flex-start;padding:8px 0;border-top:1px solid rgba(255,255,255,.12);cursor:default}',
      '.cal-ev:first-of-type{border-top:0}.cal-k{flex:0 0 96px;font-size:13px;font-weight:700;background:#fff;color:#111;border-radius:6px;padding:3px 6px;text-align:center}',
      '.cal-k.call{background:#8ec5ff}.cal-k.noshow{background:#ff5a5a}.cal-k.payment{background:#7ee0a0}.cal-k.followup{background:#ffc247}.cal-k.holiday,.cal-k.local{background:#cfd8e3}',
      '.cal-m{font-size:15px;color:#fff}.cal-m small{display:block;font-size:14px;color:#fff;margin-top:2px}',
      '.cal-month{display:grid;grid-template-columns:repeat(7,1fr);gap:4px}',
      '.cal-h{font-size:14px;text-align:center;padding:4px;color:#fff}',
      '.cal-c{min-height:92px;background:#141414;border:1px solid rgba(255,255,255,.18);border-radius:8px;padding:5px;cursor:pointer;overflow:hidden}',
      '.cal-c.out{opacity:.55}.cal-c.today{border-color:#fff}.cal-c b{font-size:14px;color:#fff}',
      '.cal-p{font-size:12px;line-height:1.25;margin-top:3px;padding:2px 4px;border-radius:4px;background:#2a2a2a;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.cal-p.call{background:#8ec5ff;color:#111}.cal-p.payment{background:#7ee0a0;color:#111}.cal-p.followup{background:#ffc247;color:#111}.cal-p.noshow{background:#ff5a5a;color:#111}',
      '.cal-act{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}.cal-s{background:transparent;color:#fff;border:1px solid rgba(255,255,255,.45);border-radius:6px;padding:6px 10px;cursor:pointer;font:inherit;font-size:14px;text-decoration:none;display:inline-block}',
      '.cal-mod{position:fixed;inset:0;background:rgba(0,0,0,.7);z-index:10000;display:flex;align-items:center;justify-content:center;padding:16px}',
      '.cal-card{background:#111;border:1px solid rgba(255,255,255,.3);border-radius:12px;padding:20px;width:100%;max-width:420px;color:#fff}',
      '.cal-card label{display:block;font-size:15px;margin:10px 0 4px;color:#fff}.cal-card input,.cal-card select{width:100%;box-sizing:border-box;background:#000;color:#fff;border:1px solid rgba(255,255,255,.4);border-radius:8px;padding:10px;font:inherit;font-size:16px}',
      '.cal-done{background:#fff;color:#111;border-radius:8px;padding:8px 12px;font-weight:600;display:inline-block;margin:0 0 10px}',
      '.cal-note{font-size:14px;color:#fff;margin:10px 0 0}',
      '@media(max-width:700px){.cal-c{min-height:64px}.cal-p{display:none}.cal-c.has{background:#26323f}.cal-t{min-width:0;flex:1}.cal-k{flex-basis:82px}}'
    ].join('');
    document.head.appendChild(s);
  }
  function panel() { return document.getElementById('adminCalendarPanel'); }
  function evsOn(date) {
    return S.events.filter(function (e) { return e.date === date; }).sort(function (a, b) { return mins(a.time) - mins(b.time); });
  }
  function mins(t) { var m = String(t || '').match(/(\d+):(\d+)\s*(AM|PM)?/i); if (!m) return -1; var h = Number(m[1]) % 12 + (/pm/i.test(m[3] || '') ? 12 : 0); if (!m[3]) h = Number(m[1]); return h * 60 + Number(m[2]); }
  function dayLabel(d) { return DOW[d.getDay()] + ', ' + MONTHS[d.getMonth()] + ' ' + d.getDate(); }
  function evRow(e) {
    var acts = '';
    if (e.kind === 'call') acts = '<div class="cal-act">' + (e.ref && e.ref.phone ? '<a class="cal-s" href="tel:+1' + esc(String(e.ref.phone).replace(/\D/g, '').slice(-10)) + '">Call</a>' : '') + (e.ref && e.ref.link ? '<a class="cal-s" href="' + esc(e.ref.link) + '" target="_blank" rel="noopener">Open call link</a>' : '') + '<button class="cal-s" data-noshow="' + esc(e.id) + '">Mark no show</button></div>';
    if (e.kind === 'noshow') acts = '<div class="cal-act"><button class="cal-s" data-rebook="' + esc(e.id) + '">Send rebook text</button></div>';
    if (e.own) acts = '<div class="cal-act"><button class="cal-s" data-del="' + esc(e.id) + '">Remove</button></div>';
    return '<div class="cal-ev"><span class="cal-k ' + esc(e.kind) + '">' + esc(KINDS[e.kind] || e.kind) + '</span><div class="cal-m">' + (e.time ? esc(e.time) + '. ' : '') + esc(e.title) + (e.note ? '<small>' + esc(e.note) + '</small>' : '') + acts + '</div></div>';
  }
  function listView(days) {
    var today = ymd(new Date());
    return days.map(function (d) {
      var k = ymd(d), list = evsOn(k);
      if (S.view !== 'today' && !list.length && S.view === 'week') list = [];
      return '<div class="cal-day' + (k === today ? ' today' : '') + '"><h3>' + (k === today ? 'Today, ' : '') + dayLabel(d) + '</h3>' + (list.length ? list.map(evRow).join('') : '<div class="cal-m">Nothing scheduled.</div>') + '</div>';
    }).join('');
  }
  function monthView() {
    var r = range(), d = r[0], today = ymd(new Date()), cm = S.cursor.getMonth(), h = '<div class="cal-month">' + DOW.map(function (x) { return '<div class="cal-h">' + x + '</div>'; }).join('');
    for (var i = 0; i < 42; i++) {
      var k = ymd(d), list = evsOn(k);
      h += '<div class="cal-c' + (d.getMonth() !== cm ? ' out' : '') + (k === today ? ' today' : '') + (list.length ? ' has' : '') + '" data-day="' + k + '"><b>' + d.getDate() + '</b>' + list.slice(0, 3).map(function (e) { return '<div class="cal-p ' + esc(e.kind) + '">' + esc((e.time ? e.time + ' ' : '') + e.title) + '</div>'; }).join('') + (list.length > 3 ? '<div class="cal-p">+' + (list.length - 3) + ' more</div>' : '') + '</div>';
      d = addDays(d, 1);
    }
    return h + '</div>';
  }
  function title() {
    var c = S.cursor, r = range();
    if (S.view === 'month') return MONTHS[c.getMonth()] + ' ' + c.getFullYear();
    if (S.view === 'week') return MONTHS[r[0].getMonth()].slice(0, 3) + ' ' + r[0].getDate() + ' to ' + MONTHS[r[1].getMonth()].slice(0, 3) + ' ' + r[1].getDate();
    return 'Next 7 days';
  }
  function addModal() {
    return '<div class="cal-mod" id="calMod"><div class="cal-card"><h3 style="margin:0 0 6px;color:#fff;font-size:20px">Add to calendar</h3><label for="caKind">What is it</label><select id="caKind"><option value="block">Blocked time (I am busy)</option><option value="reminder">Reminder</option></select>' +
      '<label for="caTitle">Name</label><input id="caTitle" maxlength="120"><label for="caDate">Date</label><input id="caDate" type="date" value="' + ymd(S.sel ? new Date(S.sel + 'T12:00:00') : new Date()) + '"><label for="caTime">Time (leave empty for all day)</label><input id="caTime" type="time">' +
      '<label for="caNote">Note (optional)</label><input id="caNote" maxlength="300"><div class="cal-note" id="caMsg"></div><div style="display:flex;gap:10px;margin-top:16px"><button class="cal-b" id="caCancel" style="flex:1">Cancel</button><button class="cal-go" id="caSave" style="flex:1">Save</button></div></div></div>';
  }
  function render() {
    css(); var el = panel(); if (!el) return;
    var r = range(), days = []; for (var i = 0; i < (S.view === 'month' ? 0 : 7); i++) days.push(addDays(r[0], i));
    var body = S.err ? '<div class="cal-day">' + esc(S.err) + '<div class="cal-act"><button class="cal-go" id="calRetry">Try again</button></div></div>' : S.loading ? '<div class="cal-day">Loading your calendar...</div>' : (S.view === 'month' ? monthView() : listView(days));
    el.innerHTML = '<div class="cal"><div class="cal-top"><h2>Calendar</h2><button class="cal-go" id="calAdd">+ Add</button></div>' +
      '<div class="cal-top"><div class="cal-nav"><button class="cal-b' + (S.view === 'today' ? ' on' : '') + '" data-v="today">Today</button><button class="cal-b' + (S.view === 'week' ? ' on' : '') + '" data-v="week">Week</button><button class="cal-b' + (S.view === 'month' ? ' on' : '') + '" data-v="month">Month</button></div>' +
      '<div class="cal-nav"><button class="cal-b" id="calPrev" aria-label="Back">Back</button><div class="cal-t">' + esc(title()) + '</div><button class="cal-b" id="calNext" aria-label="Forward">Forward</button></div></div>' +
      (S.msg ? '<div class="cal-done">' + esc(S.msg) + '</div>' : '') + body +
      '<p class="cal-note">Holidays are standard dates. Detroit events show their usual timing, so confirm exact dates before you plan around them.</p></div>' + (S.add ? addModal() : '');
    wire(el);
  }
  function note(m) { S.msg = m; render(); setTimeout(function () { if (S.msg === m) { S.msg = ''; render(); } }, 4000); }
  function load() {
    var r = range(); S.loading = true; S.err = ''; render();
    return call(null, '?from=' + ymd(r[0]) + '&to=' + ymd(r[1])).then(function (j) {
      var h = []; for (var y = r[0].getFullYear(); y <= r[1].getFullYear(); y++) h = h.concat(holidays(y));
      h = h.filter(function (e) { return e.date >= ymd(r[0]) && e.date <= ymd(r[1]); });
      S.events = (j.events || []).concat(h); S.loading = false;
    }).catch(function (e) { S.err = e.message + '. Sign out and sign back in if this keeps happening.'; S.loading = false; }).then(render);
  }
  function step(dir) {
    var c = S.cursor;
    if (S.view === 'month') S.cursor = new Date(c.getFullYear(), c.getMonth() + dir, 1); else S.cursor = addDays(c, dir * 7);
    load();
  }
  function wire(el) {
    el.querySelectorAll('[data-v]').forEach(function (b) { b.onclick = function () { S.view = b.getAttribute('data-v'); if (S.view === 'today') S.cursor = new Date(); load(); }; });
    var p = el.querySelector('#calPrev'), n = el.querySelector('#calNext'); if (p) p.onclick = function () { step(-1); }; if (n) n.onclick = function () { step(1); };
    var rt = el.querySelector('#calRetry'); if (rt) rt.onclick = load;
    var ad = el.querySelector('#calAdd'); if (ad) ad.onclick = function () { S.add = true; render(); var t = document.getElementById('caTitle'); if (t) t.focus(); };
    el.querySelectorAll('[data-day]').forEach(function (c) { c.onclick = function () { S.sel = c.getAttribute('data-day'); S.cursor = new Date(S.sel + 'T12:00:00'); S.view = 'today'; load(); }; });
    var cn = el.querySelector('#caCancel'); if (cn) cn.onclick = function () { S.add = false; render(); };
    var sv = el.querySelector('#caSave'); if (sv) sv.onclick = function () {
      var v = function (i) { return el.querySelector(i).value; };
      sv.disabled = true;
      call({ action: 'add_event', kind: v('#caKind'), title: v('#caTitle'), date: v('#caDate'), time: v('#caTime'), note: v('#caNote') }).then(function () { S.add = false; S.msg = 'Saved to your calendar.'; return load(); }).then(function () { setTimeout(function () { S.msg = ''; render(); }, 4000); }).catch(function (e) { sv.disabled = false; el.querySelector('#caMsg').textContent = e.message; });
    };
    el.querySelectorAll('[data-del]').forEach(function (b) { b.onclick = function () { call({ action: 'delete_event', id: b.getAttribute('data-del') }).then(function () { S.msg = 'Removed.'; return load(); }).catch(function (e) { note(e.message); }); }; });
    el.querySelectorAll('[data-noshow]').forEach(function (b) { b.onclick = function () { call({ action: 'no_show', id: b.getAttribute('data-noshow') }).then(function () { S.msg = 'Marked as a no show. You can send them a rebook text.'; return load(); }).catch(function (e) { note(e.message); }); }; });
    el.querySelectorAll('[data-rebook]').forEach(function (b) { b.onclick = function () { if (!confirm('Text this person a link to pick a new time, from the business line?')) return; b.disabled = true; call({ action: 'send_rebook', id: b.getAttribute('data-rebook') }).then(function () { note('Rebook text sent.'); }).catch(function (e) { b.disabled = false; note(e.message); }); }; });
  }
  window.loadAdminCalendarPanel = function () { S.view = 'today'; S.cursor = new Date(); S.msg = ''; S.add = false; return load(); };
  window.NuiCalendar = { load: window.loadAdminCalendarPanel };
})();
