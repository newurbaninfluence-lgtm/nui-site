// Calendar: Today, Week and Month. Calls, follow-ups, website payments due, posts, holidays and your own blocked time.
(function () {
  var S = { view: 'today', cursor: new Date(), events: [], loading: true, err: '', msg: '', add: false, addKind: 'meeting', made: null, sel: null };
  var KINDS = { call: 'Call', pending: 'Needs your OK', canceled: 'Canceled', noshow: 'No show', followup: 'Follow up', payment: 'Payment due', post: 'Post', block: 'Blocked', reminder: 'Reminder', holiday: 'Holiday', local: 'Detroit' };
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
    // Same quiet palette as the dashboard: soft cards, white text, red for calls, blue for messages, green for done.
    s.textContent = [
      '.cal{color:var(--admin-text,#fff)}.cal h2{margin:0;font-size:26px;font-weight:700;color:var(--admin-text,#fff)}',
      '.cal-top{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:0 0 14px;justify-content:space-between}',
      '.cal-nav{display:flex;gap:8px;align-items:center;flex-wrap:wrap}',
      '.cal-b{background:var(--admin-card,rgba(255,255,255,.08));border:1px solid var(--admin-border,rgba(255,255,255,.12));color:var(--admin-text,#fff);border-radius:10px;padding:9px 14px;cursor:pointer;font:inherit;font-size:15px;font-weight:500}.cal-b:hover{background:var(--admin-card-hover,rgba(255,255,255,.12))}.cal-b.on{background:var(--admin-text,#fff);color:var(--admin-bg,#1c1c1c);border-color:transparent;font-weight:700}',
      '.cal-go{background:#dc2626;color:#fff;border:0;border-radius:10px;padding:10px 18px;cursor:pointer;font:inherit;font-weight:700;font-size:15px}.cal-go:hover{background:#b91c1c}.cal-go:disabled{opacity:.6;cursor:default}',
      '.cal-t{font-size:20px;font-weight:600;min-width:190px;text-align:center}',
      '.cal-day{background:var(--admin-card,rgba(255,255,255,.08));border:1px solid var(--admin-border,rgba(255,255,255,.12));border-radius:14px;padding:14px 16px;margin:0 0 10px}',
      '.cal-day h3{margin:0 0 8px;font-size:17px;font-weight:700}.cal-day.today{border-color:rgba(220,38,38,.7);box-shadow:inset 3px 0 0 #dc2626}',
      '.cal-ev{display:flex;gap:12px;align-items:flex-start;padding:10px 0;border-top:1px solid var(--admin-border,rgba(255,255,255,.12))}',
      '.cal-ev:first-of-type{border-top:0}.cal-ev.meet{cursor:pointer}.cal-k{flex:0 0 96px;font-size:13px;font-weight:700;border-radius:6px;padding:4px 6px;text-align:center;background:rgba(255,255,255,.14);color:var(--admin-text,#fff)}',
      '.cal-k.call{background:#dc2626;color:#fff}.cal-k.noshow{background:#7f1d1d;color:#fff}.cal-k.pending{background:#f59e0b;color:#1a1200}.cal-k.canceled{background:#3f3f46;color:#fff}.cal-k.payment{background:#10b981;color:#06281c}.cal-k.followup{background:#3b82f6;color:#fff}',
      '.cal-m{font-size:15px;font-weight:500}.cal-m b{font-weight:700}.cal-m small{display:block;font-size:14px;margin-top:2px;font-weight:400}',
      '.cal-month{display:grid;grid-template-columns:repeat(7,1fr);gap:4px}',
      '.cal-h{font-size:14px;text-align:center;padding:4px;font-weight:600}',
      '.cal-c{min-height:92px;background:var(--admin-card,rgba(255,255,255,.08));border:1px solid var(--admin-border,rgba(255,255,255,.12));border-radius:10px;padding:5px;cursor:pointer;overflow:hidden}',
      '.cal-c.out{opacity:.5}.cal-c.today{border-color:#dc2626}.cal-c b{font-size:14px}',
      '.cal-p{font-size:12px;line-height:1.25;margin-top:3px;padding:2px 4px;border-radius:4px;background:rgba(255,255,255,.14);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.cal-p.call{background:#dc2626;color:#fff}.cal-p.payment{background:#10b981;color:#06281c}.cal-p.followup{background:#3b82f6;color:#fff}.cal-p.noshow{background:#7f1d1d;color:#fff}',
      '.cal-act{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}.cal-s{background:transparent;color:var(--admin-text,#fff);border:1px solid var(--admin-border,rgba(255,255,255,.3));border-radius:8px;padding:7px 12px;cursor:pointer;font:inherit;font-size:14px;font-weight:600;text-decoration:none;display:inline-flex;align-items:center;gap:6px}',
      '.cal-s.red{background:#dc2626;border-color:#dc2626;color:#fff}.cal-s.blue{background:#3b82f6;border-color:#3b82f6;color:#fff}.cal-s:disabled{opacity:.55;cursor:default}',
      '.cal-mod{position:fixed;inset:0;background:rgba(0,0,0,.7);z-index:10000;display:flex;align-items:center;justify-content:center;padding:16px}',
      '.cal-card{background:var(--admin-bg-secondary,#242424);border:1px solid var(--admin-border,rgba(255,255,255,.12));border-radius:16px;padding:22px;width:100%;max-width:460px;color:var(--admin-text,#fff);max-height:92vh;overflow:auto}',
      '.cal-card h3{margin:0 0 12px;font-size:20px}.cal-seg{display:flex;gap:6px;margin:0 0 6px}.cal-seg .cal-b{flex:1;padding:9px 6px;font-size:14px}',
      '.cal-card label{display:block;font-size:15px;font-weight:600;margin:12px 0 5px}.cal-card input,.cal-card select{width:100%;box-sizing:border-box;background:var(--admin-input-bg,rgba(255,255,255,.09));color:var(--admin-text,#fff);border:1px solid var(--admin-border,rgba(255,255,255,.2));border-radius:10px;padding:11px;font:inherit;font-size:16px}',
      '.cal-row{display:flex;gap:10px}.cal-row>div{flex:1;min-width:0}',
      '.cal-done{background:#10b981;color:#06281c;border-radius:10px;padding:9px 14px;font-weight:700;display:inline-flex;align-items:center;gap:8px;margin:0 0 10px}',
      '.cal-ok{display:flex;gap:10px;align-items:center;background:rgba(16,185,129,.15);border:1px solid rgba(16,185,129,.5);border-radius:12px;padding:12px;margin:0 0 12px;font-weight:600}',
      '.cal-use{font-size:14px;margin:0 0 12px;padding:9px 12px;border-radius:10px;background:var(--admin-card,rgba(255,255,255,.08));border:1px solid var(--admin-border,rgba(255,255,255,.12))}.cal-use.warn{border-color:#f59e0b;background:rgba(245,158,11,.15)}',
      '.cal-note{font-size:14px;margin:10px 0 0}.cal-err{color:#fca5a5;font-weight:600}',
      '@media(max-width:700px){.cal-c{min-height:64px}.cal-p{display:none}.cal-c.has{background:rgba(220,38,38,.25)}.cal-t{min-width:0;flex:1}.cal-k{flex-basis:82px}.cal-row{flex-direction:column;gap:0}}'
    ].join('');
    document.head.appendChild(s);
  }
  function panel() { return document.getElementById('adminCalendarPanel'); }
  function evsOn(date) {
    return S.events.filter(function (e) { return e.date === date; }).sort(function (a, b) { return mins(a.time) - mins(b.time); });
  }
  function mins(t) { var m = String(t || '').match(/(\d+):(\d+)\s*(AM|PM)?/i); if (!m) return -1; var h = Number(m[1]) % 12 + (/pm/i.test(m[3] || '') ? 12 : 0); if (!m[3]) h = Number(m[1]); return h * 60 + Number(m[2]); }
  function dayLabel(d) { return DOW[d.getDay()] + ', ' + MONTHS[d.getMonth()] + ' ' + d.getDate(); }
  var CHECK = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
  function evRow(e) {
    var acts = '', r = e.ref || {}, meet = e.kind === 'call';
    if (meet) {
      var tel = r.phone ? String(r.phone).replace(/\D/g, '').slice(-10) : '';
      acts = '<div class="cal-act">' +
        (r.type === 'video' ? '<button class="cal-s red" data-join="' + esc(e.id) + '" data-link="' + esc(r.link) + '">Join call</button>' : '') +
        (r.type === 'phone' && tel ? '<a class="cal-s red" href="tel:+1' + esc(tel) + '">Call her</a>' : '') +
        (r.type === 'video' ? (r.email ? '<button class="cal-s blue" data-invite="' + esc(e.id) + '">Send invite</button>' : '<button class="cal-s" disabled title="No email on this booking">No email to send to</button>') : '') +
        (r.type === 'video' && tel ? '<a class="cal-s" href="tel:+1' + esc(tel) + '">Call</a>' : '') +
        '<button class="cal-s" data-noshow="' + esc(e.id) + '">Mark no show</button></div>';
    }
    if (e.kind === 'pending') acts = '<div class="cal-act"><button class="cal-s red" data-okbook="' + esc(e.id) + '">Confirm</button><button class="cal-s" data-nobook="' + esc(e.id) + '">Decline</button></div>';
    if (e.kind === 'noshow') acts = '<div class="cal-act"><button class="cal-s blue" data-rebook="' + esc(e.id) + '">Send rebook text</button></div>';
    if (e.own) acts = '<div class="cal-act"><button class="cal-s" data-del="' + esc(e.id) + '">Remove</button></div>';
    var kind = meet ? (r.type === 'phone' ? 'Phone call' : 'Video call') : (KINDS[e.kind] || e.kind);
    if (e.kind === 'pending' || e.kind === 'canceled') e = Object.assign({}, e, { title: e.title + (e.kind === 'pending' ? ' (waiting for your OK)' : ' (canceled)') });
    return '<div class="cal-ev' + (meet && r.type === 'video' ? ' meet' : '') + '"' + (meet && r.type === 'video' ? ' data-open="' + esc(e.id) + '" data-link="' + esc(r.link) + '"' : '') + '><span class="cal-k ' + esc(e.kind) + '">' + esc(kind) + '</span><div class="cal-m">' + (e.time ? '<b>' + esc(e.time) + '</b>. ' : '') + esc(e.title) + (e.note ? '<small>' + esc(e.note) + '</small>' : '') + acts + '</div></div>';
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
    var k = S.addKind || 'meeting', day = ymd(S.sel ? new Date(S.sel + 'T12:00:00') : new Date());
    var seg = '<div class="cal-seg" role="tablist">' + [['meeting', 'Meeting'], ['block', 'Blocked time'], ['reminder', 'Reminder']].map(function (x) { return '<button class="cal-b' + (k === x[0] ? ' on' : '') + '" data-kind="' + x[0] + '" role="tab" aria-selected="' + (k === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div>';
    var body;
    if (S.made) {
      var m = S.made;
      body = '<h3>Meeting saved</h3><div class="cal-ok">' + CHECK + '<span>' + esc(m.name) + ', ' + esc(dayLabel(new Date(m.date + 'T12:00:00'))) + ' at ' + esc(m.time) + '. It is on your calendar.</span></div>' +
        (m.type === 'video' ? (m.email ? '<p class="cal-note" style="margin:0 0 4px">Next, send her the invite. You will see the email before it goes out.</p>' : '<p class="cal-note" style="margin:0 0 4px">She has no email on file. Copy her link and text it to her from the business line.</p>') : '<p class="cal-note" style="margin:0 0 4px">Phone call. You call her at the time.</p>') +
        '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:16px">' +
        (m.type === 'video' && m.email ? '<button class="cal-s blue" id="caInvite" style="flex:1;justify-content:center;padding:11px">Send invite</button>' : '') +
        (m.type === 'video' ? '<button class="cal-s" id="caCopy" style="flex:1;justify-content:center;padding:11px">Copy her link</button>' : '') +
        '<button class="cal-s" id="caCancel" style="flex:1;justify-content:center;padding:11px">Done</button></div>';
    } else if (k === 'meeting') {
      body = '<h3>Add to calendar</h3>' + seg +
        '<label for="cmName">Client name</label><input id="cmName" maxlength="120" autocomplete="off">' +
        '<div class="cal-row"><div><label for="cmEmail">Email</label><input id="cmEmail" type="email" maxlength="200" autocomplete="off"></div><div><label for="cmPhone">Phone</label><input id="cmPhone" type="tel" maxlength="40" autocomplete="off"></div></div>' +
        '<label for="cmService">What it is about</label><input id="cmService" maxlength="120" list="cmServices" placeholder="Website, flyer, marketing..."><datalist id="cmServices"><option value="Website"><option value="Website walkthrough"><option value="Flyer or video"><option value="Marketing"><option value="Basic branding"><option value="Not sure yet"></datalist>' +
        '<div class="cal-row"><div><label for="cmDate">Date</label><input id="cmDate" type="date" value="' + day + '"></div><div><label for="cmTime">Time (Detroit)</label><input id="cmTime" type="time" step="900" value="10:00"></div></div>' +
        '<label for="cmType">How</label><select id="cmType"><option value="video">Video call (she gets a link)</option><option value="phone">Phone call (you call her)</option></select>' +
        '<div class="cal-note cal-err" id="caMsg" role="alert"></div><div style="display:flex;gap:10px;margin-top:16px"><button class="cal-b" id="caCancel" style="flex:1">Cancel</button><button class="cal-go" id="cmSave" style="flex:1">Save meeting</button></div>';
    } else {
      body = '<h3>Add to calendar</h3>' + seg +
        '<label for="caTitle">Name</label><input id="caTitle" maxlength="120"><label for="caDate">Date</label><input id="caDate" type="date" value="' + day + '"><label for="caTime">Time (leave empty for all day)</label><input id="caTime" type="time">' +
        '<label for="caNote">Note (optional)</label><input id="caNote" maxlength="300"><div class="cal-note cal-err" id="caMsg" role="alert"></div><div style="display:flex;gap:10px;margin-top:16px"><button class="cal-b" id="caCancel" style="flex:1">Cancel</button><button class="cal-go" id="caSave" style="flex:1">Save</button></div>';
    }
    return '<div class="cal-mod" id="calMod" role="dialog" aria-modal="true"><div class="cal-card">' + body + '</div></div>';
  }
  function render() {
    css(); var el = panel(); if (!el) return;
    var r = range(), days = []; for (var i = 0; i < (S.view === 'month' ? 0 : 7); i++) days.push(addDays(r[0], i));
    var body = S.err ? '<div class="cal-day">' + esc(S.err) + '<div class="cal-act"><button class="cal-go" id="calRetry">Try again</button></div></div>' : S.loading ? '<div class="cal-day">Loading your calendar...</div>' : (S.view === 'month' ? monthView() : listView(days));
    el.innerHTML = '<div class="cal"><div class="cal-top"><h2>Calendar</h2><button class="cal-go" id="calAdd">+ New meeting</button></div>' +
      '<div class="cal-top"><div class="cal-nav"><button class="cal-b' + (S.view === 'today' ? ' on' : '') + '" data-v="today">Today</button><button class="cal-b' + (S.view === 'week' ? ' on' : '') + '" data-v="week">Week</button><button class="cal-b' + (S.view === 'month' ? ' on' : '') + '" data-v="month">Month</button></div>' +
      '<div class="cal-nav"><button class="cal-b" id="calPrev" aria-label="Back">Back</button><div class="cal-t">' + esc(title()) + '</div><button class="cal-b" id="calNext" aria-label="Forward">Forward</button></div></div>' +
      (S.calls ? '<div class="cal-use' + (S.calls.used >= 20 ? ' warn' : '') + '">Video calls in your call room this month: <b>' + S.calls.used + ' of ' + S.calls.free + ' free</b>.' + (S.calls.used >= S.calls.free ? ' You are at the limit, so calls open on Jitsi\'s own site until next month. Still free.' : S.calls.used >= 20 ? ' Almost at the free limit. After that, calls open on Jitsi\'s own site, still free.' : '') + '</div>' : '') + (S.msg ? '<div class="cal-done" role="status">' + CHECK + esc(S.msg) + '</div>' : '') + body +
      '<p class="cal-note">Holidays are standard dates. Detroit events show their usual timing, so confirm exact dates before you plan around them.</p></div>' + (S.add ? addModal() : '');
    wire(el);
  }
  function note(m) { S.msg = m; render(); setTimeout(function () { if (S.msg === m) { S.msg = ''; render(); } }, 4000); }
  function load() {
    var r = range(); S.loading = true; S.err = ''; render();
    return call(null, '?from=' + ymd(r[0]) + '&to=' + ymd(r[1])).then(function (j) {
      var h = []; for (var y = r[0].getFullYear(); y <= r[1].getFullYear(); y++) h = h.concat(holidays(y));
      h = h.filter(function (e) { return e.date >= ymd(r[0]) && e.date <= ymd(r[1]); });
      S.events = (j.events || []).concat(h); S.calls = j.calls || null; S.loading = false;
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
    var ad = el.querySelector('#calAdd'); if (ad) ad.onclick = function () { S.add = true; S.addKind = 'meeting'; S.made = null; render(); var t = document.getElementById('cmName'); if (t) t.focus(); };
    el.querySelectorAll('[data-kind]').forEach(function (b) { b.onclick = function () { S.addKind = b.getAttribute('data-kind'); render(); var t = document.getElementById(S.addKind === 'meeting' ? 'cmName' : 'caTitle'); if (t) t.focus(); }; });
    var cs = el.querySelector('#cmSave'); if (cs) cs.onclick = function () {
      var v = function (i) { return el.querySelector(i).value.trim(); };
      cs.disabled = true; cs.textContent = 'Saving...';
      call({ action: 'add_meeting', name: v('#cmName'), email: v('#cmEmail'), phone: v('#cmPhone'), service: v('#cmService'), date: v('#cmDate'), time: v('#cmTime'), type: v('#cmType') }).then(function (j) {
        S.made = j.meeting; S.sel = j.meeting.date; S.cursor = new Date(j.meeting.date + 'T12:00:00'); S.view = 'today'; return load();
      }).catch(function (e) { cs.disabled = false; cs.textContent = 'Save meeting'; el.querySelector('#caMsg').textContent = e.message; });
    };
    var ci = el.querySelector('#caInvite'); if (ci) ci.onclick = function () { var id = S.made.id; S.add = false; S.made = null; render(); if (window.NuiVideo) window.NuiVideo.invite(id); };
    var cc = el.querySelector('#caCopy'); if (cc) cc.onclick = function () {
      var link = S.made.link;
      (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(function () { cc.innerHTML = CHECK + 'Link copied'; }, function () { prompt('Copy her link:', link); });
    };
    el.querySelectorAll('[data-invite]').forEach(function (b) { b.onclick = function (ev) { ev.stopPropagation(); if (window.NuiVideo) window.NuiVideo.invite(b.getAttribute('data-invite')); }; });
    el.querySelectorAll('[data-join]').forEach(function (b) { b.onclick = function (ev) { ev.stopPropagation(); if (window.NuiVideo) window.NuiVideo.join(b.getAttribute('data-join'), b.getAttribute('data-link')); }; });
    el.querySelectorAll('[data-open]').forEach(function (r) { r.onclick = function (ev) { if (ev.target.closest('button,a')) return; if (window.NuiVideo) window.NuiVideo.join(r.getAttribute('data-open'), r.getAttribute('data-link')); }; });
    el.querySelectorAll('[data-day]').forEach(function (c) { c.onclick = function () { S.sel = c.getAttribute('data-day'); S.cursor = new Date(S.sel + 'T12:00:00'); S.view = 'today'; load(); }; });
    var cn = el.querySelector('#caCancel'); if (cn) cn.onclick = function () { S.add = false; S.made = null; render(); };
    var sv = el.querySelector('#caSave'); if (sv) sv.onclick = function () {
      var v = function (i) { return el.querySelector(i).value; };
      sv.disabled = true;
      call({ action: 'add_event', kind: S.addKind, title: v('#caTitle'), date: v('#caDate'), time: v('#caTime'), note: v('#caNote') }).then(function () { S.add = false; S.msg = 'Saved to your calendar.'; return load(); }).then(function () { setTimeout(function () { S.msg = ''; render(); }, 4000); }).catch(function (e) { sv.disabled = false; el.querySelector('#caMsg').textContent = e.message; });
    };
    el.querySelectorAll('[data-del]').forEach(function (b) { b.onclick = function () { call({ action: 'delete_event', id: b.getAttribute('data-del') }).then(function () { S.msg = 'Removed.'; return load(); }).catch(function (e) { note(e.message); }); }; });
    el.querySelectorAll('[data-okbook]').forEach(function (b) { b.onclick = function (ev) { ev.stopPropagation(); b.disabled = true; b.textContent = 'Confirming...'; call({ action: 'confirm_booking', id: b.getAttribute('data-okbook') }).then(function (j) { S.msg = 'Confirmed. ' + (j.textSent || j.emailSent ? 'Their call link was sent.' : 'No text or email went out, so send the link yourself.'); return load(); }).catch(function (e) { b.disabled = false; b.textContent = 'Confirm'; note(e.message); }); }; });
    el.querySelectorAll('[data-nobook]').forEach(function (b) { b.onclick = function (ev) { ev.stopPropagation(); if (!confirm('Decline this time? They get a text asking them to pick another time.')) return; b.disabled = true; call({ action: 'decline_booking', id: b.getAttribute('data-nobook') }).then(function () { S.msg = 'Declined. They were asked to pick another time.'; return load(); }).catch(function (e) { b.disabled = false; note(e.message); }); }; });
    el.querySelectorAll('[data-noshow]').forEach(function (b) { b.onclick = function (ev) { ev.stopPropagation(); call({ action: 'no_show', id: b.getAttribute('data-noshow') }).then(function () { S.msg = 'Marked as a no show. You can send them a rebook text.'; return load(); }).catch(function (e) { note(e.message); }); }; });
    el.querySelectorAll('[data-rebook]').forEach(function (b) { b.onclick = function () { if (!confirm('Text this person a link to pick a new time, from the business line?')) return; b.disabled = true; call({ action: 'send_rebook', id: b.getAttribute('data-rebook') }).then(function () { note('Rebook text sent.'); }).catch(function (e) { b.disabled = false; note(e.message); }); }; });
  }
  window.loadAdminCalendarPanel = function () { S.view = 'today'; S.cursor = new Date(); S.msg = ''; S.add = false; S.made = null; return load(); };
  window.NuiCalendar = { load: window.loadAdminCalendarPanel };
})();
