// Leads: a pipeline board plus the Lead Finder. Replaces the old Leads page.
(function () {
  var COLS = [['found', 'Found'], ['new', 'New'], ['talking', 'Talking'], ['booked', 'Call booked'], ['quote', 'Quote sent'], ['won', 'Won'], ['lost', 'Lost']];
  var TYPES = ['restaurants', 'bars and lounges', 'dispensaries', 'barbershops', 'hair salons', 'gyms', 'boutiques', 'auto shops', 'contractors', 'churches'];
  var S = { tab: 'board', data: null, err: '', searches: [], found: [], busy: '', msg: '', form: { area: 'Detroit, MI', radius: '', types: ['restaurants'], minRating: '', maxRating: '', minReviews: '', maxReviews: '', website: 'any', limit: 40 }, open: null, showFound: 'found' };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"'`]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c]; }); }
  function token() { try { return localStorage.getItem('nui_admin_token') || ''; } catch (e) { return ''; } }
  function call(fn, body, qs) {
    var o = body ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token() }, body: JSON.stringify(body) } : { headers: { 'X-Admin-Token': token() } };
    return fetch('/.netlify/functions/' + fn + (qs || ''), o).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong'); return j; }); });
  }
  function phoneTel(p) { var d = String(p || '').replace(/\D/g, ''); if (d.length === 10) d = '1' + d; return d ? '+' + d : ''; }
  var TZ = 'America/Detroit';
  function when(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: TZ }) + ' at ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: TZ }); }

  function css() {
    if (document.getElementById('lbCss')) return;
    var s = document.createElement('style'); s.id = 'lbCss';
    s.textContent = [
      '.lb{color:#fff}.lb h2{margin:0 0 4px;font-size:26px;font-weight:700;color:#fff}',
      '.lb-sum{font-size:16px;margin:0 0 14px;color:#fff}',
      '.lb-tabs{display:flex;gap:8px;margin:0 0 14px;flex-wrap:wrap}',
      '.lb-tab{background:transparent;border:1px solid rgba(255,255,255,.35);color:#fff;padding:9px 16px;border-radius:8px;cursor:pointer;font:inherit;font-size:15px}.lb-tab.on{background:#fff;color:#111;border-color:#fff}',
      '.lb-board{display:flex;gap:12px;overflow-x:auto;padding-bottom:12px;scroll-snap-type:x proximity;align-items:flex-start}',
      '.lb-col{flex:0 0 270px;background:#141414;border:1px solid rgba(255,255,255,.2);border-radius:10px;padding:10px;scroll-snap-align:start;max-height:74vh;overflow-y:auto}',
      '.lb-col h3{margin:0 0 8px;font-size:16px;color:#fff;display:flex;justify-content:space-between}',
      '.lb-card{background:#1e1e1e;border:1px solid rgba(255,255,255,.2);border-radius:8px;padding:10px;margin:0 0 8px}',
      '.lb-card.stale{border-color:#ff5a5a;box-shadow:inset 3px 0 0 #ff5a5a}',
      '.lb-n{font-weight:600;font-size:15px;color:#fff}.lb-m{font-size:14px;color:#fff;margin-top:2px;word-break:break-word}',
      '.lb-r{display:flex;gap:6px;margin-top:8px;flex-wrap:wrap}',
      '.lb-btn{background:#fff;color:#111;border:0;border-radius:6px;padding:7px 12px;font:inherit;font-size:14px;font-weight:600;cursor:pointer;text-decoration:none;display:inline-block}',
      '.lb-gh{background:transparent;color:#fff;border:1px solid rgba(255,255,255,.45);border-radius:6px;padding:6px 10px;font:inherit;font-size:14px;cursor:pointer;text-decoration:none;display:inline-block}',
      '.lb-sel{background:#000;color:#fff;border:1px solid rgba(255,255,255,.4);border-radius:6px;padding:6px;font:inherit;font-size:14px;max-width:100%}',
      '.lb-f{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin:0 0 12px}',
      '.lb-f label{display:block;font-size:14px;margin-bottom:4px;color:#fff}',
      '.lb-f input,.lb-f select{width:100%;box-sizing:border-box;background:#000;color:#fff;border:1px solid rgba(255,255,255,.4);border-radius:8px;padding:10px;font:inherit;font-size:16px}',
      '.lb-types{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 12px}',
      '.lb-t{border:1px solid rgba(255,255,255,.4);background:transparent;color:#fff;border-radius:99px;padding:7px 12px;cursor:pointer;font:inherit;font-size:14px}.lb-t.on{background:#fff;color:#111;border-color:#fff}',
      '.lb-score{display:inline-block;padding:2px 10px;border-radius:99px;font-weight:700;font-size:13px;background:#fff;color:#111}',
      '.lb-score.hot{background:#ff5a5a;color:#111}.lb-score.warm{background:#ffc247;color:#111}.lb-score.cold{background:#cfd8e3;color:#111}',
      '.lb-why{margin:6px 0 0;padding-left:18px;font-size:14px;color:#fff}',
      '.lb-draft{background:#000;border:1px solid rgba(255,255,255,.3);border-radius:8px;padding:10px;margin-top:8px;font-size:15px;white-space:pre-wrap;color:#fff}',
      '.lb-done{background:#fff;color:#111;border-radius:8px;padding:8px 12px;font-weight:600;display:inline-block;margin:0 0 10px}',
      '.lb-empty{padding:30px 10px;text-align:center;color:#fff;font-size:15px}',
      '@media(max-width:700px){.lb-col{flex-basis:84vw}}'
    ].join('');
    document.head.appendChild(s);
  }

  function panel() { return document.getElementById('adminLeadsPanel'); }
  function stageSelect(id, cur) {
    return '<select class="lb-sel" data-mv="' + esc(id) + '"><option value="">Move to...</option>' + COLS.filter(function (c) { return c[0] !== 'found'; }).map(function (c) { return '<option value="' + c[0] + '"' + (c[0] === cur ? ' disabled' : '') + '>' + c[1] + '</option>'; }).join('') + '</select>';
  }
  function cardHtml(c) {
    var name = c.name || (c.phone || 'No name yet');
    var last = c.lastAt ? (c.waiting ? 'They wrote ' : 'You reached out ') + (c.days <= 0 ? 'today' : c.days === 1 ? 'yesterday' : c.days + ' days ago') : '';
    return '<div class="lb-card' + (c.stale ? ' stale' : '') + '"><div class="lb-n">' + esc(name) + (c.hot ? ' (hot)' : '') + '</div>' +
      (c.company && c.company !== name ? '<div class="lb-m">' + esc(c.company) + '</div>' : '') +
      (c.lastText ? '<div class="lb-m">' + esc(c.lastText) + '</div>' : '') + '<div class="lb-m">' + esc(last) + (c.stale ? '. Gone quiet.' : '') + '</div>' +
      '<div class="lb-r">' + (c.phone ? '<a class="lb-btn" href="tel:' + esc(phoneTel(c.phone)) + '">Call</a>' : '') + '<button class="lb-gh" data-open="' + esc(c.id) + '">Messages</button>' + stageSelect(c.id, c.stage) + '</div></div>';
  }
  function foundCard(f) {
    return '<div class="lb-card"><div class="lb-n">' + esc(f.name) + '</div><div class="lb-m"><span class="lb-score ' + esc(f.score) + '">' + esc(String(f.score || 'cold').toUpperCase()) + '</span> ' + (f.rating ? esc(f.rating) + ' stars, ' + esc(f.review_count) + ' reviews' : '') + '</div>' +
      '<div class="lb-m">' + esc(f.address || '') + '</div><div class="lb-r"><button class="lb-gh" data-fopen="' + esc(f.id) + '">See why</button></div></div>';
  }

  function board() {
    var d = S.data, h = '';
    if (!d) return '<div class="lb-empty">Loading your leads...</div>';
    var by = {}; COLS.forEach(function (c) { by[c[0]] = []; });
    d.cards.forEach(function (c) { (by[c.stage] || by.new).push(c); });
    by.found = d.found || [];
    h += '<p class="lb-sum">' + d.summary.newCount + ' new, ' + d.summary.waiting + ' waiting on a reply from you, ' + d.summary.quiet + ' gone quiet for over a week.' + (d.hidden ? ' ' + d.hidden + ' cold or unsubscribed contacts are not on the board.' : '') + '</p>';
    h += '<div class="lb-board">' + COLS.map(function (c) {
      var list = by[c[0]].slice(0, 60);
      return '<div class="lb-col"><h3><span>' + c[1] + '</span><span>' + by[c[0]].length + '</span></h3>' + (list.length ? list.map(function (x) { return c[0] === 'found' ? foundCard(x) : cardHtml(x); }).join('') : '<div class="lb-m">Nothing here.</div>') +
        (by[c[0]].length > 60 ? '<div class="lb-m">Showing 60 of ' + by[c[0]].length + '.</div>' : '') + '</div>';
    }).join('') + '</div>';
    return h;
  }

  function finder() {
    var f = S.form;
    var h = '<div class="lb-f"><div><label for="lfArea">City, state or ZIP</label><input id="lfArea" value="' + esc(f.area) + '"></div>' +
      '<div><label for="lfRad">Miles around ZIP (optional)</label><input id="lfRad" type="number" min="1" max="30" value="' + esc(f.radius) + '"></div>' +
      '<div><label for="lfMinR">Lowest rating</label><input id="lfMinR" type="number" step="0.1" min="1" max="5" value="' + esc(f.minRating) + '"></div>' +
      '<div><label for="lfMaxR">Highest rating</label><input id="lfMaxR" type="number" step="0.1" min="1" max="5" value="' + esc(f.maxRating) + '"></div>' +
      '<div><label for="lfMinV">Fewest reviews</label><input id="lfMinV" type="number" min="0" value="' + esc(f.minReviews) + '"></div>' +
      '<div><label for="lfMaxV">Most reviews</label><input id="lfMaxV" type="number" min="0" value="' + esc(f.maxReviews) + '"></div>' +
      '<div><label for="lfWeb">Website</label><select id="lfWeb"><option value="any"' + (f.website === 'any' ? ' selected' : '') + '>Any</option><option value="none"' + (f.website === 'none' ? ' selected' : '') + '>No website</option><option value="has"' + (f.website === 'has' ? ' selected' : '') + '>Has a website</option></select></div></div>';
    h += '<div class="lb-types">' + TYPES.map(function (t) { return '<button class="lb-t' + (f.types.indexOf(t) !== -1 ? ' on' : '') + '" data-type="' + esc(t) + '">' + esc(t) + '</button>'; }).join('') + '</div>';
    h += '<div class="lb-r" style="margin:0 0 14px"><button class="lb-btn" id="lfGo"' + (S.busy ? ' disabled' : '') + '>' + (S.busy || 'Find businesses') + '</button><button class="lb-gh" id="lfSave">Save this search</button></div>';
    if (S.msg) h += '<div class="lb-done">' + esc(S.msg) + '</div>';
    if (S.searches.length) h += '<p class="lb-sum">Saved searches: ' + S.searches.map(function (s) { return '<button class="lb-gh" data-run="' + esc(s.id) + '">' + esc(s.name) + '</button> <button class="lb-gh" data-del="' + esc(s.id) + '" aria-label="Delete ' + esc(s.name) + '">Remove</button>'; }).join(' ') + '</p>';
    h += '<div class="lb-tabs"><button class="lb-tab' + (S.showFound === 'found' ? ' on' : '') + '" data-sf="found">Found</button><button class="lb-tab' + (S.showFound === 'skip' ? ' on' : '') + '" data-sf="skip">Skipped</button></div>';
    h += S.found.length ? S.found.map(function (x) {
      var s = x.site_check || {};
      return '<div class="lb-card"><div class="lb-n">' + esc(x.name) + ' <span class="lb-score ' + esc(x.score) + '">' + esc(String(x.score || 'cold').toUpperCase()) + '</span></div>' +
        '<div class="lb-m">' + esc(x.category || '') + (x.rating ? ' · ' + esc(x.rating) + ' stars, ' + esc(x.review_count) + ' reviews' : '') + '</div><div class="lb-m">' + esc(x.address || '') + (x.phone ? ' · ' + esc(x.phone) : '') + '</div>' +
        (x.website ? '<div class="lb-m"><a href="' + esc(x.website) + '" target="_blank" rel="noopener" style="color:#fff">' + esc(x.website) + '</a></div>' : '<div class="lb-m">No website listed</div>') +
        (x.reasons && x.reasons.length ? '<ul class="lb-why">' + x.reasons.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul>' : '<div class="lb-m">' + (s.error || x.draft ? '' : 'Not checked yet.') + '</div>') +
        (x.draft ? '<div class="lb-draft">' + esc(x.draft) + '</div>' : '') +
        '<div class="lb-r">' + (x.draft ? '<button class="lb-gh" data-copy="' + esc(x.id) + '">Copy message</button>' : '') + (x.phone ? '<a class="lb-btn" href="tel:' + esc(phoneTel(x.phone)) + '">Call</a>' : '') +
        '<button class="lb-gh" data-promote="' + esc(x.id) + '">Add to New</button><button class="lb-gh" data-skip="' + esc(x.id) + '">' + (x.status === 'skip' ? 'Bring back' : 'Skip') + '</button></div></div>';
    }).join('') : '<div class="lb-empty">Nothing here yet. Pick a place and business types, then press Find businesses.</div>';
    return h;
  }

  function drawer() {
    if (!S.open) return '';
    var t = S.open;
    return '<div style="position:fixed;inset:0;background:rgba(0,0,0,.65);z-index:9000" id="lbOver"></div><div style="position:fixed;top:0;right:0;bottom:0;width:520px;max-width:100%;background:#111;border-left:1px solid rgba(255,255,255,.3);z-index:9001;overflow:auto;padding:20px;color:#fff"><button class="lb-gh" id="lbClose">Close</button><h3 style="color:#fff;margin:14px 0 6px">' + esc(t.title) + '</h3>' + t.html + '</div>';
  }

  function render() {
    css();
    var el = panel(); if (!el) return;
    var h = '<div class="lb"><h2>Leads</h2><div class="lb-tabs"><button class="lb-tab' + (S.tab === 'board' ? ' on' : '') + '" data-tab="board">Board</button><button class="lb-tab' + (S.tab === 'find' ? ' on' : '') + '" data-tab="find">Find leads</button></div>';
    if (S.err) h += '<div class="lb-empty">' + esc(S.err) + '<br><br><button class="lb-btn" id="lbRetry">Try again</button></div>';
    else h += S.tab === 'board' ? board() : finder();
    h += '</div>' + drawer();
    var keep = el.querySelector('.lb-board'); var sx = keep ? keep.scrollLeft : 0;
    el.innerHTML = h;
    var nb = el.querySelector('.lb-board'); if (nb) nb.scrollLeft = sx;
    wire(el);
  }

  function readForm() {
    var g = function (id) { var e = document.getElementById(id); return e ? e.value : ''; };
    var f = S.form; f.area = g('lfArea'); f.radius = g('lfRad'); f.minRating = g('lfMinR'); f.maxRating = g('lfMaxR'); f.minReviews = g('lfMinV'); f.maxReviews = g('lfMaxV'); f.website = g('lfWeb') || 'any';
  }

  function analyzeAll(leads) {
    var ids = leads.filter(function (l) { return !l.reasons || !l.reasons.length; }).map(function (l) { return l.id; });
    var done = 0;
    function next() {
      if (!ids.length) { S.busy = ''; S.msg = 'Done. ' + leads.length + ' businesses checked and scored.'; return loadFound().then(render); }
      var batch = ids.splice(0, 4);
      S.busy = 'Checking websites ' + Math.min(done + batch.length, leads.length) + ' of ' + leads.length + '...'; render();
      return call('lead-finder', { action: 'analyze', ids: batch }).then(function () { done += batch.length; return next(); });
    }
    return next().catch(function (e) { S.busy = ''; S.msg = ''; S.err = ''; S.msg = e.message; render(); });
  }
  function loadFound() { return call('lead-finder', null, '?status=' + S.showFound).then(function (j) { S.found = j.leads || []; }); }
  function loadSearches() { return call('lead-finder', null, '?view=searches').then(function (j) { S.searches = j.searches || []; }).catch(function () {}); }
  function loadBoard() { return call('leads-board').then(function (j) { S.data = j; S.err = ''; }).catch(function (e) { S.err = e.message + '. Sign out and sign back in if this keeps happening.'; }); }

  function wire(el) {
    el.querySelectorAll('[data-tab]').forEach(function (b) { b.onclick = function () { S.tab = b.getAttribute('data-tab'); S.msg = ''; if (S.tab === 'find') { Promise.all([loadFound(), loadSearches()]).then(render); } else { loadBoard().then(render); } render(); }; });
    var rt = el.querySelector('#lbRetry'); if (rt) rt.onclick = function () { S.err = ''; S.data = null; render(); loadBoard().then(render); };
    el.querySelectorAll('[data-mv]').forEach(function (s) { s.onchange = function () {
      if (!s.value) return; call('leads-board', { action: 'set_stage', id: s.getAttribute('data-mv'), stage: s.value }).then(function () { return loadBoard(); }).then(function () { render(); }).catch(function (e) { S.err = e.message; render(); });
    }; });
    el.querySelectorAll('[data-open]').forEach(function (b) { b.onclick = function () { if (window.NuiPeople) { showAdminPanel('contacthub'); setTimeout(function () { window.NuiPeople.open(b.getAttribute('data-open')); }, 400); } }; });
    el.querySelectorAll('[data-fopen]').forEach(function (b) { b.onclick = function () {
      var f = (S.data.found || []).filter(function (x) { return x.id === b.getAttribute('data-fopen'); })[0]; if (!f) return;
      S.open = { title: f.name, html: '<p>' + esc(f.address || '') + '</p>' + (f.reasons && f.reasons.length ? '<ul class="lb-why">' + f.reasons.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul>' : '<p>Open Find leads to check this one.</p>') + (f.draft ? '<div class="lb-draft">' + esc(f.draft) + '</div>' : '') }; render();
    }; });
    var cl = el.querySelector('#lbClose'), ov = el.querySelector('#lbOver'); if (cl) cl.onclick = function () { S.open = null; render(); }; if (ov) ov.onclick = function () { S.open = null; render(); };
    el.querySelectorAll('[data-type]').forEach(function (b) { b.onclick = function () { readForm(); var t = b.getAttribute('data-type'), i = S.form.types.indexOf(t); if (i === -1) { if (S.form.types.length < 4) S.form.types.push(t); } else S.form.types.splice(i, 1); render(); }; });
    var go = el.querySelector('#lfGo');
    if (go) go.onclick = function () {
      readForm(); S.msg = ''; S.busy = 'Searching Google...'; render();
      call('lead-finder', Object.assign({ action: 'search' }, S.form)).then(function (r) {
        S.msg = r.added + ' new businesses found' + (r.skipped ? ', ' + r.skipped + ' were already in your list' : '') + '.';
        return loadFound().then(function () { return r.leads.length ? analyzeAll(r.leads) : (S.busy = '', render()); });
      }).catch(function (e) { S.busy = ''; S.msg = e.message; render(); });
    };
    var sv = el.querySelector('#lfSave'); if (sv) sv.onclick = function () { readForm(); call('lead-finder', Object.assign({ action: 'save_search' }, S.form)).then(function () { S.msg = 'Search saved.'; return loadSearches(); }).then(render).catch(function (e) { S.msg = e.message; render(); }); };
    el.querySelectorAll('[data-run]').forEach(function (b) { b.onclick = function () { S.busy = 'Searching Google...'; S.msg = ''; render(); call('lead-finder', { action: 'run_saved', id: b.getAttribute('data-run') }).then(function (r) { S.msg = r.added + ' new businesses found.'; return loadFound().then(function () { return r.leads.length ? analyzeAll(r.leads) : (S.busy = '', render()); }); }).catch(function (e) { S.busy = ''; S.msg = e.message; render(); }); }; });
    el.querySelectorAll('[data-del]').forEach(function (b) { b.onclick = function () { call('lead-finder', { action: 'delete_search', id: b.getAttribute('data-del') }).then(loadSearches).then(render); }; });
    el.querySelectorAll('[data-sf]').forEach(function (b) { b.onclick = function () { S.showFound = b.getAttribute('data-sf'); loadFound().then(render); }; });
    el.querySelectorAll('[data-copy]').forEach(function (b) { b.onclick = function () {
      var x = S.found.filter(function (f) { return f.id === b.getAttribute('data-copy'); })[0];
      if (x && navigator.clipboard) navigator.clipboard.writeText(x.draft).then(function () { b.textContent = 'Copied'; }); }; });
    el.querySelectorAll('[data-promote]').forEach(function (b) { b.onclick = function () { call('lead-finder', { action: 'promote', id: b.getAttribute('data-promote') }).then(function () { S.msg = 'Added to New on the board.'; return loadFound(); }).then(render).catch(function (e) { S.msg = e.message; render(); }); }; });
    el.querySelectorAll('[data-skip]').forEach(function (b) { b.onclick = function () { var id = b.getAttribute('data-skip'); call('leads-board', { action: 'found_stage', id: id, stage: S.showFound === 'skip' ? 'found' : 'skip' }).then(loadFound).then(render); }; });
  }

  window.loadAdminLeadsPanel = function () { S.tab = 'board'; S.data = null; S.err = ''; S.open = null; render(); loadBoard().then(render); };
  window.NuiLeads = { reload: window.loadAdminLeadsPanel };
})();
