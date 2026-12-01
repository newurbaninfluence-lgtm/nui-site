// Leads: a pipeline board plus the Lead Finder. Replaces the old Leads page.
(function () {
  var COLS = [['found', 'Found'], ['new', 'New'], ['talking', 'Talking'], ['booked', 'Call booked'], ['quote', 'Quote sent'], ['won', 'Won'], ['lost', 'Lost']];
  var ACTIVE = ['found', 'new', 'talking', 'booked', 'quote'];
  var CLOSED = [['won', 'Won'], ['lost', 'Lost'], ['archived', 'Archived']];
  var TYPES = ['restaurants', 'bars and lounges', 'dispensaries', 'barbershops', 'hair salons', 'gyms', 'boutiques', 'auto shops', 'contractors', 'churches'];
  var S = { tab: 'board', data: null, err: '', searches: [], found: [], busy: '', msg: '', form: { area: 'Detroit, MI', radius: '', types: ['restaurants'], minRating: '', maxRating: '', minReviews: '', maxReviews: '', website: 'any', limit: 40 }, open: null, showFound: 'found', exp: {} };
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
    // Same quiet palette as the dashboard: soft cards, red for calls, blue for messages, green for won.
    s.textContent = [
      '.lb{--c-card:#1d1d21;--c-raise:#26262b;--c-line:rgba(255,255,255,.09);--c-ink:#f6f6f8;--c-ink2:#cfcfd6;--c-red:#e5242b;--c-blue:#3b82f6;--c-green:#2fd27a;--c-amber:#f5b83d;color:var(--c-ink);font-family:"Inter Tight",Inter,system-ui,sans-serif}',
      '.lb h2{margin:0 0 12px;font-size:28px;font-weight:700;letter-spacing:-.02em;color:var(--c-ink)}',
      '.lb-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:0 0 16px}',
      '.lb-kpi{background:var(--c-card);border:1px solid var(--c-line);border-radius:14px;padding:14px 16px}.lb-kpi .v{font-size:30px;font-weight:700;letter-spacing:-.02em;line-height:1.1;font-variant-numeric:tabular-nums}.lb-kpi .l{font-size:13px;color:var(--c-ink2);margin-top:2px}',
      '.lb-kpi.warn .v{color:var(--c-amber)}.lb-kpi.hot .v{color:#ff5a5f}',
      '.lb-sum{font-size:14px;margin:0 0 14px;color:var(--c-ink2)}',
      '.lb-tabs{display:flex;gap:8px;margin:0 0 14px;flex-wrap:wrap}',
      '.lb-tab{background:var(--c-card);border:1px solid var(--c-line);color:var(--c-ink);padding:9px 16px;border-radius:10px;cursor:pointer;font:inherit;font-size:15px;font-weight:600}.lb-tab:hover{background:var(--c-raise)}.lb-tab.on{background:var(--c-ink);color:#151518;border-color:transparent}',
      '.lb-board{display:grid;grid-template-columns:repeat(auto-fit,minmax(215px,1fr));gap:12px;align-items:start}',
      '.lb-col{background:rgba(255,255,255,.035);border:1px solid var(--c-line);border-radius:16px;padding:12px;min-width:0}',
      '.lb-col h3{margin:0 0 10px;font-size:14px;font-weight:700;color:var(--c-ink2);display:flex;justify-content:space-between;align-items:center;text-transform:uppercase;letter-spacing:.06em}.lb-col h3 b{background:var(--c-raise);color:var(--c-ink);border-radius:99px;padding:2px 10px;font-size:13px;letter-spacing:0}',
      '.lb-card{background:var(--c-card);border:1px solid var(--c-line);border-radius:12px;padding:12px;margin:0 0 8px;min-width:0}',
      '.lb-card.stale{box-shadow:inset 3px 0 0 var(--c-amber)}.lb-card.hotc{box-shadow:inset 3px 0 0 var(--c-red)}',
      '.lb-top{display:flex;gap:10px;align-items:center}.lb-av{flex:0 0 34px;height:34px;border-radius:50%;background:var(--c-raise);display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700}',
      '.lb-n{font-weight:700;font-size:15px;color:var(--c-ink);overflow-wrap:anywhere}.lb-m{font-size:13px;color:var(--c-ink2);margin-top:3px;overflow-wrap:anywhere;line-height:1.35}',
      '.lb-chip{display:inline-block;font-size:12px;font-weight:700;border-radius:99px;padding:2px 9px;margin-top:6px;background:var(--c-raise);color:var(--c-ink)}.lb-chip.hot{background:rgba(229,36,43,.2);color:#ff7a7f}.lb-chip.quiet{background:rgba(245,184,61,.18);color:var(--c-amber)}.lb-chip.wait{background:rgba(59,130,246,.2);color:#8db8ff}',
      '.lb-r{display:flex;gap:6px;margin-top:10px;flex-wrap:wrap}',
      '.lb-btn{background:var(--c-red);color:#fff;border:0;border-radius:8px;padding:7px 12px;font:inherit;font-size:14px;font-weight:700;cursor:pointer;text-decoration:none;display:inline-block}.lb-btn:hover{background:#c81e24}.lb-btn:disabled{opacity:.6;cursor:default}',
      '.lb-msg{background:var(--c-blue);color:#fff;border:0;border-radius:8px;padding:7px 12px;font:inherit;font-size:14px;font-weight:700;cursor:pointer;text-decoration:none;display:inline-block}.lb-msg:hover{background:#2f6fd6}',
      '.lb-gh{background:transparent;color:var(--c-ink);border:1px solid var(--c-line);border-radius:8px;padding:6px 10px;font:inherit;font-size:14px;font-weight:600;cursor:pointer;text-decoration:none;display:inline-block}.lb-gh:hover{background:var(--c-raise)}',
      '.lb-sel{background:var(--c-raise);color:var(--c-ink);border:1px solid var(--c-line);border-radius:8px;padding:6px;font:inherit;font-size:14px;max-width:100%}',
      '.lb-closed{margin:16px 0 0;display:grid;gap:8px}',
      '.lb-fold{background:rgba(255,255,255,.035);border:1px solid var(--c-line);border-radius:14px}.lb-fold>button{width:100%;background:none;border:0;color:var(--c-ink);font:inherit;font-size:15px;font-weight:700;padding:13px 16px;display:flex;justify-content:space-between;align-items:center;cursor:pointer;text-align:left}',
      '.lb-fold>button span{color:var(--c-ink2);font-weight:600;font-size:14px}.lb-fold .lb-in{padding:0 12px 12px;display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:8px}.lb-fold .lb-card{margin:0}',
      '.lb-fold.won .lb-card{box-shadow:inset 3px 0 0 var(--c-green)}',
      '.lb-f{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin:0 0 12px}',
      '.lb-f label{display:block;font-size:14px;font-weight:600;margin-bottom:4px;color:var(--c-ink)}',
      '.lb-f input,.lb-f select{width:100%;box-sizing:border-box;background:var(--c-raise);color:var(--c-ink);border:1px solid var(--c-line);border-radius:10px;padding:10px;font:inherit;font-size:16px}',
      '.lb-types{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 12px}',
      '.lb-t{border:1px solid var(--c-line);background:var(--c-card);color:var(--c-ink);border-radius:99px;padding:7px 12px;cursor:pointer;font:inherit;font-size:14px;font-weight:600}.lb-t.on{background:var(--c-ink);color:#151518;border-color:transparent}',
      '.lb-score{display:inline-block;padding:2px 10px;border-radius:99px;font-weight:700;font-size:12px;background:var(--c-raise);color:var(--c-ink)}',
      '.lb-score.hot{background:rgba(229,36,43,.22);color:#ff7a7f}.lb-score.warm{background:rgba(245,184,61,.2);color:var(--c-amber)}.lb-score.cold{background:rgba(255,255,255,.1);color:var(--c-ink2)}',
      '.lb-why{margin:6px 0 0;padding-left:18px;font-size:14px;color:var(--c-ink)}',
      '.lb-draft{background:var(--c-raise);border:1px solid var(--c-line);border-radius:10px;padding:10px;margin-top:8px;font-size:15px;white-space:pre-wrap;color:var(--c-ink)}',
      '.lb-done{background:var(--c-green);color:#06281c;border-radius:10px;padding:9px 14px;font-weight:700;display:inline-flex;gap:8px;align-items:center;margin:0 0 12px}',
      '.lb-empty{padding:30px 10px;text-align:center;color:var(--c-ink);font-size:15px}',
      '@media(max-width:700px){.lb-board{grid-template-columns:1fr}.lb h2{font-size:24px}}'
    ].join('');
    document.head.appendChild(s);
  }

  function panel() { return document.getElementById('adminLeadsPanel'); }
  function stageSelect(id, cur) {
    return '<select class="lb-sel" data-mv="' + esc(id) + '"><option value="">Move to...</option>' + COLS.filter(function (c) { return c[0] !== 'found'; }).map(function (c) { return '<option value="' + c[0] + '"' + (c[0] === cur ? ' disabled' : '') + '>' + c[1] + '</option>'; }).join('') + '</select>';
  }
  var CHECK = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
  function initials(n) { return String(n || '?').replace(/\(.*?\)/g, ' ').replace(/[^A-Za-z0-9\s]/g, ' ').trim().split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join('') || '?'; }
  function cardHtml(c) {
    var name = c.name || (c.phone || 'No name yet');
    var last = c.lastAt ? (c.waiting ? 'They wrote ' : 'You reached out ') + (c.days <= 0 ? 'today' : c.days === 1 ? 'yesterday' : c.days + ' days ago') : '';
    var arch = c.stage === 'lost' ? '<button class="lb-gh" data-arch="' + esc(c.id) + '">Archive</button>' : c.stage === 'archived' ? '<button class="lb-gh" data-unarch="' + esc(c.id) + '">Bring back</button>' : '';
    return '<div class="lb-card' + (c.hot && !c.stale ? ' hotc' : '') + (c.stale ? ' stale' : '') + '"><div class="lb-top"><span class="lb-av" aria-hidden="true">' + esc(initials(name)) + '</span><div style="min-width:0"><div class="lb-n">' + esc(name) + '</div>' +
      (c.company && c.company !== name ? '<div class="lb-m" style="margin-top:0">' + esc(c.company) + '</div>' : '') + '</div></div>' +
      (c.lastText ? '<div class="lb-m">' + esc(c.lastText) + '</div>' : '') +
      '<div>' + (c.hot ? '<span class="lb-chip hot">Hot</span> ' : '') + (c.stale ? '<span class="lb-chip quiet">Gone quiet</span> ' : c.waiting ? '<span class="lb-chip wait">Waiting on you</span> ' : '') + (last ? '<span class="lb-chip">' + esc(last) + '</span>' : '') + '</div>' +
      '<div class="lb-r">' + (c.phone ? '<a class="lb-btn" href="tel:' + esc(phoneTel(c.phone)) + '">Call</a>' : '') + '<button class="lb-msg" data-open="' + esc(c.id) + '">Message</button>' + arch + stageSelect(c.id, c.stage) + '</div></div>';
  }
  function foundCard(f) {
    return '<div class="lb-card"><div class="lb-n">' + esc(f.name) + '</div><div class="lb-m"><span class="lb-score ' + esc(f.score) + '">' + esc(String(f.score || 'cold').toUpperCase()) + '</span> ' + (f.rating ? esc(f.rating) + ' stars, ' + esc(f.review_count) + ' reviews' : '') + '</div>' +
      '<div class="lb-m">' + esc(f.address || '') + '</div><div class="lb-r"><button class="lb-gh" data-fopen="' + esc(f.id) + '">See why</button></div></div>';
  }

  function board() {
    var d = S.data, h = '';
    if (!d) return '<div class="lb-empty">Loading your leads...</div>';
    var by = { archived: [] }; COLS.forEach(function (c) { by[c[0]] = []; });
    d.cards.forEach(function (c) { (by[c.stage] || by.new).push(c); });
    by.found = d.found || [];
    h += '<div class="lb-kpis"><div class="lb-kpi"><div class="v">' + d.summary.newCount + '</div><div class="l">New leads</div></div>' +
      '<div class="lb-kpi' + (d.summary.waiting ? ' hot' : '') + '"><div class="v">' + d.summary.waiting + '</div><div class="l">Waiting on a reply from you</div></div>' +
      '<div class="lb-kpi' + (d.summary.quiet ? ' warn' : '') + '"><div class="v">' + d.summary.quiet + '</div><div class="l">Gone quiet over a week</div></div>' +
      '<div class="lb-kpi"><div class="v">' + by.booked.length + '</div><div class="l">Calls booked</div></div></div>';
    if (d.hidden) h += '<p class="lb-sum">' + d.hidden + ' cold or unsubscribed contacts are not on the board.</p>';
    h += '<div class="lb-board">' + ACTIVE.map(function (k) {
      var label = COLS.filter(function (c) { return c[0] === k; })[0][1], all = by[k], list = all.slice(0, 40);
      return '<div class="lb-col"><h3><span>' + label + '</span><b>' + all.length + '</b></h3>' + (list.length ? list.map(function (x) { return k === 'found' ? foundCard(x) : cardHtml(x); }).join('') : '<div class="lb-m">Nothing here.</div>') +
        (all.length > 40 ? '<div class="lb-m">Showing 40 of ' + all.length + '.</div>' : '') + '</div>';
    }).join('') + '</div>';
    h += '<div class="lb-closed">' + CLOSED.map(function (c) {
      var k = c[0], all = by[k], open = !!S.exp[k], list = all.slice(0, 60);
      if (k === 'archived' && !all.length) return '';
      return '<div class="lb-fold ' + k + '"><button data-exp="' + k + '" aria-expanded="' + open + '">' + c[1] + '<span>' + all.length + (open ? ' · Hide' : ' · Show') + '</span></button>' +
        (open ? '<div class="lb-in">' + (k === 'lost' && all.length ? '<div style="grid-column:1/-1"><button class="lb-gh" data-archall="1">Archive all ' + all.length + ' lost leads</button> <span class="lb-m">They stay in Archived and you can bring any back.</span></div>' : '') +
          (list.length ? list.map(cardHtml).join('') : '<div class="lb-m">Nothing here.</div>') + '</div>' : '') + '</div>';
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
    if (S.msg) h += '<div class="lb-done" role="status">' + CHECK + esc(S.msg) + '</div>';
    if (S.searches.length) h += '<p class="lb-sum">Saved searches: ' + S.searches.map(function (s) { return '<button class="lb-gh" data-run="' + esc(s.id) + '">' + esc(s.name) + '</button> <button class="lb-gh" data-del="' + esc(s.id) + '" aria-label="Delete ' + esc(s.name) + '">Remove</button>'; }).join(' ') + '</p>';
    h += '<div class="lb-tabs"><button class="lb-tab' + (S.showFound === 'found' ? ' on' : '') + '" data-sf="found">Found</button><button class="lb-tab' + (S.showFound === 'skip' ? ' on' : '') + '" data-sf="skip">Skipped</button></div>';
    h += S.found.length ? S.found.map(function (x) {
      var s = x.site_check || {};
      return '<div class="lb-card"><div class="lb-n">' + esc(x.name) + ' <span class="lb-score ' + esc(x.score) + '">' + esc(String(x.score || 'cold').toUpperCase()) + '</span></div>' +
        '<div class="lb-m">' + esc(x.category || '') + (x.rating ? ' · ' + esc(x.rating) + ' stars, ' + esc(x.review_count) + ' reviews' : '') + '</div><div class="lb-m">' + esc(x.address || '') + (x.phone ? ' · ' + esc(x.phone) : '') + '</div>' +
        (x.website ? '<div class="lb-m"><a href="' + esc(x.website) + '" target="_blank" rel="noopener" style="color:#8db8ff">' + esc(x.website) + '</a></div>' : '<div class="lb-m">No website listed</div>') +
        (x.reasons && x.reasons.length ? '<ul class="lb-why">' + x.reasons.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul>' : '<div class="lb-m">' + (s.error || x.draft ? '' : 'Not checked yet.') + '</div>') +
        (x.draft ? '<div class="lb-draft">' + esc(x.draft) + '</div>' : '') +
        '<div class="lb-r">' + (x.draft ? '<button class="lb-msg" data-copy="' + esc(x.id) + '">Copy message</button>' : '') + (x.phone ? '<a class="lb-btn" href="tel:' + esc(phoneTel(x.phone)) + '">Call</a>' : '') +
        '<button class="lb-gh" data-promote="' + esc(x.id) + '">Add to New</button><button class="lb-gh" data-skip="' + esc(x.id) + '">' + (x.status === 'skip' ? 'Bring back' : 'Skip') + '</button></div></div>';
    }).join('') : '<div class="lb-empty">Nothing here yet. Pick a place and business types, then press Find businesses.</div>';
    return h;
  }

  function drawer() {
    if (!S.open) return '';
    var t = S.open;
    return '<div style="position:fixed;inset:0;background:rgba(0,0,0,.65);z-index:9000" id="lbOver"></div><div style="position:fixed;top:0;right:0;bottom:0;width:520px;max-width:100%;background:#1d1d21;border-left:1px solid rgba(255,255,255,.12);z-index:9001;overflow:auto;padding:20px;color:#f6f6f8"><button class="lb-gh" id="lbClose">Close</button><h3 style="color:#fff;margin:14px 0 6px">' + esc(t.title) + '</h3>' + t.html + '</div>';
  }

  function render() {
    css();
    var el = panel(); if (!el) return;
    var h = '<div class="lb"><h2>Leads</h2><div class="lb-tabs"><button class="lb-tab' + (S.tab === 'board' ? ' on' : '') + '" data-tab="board">Board</button><button class="lb-tab' + (S.tab === 'find' ? ' on' : '') + '" data-tab="find">Find leads</button></div>';
    if (S.err) h += '<div class="lb-empty">' + esc(S.err) + '<br><br><button class="lb-btn" id="lbRetry">Try again</button></div>';
    else { if (S.msg && S.tab === 'board') h += '<div class="lb-done" role="status">' + CHECK + esc(S.msg) + '</div>'; h += S.tab === 'board' ? board() : finder(); }
    h += '</div>' + drawer();
    el.innerHTML = h;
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
    el.querySelectorAll('[data-exp]').forEach(function (b) { b.onclick = function () { var k = b.getAttribute('data-exp'); S.exp[k] = !S.exp[k]; render(); }; });
    var moveCard = function (id, stage, done) { call('leads-board', { action: 'set_stage', id: id, stage: stage }).then(function () { return loadBoard(); }).then(function () { S.msg = done; render(); setTimeout(function () { if (S.msg === done) { S.msg = ''; render(); } }, 3500); }).catch(function (e) { S.err = e.message; render(); }); };
    el.querySelectorAll('[data-arch]').forEach(function (b) { b.onclick = function () { b.disabled = true; moveCard(b.getAttribute('data-arch'), 'archived', 'Archived. It is in the Archived list below.'); }; });
    el.querySelectorAll('[data-unarch]').forEach(function (b) { b.onclick = function () { b.disabled = true; moveCard(b.getAttribute('data-unarch'), 'auto', 'Brought back to the board.'); }; });
    el.querySelectorAll('[data-archall]').forEach(function (b) { b.onclick = function () {
      var lost = (S.data.cards || []).filter(function (c) { return c.stage === 'lost'; }); if (!lost.length) return;
      if (!confirm('Archive all ' + lost.length + ' lost leads? They stay in Archived and you can bring any back.')) return;
      b.disabled = true; b.textContent = 'Archiving...';
      call('leads-board', { action: 'set_stage_many', ids: lost.map(function (c) { return c.id; }), stage: 'archived' }).then(function () { return loadBoard(); }).then(function () { S.msg = lost.length + ' lost leads archived.'; render(); }).catch(function (e) { S.err = e.message; render(); });
    }; });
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
