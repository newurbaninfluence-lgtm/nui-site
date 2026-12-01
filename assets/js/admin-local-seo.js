// Local SEO: per client, one set of business details to copy, and the top 10 directories to be listed on. Saved in the database.
(function () {
  var OWN = 'New Urban Influence';
  var DIRS = [
    { id: 'google', name: 'Google Business Profile', url: 'https://business.google.com/create', why: 'The most important one. Shows on Google Maps.' },
    { id: 'apple', name: 'Apple Business Connect', url: 'https://businessconnect.apple.com', why: 'Shows on Apple Maps and Siri.' },
    { id: 'bing', name: 'Bing Places', url: 'https://www.bingplaces.com', why: 'Can copy your Google listing in one step.' },
    { id: 'yelp', name: 'Yelp', url: 'https://biz.yelp.com', why: 'Reviews. Also feeds Apple Maps.' },
    { id: 'facebook', name: 'Facebook Page', url: 'https://www.facebook.com/pages/create', why: 'Add the address and hours to the page.' },
    { id: 'bbb', name: 'Better Business Bureau', url: 'https://www.bbb.org/get-listed', why: 'Free basic listing. Builds trust.' },
    { id: 'nextdoor', name: 'Nextdoor', url: 'https://business.nextdoor.com', why: 'Neighbors recommend local businesses.' },
    { id: 'yellowpages', name: 'Yellow Pages', url: 'https://www.yellowpages.com/free-listing', why: 'Old but still read by search engines.' },
    { id: 'foursquare', name: 'Foursquare', url: 'https://foursquare.com/add-place', why: 'Feeds many map apps and car screens.' },
    { id: 'chamber', name: 'Detroit Regional Chamber', url: 'https://www.detroitchamber.com', why: 'Local link that helps Detroit searches.' }
  ];
  var LABEL = { not_started: 'Not started', submitted: 'Sent in, waiting', live: 'Live', fix: 'Needs fixing' };
  var S = { client: OWN, d: null, err: '', msg: '' };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"'`]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c]; }); }
  function token() { try { return localStorage.getItem('nui_admin_token') || ''; } catch (e) { return ''; } }
  function call(body, qs) {
    var o = body ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token() }, body: JSON.stringify(body) } : { headers: { 'X-Admin-Token': token() } };
    return fetch('/.netlify/functions/local-seo-data' + (qs || ''), o).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong'); return j; }); });
  }
  function css() {
    if (document.getElementById('lsCss')) return;
    var s = document.createElement('style'); s.id = 'lsCss';
    s.textContent = '.ls{color:#fff}.ls h2{margin:0 0 6px;font-size:26px;font-weight:700;color:#fff}.ls h3{color:#fff;font-size:19px;margin:18px 0 8px}.ls p{color:#fff}' +
      '.ls-card{background:#141414;border:1px solid rgba(255,255,255,.2);border-radius:10px;padding:14px;margin:0 0 10px}' +
      '.ls-row{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap}' +
      '.ls-in,.ls-sel{width:100%;box-sizing:border-box;background:#000;color:#fff;border:1px solid rgba(255,255,255,.4);border-radius:8px;padding:10px;font:inherit;font-size:16px}' +
      '.ls label{display:block;font-size:15px;margin:10px 0 4px;color:#fff}' +
      '.ls-grid{display:grid;grid-template-columns:1fr 1fr;gap:0 16px}' +
      '.ls-b{background:transparent;border:1px solid rgba(255,255,255,.45);color:#fff;border-radius:8px;padding:8px 12px;cursor:pointer;font:inherit;font-size:14px;text-decoration:none;display:inline-block}' +
      '.ls-go{background:#fff;color:#111;border:0;border-radius:8px;padding:9px 16px;cursor:pointer;font:inherit;font-weight:700;font-size:15px}' +
      '.ls-done{background:#fff;color:#111;border-radius:8px;padding:8px 12px;font-weight:600;display:inline-block;margin:0 0 10px}' +
      '.ls-bar{height:10px;background:#2a2a2a;border-radius:99px;overflow:hidden;margin:6px 0 14px}.ls-bar i{display:block;height:100%;background:#7ee0a0}' +
      '.ls-st{display:inline-block;padding:2px 10px;border-radius:99px;font-size:13px;font-weight:700;background:#3a3a3a;color:#fff}.ls-st.live{background:#7ee0a0;color:#111}.ls-st.submitted{background:#ffc247;color:#111}.ls-st.fix{background:#ff5a5a;color:#111}' +
      '@media(max-width:700px){.ls-grid{grid-template-columns:1fr}}';
    document.head.appendChild(s);
  }
  function el() { return document.getElementById('adminCitationsPanel'); }
  function note(m) { S.msg = m; render(); setTimeout(function () { if (S.msg === m) { S.msg = ''; render(); } }, 4000); }
  function load() { S.err = ''; render(); return call(null, '?client=' + encodeURIComponent(S.client)).then(function (d) { S.d = d; }).catch(function (e) { S.err = e.message; }).then(render); }
  function field(id, label, v) { return '<div><label for="ls' + id + '">' + label + '</label><div style="display:flex;gap:6px"><input class="ls-in" id="ls' + id + '" value="' + esc(v) + '"><button class="ls-b" data-copy="ls' + id + '">Copy</button></div></div>'; }
  function render() {
    css(); var e = el(); if (!e) return;
    if (S.err) { e.innerHTML = '<div class="ls"><h2>Local SEO</h2><div class="ls-card">' + esc(S.err) + '. Sign out and back in if this keeps happening. <button class="ls-go" id="lsRetry">Try again</button></div></div>'; wire(e); return; }
    if (!S.d) { e.innerHTML = '<div class="ls"><h2>Local SEO</h2><div class="ls-card">Loading...</div></div>'; return; }
    var d = S.d, n = d.nap, by = {};
    d.listings.forEach(function (l) { by[l.directory] = l; });
    var live = DIRS.filter(function (x) { return by[x.id] && by[x.id].status === 'live'; }).length;
    e.innerHTML = '<div class="ls"><h2>Local SEO</h2><p>Get the business listed the same way everywhere. Copy each detail exactly as written below into every site.</p>' +
      '<select class="ls-sel" id="lsClient" aria-label="Client" style="max-width:360px">' + d.clients.map(function (c) { return '<option' + (c === S.client ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select>' +
      (S.msg ? '<div style="margin-top:10px"><div class="ls-done">' + esc(S.msg) + '</div></div>' : '') +
      '<h3>Business details</h3>' + (n.unsaved ? '<p>Filled in from what we have. Check it, then save.</p>' : '') +
      '<div class="ls-card"><div class="ls-grid">' + field('Name', 'Business name', n.name) + field('Phone', 'Phone', n.phone) + field('Addr', 'Address', n.address) + field('Web', 'Website', n.website) + field('Cat', 'Business type', n.category) + field('Hours', 'Hours', n.hours) + '</div><div id="lsErr" style="margin-top:8px"></div><div style="margin-top:12px"><button class="ls-go" id="lsSave">Save details</button></div></div>' +
      '<h3>Top 10 places to be listed</h3><div>' + live + ' of 10 live</div><div class="ls-bar"><i style="width:' + live * 10 + '%"></i></div>' +
      DIRS.map(function (x) {
        var l = by[x.id] || { status: 'not_started' };
        return '<div class="ls-card"><div class="ls-row"><div><b style="font-size:17px">' + esc(x.name) + '</b> <span class="ls-st ' + l.status + '">' + LABEL[l.status] + '</span><div>' + esc(x.why) + '</div></div><a class="ls-b" href="' + x.url + '" target="_blank" rel="noopener">Open site</a></div>' +
          '<div class="ls-row" style="margin-top:8px;justify-content:flex-start"><select class="ls-sel" style="max-width:200px" data-st="' + x.id + '" aria-label="Status for ' + esc(x.name) + '">' + Object.keys(LABEL).map(function (k) { return '<option value="' + k + '"' + (k === l.status ? ' selected' : '') + '>' + LABEL[k] + '</option>'; }).join('') + '</select>' +
          '<input class="ls-in" style="flex:1;min-width:180px" placeholder="Link to the listing (optional)" data-lu="' + x.id + '" value="' + esc(l.listing_url || '') + '"><button class="ls-b" data-sv="' + x.id + '">Save</button></div></div>';
      }).join('') + '</div>';
    wire(e);
  }
  function wire(e) {
    var r = e.querySelector('#lsRetry'); if (r) r.onclick = load;
    var c = e.querySelector('#lsClient'); if (c) c.onchange = function () { S.client = c.value; S.d = null; load(); };
    e.querySelectorAll('[data-copy]').forEach(function (b) { b.onclick = function () { var v = e.querySelector('#' + b.getAttribute('data-copy')).value; if (navigator.clipboard) navigator.clipboard.writeText(v).then(function () { b.textContent = 'Copied'; setTimeout(function () { b.textContent = 'Copy'; }, 1500); }); }; });
    var sv = e.querySelector('#lsSave'); if (sv) sv.onclick = function () { var v = function (i) { return e.querySelector('#ls' + i).value; }; sv.disabled = true; call({ action: 'save_nap', client: S.client, name: v('Name'), phone: v('Phone'), address: v('Addr'), website: v('Web'), category: v('Cat'), hours: v('Hours') }).then(load).then(function () { note('Details saved.'); }).catch(function (x) { sv.disabled = false; e.querySelector('#lsErr').textContent = x.message; }); };
    e.querySelectorAll('[data-sv]').forEach(function (b) { b.onclick = function () { var id = b.getAttribute('data-sv'); b.disabled = true; call({ action: 'set_listing', client: S.client, directory: id, status: e.querySelector('[data-st="' + id + '"]').value, listing_url: e.querySelector('[data-lu="' + id + '"]').value }).then(load).then(function () { note('Saved.'); }).catch(function (x) { b.disabled = false; note(x.message); }); }; });
  }
  window.loadAdminCitationsPanel = function () { S.msg = ''; S.d = null; return load(); };
})();
