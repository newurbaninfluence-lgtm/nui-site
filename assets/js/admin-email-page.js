// Email page: Automatic / Send to a group / Templates. Real data from email-data; replaces the old browser-only page.
(function () {
  var S = { tab: 'auto', d: null, err: '', msg: '', seq: null, edit: null };
  var STATUS = { draft: 'Draft', queued: 'Waiting to send', sending: 'Sending', done: 'Sent', stopped: 'Stopped' };
  var STARTERS = {
    winback: { name: 'Win-back: Bravo Graphix customers', group_key: 'bravo', subject: '{{first_name}}, it has been a while', body: 'Hi {{first_name}},\n\nYou worked with me back in the Bravo Graphix days. I run New Urban Influence now, and I still do the flyers, plus websites, booking and follow-up systems that bring customers back on their own.\n\nIf you have an event, a launch or a slow season coming up, reply to this email and tell me what you need. I will send you a quick plan and a price.\n\nSee recent work: https://newurbaninfluence.com\n\nFaren Young\nNew Urban Influence\n(248) 487-8747' },
    showcase: { name: 'Monthly showcase', group_key: 'all', subject: 'What we built this month', body: 'Hi {{first_name}},\n\nHere is what we finished this month:\n\n1. \n2. \n3. \n\nIf you want something like this for your business, reply to this email.\n\nSee more: https://newurbaninfluence.com\n\nFaren Young\nNew Urban Influence' },
    blank: { name: '', group_key: 'all', subject: '', body: 'Hi {{first_name}},\n\n\n\nFaren Young\nNew Urban Influence' }
  };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"'`]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c]; }); }
  function token() { try { return localStorage.getItem('nui_admin_token') || ''; } catch (e) { return ''; } }
  function call(fn, body) {
    var o = body ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token() }, body: JSON.stringify(body) } : { headers: { 'X-Admin-Token': token() } };
    return fetch('/.netlify/functions/' + fn, o).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong'); return j; }); });
  }
  function fill(t) { return String(t || '').replace(/\{\{?\s*first_name\s*\}?\}/gi, 'Alex').replace(/\{\{?\s*company\s*\}?\}/gi, 'Alex\'s Barbershop'); }
  function plainHtml(t) { return esc(fill(t)).split(/\n{2,}/).map(function (p) { return '<p>' + p.replace(/\n/g, '<br>') + '</p>'; }).join(''); }
  function frame(html) { return '<iframe class="em-prev" sandbox="" title="Preview" srcdoc="' + esc('<!doctype html><html><body style="margin:0;padding:20px;font:16px/1.6 Arial,sans-serif;color:#111;background:#fff">' + html + '</body></html>') + '"></iframe>'; }
  function el() { return document.getElementById('adminEmailmarketingPanel'); }
  function css() {
    if (document.getElementById('emCss')) return;
    var s = document.createElement('style'); s.id = 'emCss';
    s.textContent = [
      '.em{color:#fff}.em h2{margin:0 0 12px;font-size:26px;font-weight:700;color:#fff}.em h3{color:#fff;font-size:19px;margin:18px 0 8px}.em p{color:#fff}',
      '.em-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 16px}.em-tab{background:transparent;border:1px solid rgba(255,255,255,.4);color:#fff;border-radius:99px;padding:8px 16px;cursor:pointer;font:inherit;font-size:15px}.em-tab.on{background:#fff;color:#111;font-weight:700}',
      '.em-card{background:#141414;border:1px solid rgba(255,255,255,.2);border-radius:10px;padding:14px;margin:0 0 10px}',
      '.em-row{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap}',
      '.em-b{background:transparent;border:1px solid rgba(255,255,255,.45);color:#fff;border-radius:8px;padding:8px 14px;cursor:pointer;font:inherit;font-size:15px}',
      '.em-go{background:#fff;color:#111;border:0;border-radius:8px;padding:9px 16px;cursor:pointer;font:inherit;font-weight:700;font-size:15px}',
      '.em-pill{display:inline-block;padding:2px 10px;border-radius:99px;font-size:13px;font-weight:700;background:#7ee0a0;color:#111}.em-pill.off{background:#ffc247}',
      '.em-stats{display:flex;gap:10px;flex-wrap:wrap;margin:0 0 14px}.em-stat{background:#141414;border:1px solid rgba(255,255,255,.2);border-radius:10px;padding:10px 14px;min-width:120px}.em-stat b{display:block;font-size:24px;color:#fff}',
      '.em-flow{display:flex;gap:8px;overflow-x:auto;padding:4px 0 8px}.em-step{flex:0 0 190px;background:#1d1d1d;border:1px solid rgba(255,255,255,.3);border-radius:10px;padding:10px;cursor:pointer;color:#fff;text-align:left;font:inherit}.em-step small{display:block;font-size:13px;color:#fff;margin-bottom:4px}.em-step.off{opacity:.55}',
      '.em-arrow{flex:0 0 auto;align-self:center;font-size:18px;color:#fff}',
      '.em-sel,.em-in,.em-ta{width:100%;box-sizing:border-box;background:#000;color:#fff;border:1px solid rgba(255,255,255,.4);border-radius:8px;padding:10px;font:inherit;font-size:16px}.em-ta{min-height:220px}',
      '.em label{display:block;font-size:15px;margin:10px 0 4px;color:#fff}',
      '.em-two{display:grid;grid-template-columns:1fr 1fr;gap:16px}.em-prev{width:100%;height:420px;border:1px solid rgba(255,255,255,.3);border-radius:8px;background:#fff}',
      '.em-done{background:#fff;color:#111;border-radius:8px;padding:8px 12px;font-weight:600;display:inline-block;margin:0 0 10px}',
      '@media(max-width:760px){.em-two{grid-template-columns:1fr}.em-prev{height:320px}}'
    ].join('');
    document.head.appendChild(s);
  }
  function note(m) { S.msg = m; render(); setTimeout(function () { if (S.msg === m) { S.msg = ''; render(); } }, 4000); }
  function load() {
    S.err = ''; render();
    return call('email-data').then(function (d) { S.d = d; if (!S.seq && d.sequences.length) S.seq = d.sequences[0].id; }).catch(function (e) { S.err = e.message; }).then(render);
  }
  function auto() {
    var d = S.d, seq = d.sequences.filter(function (x) { return x.id === S.seq; })[0];
    var h = '<div class="em-stats"><div class="em-stat"><b>' + d.stats.sent + '</b>emails sent, last 30 days</div><div class="em-stat"><b>' + d.stats.opened + '</b>opens</div><div class="em-stat"><b>' + d.stats.clicked + '</b>clicks</div></div>';
    h += d.automations.map(function (a) {
      return '<div class="em-card"><div class="em-row"><div><b style="font-size:17px">' + esc(a.name) + '</b> <span class="em-pill' + (a.paused ? ' off' : '') + '">' + (a.paused ? 'Paused' : 'On') + '</span></div><button class="em-b" data-pause="' + esc(a.id) + '" data-to="' + (a.paused ? '0' : '1') + '">' + (a.paused ? 'Resume' : 'Pause') + '</button></div><p style="margin:8px 0 0">' + esc(a.what) + ' Sent ' + a.sent30 + ' in the last 30 days.</p></div>';
    }).join('');
    h += '<h3>How the follow-up emails flow</h3><p>Pick a type of business. Each box is one email. Tap a box to see it and change it.</p><select class="em-sel" id="emSeq" style="max-width:320px">' + d.sequences.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === S.seq ? ' selected' : '') + '>' + esc(x.industry.replace(/_/g, ' ')) + '</option>'; }).join('') + '</select>';
    if (seq) {
      var day = 0;
      h += '<div class="em-flow">' + seq.steps.map(function (s, i) { day += s.delay_days || 0; return (i ? '<div class="em-arrow">&rarr;</div>' : '') + '<button class="em-step' + (s.active ? '' : ' off') + '" data-step="' + esc(s.id) + '"><small>Email ' + (i + 1) + ', day ' + day + (s.active ? '' : ', turned off') + '</small>' + esc(s.subject) + '</button>'; }).join('') + '<div class="em-arrow">&rarr;</div><div class="em-step" style="cursor:default"><small>If they click any link</small>Emails stop and you get a text</div></div>';
    }
    return h;
  }
  function group() {
    var d = S.d, h = '';
    if (S.edit && S.edit.kind === 'camp') {
      var c = S.edit;
      return '<div class="em-row"><h3 style="margin:0">' + (c.id ? 'Edit group email' : 'New group email') + '</h3><button class="em-b" id="emBack">Back</button></div><div class="em-two"><div>' +
        '<label for="emName">Name (only you see this)</label><input class="em-in" id="emName" value="' + esc(c.name) + '">' +
        '<label for="emGroup">Send to</label><select class="em-sel" id="emGroup">' + d.groups.map(function (g) { return '<option value="' + g.key + '"' + (g.key === c.group_key ? ' selected' : '') + '>' + esc(g.name) + ' (' + g.count + ')</option>'; }).join('') + '</select>' +
        '<label for="emSubj">Subject</label><input class="em-in" id="emSubj" value="' + esc(c.subject) + '"><label for="emBody">Message. {{first_name}} becomes their first name.</label><textarea class="em-ta" id="emBody">' + esc(c.body) + '</textarea>' +
        '<div id="emErr" style="margin-top:8px"></div><div class="em-row" style="margin-top:12px;justify-content:flex-start"><button class="em-go" id="emSaveC">Save draft</button></div></div>' +
        '<div><label>What they will see</label><div class="em-card" style="padding:8px 12px;margin:0 0 6px"><b id="emPS">' + esc(fill(c.subject)) + '</b></div><div id="emPB">' + frame(plainHtml(c.body)) + '</div></div></div>';
    }
    h += '<p>Write one email and send it to a whole group. It goes out 25 an hour so your email stays out of spam. Anyone who unsubscribed or bounced is left out.</p><div class="em-row" style="justify-content:flex-start;margin:0 0 14px"><button class="em-go" data-start="blank">New email</button><button class="em-b" data-start="winback">Win-back: Bravo Graphix</button><button class="em-b" data-start="showcase">Monthly showcase</button></div>';
    h += d.campaigns.length ? d.campaigns.map(function (c) {
      var g = d.groups.filter(function (x) { return x.key === c.group_key; })[0];
      return '<div class="em-card"><div class="em-row"><div><b style="font-size:17px">' + esc(c.name) + '</b> <span class="em-pill' + (c.status === 'draft' || c.status === 'stopped' ? ' off' : '') + '">' + esc(STATUS[c.status] || c.status) + '</span></div><div>' + (c.total ? c.sent + ' of ' + c.total + ' sent' : '') + '</div></div><p style="margin:6px 0">' + esc(c.subject) + ' &middot; to ' + esc(g ? g.name : c.group_key) + '</p><div class="em-row" style="justify-content:flex-start">' +
        (c.status === 'draft' ? '<button class="em-b" data-ce="' + c.id + '">Edit</button><button class="em-go" data-cq="' + c.id + '" data-n="' + (g ? g.count : 0) + '">Approve and send</button><button class="em-b" data-cd="' + c.id + '">Delete</button>' : '') +
        (c.status === 'queued' || c.status === 'sending' ? '<button class="em-b" data-cs="' + c.id + '">Stop sending</button>' : '') + '</div></div>';
    }).join('') : '<div class="em-card">No group emails yet. Start with one of the buttons above.</div>';
    return h;
  }
  function templates() {
    var d = S.d, h = '';
    if (S.edit && S.edit.kind === 'step') {
      var s = S.edit;
      return '<div class="em-row"><h3 style="margin:0">Follow-up email</h3><button class="em-b" id="emBack">Back</button></div><div class="em-two"><div><label for="emSubj">Subject</label><input class="em-in" id="emSubj" value="' + esc(s.subject) + '"><label for="emBody">Message (HTML)</label><textarea class="em-ta" id="emBody">' + esc(s.body_html) + '</textarea><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="emAct"' + (s.active ? ' checked' : '') + '> Send this email</label><div id="emErr"></div><div style="margin-top:12px"><button class="em-go" id="emSaveS">Save</button></div></div><div><label>What they will see</label><div class="em-card" style="padding:8px 12px;margin:0 0 6px"><b id="emPS">' + esc(fill(s.subject)) + '</b></div><div id="emPB">' + frame(fill(s.body_html)) + '</div></div></div>';
    }
    if (S.edit && S.edit.kind === 'hol') {
      var t = S.edit;
      return '<div class="em-row"><h3 style="margin:0">Holiday email</h3><button class="em-b" id="emBack">Back</button></div><div class="em-two"><div><label for="emSubj">Subject</label><input class="em-in" id="emSubj" value="' + esc(t.subject) + '"><label for="emHead">Heading</label><input class="em-in" id="emHead" value="' + esc(t.heading) + '"><label for="emBody">Message</label><textarea class="em-ta" id="emBody">' + esc(t.body) + '</textarea><label for="emCta">Button words</label><input class="em-in" id="emCta" value="' + esc(t.cta) + '"><div id="emErr"></div><div style="margin-top:12px"><button class="em-go" id="emSaveH">Save</button></div></div><div><label>What they will see</label><div class="em-card" style="padding:8px 12px;margin:0 0 6px"><b id="emPS">' + esc(fill(t.subject)) + '</b></div><div id="emPB">' + frame('<h2>' + esc(t.heading) + '</h2>' + plainHtml(t.body)) + '</div></div></div>';
    }
    h += '<h3>Holiday emails</h3>' + d.holidays.map(function (t) { return '<div class="em-card em-row"><div><b>' + esc(t.heading || t.subject) + '</b><div>' + esc(t.subject) + '</div></div><button class="em-b" data-hol="' + t.week_number + '">Open</button></div>'; }).join('');
    h += '<h3>Follow-up emails by business type</h3>' + d.sequences.map(function (q) { return '<div class="em-card"><b style="text-transform:capitalize">' + esc(q.industry.replace(/_/g, ' ')) + '</b>' + q.steps.map(function (s, i) { return '<div class="em-row" style="margin-top:8px"><div>' + (i + 1) + '. ' + esc(s.subject) + (s.active ? '' : ' (turned off)') + '</div><button class="em-b" data-step="' + esc(s.id) + '">Open</button></div>'; }).join('') + '</div>'; }).join('');
    return h;
  }
  function render() {
    css(); var e = el(); if (!e) return;
    var tabs = [['auto', 'Automatic'], ['group', 'Send to a group'], ['tpl', 'Templates']];
    var body = S.err ? '<div class="em-card">' + esc(S.err) + '. Sign out and back in if this keeps happening. <button class="em-go" id="emRetry">Try again</button></div>' : !S.d ? '<div class="em-card">Loading...</div>' : S.tab === 'auto' && !S.edit ? auto() : S.tab === 'group' ? group() : templates();
    e.innerHTML = '<div class="em"><h2>Email</h2><div class="em-tabs">' + tabs.map(function (t) { return '<button class="em-tab' + (S.tab === t[0] ? ' on' : '') + '" data-tab="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>' + (S.msg ? '<div class="em-done">' + esc(S.msg) + '</div>' : '') + body + '</div>';
    wire(e);
  }
  function val(e, id) { var x = e.querySelector(id); return x ? x.value : ''; }
  function wire(e) {
    function on(sel, fn) { e.querySelectorAll(sel).forEach(function (b) { b.onclick = function () { fn(b); }; }); }
    on('[data-tab]', function (b) { S.tab = b.getAttribute('data-tab'); S.edit = null; render(); });
    on('#emRetry', load);
    on('#emBack', function () { S.edit = null; render(); });
    var sq = e.querySelector('#emSeq'); if (sq) sq.onchange = function () { S.seq = sq.value; render(); };
    on('[data-pause]', function (b) { var p = b.getAttribute('data-to') === '1'; b.disabled = true; call('settings-data', { action: 'set_paused', id: b.getAttribute('data-pause'), paused: p }).then(load).then(function () { note(p ? 'Paused.' : 'Back on.'); }).catch(function (x) { note(x.message); }); });
    on('[data-step]', function (b) { var id = b.getAttribute('data-step'), s = null; S.d.sequences.forEach(function (q) { q.steps.forEach(function (x) { if (x.id === id) s = x; }); }); S.edit = Object.assign({ kind: 'step' }, s); S.tab = 'tpl'; render(); });
    on('[data-hol]', function (b) { var w = Number(b.getAttribute('data-hol')); S.edit = Object.assign({ kind: 'hol' }, S.d.holidays.filter(function (t) { return t.week_number === w; })[0]); render(); });
    on('[data-start]', function (b) { S.edit = Object.assign({ kind: 'camp' }, STARTERS[b.getAttribute('data-start')]); render(); });
    on('[data-ce]', function (b) { S.edit = Object.assign({ kind: 'camp' }, S.d.campaigns.filter(function (c) { return c.id === b.getAttribute('data-ce'); })[0]); render(); });
    on('[data-cq]', function (b) { var n = b.getAttribute('data-n'); if (!confirm('Send this email to ' + n + ' people? It goes out 25 an hour starting at the next hour between 10 AM and 7 PM. You can stop it any time.')) return; b.disabled = true; call('email-data', { action: 'queue_campaign', id: b.getAttribute('data-cq') }).then(function (j) { return load().then(function () { note('Approved. ' + j.queued + ' emails waiting to send.'); }); }).catch(function (x) { b.disabled = false; note(x.message); }); });
    on('[data-cs]', function (b) { if (!confirm('Stop sending this email? People who already got it keep it.')) return; call('email-data', { action: 'cancel_campaign', id: b.getAttribute('data-cs') }).then(load).then(function () { note('Stopped.'); }).catch(function (x) { note(x.message); }); });
    on('[data-cd]', function (b) { if (!confirm('Delete this draft?')) return; call('email-data', { action: 'delete_campaign', id: b.getAttribute('data-cd') }).then(load).then(function () { note('Deleted.'); }).catch(function (x) { note(x.message); }); });
    var subj = e.querySelector('#emSubj'), body = e.querySelector('#emBody'), head = e.querySelector('#emHead');
    function live() {
      var ps = e.querySelector('#emPS'), pb = e.querySelector('#emPB'); if (!ps || !pb) return;
      ps.textContent = fill(subj.value);
      pb.innerHTML = frame(S.edit.kind === 'step' ? fill(body.value) : S.edit.kind === 'hol' ? '<h2>' + esc(head.value) + '</h2>' + plainHtml(body.value) : plainHtml(body.value));
    }
    var tm; [subj, body, head].forEach(function (x) { if (x) x.oninput = function () { clearTimeout(tm); tm = setTimeout(live, 250); }; });
    function save(btn, payload, msg) { btn.disabled = true; call('email-data', payload).then(function () { S.edit = null; return load(); }).then(function () { note(msg); }).catch(function (x) { btn.disabled = false; e.querySelector('#emErr').textContent = x.message; }); }
    on('#emSaveC', function (b) { save(b, { action: 'save_campaign', id: S.edit.id, name: val(e, '#emName'), group_key: val(e, '#emGroup'), subject: val(e, '#emSubj'), body: val(e, '#emBody') }, 'Draft saved. Tap Approve and send when it is ready.'); });
    on('#emSaveS', function (b) { save(b, { action: 'save_step', id: S.edit.id, subject: val(e, '#emSubj'), body_html: val(e, '#emBody'), active: e.querySelector('#emAct').checked }, 'Saved.'); });
    on('#emSaveH', function (b) { save(b, { action: 'save_holiday', week_number: S.edit.week_number, subject: val(e, '#emSubj'), heading: val(e, '#emHead'), body: val(e, '#emBody'), cta: val(e, '#emCta') }, 'Saved.'); });
  }
  window.loadAdminEmailMarketingPanel = function () { S.edit = null; S.msg = ''; return load(); };
  window.NuiEmail = { load: window.loadAdminEmailMarketingPanel };
})();
