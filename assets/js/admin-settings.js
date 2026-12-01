// Settings: Who we are, Automations, Alerts to my phone, Users.
(function () {
  var origUsers = window.loadAdminUserManagementPanel;
  var S = { tab: 'who', data: null, err: '', msg: '', busy: false };
  var TABS = [['who', 'Who we are'], ['auto', 'Automations'], ['alerts', 'Alerts to my phone'], ['users', 'Users']];
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"'`]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c]; }); }
  function token() { try { return localStorage.getItem('nui_admin_token') || ''; } catch (e) { return ''; } }
  function call(body) {
    var o = body ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token() }, body: JSON.stringify(body) } : { headers: { 'X-Admin-Token': token() } };
    return fetch('/.netlify/functions/settings-data', o).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong'); return j; }); });
  }
  var TZ = 'America/Detroit';
  function when(iso) { if (!iso) return 'Never'; var d = new Date(iso); return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: TZ }) + ' at ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: TZ }); }
  function css() {
    if (document.getElementById('stCss')) return;
    var s = document.createElement('style'); s.id = 'stCss';
    s.textContent = [
      '.st{color:#fff}.st h2{margin:0 0 12px;font-size:26px;font-weight:700;color:#fff}.st p{color:#fff;font-size:15px;margin:0 0 12px}',
      '.st-tabs{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 16px}',
      '.st-tab{background:transparent;border:1px solid rgba(255,255,255,.35);color:#fff;padding:10px 16px;border-radius:8px;cursor:pointer;font:inherit;font-size:15px}.st-tab.on{background:#fff;color:#111;border-color:#fff}',
      '.st-box{background:#141414;border:1px solid rgba(255,255,255,.2);border-radius:10px;padding:16px;margin:0 0 12px;max-width:760px}',
      '.st-box label{display:block;font-size:15px;margin:10px 0 4px;color:#fff}',
      '.st-box textarea,.st-box input[type=tel],.st-box input[type=text]{width:100%;box-sizing:border-box;background:#000;color:#fff;border:1px solid rgba(255,255,255,.4);border-radius:8px;padding:10px;font:inherit;font-size:16px}',
      '.st-box textarea{min-height:90px}',
      '.st-btn{background:#fff;color:#111;border:0;border-radius:8px;padding:11px 18px;font:inherit;font-size:15px;font-weight:600;cursor:pointer}',
      '.st-gh{background:transparent;color:#fff;border:1px solid rgba(255,255,255,.45);border-radius:8px;padding:10px 16px;font:inherit;font-size:15px;cursor:pointer}',
      '.st-row{display:flex;gap:10px;flex-wrap:wrap;margin-top:14px;align-items:center}',
      '.st-done{background:#fff;color:#111;border-radius:8px;padding:8px 12px;font-weight:600;display:inline-block}',
      '.st-a{display:flex;gap:14px;align-items:flex-start;justify-content:space-between;padding:14px 0;border-bottom:1px solid rgba(255,255,255,.15)}',
      '.st-a:last-child{border-bottom:0}.st-a b{font-size:16px;color:#fff}.st-a div{font-size:15px;color:#fff;margin-top:3px}',
      '.st-s{display:inline-block;padding:2px 10px;border-radius:99px;font-size:13px;font-weight:700;margin-top:6px;background:#fff;color:#111}',
      '.st-s.bad{background:#ff5a5a}.st-s.good{background:#7ee0a0}.st-s.idle{background:#cfd8e3}',
      '.st-ck{display:flex;gap:10px;align-items:center;padding:8px 0;font-size:16px;color:#fff}.st-ck input{width:22px;height:22px}',
      '@media(max-width:700px){.st-a{flex-direction:column}}'
    ].join('');
    document.head.appendChild(s);
  }
  function el() { return document.getElementById('adminUsermanagementPanel'); }
  function tabs() { return '<div class="st-tabs">' + TABS.map(function (t) { return '<button class="st-tab' + (S.tab === t[0] ? ' on' : '') + '" data-t="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>'; }
  function done() { return S.msg ? '<span class="st-done">' + esc(S.msg) + '</span>' : ''; }

  function who() {
    var p = S.data.profile || {};
    return '<div class="st-box"><p>Monty, Sona and the Lead Finder all read this page. Fill it in once and they all talk about NUI the same way.</p>' +
      '<label for="stSum">What we do, in plain words</label><textarea id="stSum">' + esc(p.summary) + '</textarea>' +
      '<label for="stSvc">Services we sell</label><textarea id="stSvc">' + esc(p.services) + '</textarea>' +
      '<label for="stArea">Where we work</label><input type="text" id="stArea" value="' + esc(p.area) + '">' +
      '<label for="stVoice">How Faren talks (one or two sentences)</label><textarea id="stVoice">' + esc(p.voice) + '</textarea>' +
      '<div class="st-row"><button class="st-btn" id="stSave">Save</button><button class="st-gh" id="stFill">Fill from my website</button>' + done() + '</div></div>';
  }
  function auto() {
    return '<div class="st-box"><p>Everything that runs on its own. Turn one off and it stops at its next scheduled time. Turn it back on any time.</p>' + S.data.automations.map(function (a) {
      return '<div class="st-a"><div style="flex:1"><b>' + esc(a.name) + '</b><div>' + esc(a.what) + '</div><div>Runs: ' + esc(a.when) + '. Last run: ' + esc(when(a.last)) + '</div><span class="st-s ' + esc(a.tone) + '">' + esc(a.paused ? 'Paused' : a.state) + '</span></div>' +
        (a.locked ? '<div>Always on</div>' : '<button class="' + (a.paused ? 'st-btn' : 'st-gh') + '" data-pause="' + esc(a.id) + '" data-to="' + (a.paused ? '0' : '1') + '">' + (a.paused ? 'Turn on' : 'Turn off') + '</button>') + '</div>';
    }).join('') + (S.msg ? '<div style="margin-top:10px">' + done() + '</div>' : '') + '</div>';
  }
  function alerts() {
    var a = S.data.alerts, k = a.kinds || {};
    return '<div class="st-box"><p>Get a text on your own phone from the business line when something happens. It only ever texts the number you save here.</p>' +
      '<label for="stPhone">Your cell number</label><input type="tel" id="stPhone" value="' + esc(a.phone) + '" placeholder="313 555 0100">' +
      '<div class="st-ck"><input type="checkbox" id="stK1"' + (k.new_text ? ' checked' : '') + '><label for="stK1" style="margin:0">A customer or lead texts you</label></div>' +
      '<div class="st-ck"><input type="checkbox" id="stK2"' + (k.missed_call ? ' checked' : '') + '><label for="stK2" style="margin:0">You miss a call</label></div>' +
      '<div class="st-row"><button class="st-btn" id="stSaveA">Save</button><button class="st-gh" id="stTest">Send me a test text</button>' + done() + '</div></div>';
  }
  function render() {
    css(); var e = el(); if (!e) return;
    if (S.tab === 'users') {
      if (typeof origUsers === 'function') origUsers();
      var bar = document.createElement('div'); bar.innerHTML = '<div class="st">' + tabs() + '</div>'; e.insertBefore(bar.firstChild, e.firstChild); wire(e); return;
    }
    var body = S.err ? '<div class="st-box">' + esc(S.err) + '<div class="st-row"><button class="st-btn" id="stRetry">Try again</button></div></div>' : !S.data ? '<div class="st-box">Loading...</div>' : S.tab === 'who' ? who() : S.tab === 'auto' ? auto() : alerts();
    e.innerHTML = '<div class="st"><h2>Settings</h2>' + tabs() + body + '</div>'; wire(e);
  }
  function note(m) { S.msg = m; render(); setTimeout(function () { if (S.msg === m) { S.msg = ''; render(); } }, 4000); }
  function load() { S.err = ''; return call().then(function (j) { S.data = j; }).catch(function (e) { S.err = e.message + '. Sign out and sign back in if this keeps happening.'; }).then(render); }
  function wire(e) {
    e.querySelectorAll('[data-t]').forEach(function (b) { b.onclick = function () { S.tab = b.getAttribute('data-t'); S.msg = ''; render(); if (S.tab !== 'users') load(); }; });
    var rt = e.querySelector('#stRetry'); if (rt) rt.onclick = load;
    var sv = e.querySelector('#stSave'); if (sv) sv.onclick = function () { var v = function (i) { return e.querySelector(i).value; }; call({ action: 'save_profile', summary: v('#stSum'), services: v('#stSvc'), area: v('#stArea'), voice: v('#stVoice') }).then(function () { S.data.profile = { summary: v('#stSum'), services: v('#stSvc'), area: v('#stArea'), voice: v('#stVoice') }; note('Saved'); }).catch(function (x) { note(x.message); }); };
    var fl = e.querySelector('#stFill'); if (fl) fl.onclick = function () { fl.textContent = 'Reading your site...'; call({ action: 'prefill_profile' }).then(function (j) { S.data.profile = Object.assign({}, S.data.profile, { summary: j.profile.summary || S.data.profile.summary, services: j.profile.services || S.data.profile.services, area: j.profile.area || S.data.profile.area }); note('Filled in. Edit it, then press Save.'); }).catch(function (x) { note(x.message); }); };
    e.querySelectorAll('[data-pause]').forEach(function (b) { b.onclick = function () { var id = b.getAttribute('data-pause'), pause = b.getAttribute('data-to') === '1'; call({ action: 'set_paused', id: id, paused: pause }).then(function () { var a = S.data.automations.filter(function (x) { return x.id === id; })[0]; a.paused = pause; note(pause ? 'Turned off' : 'Turned on'); }).catch(function (x) { note(x.message); }); }; });
    var sa = e.querySelector('#stSaveA'); if (sa) sa.onclick = function () { var k = { new_text: e.querySelector('#stK1').checked, missed_call: e.querySelector('#stK2').checked }, ph = e.querySelector('#stPhone').value; call({ action: 'save_alerts', phone: ph, kinds: k }).then(function () { S.data.alerts = { phone: ph.replace(/[^\d+]/g, ''), kinds: k }; note('Saved'); }).catch(function (x) { note(x.message); }); };
    var ts = e.querySelector('#stTest'); if (ts) ts.onclick = function () { ts.textContent = 'Sending...'; call({ action: 'test_alert' }).then(function () { note('Sent. Check your phone.'); }).catch(function (x) { note(x.message); }); };
  }
  window.loadAdminUserManagementPanel = function () { S.tab = 'who'; S.msg = ''; render(); load(); };
  window.NuiSettings = { load: window.loadAdminUserManagementPanel };
})();
