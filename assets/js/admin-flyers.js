// Flyers screen: NU Flyers orders and the price list, worked from the NUI back office.
// Customers order on nuiflyers.com; the order lands in flyer_orders and shows up here.
// Data: admin-only flyers-data function. Prices change here and never need a deploy.
window.NuiFlyers = (function () {
  var S = { orders: [], prices: [], tab: 'orders', open: null, q: '', busy: false };
  var ST = [
    ['new', 'New, not started'], ['in_progress', 'Being designed'], ['proof_sent', 'Proof sent'],
    ['revision', 'Changes asked for'], ['delivered', 'Delivered'], ['canceled', 'Canceled']
  ];
  var ST_NAME = {}; ST.forEach(function (s) { ST_NAME[s[0]] = s[1]; });
  var METHODS = ['Zelle', 'Cash App', 'Cash', 'Stripe', 'PayPal', 'Venmo', 'Check', 'Other'];
  var CHECK = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M5 12l5 5L20 7"/></svg>';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function token() { try { return localStorage.getItem('nui_admin_token') || ''; } catch (e) { return ''; } }
  function panel() { return document.getElementById('adminFlyersPanel'); }
  function money(n) { if (n == null || n === '') return ''; var v = Number(n); return '$' + v.toLocaleString('en-US', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 }); }
  function day(s) { return s ? new Date(String(s).slice(0, 10) + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''; }
  function today() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function toast(msg, bad) {
    var t = document.getElementById('nuiFlyToast');
    if (!t) { t = document.createElement('div'); t.id = 'nuiFlyToast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.className = 'fy-toast' + (bad ? ' bad' : '');
    t.innerHTML = (bad ? '' : CHECK) + '<span></span>';
    t.lastChild.textContent = msg;
    t.style.display = 'flex';
    clearTimeout(t._h); t._h = setTimeout(function () { t.style.display = 'none'; }, 3200);
  }
  function call(method, body) {
    return fetch('/.netlify/functions/flyers-data', {
      method: method, headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token() },
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Not saved'); return j; }); });
  }

  function styles() {
    if (document.getElementById('fyStyles')) return;
    var s = document.createElement('style'); s.id = 'fyStyles';
    s.textContent = [
      '#adminFlyersPanel{--f-bg:#151518;--f-card:#1d1d21;--f-raise:#26262b;--f-line:rgba(255,255,255,.1);--f-ink:#f6f6f8;--f-ink2:#d4d4da;--f-red:#e5242b;--f-green:#2fd27a;--f-amber:#f5b83d;font-family:"Inter Tight",Inter,system-ui,sans-serif;color:var(--f-ink)}',
      '.fy{display:grid;gap:18px;max-width:1100px}',
      '.fy-top{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:14px}',
      '.fy-top h2{font-size:28px;font-weight:700;letter-spacing:-.02em;margin:0}.fy-sub{font-size:14px;color:var(--f-ink2);margin:4px 0 0}',
      '.fy-tabs{display:flex;gap:6px;background:var(--f-card);border:1px solid var(--f-line);border-radius:12px;padding:4px}',
      '.fy-tabs button{border:0;background:none;color:var(--f-ink);font:600 14px/1 inherit;padding:10px 14px;border-radius:9px;cursor:pointer}',
      '.fy-tabs button.on{background:var(--f-raise);box-shadow:inset 0 -2px 0 var(--f-red)}',
      '.fy-card{background:var(--f-card);border:1px solid var(--f-line);border-radius:16px;padding:6px 18px}',
      '.fy-h{font-size:13px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;margin:16px 0 4px;display:flex;gap:8px;align-items:center}',
      '.fy-n{background:var(--f-raise);border-radius:999px;padding:2px 8px;font-size:12px}',
      '.fy-row{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:14px;align-items:center;width:100%;padding:13px 0;border:0;border-bottom:1px solid var(--f-line);background:none;color:inherit;font:inherit;text-align:left;cursor:pointer}',
      '.fy-row:last-child{border-bottom:0}.fy-row:focus-visible{outline:2px solid var(--f-red);outline-offset:2px}',
      '.fy-row b{display:block;font-size:15px;font-weight:600}.fy-row small{display:block;font-size:13px;color:var(--f-ink2);margin-top:2px}',
      '.fy-chip{font-size:12px;font-weight:700;padding:4px 10px;border-radius:999px;background:var(--f-raise);white-space:nowrap}',
      '.fy-chip.new{background:rgba(229,36,43,.18);color:#ff7b7f}.fy-chip.proof_sent{background:rgba(245,184,61,.16);color:var(--f-amber)}.fy-chip.delivered{background:rgba(47,210,122,.14);color:var(--f-green)}.fy-chip.revision{background:rgba(245,184,61,.16);color:var(--f-amber)}',
      '.fy-amt{font-weight:700;font-variant-numeric:tabular-nums;text-align:right;min-width:92px}.fy-amt small{color:var(--f-amber);font-weight:700}.fy-amt small.paid{color:var(--f-green)}',
      '.fy-edit{padding:4px 0 18px;border-bottom:1px solid var(--f-line);display:grid;gap:14px}',
      '.fy-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}',
      '.fy-f label{display:block;font-size:13px;font-weight:600;margin-bottom:6px}',
      '.fy-f input,.fy-f select,.fy-f textarea{width:100%;box-sizing:border-box;background:var(--f-bg);border:1px solid var(--f-line);border-radius:10px;color:var(--f-ink);font:500 15px/1.3 inherit;padding:10px 12px}',
      '.fy-f textarea{min-height:70px;resize:vertical}.fy-f input:focus,.fy-f select:focus,.fy-f textarea:focus{outline:2px solid var(--f-red);outline-offset:0}',
      '.fy-info{font-size:14px;color:var(--f-ink2);line-height:1.5}.fy-info b{color:var(--f-ink)}',
      '.fy-acts{display:flex;flex-wrap:wrap;gap:8px;align-items:center}',
      '.fy-btn{display:inline-flex;align-items:center;gap:8px;padding:11px 16px;border-radius:10px;border:1px solid var(--f-line);background:var(--f-raise);color:var(--f-ink);font:600 14px/1 inherit;cursor:pointer}',
      '.fy-btn:hover{border-color:rgba(255,255,255,.25)}.fy-btn.red{background:var(--f-red);border-color:var(--f-red);color:#fff}.fy-btn.green{background:rgba(47,210,122,.16);border-color:var(--f-green);color:var(--f-green)}',
      '.fy-btn:disabled{opacity:.5;cursor:default}',
      '.fy-search{width:100%;box-sizing:border-box;background:var(--f-card);border:1px solid var(--f-line);border-radius:12px;color:var(--f-ink);font:500 15px inherit;padding:11px 14px}',
      '.fy-empty{padding:22px 0;font-size:14px;color:var(--f-ink2)}',
      '.fy-price{display:grid;grid-template-columns:minmax(0,1.6fr) 110px 110px 130px auto;gap:10px;align-items:end;padding:12px 0;border-bottom:1px solid var(--f-line)}',
      '.fy-price:last-child{border-bottom:0}.fy-price .fy-f label{font-size:12px}',
      '.fy-toast{position:fixed;right:20px;bottom:20px;z-index:3000;display:none;align-items:center;gap:8px;background:#16331f;color:#bff5d4;border:1px solid var(--f-green,#2fd27a);border-radius:12px;padding:12px 16px;font:600 14px/1.3 "Inter Tight",Inter,system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.4)}',
      '.fy-toast.bad{background:#3a1416;color:#ffd0d2;border-color:#e5242b}',
      '.fy-ask{background:rgba(245,184,61,.1);border:1px solid rgba(245,184,61,.45);border-radius:12px;padding:14px;font-size:14px;line-height:1.45}',
      '.fy-files{display:grid;grid-template-columns:1fr 1fr;gap:12px}.fy-files>div{background:var(--f-bg);border:1px solid var(--f-line);border-radius:12px;padding:14px;display:grid;gap:8px;align-content:start}',
      '.fy-files b{font-size:14px}.fy-files span{font-size:13px;color:var(--f-ink2)}.fy-files label.fy-btn{justify-self:start}',
      '.fy-thumb{width:100%;max-height:180px;object-fit:contain;border-radius:8px;background:#000}',
      '@media(max-width:700px){.fy-files{grid-template-columns:1fr}}',
      '@media(max-width:800px){.fy-grid{grid-template-columns:1fr 1fr}.fy-price{grid-template-columns:1fr 1fr}.fy-price .fy-f:first-child{grid-column:1/-1}}',
      '@media(max-width:520px){.fy-grid{grid-template-columns:1fr}.fy-row{grid-template-columns:minmax(0,1fr) auto}.fy-row .fy-chip{grid-column:1;justify-self:start}.fy-top h2{font-size:24px}}'
    ].join('\n');
    document.head.appendChild(s);
  }

  function load() {
    styles();
    var el = panel(); if (!el) return;
    el.innerHTML = '<div class="fy"><div class="fy-card"><p class="fy-empty">Loading flyer orders…</p></div></div>';
    return call('GET').then(function (d) { S.orders = d.orders || []; S.prices = d.prices || []; render(); })
      .catch(function (e) { el.innerHTML = '<div class="fy"><div class="fy-card"><p class="fy-empty">' + esc(e.message) + '. Sign out and back in, then try again.</p></div></div>'; });
  }

  function isOpen(o) { return o.status !== 'canceled' && (o.status !== 'delivered' || o.payment_status !== 'paid'); }

  function render() {
    var el = panel(); if (!el) return;
    var owed = S.orders.filter(function (o) { return o.status !== 'canceled' && o.payment_status !== 'paid'; });
    var owedSum = owed.reduce(function (t, o) { return t + Number(o.total || 0); }, 0);
    var working = S.orders.filter(function (o) { return ['new', 'in_progress', 'revision'].indexOf(o.status) > -1; }).length;
    el.innerHTML = '<div class="fy"><div class="fy-top"><div><h2>Flyers</h2><p class="fy-sub">' + working + ' to design · ' + owed.length + ' not paid (' + money(owedSum) + ') · Orders come from nuiflyers.com</p></div>' +
      '<div class="fy-tabs" role="tablist"><button role="tab" data-tab="orders" aria-selected="' + (S.tab === 'orders') + '" class="' + (S.tab === 'orders' ? 'on' : '') + '">Orders</button>' +
      '<button role="tab" data-tab="prices" aria-selected="' + (S.tab === 'prices') + '" class="' + (S.tab === 'prices' ? 'on' : '') + '">Price list</button></div></div>' +
      '<div id="fyBody"></div></div>';
    el.querySelectorAll('[data-tab]').forEach(function (b) { b.onclick = function () { S.tab = b.dataset.tab; S.open = null; render(); }; });
    if (S.tab === 'prices') renderPrices(); else renderOrders();
  }

  function orderRow(o) {
    var what = (o.package && o.package.name) || o.size || 'Flyer';
    var paid = o.payment_status === 'paid';
    var row = '<button class="fy-row" data-o="' + esc(o.order_number) + '" aria-expanded="' + (S.open === o.order_number) + '"><span><b>' + esc(o.client_name || 'No name') + (o.event_name ? ': ' + esc(o.event_name) : '') + '</b>' +
      '<small>' + esc(what) + ' · ' + esc(o.order_number) + ' · ordered ' + day(o.created_at) + (o.event_date ? ' · party ' + day(o.event_date) : '') + (o.is_rush ? ' · Rush' : '') + '</small></span>' +
      '<span class="fy-chip ' + esc(o.status) + (o.price_status === 'requested' || o.change_pending ? ' new' : '') + '">' + esc(o.price_status === 'requested' ? 'Price request' : o.change_pending ? 'Your call on a change' : (ST_NAME[o.status] || o.status)) + '</span>' +
      '<span class="fy-amt">' + (o.total ? money(o.total) : '—') + '<small class="' + (paid ? 'paid' : '') + '">' + (paid ? 'Paid' + (o.payment_method ? ' · ' + esc(o.payment_method) : '') : (o.total ? 'Owed' : 'No price')) + '</small></span></button>';
    return row + (S.open === o.order_number ? editor(o) : '');
  }

  function editor(o) {
    var paid = o.payment_status === 'paid';
    var extras = (o.add_ons || []).map(function (a) { return a && (a.name || a.id || a); }).filter(Boolean).join(', ');
    return '<div class="fy-edit" data-ed="' + esc(o.order_number) + '">' +
      '<div class="fy-info"><b>' + esc(o.client_name || '') + '</b>' + (o.client_phone ? ' · <a href="tel:' + esc(o.client_phone) + '" style="color:inherit">' + esc(o.client_phone) + '</a>' : '') + (o.client_email ? ' · ' + esc(o.client_email) : '') +
      (extras ? '<br>Extras: ' + esc(extras) : '') + (o.event_venue ? '<br>Venue: ' + esc(o.event_venue) : '') +
      (o.start_time ? '<br>Time: ' + esc(o.start_time) + (o.end_time ? ' to ' + esc(o.end_time) : '') : '') +
      (o.presents ? '<br>Presents: ' + esc(o.presents) : '') + (o.djs ? '<br>DJs: ' + esc(o.djs) : '') + (o.hosts ? '<br>Hosts: ' + esc(o.hosts) : '') +
      (o.tickets ? '<br>Tickets: ' + esc(o.tickets) : '') + (o.booths ? '<br>Booths: ' + esc(o.booths) : '') +
      (o.event_description ? '<br>Their notes: ' + esc(o.event_description) : '') +
      (o.free_reward ? '<br><b>Free flyer reward used on this order.</b>' : '') + '</div>' +
      decisions(o) + files(o) +
      '<div class="fy-grid"><div class="fy-f"><label for="fyS">Status</label><select id="fyS">' + ST.map(function (s) { return '<option value="' + s[0] + '"' + (s[0] === o.status ? ' selected' : '') + '>' + s[1] + '</option>'; }).join('') + '</select></div>' +
      '<div class="fy-f"><label for="fyT">Price</label><input id="fyT" inputmode="decimal" value="' + esc(o.total == null ? '' : o.total) + '" placeholder="65"' + (paid ? ' disabled' : '') + '></div>' +
      '<div class="fy-f"><label for="fyD">Party date</label><input id="fyD" type="date" value="' + esc(o.event_date || '') + '"></div></div>' +
      '<div class="fy-f"><label for="fyN">Notes and changes asked for</label><textarea id="fyN">' + esc(o.revision_notes || '') + '</textarea></div>' +
      '<div class="fy-acts"><button class="fy-btn red" data-act="save">Save</button><button class="fy-btn" data-act="clink">Copy customer link</button>' +
      (paid ? '<span class="fy-chip delivered">Paid' + (o.payment_method ? ' by ' + esc(o.payment_method) : '') + '</span>' :
        '<button class="fy-btn" data-act="link">Copy pay link</button>' +
        '<span class="fy-f" style="display:inline-flex;gap:8px;align-items:center"><select id="fyM" aria-label="How they paid">' + METHODS.map(function (m) { return '<option>' + m + '</option>'; }).join('') + '</select></span>' +
        '<button class="fy-btn green" data-act="paid">Mark paid</button>') + '</div></div>';
  }

  function decisions(o) {
    var out = '';
    if (o.price_status === 'requested') {
      var list = Number(o.list_total || o.total || 0), ask = Number(o.requested_price), off = list ? Math.round((list - ask) / list * 100) : 0;
      out += '<div class="fy-ask"><b>They asked for ' + money(ask) + '</b> instead of ' + money(list) + ' (' + off + '% off).' +
        (off >= 20 ? ' If you say yes, this order won\'t count toward their free flyer.' : '') +
        '<div class="fy-acts" style="margin-top:10px"><button class="fy-btn green" data-act="price-yes">Yes, ' + money(ask) + '</button><button class="fy-btn" data-act="price-no">No, keep ' + money(list) + '</button></div></div>';
    }
    if (o.change_pending) {
      out += '<div class="fy-ask"><b>They asked for a change after approving.</b> Small fix stays free; real rework is $20.' +
        '<div class="fy-acts" style="margin-top:10px"><button class="fy-btn green" data-act="change-free">Free fix</button><button class="fy-btn" data-act="change-charge">Charge $20</button></div></div>';
    }
    return out;
  }

  function files(o) {
    var used = (o.free_changes_used || 0) + ' of 2 free changes used' + (o.paid_changes ? ' · ' + o.paid_changes + ' paid change' + (o.paid_changes > 1 ? 's' : '') : '') + (o.approved_at ? ' · They approved it' : '');
    return '<div class="fy-files"><div><b>Proof</b><span>' + (o.proof_image ? 'Sent ' + day(o.proof_sent_at) + ' · ' + used : 'Not sent yet. Upload it and they see it on their link with a watermark.') + '</span>' +
      (o.proof_image ? (o.proof_type === 'video' ? '' : '<img src="' + esc(o.proof_image) + '" alt="Proof" class="fy-thumb">') : '') +
      '<label class="fy-btn">' + (o.proof_image ? 'Send a new proof' : 'Upload proof') + '<input type="file" accept="image/*,video/mp4" data-up="proof" hidden></label></div>' +
      '<div><b>Final file</b><span>' + (o.final_path ? 'Uploaded. ' + (o.payment_status === 'paid' ? 'They can download it now.' : 'It unlocks for them when they pay.') : 'Upload the clean file. It unlocks for them only after they pay.') + '</span>' +
      '<label class="fy-btn">' + (o.final_path ? 'Replace final file' : 'Upload final file') + '<input type="file" accept="image/*,video/*,application/pdf" data-up="final" hidden></label></div></div>';
  }

  // Burns "NU FLYERS PROOF" across the picture and shrinks it, so a screenshot isn't usable.
  function watermark(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var max = 1100, k = Math.min(1, max / Math.max(img.width, img.height));
        var c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        var x = c.getContext('2d'); x.drawImage(img, 0, 0, c.width, c.height);
        var fs = Math.round(c.width / 9); x.font = '900 ' + fs + 'px "Inter Tight",Arial,sans-serif';
        x.fillStyle = 'rgba(255,255,255,.38)'; x.strokeStyle = 'rgba(0,0,0,.25)'; x.lineWidth = Math.max(1, fs / 30);
        x.translate(c.width / 2, c.height / 2); x.rotate(-0.42); x.textAlign = 'center'; x.textBaseline = 'middle';
        for (var row = -3; row <= 3; row++) { var y = row * fs * 2.2; x.strokeText('NU FLYERS PROOF', 0, y); x.fillText('NU FLYERS PROOF', 0, y); }
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { b ? resolve(b) : reject(new Error('Could not prepare the proof')); }, 'image/jpeg', 0.82);
      };
      img.onerror = function () { reject(new Error('That file is not a picture we can read')); };
      img.src = url;
    });
  }

  function upload(num, kind, file) {
    var isVideo = /^video\//.test(file.type);
    var ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
    var prep = kind === 'proof' && !isVideo ? watermark(file) : Promise.resolve(file);
    return prep.then(function (blob) {
      return call('POST', { action: 'upload_url', order_number: num, kind: kind, ext: kind === 'proof' && !isVideo ? 'jpg' : ext }).then(function (u) {
        return fetch(u.upload, { method: 'PUT', headers: { 'Content-Type': blob.type || file.type || 'application/octet-stream' }, body: blob }).then(function (r) {
          if (!r.ok) throw new Error('Upload failed (' + r.status + ')');
          return call('POST', kind === 'proof' ? { action: 'set_proof', order_number: num, path: u.path, type: isVideo ? 'video' : 'image' } : { action: 'set_final', order_number: num, path: u.path });
        });
      });
    });
  }

  function renderOrders() {
    var box = document.getElementById('fyBody');
    var q = S.q.toLowerCase();
    var list = S.orders.filter(function (o) { return !q || [o.client_name, o.event_name, o.order_number, o.client_phone].join(' ').toLowerCase().indexOf(q) > -1; });
    var open = list.filter(isOpen), done = list.filter(function (o) { return !isOpen(o); });
    box.innerHTML = '<input class="fy-search" id="fyQ" placeholder="Find an order by name, party or order number" value="' + esc(S.q) + '" aria-label="Find an order">' +
      '<div style="height:14px"></div><div class="fy-card"><p class="fy-h">Open <span class="fy-n">' + open.length + '</span></p>' +
      (open.map(orderRow).join('') || '<p class="fy-empty">No open flyer orders. New orders from nuiflyers.com show up here.</p>') + '</div>' +
      '<div style="height:14px"></div><div class="fy-card"><p class="fy-h">Done and paid <span class="fy-n">' + done.length + '</span></p>' +
      (done.slice(0, 30).map(orderRow).join('') || '<p class="fy-empty">Nothing finished yet.</p>') + '</div>';
    var qi = document.getElementById('fyQ');
    qi.oninput = function () { S.q = qi.value; var pos = qi.selectionStart; renderOrders(); var n = document.getElementById('fyQ'); n.focus(); n.setSelectionRange(pos, pos); };
    box.querySelectorAll('.fy-row').forEach(function (b) { b.onclick = function () { S.open = S.open === b.dataset.o ? null : b.dataset.o; renderOrders(); }; });
    var ed = box.querySelector('.fy-edit'); if (ed) wireEditor(ed);
  }

  function replace(order) { S.orders = S.orders.map(function (o) { return o.order_number === order.order_number ? order : o; }); }

  function wireEditor(ed) {
    var num = ed.dataset.ed;
    var busy = function (b, on, label) { b.disabled = on; if (label) b.textContent = label; };
    ed.querySelectorAll('[data-up]').forEach(function (inp) {
      inp.onchange = function () {
        var f = inp.files && inp.files[0]; if (!f) return;
        var lab = inp.parentNode, orig = lab.firstChild.textContent; lab.firstChild.textContent = 'Uploading…';
        upload(num, inp.dataset.up, f).then(function (r) {
          replace(r.order); toast(inp.dataset.up === 'proof' ? 'Proof is up. They see it on their link now.' : 'Final file is up. It unlocks for them once paid.'); render();
        }).catch(function (e) { lab.firstChild.textContent = orig; toast(e.message, true); });
      };
    });
    var decide = { 'price-yes': ['decide_price', { approve: true }, 'Price approved'], 'price-no': ['decide_price', { approve: false }, 'Kept the regular price'],
      'change-free': ['decide_change', { charge: false }, 'Marked as a free fix'], 'change-charge': ['decide_change', { charge: true }, '$20 added to their invoice'] };
    ed.querySelectorAll('[data-act]').forEach(function (b) {
      b.onclick = function () {
        var act = b.dataset.act, orig = b.textContent;
        if (act === 'save') {
          var f = { status: ed.querySelector('#fyS').value, event_date: ed.querySelector('#fyD').value, revision_notes: ed.querySelector('#fyN').value };
          var t = ed.querySelector('#fyT'); if (t && !t.disabled) f.total = t.value;
          busy(b, true, 'Saving…');
          call('POST', { action: 'update_order', order_number: num, fields: f }).then(function (r) {
            replace(r.order); toast('Order ' + num + ' saved'); render();
          }).catch(function (e) { busy(b, false, orig); toast(e.message, true); });
        }
        if (decide[act]) {
          var d = decide[act], body = { action: d[0], order_number: num }; Object.keys(d[1]).forEach(function (k) { body[k] = d[1][k]; });
          busy(b, true, 'Saving…');
          call('POST', body).then(function (r) { replace(r.order); toast(d[2]); render(); }).catch(function (e) { busy(b, false, orig); toast(e.message, true); });
          return;
        }
        if (act === 'clink') {
          busy(b, true, 'Getting link…');
          call('POST', { action: 'client_link', order_number: num }).then(function (r) {
            var done = function () { busy(b, false, 'Link copied'); toast('Their order link is copied. Text it to them from the business line.'); };
            if (navigator.clipboard) navigator.clipboard.writeText(r.url).then(done, function () { window.prompt('Copy their order link:', r.url); busy(b, false, orig); });
            else { window.prompt('Copy their order link:', r.url); busy(b, false, orig); }
          }).catch(function (e) { busy(b, false, orig); toast(e.message, true); });
          return;
        }
        if (act === 'link') {
          busy(b, true, 'Making link…');
          call('POST', { action: 'pay_link', order_number: num }).then(function (r) {
            var done = function () { busy(b, false, 'Link copied'); toast('Pay link copied. Paste it in your text to the customer. It works for 24 hours.'); };
            if (navigator.clipboard) navigator.clipboard.writeText(r.url).then(done, function () { window.prompt('Copy this pay link:', r.url); busy(b, false, orig); });
            else { window.prompt('Copy this pay link:', r.url); busy(b, false, orig); }
          }).catch(function (e) { busy(b, false, orig); toast(e.message, true); });
        }
        if (act === 'paid') {
          var m = ed.querySelector('#fyM').value;
          busy(b, true, 'Saving…');
          call('POST', { action: 'mark_paid', order_number: num, method: m, paid_on: today() }).then(function (r) {
            replace(r.order); if (window.NuiMoney) window.NuiMoney._p = null;
            toast(r.addedToMoney ? 'Marked paid and added to Money' : 'Marked paid. Card payments reach Money through the Stripe import'); render();
          }).catch(function (e) { busy(b, false, orig); toast(e.message, true); });
        }
      };
    });
  }

  function renderPrices() {
    var box = document.getElementById('fyBody');
    var groups = { piece: 'Flyers and videos', bundle: 'Bundles', add: 'Add-ons', fast: 'Rush', print: 'Print' };
    var order = ['piece', 'bundle', 'add', 'fast', 'print'];
    box.innerHTML = '<p class="fy-sub" style="margin:0 0 12px">These are the prices on nuiflyers.com. Change one and press Save: the site updates right away, no deploy.</p>' +
      order.map(function (g) {
        var items = S.prices.filter(function (p) { return p.grp === g; }); if (!items.length) return '';
        return '<div class="fy-card" style="margin-bottom:14px"><p class="fy-h">' + groups[g] + '</p>' + items.map(function (p) {
          return '<div class="fy-price" data-p="' + esc(p.id) + '"><div class="fy-f"><label>Name</label><input data-k="name" value="' + esc(p.name) + '"></div>' +
            '<div class="fy-f"><label>Price</label><input data-k="price" inputmode="decimal" value="' + esc(p.price) + '"></div>' +
            '<div class="fy-f"><label>Sale price</label><input data-k="promo_price" inputmode="decimal" value="' + esc(p.promo_price || '') + '" placeholder="None"></div>' +
            '<div class="fy-f"><label>Sale ends</label><input data-k="promo_ends" type="date" value="' + esc(p.promo_ends ? String(p.promo_ends).slice(0, 10) : '') + '"></div>' +
            '<button class="fy-btn" data-save>Save</button></div>';
        }).join('') + '</div>';
      }).join('');
    box.querySelectorAll('[data-save]').forEach(function (b) {
      b.onclick = function () {
        var row = b.closest('[data-p]'), f = {};
        row.querySelectorAll('[data-k]').forEach(function (i) { f[i.dataset.k] = i.value; });
        b.disabled = true; b.textContent = 'Saving…';
        call('POST', { action: 'save_price', id: row.dataset.p, fields: f }).then(function (r) {
          S.prices = S.prices.map(function (p) { return p.id === r.price.id ? r.price : p; });
          b.disabled = false; b.innerHTML = CHECK + 'Saved'; toast(r.price.name + ' saved. The site shows it now.');
          setTimeout(function () { b.textContent = 'Save'; }, 2500);
        }).catch(function (e) { b.disabled = false; b.textContent = 'Save'; toast(e.message, true); });
      };
    });
  }

  return { load: load };
})();
