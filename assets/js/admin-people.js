// People: every client, lead and contact in one list. Replaces the old Contacts table.
// Data comes from the admin-only people-data function. Smart Lists and Text Campaigns still use the old code.
(function () {
  var S = { people: [], totals: {}, loaded: false, filter: 'all', group: 'all', q: '', open: null, thread: null, busy: false, err: '' };
  var GROUPS = [['all', 'Everyone'], ['client', 'NUI clients'], ['promoter', 'Promoters'], ['hideaway', 'Hideaway guests'], ['other', 'Leads'], ['unknown', 'Unknown']];
  var STATUS = [['new_lead', 'New lead'], ['cold_lead', 'Cold lead'], ['hot_lead', 'Hot lead'], ['contacted', 'Talking'], ['qualified', 'Qualified'], ['client', 'Client'], ['lost', 'Lost'], ['unsubscribed', 'Unsubscribed']];
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"'`]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c]; }); }
  function token() { try { return localStorage.getItem('nui_admin_token') || ''; } catch (e) { return ''; } }
  function api(path, body) {
    return fetch('/.netlify/functions/people-data' + (path || ''), body ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token() }, body: JSON.stringify(body) } : { headers: { 'X-Admin-Token': token() } })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong'); return j; }); });
  }
  function phoneFmt(p) { var d = String(p || '').replace(/\D/g, '').slice(-10); return d.length === 10 ? '(' + d.slice(0, 3) + ') ' + d.slice(3, 6) + '-' + d.slice(6) : (p || ''); }
  function tel(p) { var d = String(p || '').replace(/\D/g, ''); if (d.length === 10) d = '1' + d; return d ? '+' + d : ''; }
  var TZ = 'America/Detroit';
  function when(iso) {
    if (!iso) return '';
    var d = new Date(iso); if (isNaN(d)) return '';
    var day = d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: TZ });
    var yr = d.toLocaleDateString('en-US', { year: 'numeric', timeZone: TZ });
    var cur = new Date().toLocaleDateString('en-US', { year: 'numeric', timeZone: TZ });
    return day + (yr !== cur ? ', ' + yr : '') + ' at ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: TZ });
  }
  function nameOf(p) { return p.name || p.company || (p.phone ? phoneFmt(p.phone) : '') || p.email || 'No name yet'; }
  function statusLabel(s) { var f = STATUS.filter(function (x) { return x[0] === s; })[0]; return f ? f[1] : (s || ''); }
  function groupLabel(g) { var f = GROUPS.filter(function (x) { return x[0] === g; })[0]; return f && g !== 'all' ? f[1] : ''; }

  function css() {
    if (document.getElementById('ppCss')) return;
    var s = document.createElement('style'); s.id = 'ppCss';
    s.textContent = [
      '.pp{color:#fff}',
      '.pp h2{margin:0 0 4px;font-size:26px;font-weight:700;color:#fff}',
      '.pp-sub{color:#fff;margin:0 0 16px;font-size:15px}',
      '.pp-chips{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px;margin:0 0 16px}',
      '.pp-chip{background:#1c1c1c;border:1px solid rgba(255,255,255,.25);border-radius:10px;padding:12px;text-align:left;color:#fff;cursor:pointer;font:inherit}',
      '.pp-chip.on{background:#fff;color:#111;border-color:#fff}',
      '.pp-chip b{display:block;font-size:26px;line-height:1.1;font-weight:700}',
      '.pp-chip span{font-size:14px}',
      '.pp-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:0 0 12px}',
      '.pp-in{padding:10px 14px;background:#000;border:1px solid rgba(255,255,255,.4);border-radius:8px;color:#fff;font:inherit;font-size:16px;min-width:220px;flex:1;max-width:360px}',
      '.pp-tab{background:transparent;border:1px solid rgba(255,255,255,.35);color:#fff;border-radius:8px;padding:9px 14px;cursor:pointer;font:inherit;font-size:15px}',
      '.pp-tab.on{background:#fff;color:#111;border-color:#fff}',
      '.pp-btn{background:#fff;color:#111;border:0;border-radius:8px;padding:10px 16px;cursor:pointer;font:inherit;font-weight:600;font-size:15px;text-decoration:none;display:inline-block}',
      '.pp-ghost{background:transparent;color:#fff;border:1px solid rgba(255,255,255,.45);border-radius:8px;padding:9px 14px;cursor:pointer;font:inherit;font-size:15px;text-decoration:none;display:inline-block}',
      '.pp-list{border:1px solid rgba(255,255,255,.2);border-radius:10px;overflow:hidden}',
      '.pp-row{display:flex;gap:12px;align-items:center;padding:14px;border-bottom:1px solid rgba(255,255,255,.12);cursor:pointer;background:#141414}',
      '.pp-row:hover{background:#1e1e1e}',
      '.pp-av{width:40px;height:40px;border-radius:50%;background:#fff;color:#111;display:flex;align-items:center;justify-content:center;font-weight:700;flex:0 0 40px}',
      '.pp-main{flex:1;min-width:0}',
      '.pp-name{font-size:16px;font-weight:600;color:#fff}',
      '.pp-meta{font-size:14px;color:#fff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.pp-cnt{font-size:14px;color:#fff;text-align:right;white-space:nowrap}',
      '.pp-un{display:inline-block;min-width:22px;padding:2px 7px;background:#fff;color:#111;border-radius:99px;font-weight:700;font-size:13px;margin-left:6px}',
      '.pp-over{position:fixed;inset:0;background:rgba(0,0,0,.65);z-index:9000}',
      '.pp-dr{position:fixed;top:0;right:0;bottom:0;width:520px;max-width:100%;background:#111;border-left:1px solid rgba(255,255,255,.3);z-index:9001;overflow-y:auto;padding:20px;color:#fff}',
      '.pp-dr h3{margin:0 0 4px;font-size:22px;color:#fff}',
      '.pp-fields{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:14px 0}',
      '.pp-fields label{font-size:14px;display:block;margin-bottom:4px;color:#fff}',
      '.pp-fields select{width:100%;padding:10px;background:#000;color:#fff;border:1px solid rgba(255,255,255,.4);border-radius:8px;font:inherit;font-size:16px}',
      '.pp-act{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 14px}',
      '.pp-ev{padding:12px 0;border-bottom:1px solid rgba(255,255,255,.15)}',
      '.pp-ev .t{font-size:14px;color:#fff}',
      '.pp-ev .b{font-size:16px;margin-top:3px;white-space:pre-wrap;word-break:break-word;color:#fff}',
      '.pp-ev.in .b{border-left:3px solid #fff;padding-left:10px}',
      '.pp-done{background:#fff;color:#111;border-radius:8px;padding:8px 12px;font-weight:600;display:inline-block;margin:0 0 10px}',
      '.pp-empty{padding:40px 16px;text-align:center;color:#fff}',
      '@media(max-width:700px){.pp-dr{width:100%;border-left:0}.pp-fields{grid-template-columns:1fr}.pp-cnt{display:none}.pp-in{max-width:none}}'
    ].join('');
    document.head.appendChild(s);
  }

  function sortKey(p) { return p.last || p.active || p.created || ''; }
  function visible() {
    var q = S.q.trim().toLowerCase(), qd = q.replace(/\D/g, '');
    var f = S.filter;
    var list = S.people.filter(function (p) {
      if (S.group !== 'all' && p.group !== S.group) return false;
      if (f === 'unread' && !p.unread) return false;
      if (f === 'new_lead' && p.status !== 'new_lead') return false;
      if (f === 'sona' && !p.sona) return false;
      if (f === 'calls' && !p.calls) return false;
      if (f === 'texts' && !p.texts) return false;
      if (f === 'emails' && !p.emails) return false;
      if (q) {
        var hay = (nameOf(p) + ' ' + (p.company || '') + ' ' + (p.email || '')).toLowerCase();
        if (hay.indexOf(q) === -1 && !(qd.length >= 3 && String(p.phone || '').replace(/\D/g, '').indexOf(qd) !== -1)) return false;
      }
      return true;
    });
    list.sort(function (a, b) {
      var au = a.name || a.company ? 0 : 1, bu = b.name || b.company ? 0 : 1;
      if (au !== bu) return au - bu;
      return String(sortKey(b)).localeCompare(String(sortKey(a)));
    });
    return list;
  }

  function chip(key, num, label) { return '<button class="pp-chip' + (S.filter === key ? ' on' : '') + '" data-f="' + key + '"><b>' + num + '</b><span>' + label + '</span></button>'; }

  function render() {
    css();
    var el = document.getElementById('adminContacthubPanel'); if (!el) return;
    if (S.err) { el.innerHTML = '<div class="pp"><h2>People</h2><div class="pp-empty">' + esc(S.err) + '<br><br><button class="pp-btn" id="ppRetry">Try again</button></div></div>'; el.querySelector('#ppRetry').onclick = load; return; }
    if (!S.loaded) { el.innerHTML = '<div class="pp"><h2>People</h2><div class="pp-empty">Loading everyone...</div></div>'; return; }
    var P = S.people, T = S.totals;
    var cnt = function (fn) { return P.filter(fn).length; };
    var list = visible();
    var shown = list.slice(0, 200);
    var h = '<div class="pp"><div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap"><div><h2>People</h2><p class="pp-sub">Clients, leads and contacts, with every call, text and email in one place.</p></div>' +
      '<div class="pp-act"><button class="pp-ghost" id="ppLists">Smart lists</button><button class="pp-ghost" id="ppCamp">Text campaigns</button><button class="pp-ghost" id="ppImp">Import CSV</button><button class="pp-btn" id="ppAdd">Add person</button></div></div>';
    h += '<div class="pp-chips">' + chip('all', T.people, 'People') + chip('unread', T.unread, 'Unread messages') + chip('new_lead', cnt(function (p) { return p.status === 'new_lead'; }), 'New leads') +
      chip('sona', cnt(function (p) { return p.sona; }), 'Sona qualified') + chip('calls', cnt(function (p) { return p.calls; }), 'People you called or who called') +
      chip('texts', cnt(function (p) { return p.texts; }), 'People you texted') + chip('emails', cnt(function (p) { return p.emails; }), 'People you emailed') + '</div>';
    h += '<div class="pp-bar"><input class="pp-in" id="ppQ" placeholder="Search name, phone or email" value="' + esc(S.q) + '">' +
      GROUPS.map(function (g) { var n = g[0] === 'all' ? P.length : cnt(function (p) { return p.group === g[0]; }); return '<button class="pp-tab' + (S.group === g[0] ? ' on' : '') + '" data-g="' + g[0] + '">' + g[1] + ' ' + n + '</button>'; }).join('') + '</div>';
    h += '<div class="pp-list">' + (shown.length ? shown.map(function (p) {
      var nm = nameOf(p);
      var meta = [groupLabel(p.group), statusLabel(p.status)].filter(Boolean).join(' · ');
      var last = p.last ? (p.lastDir === 'inbound' ? 'They ' : 'You ') + (p.lastKind === 'call' ? 'called' : p.lastKind === 'email' ? 'emailed' : 'texted') + ' on ' + when(p.last) : (p.active ? 'Last activity ' + when(p.active) : 'No messages yet');
      return '<div class="pp-row" data-id="' + esc(p.id) + '"><div class="pp-av">' + esc(nm.charAt(0).toUpperCase()) + '</div><div class="pp-main"><div class="pp-name">' + esc(nm) + (p.unread ? '<span class="pp-un">' + p.unread + ' new</span>' : '') + '</div>' +
        '<div class="pp-meta">' + esc(meta) + (p.phone && p.name ? ' · ' + esc(phoneFmt(p.phone)) : '') + '</div><div class="pp-meta">' + esc(last) + (p.lastText ? ': ' + esc(p.lastText) : '') + '</div></div>' +
        '<div class="pp-cnt">' + p.calls + ' calls<br>' + p.texts + ' texts<br>' + p.emails + ' emails</div></div>';
    }).join('') : '<div class="pp-empty">Nobody matches. Clear the search or pick Everyone.</div>') + '</div>';
    if (list.length > shown.length) h += '<p class="pp-sub" style="margin-top:10px">Showing the first ' + shown.length + ' of ' + list.length + '. Search to narrow it down.</p>';
    h += '</div>';
    h += S.open ? drawer() : '';
    el.innerHTML = h;
    wire(el);
  }

  function evText(e) {
    var m = e.meta || {};
    if (e.kind === 'call' || e.kind === 'call_ringing') {
      var dur = m.duration_seconds ? ', ' + (m.duration_seconds >= 60 ? Math.round(m.duration_seconds / 60) + ' min' : m.duration_seconds + ' sec') : '';
      if (e.kind === 'call_ringing') return ['They called you', 'Ringing'];
      if (e.dir === 'outbound') return ['You called them', m.answered ? 'Answered' + dur : 'No answer'];
      return ['They called you', m.answered ? 'You answered' + dur : (m.voicemail ? 'You missed it. They left a voicemail.' : 'You missed it')];
    }
    if (e.kind === 'text') return [e.dir === 'inbound' ? 'They texted you' : 'You texted them', e.text || ''];
    if (e.kind === 'email') return [e.dir === 'inbound' ? 'They emailed you' : 'You emailed them', (e.subject ? e.subject + '\n' : '') + (e.opened ? 'They opened it.' : '')];
    if (e.kind === 'email_opened') return ['They opened your email', ''];
    if (e.kind === 'email_clicked') return ['They clicked a link in your email', (m.clickedUrl || '')];
    if (e.kind === 'monty_chat') return ['They chatted with Monty on the website', e.text || ''];
    if (e.kind === 'sona_summary') return ['Sona call summary', (e.text || '').replace(/^Summary:\s*/i, '')];
    if (e.kind === 'transcript') return ['Call transcript', (e.text || '').slice(0, 600)];
    return [String(e.kind || 'Activity').replace(/_/g, ' '), e.text || ''];
  }

  function drawer() {
    var p = S.people.filter(function (x) { return x.id === S.open; })[0]; if (!p) return '';
    var h = '<div class="pp-over" id="ppOver"></div><div class="pp-dr"><div style="display:flex;justify-content:space-between;align-items:flex-start"><div><h3>' + esc(nameOf(p)) + '</h3>' +
      '<div class="pp-meta" style="white-space:normal">' + esc([p.company, p.phone ? phoneFmt(p.phone) : '', p.email].filter(Boolean).join(' · ')) + '</div></div><button class="pp-ghost" id="ppClose">Close</button></div>';
    h += '<div class="pp-act" style="margin-top:14px">' + (p.phone ? '<a class="pp-btn" href="tel:' + esc(tel(p.phone)) + '">Call</a>' : '') + (p.email ? '<a class="pp-ghost" href="mailto:' + esc(p.email) + '">Email</a>' : '') +
      (p.group === 'client' && window.NuiClientHub && window.NuiClientHub.openByKey ? '<button class="pp-ghost" id="ppProf">Open client profile</button>' : '') + '</div>';
    h += '<div id="ppSaved"></div><div class="pp-fields"><div><label for="ppGrp">Group</label><select id="ppGrp">' +
      [['', 'Let the system decide'], ['client', 'NUI client'], ['promoter', 'Promoter'], ['hideaway', 'Hideaway guest']].map(function (g) { return '<option value="' + g[0] + '"' + ((g[0] && p.group === g[0]) ? ' selected' : '') + '>' + g[1] + '</option>'; }).join('') + '</select></div>' +
      '<div><label for="ppSt">Stage</label><select id="ppSt">' + STATUS.map(function (s) { return '<option value="' + s[0] + '"' + (p.status === s[0] ? ' selected' : '') + '>' + s[1] + '</option>'; }).join('') + '</select></div></div>';
    h += '<h3 style="font-size:18px;margin:18px 0 4px">Everything with this person</h3>';
    if (S.thread === null) h += '<div class="pp-empty">Loading messages...</div>';
    else if (S.thread.error) h += '<div class="pp-empty">' + esc(S.thread.error) + '</div>';
    else if (!S.thread.length) h += '<div class="pp-empty">No calls, texts or emails yet.</div>';
    else h += S.thread.slice(0, 150).map(function (e) {
      var t = evText(e);
      return '<div class="pp-ev' + (e.dir === 'inbound' ? ' in' : '') + '"><div class="t">' + esc(t[0]) + ' on ' + esc(when(e.at)) + (e.unread ? ' (new)' : '') + '</div>' + (t[1] ? '<div class="b">' + esc(t[1]) + '</div>' : '') + '</div>';
    }).join('');
    return h + '</div>';
  }

  function saved(msg) { var s = document.getElementById('ppSaved'); if (s) { s.innerHTML = '<span class="pp-done">' + esc(msg) + '</span>'; setTimeout(function () { if (s) s.innerHTML = ''; }, 3000); } }

  function openPerson(id) {
    S.open = id; S.thread = null; render();
    api('?id=' + encodeURIComponent(id)).then(function (j) { S.thread = j.thread || []; })
      .catch(function (e) { S.thread = { length: 0, error: e.message }; S.thread.length = 0; })
      .then(function () { if (S.open === id) render(); });
    var p = S.people.filter(function (x) { return x.id === id; })[0];
    if (p && p.unread) {
      api('', { action: 'mark_read', id: id }).then(function () { S.totals.unread -= p.unread; p.unread = 0; if (S.open === id) { /* keep drawer as is */ } }).catch(function () {});
    }
  }

  function wire(el) {
    el.querySelectorAll('.pp-chip').forEach(function (b) { b.onclick = function () { S.filter = b.getAttribute('data-f'); render(); }; });
    el.querySelectorAll('.pp-tab').forEach(function (b) { b.onclick = function () { S.group = b.getAttribute('data-g'); render(); }; });
    el.querySelectorAll('.pp-row').forEach(function (r) { r.onclick = function () { openPerson(r.getAttribute('data-id')); }; });
    var q = el.querySelector('#ppQ');
    if (q) q.oninput = function () { S.q = q.value; var pos = q.selectionStart; render(); var n = document.getElementById('ppQ'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } };
    var add = el.querySelector('#ppAdd'); if (add) add.onclick = function () { if (typeof showAddHubContactModal === 'function') showAddHubContactModal(); };
    var imp = el.querySelector('#ppImp'); if (imp) imp.onclick = function () { if (typeof showCsvUploadModal === 'function') showCsvUploadModal(); };
    var li = el.querySelector('#ppLists'); if (li) li.onclick = function () { window.contactHubView = 'smartlists'; try { contactHubView = 'smartlists'; } catch (e) {} legacy(); };
    var ca = el.querySelector('#ppCamp'); if (ca) ca.onclick = function () { try { contactHubView = 'campaigns'; } catch (e) {} legacy(); };
    var cl = el.querySelector('#ppClose'), ov = el.querySelector('#ppOver');
    if (cl) cl.onclick = close; if (ov) ov.onclick = close;
    var pr = el.querySelector('#ppProf'); if (pr) pr.onclick = function () { var p = S.people.filter(function (x) { return x.id === S.open; })[0]; showAdminPanel('clients'); setTimeout(function () { window.NuiClientHub.openByKey(p.name); }, 300); };
    var g = el.querySelector('#ppGrp'), st = el.querySelector('#ppSt');
    if (g) g.onchange = function () {
      var id = S.open; api('', { action: 'set_group', id: id, group: g.value }).then(function () {
        return api().then(function (j) { S.people = j.people; S.totals = j.totals; render(); saved('Saved'); });
      }).catch(function (e) { saved(e.message); });
    };
    if (st) st.onchange = function () {
      var id = S.open; api('', { action: 'set_status', id: id, status: st.value }).then(function () {
        var p = S.people.filter(function (x) { return x.id === id; })[0]; if (p) p.status = st.value; render(); saved('Saved');
      }).catch(function (e) { saved(e.message); });
    };
  }
  function close() { S.open = null; S.thread = null; render(); }

  var legacyRender = null;
  function legacy() { if (legacyRender) { legacyRender(); } }

  function load() {
    S.err = ''; S.loaded = false; render();
    return api().then(function (j) { S.people = j.people || []; S.totals = j.totals || {}; S.loaded = true; render(); })
      .catch(function (e) { S.err = e.message + '. Sign out and sign back in if this keeps happening.'; render(); });
  }

  // Take over the Contacts panel; the old Smart Lists and Campaigns views still render through the old code.
  legacyRender = typeof window.renderContactHub === 'function' ? window.renderContactHub : null;
  window.loadAdminContactHubPanel = function () { try { contactHubView = 'contacts'; } catch (e) {} return load(); };
  window.renderContactHub = function () {
    var v = 'contacts'; try { v = contactHubView; } catch (e) {}
    if (v === 'contacts') { if (S.loaded) { load(); } else { render(); } return; }
    if (legacyRender) legacyRender();
  };
  window.openContactDrawer = function (id) { if (S.loaded) openPerson(id); };
  window.NuiPeople = { load: load, open: openPerson };
})();
