// Social: one calendar per client. Drafts fill in, you approve each one. Replaces the old local-only planner.
(function () {
  var OWN = 'New Urban Influence';
  var S = { client: OWN, clients: [OWN], cursor: new Date(), posts: [], loading: true, err: '', msg: '', edit: null, day: null };
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var LABEL = { draft: 'Draft', scheduled: 'Approved, will post', approved: 'Approved', posted: 'Posted', failed: 'Failed' };
  var TZ = 'America/Detroit';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"'`]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c]; }); }
  function token() { try { return localStorage.getItem('nui_admin_token') || ''; } catch (e) { return ''; } }
  function call(body, qs) {
    var o = body ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token() }, body: JSON.stringify(body) } : { headers: { 'X-Admin-Token': token() } };
    return fetch('/.netlify/functions/social-data' + (qs || ''), o).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong'); return j; }); });
  }
  function ymd(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function local(iso) { var d = new Date(iso), p = {}; new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(d).forEach(function (x) { p[x.type] = x.value; }); return { date: p.year + '-' + p.month + '-' + p.day, time: p.hour + ':' + p.minute }; }
  function css() {
    if (document.getElementById('scCss')) return;
    var s = document.createElement('style'); s.id = 'scCss';
    s.textContent = [
      '.sc{color:#fff}.sc h2{margin:0;font-size:26px;font-weight:700;color:#fff}.sc p{color:#fff}',
      '.sc-top{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:0 0 14px;justify-content:space-between}',
      '.sc-sel,.sc-in{background:#000;color:#fff;border:1px solid rgba(255,255,255,.4);border-radius:8px;padding:10px;font:inherit;font-size:16px}',
      '.sc-b{background:transparent;border:1px solid rgba(255,255,255,.4);color:#fff;border-radius:8px;padding:9px 14px;cursor:pointer;font:inherit;font-size:15px}',
      '.sc-go{background:#fff;color:#111;border:0;border-radius:8px;padding:10px 16px;cursor:pointer;font:inherit;font-weight:700;font-size:15px}',
      '.sc-t{font-size:20px;font-weight:600;min-width:170px;text-align:center;color:#fff}',
      '.sc-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:4px}.sc-h{font-size:14px;text-align:center;color:#fff}',
      '.sc-c{min-height:96px;background:#141414;border:1px solid rgba(255,255,255,.18);border-radius:8px;padding:5px;cursor:pointer;overflow:hidden}.sc-c.out{opacity:.5}.sc-c b{font-size:14px;color:#fff}',
      '.sc-p{font-size:12px;margin-top:3px;padding:2px 4px;border-radius:4px;background:#2a2a2a;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.sc-p.scheduled,.sc-p.approved{background:#7ee0a0;color:#111}.sc-p.posted{background:#8ec5ff;color:#111}.sc-p.failed{background:#ff5a5a;color:#111}',
      '.sc-card{background:#141414;border:1px solid rgba(255,255,255,.2);border-radius:10px;padding:12px;margin:0 0 10px}',
      '.sc-st{display:inline-block;padding:2px 10px;border-radius:99px;font-size:13px;font-weight:700;background:#ffc247;color:#111}.sc-st.scheduled,.sc-st.approved{background:#7ee0a0}.sc-st.posted{background:#8ec5ff}.sc-st.failed{background:#ff5a5a}',
      '.sc-r{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}.sc-s{background:transparent;color:#fff;border:1px solid rgba(255,255,255,.45);border-radius:6px;padding:6px 10px;cursor:pointer;font:inherit;font-size:14px}',
      '.sc-mod{position:fixed;inset:0;background:rgba(0,0,0,.7);z-index:10000;display:flex;align-items:center;justify-content:center;padding:16px}',
      '.sc-box{background:#111;border:1px solid rgba(255,255,255,.3);border-radius:12px;padding:20px;width:100%;max-width:480px;max-height:92vh;overflow:auto;color:#fff}',
      '.sc-box label{display:block;font-size:15px;margin:10px 0 4px;color:#fff}.sc-box textarea,.sc-box input,.sc-box select{width:100%;box-sizing:border-box;background:#000;color:#fff;border:1px solid rgba(255,255,255,.4);border-radius:8px;padding:10px;font:inherit;font-size:16px}.sc-box textarea{min-height:130px}',
      '.sc-done{background:#fff;color:#111;border-radius:8px;padding:8px 12px;font-weight:600;display:inline-block;margin:0 0 10px}',
      '@media(max-width:700px){.sc-c{min-height:60px}.sc-p{display:none}.sc-c.has{background:#26323f}.sc-t{min-width:0;flex:1}}'
    ].join('');
    document.head.appendChild(s);
  }
  function range() { var c = S.cursor, a = new Date(c.getFullYear(), c.getMonth(), 1); a = new Date(a.getFullYear(), a.getMonth(), 1 - a.getDay()); return [a, new Date(a.getFullYear(), a.getMonth(), a.getDate() + 41)]; }
  function dayPosts(k) { return S.posts.filter(function (p) { return local(p.scheduled_for).date === k; }); }
  function el() { return document.getElementById('adminSocialplannerPanel'); }
  function editModal() {
    var p = S.edit, f = p.id ? p : { caption: '', platform: 'both', image_url: '' }, l = p.id ? local(p.scheduled_for) : { date: p.date, time: '10:00' };
    return '<div class="sc-mod"><div class="sc-box"><h3 style="margin:0 0 6px;color:#fff;font-size:20px">' + (p.id ? 'Edit post' : 'New post for ' + esc(S.client)) + '</h3>' +
      '<label for="scCap">Caption</label><textarea id="scCap">' + esc(f.caption) + '</textarea><label for="scPl">Where</label><select id="scPl"><option value="both"' + (f.platform === 'both' ? ' selected' : '') + '>Instagram and Facebook</option><option value="instagram"' + (f.platform === 'instagram' ? ' selected' : '') + '>Instagram only</option><option value="facebook"' + (f.platform === 'facebook' ? ' selected' : '') + '>Facebook only</option></select>' +
      '<label for="scDate">Date</label><input type="date" id="scDate" value="' + esc(l.date) + '"><label for="scTime">Time (Detroit)</label><input type="time" id="scTime" value="' + esc(l.time) + '"><label for="scImg">Image link (optional)</label><input id="scImg" value="' + esc(f.image_url || '') + '">' +
      '<div id="scErr" style="margin-top:10px"></div><div style="display:flex;gap:10px;margin-top:16px"><button class="sc-b" id="scCancel" style="flex:1">Cancel</button><button class="sc-go" id="scSave" style="flex:1">Save as draft</button></div></div></div>';
  }
  function dayModal() {
    var list = dayPosts(S.day);
    return '<div class="sc-mod"><div class="sc-box"><div style="display:flex;justify-content:space-between;align-items:center"><h3 style="margin:0;color:#fff;font-size:20px">' + esc(S.day) + '</h3><button class="sc-b" id="scX">Close</button></div>' +
      (list.length ? list.map(function (p) { var l = local(p.scheduled_for), live = !p.client_key || p.client_key === OWN;
        return '<div class="sc-card"><span class="sc-st ' + esc(p.status) + '">' + esc(LABEL[p.status] || p.status) + '</span> <span>' + esc(l.time) + '</span><div style="margin-top:6px;white-space:pre-wrap">' + esc(p.caption) + '</div>' + (p.error ? '<div>' + esc(p.error) + '</div>' : '') +
          '<div class="sc-r">' + (p.status === 'draft' ? '<button class="sc-go" data-ap="' + esc(p.id) + '">Approve</button>' : '') + ((p.status === 'scheduled' || p.status === 'approved') ? '<button class="sc-s" data-un="' + esc(p.id) + '">Back to draft</button>' : '') +
          (p.status !== 'posted' ? '<button class="sc-s" data-ed="' + esc(p.id) + '">Edit</button><button class="sc-s" data-rm="' + esc(p.id) + '">Delete</button>' : '') + '<button class="sc-s" data-cp="' + esc(p.id) + '">Copy caption</button></div>' + (!live && p.status === 'approved' ? '<div style="margin-top:6px">Posting for this client is done by hand. Copy the caption when it is time.</div>' : '') + '</div>'; }).join('') : '<p>No posts this day.</p>') +
      '<div class="sc-r"><button class="sc-go" id="scNewDay">New post on this day</button></div></div></div>';
  }
  function render() {
    css(); var e = el(); if (!e) return;
    var r = range(), d = r[0], cm = S.cursor.getMonth(), grid = DOW.map(function (x) { return '<div class="sc-h">' + x + '</div>'; }).join('');
    for (var i = 0; i < 42; i++) {
      var k = ymd(d), list = dayPosts(k);
      grid += '<div class="sc-c' + (d.getMonth() !== cm ? ' out' : '') + (list.length ? ' has' : '') + '" data-day="' + k + '"><b>' + d.getDate() + '</b>' + list.slice(0, 3).map(function (p) { return '<div class="sc-p ' + esc(p.status) + '">' + esc(p.caption) + '</div>'; }).join('') + (list.length > 3 ? '<div class="sc-p">+' + (list.length - 3) + ' more</div>' : '') + '</div>';
      d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    }
    var drafts = S.posts.filter(function (p) { return p.status === 'draft'; }).length;
    e.innerHTML = '<div class="sc"><div class="sc-top"><h2>Social</h2><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="sc-b" id="scFill">Draft the next 2 weeks</button><button class="sc-go" id="scNew">New post</button></div></div>' +
      '<div class="sc-top"><select class="sc-sel" id="scClient" aria-label="Client">' + S.clients.map(function (c) { return '<option' + (c === S.client ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select>' +
      '<div style="display:flex;gap:8px;align-items:center"><button class="sc-b" id="scPrev">Back</button><div class="sc-t">' + MONTHS[S.cursor.getMonth()] + ' ' + S.cursor.getFullYear() + '</div><button class="sc-b" id="scNext">Forward</button></div></div>' +
      (S.msg ? '<div class="sc-done">' + esc(S.msg) + '</div>' : '') + (drafts ? '<p>' + drafts + ' draft' + (drafts === 1 ? '' : 's') + ' waiting for your approval this month. Nothing posts until you approve it.</p>' : '') +
      (S.err ? '<div class="sc-card">' + esc(S.err) + '<div class="sc-r"><button class="sc-go" id="scRetry">Try again</button></div></div>' : S.loading ? '<div class="sc-card">Loading...</div>' : '<div class="sc-grid">' + grid + '</div>') + '</div>' + (S.edit ? editModal() : S.day ? dayModal() : '');
    wire(e);
  }
  function note(m) { S.msg = m; render(); setTimeout(function () { if (S.msg === m) { S.msg = ''; render(); } }, 4000); }
  function load() {
    var r = range(); S.loading = true; S.err = ''; render();
    return call(null, '?client=' + encodeURIComponent(S.client) + '&from=' + ymd(r[0]) + '&to=' + ymd(r[1])).then(function (j) { S.posts = j.posts || []; S.clients = j.clients || [OWN]; S.loading = false; })
      .catch(function (e) { S.err = e.message + '. Sign out and sign back in if this keeps happening.'; S.loading = false; }).then(render);
  }
  function act(body, msg) { return call(body).then(function () { return load(); }).then(function () { note(msg); }).catch(function (e) { note(e.message); }); }
  function wire(e) {
    var c = e.querySelector('#scClient'); if (c) c.onchange = function () { S.client = c.value; load(); };
    var p = e.querySelector('#scPrev'), n = e.querySelector('#scNext'); if (p) p.onclick = function () { S.cursor = new Date(S.cursor.getFullYear(), S.cursor.getMonth() - 1, 1); load(); }; if (n) n.onclick = function () { S.cursor = new Date(S.cursor.getFullYear(), S.cursor.getMonth() + 1, 1); load(); };
    var rt = e.querySelector('#scRetry'); if (rt) rt.onclick = load;
    var nw = e.querySelector('#scNew'); if (nw) nw.onclick = function () { S.edit = { date: ymd(new Date()) }; render(); };
    var fl = e.querySelector('#scFill'); if (fl) fl.onclick = function () { if (!confirm('Write draft posts for ' + S.client + ' for the next 2 weeks? They stay drafts until you approve each one.')) return; fl.textContent = 'Writing drafts...'; fl.disabled = true; call({ action: 'fill_drafts', client_key: S.client, days: 14 }).then(function (j) { S.cursor = new Date(); return load().then(function () { note(j.added ? j.added + ' drafts added. Review and approve them.' : 'Every other day is already filled.'); }); }).catch(function (x) { note(x.message); }); };
    e.querySelectorAll('[data-day]').forEach(function (d) { d.onclick = function () { S.day = d.getAttribute('data-day'); render(); }; });
    var x = e.querySelector('#scX'); if (x) x.onclick = function () { S.day = null; render(); };
    var nd = e.querySelector('#scNewDay'); if (nd) nd.onclick = function () { S.edit = { date: S.day }; S.day = null; render(); };
    var cn = e.querySelector('#scCancel'); if (cn) cn.onclick = function () { S.edit = null; render(); };
    var sv = e.querySelector('#scSave'); if (sv) sv.onclick = function () { var v = function (i) { return e.querySelector(i).value; }; sv.disabled = true; call({ action: 'save_post', id: S.edit.id, client_key: S.client, caption: v('#scCap'), platform: v('#scPl'), date: v('#scDate'), time: v('#scTime'), image_url: v('#scImg') }).then(function () { S.edit = null; return load(); }).then(function () { note('Saved as a draft.'); }).catch(function (x2) { sv.disabled = false; e.querySelector('#scErr').textContent = x2.message; }); };
    e.querySelectorAll('[data-ap]').forEach(function (b) { b.onclick = function () { act({ action: 'approve', id: b.getAttribute('data-ap') }, 'Approved.'); }; });
    e.querySelectorAll('[data-un]').forEach(function (b) { b.onclick = function () { act({ action: 'unapprove', id: b.getAttribute('data-un') }, 'Moved back to draft.'); }; });
    e.querySelectorAll('[data-rm]').forEach(function (b) { b.onclick = function () { if (confirm('Delete this post?')) act({ action: 'delete', id: b.getAttribute('data-rm') }, 'Deleted.'); }; });
    e.querySelectorAll('[data-ed]').forEach(function (b) { b.onclick = function () { S.edit = S.posts.filter(function (p) { return p.id === b.getAttribute('data-ed'); })[0]; S.day = null; render(); }; });
    e.querySelectorAll('[data-cp]').forEach(function (b) { b.onclick = function () { var p = S.posts.filter(function (q) { return q.id === b.getAttribute('data-cp'); })[0]; if (p && navigator.clipboard) navigator.clipboard.writeText(p.caption).then(function () { b.textContent = 'Copied'; }); }; });
  }
  window.loadAdminSocialPlannerPanel = function () { S.cursor = new Date(); S.msg = ''; S.edit = null; S.day = null; return load(); };
  window.NuiSocial = { load: window.loadAdminSocialPlannerPanel };
})();
