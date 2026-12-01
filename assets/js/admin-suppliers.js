// Suppliers screen: your printers, how to reach them, and what they charge you (cost).
// Data lives in Supabase (suppliers, supplier_prices) behind the admin-only suppliers-data function,
// so prices change here and never need a deploy.
window.NuiSuppliers = (function () {
  var S = { list: [], q: '', editing: null, editPrice: null, busy: false };
  var I = {
    mail: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
    phone: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/></svg>',
    upload: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>',
    edit: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 20h4L19 9l-4-4L4 16v4z"/></svg>',
    trash: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
    check: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M5 12l5 5L20 7"/></svg>'
  };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function token() { try { return localStorage.getItem('nui_admin_token') || ''; } catch (e) { return ''; } }
  function panel() { return document.getElementById('adminSuppliersPanel'); }
  function money(n) {
    if (n == null || n === '') return '';
    var v = Number(n);
    return '$' + (v < 1 ? v.toFixed(2) : v.toLocaleString('en-US', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 }));
  }
  function toast(msg, bad) {
    var t = document.getElementById('nuiSupToast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'nuiSupToast';
      t.setAttribute('role', 'status');
      t.className = 'ch-toast';
      document.body.appendChild(t);
    }
    t.className = 'ch-toast' + (bad ? ' bad' : '');
    t.innerHTML = (bad ? '' : I.check) + '<span></span>';
    t.lastChild.textContent = msg;
    t.style.display = 'flex';
    clearTimeout(t._h);
    t._h = setTimeout(function () { t.style.display = 'none'; }, 3200);
  }
  function call(method, body) {
    return fetch('/.netlify/functions/suppliers-data', {
      method: method,
      headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token() },
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong'); return j; });
    });
  }
  function firstName(s) { return String(s.contact_name || s.name || '').split(/[\s(]/)[0] || 'there'; }
  function gmailUrl(s) {
    var body = 'Hi ' + firstName(s) + ',\n\nAttached is an order. Please confirm the price and when it will be ready.\n\nThanks,\nFaren\nNew Urban Influence\n248-487-8747';
    return 'https://mail.google.com/mail/?view=cm&fs=1&authuser=newurbaninfluence%40gmail.com&to=' + encodeURIComponent(s.email) +
      '&su=' + encodeURIComponent('Print order from New Urban Influence') + '&body=' + encodeURIComponent(body);
  }
  function matches(p, s) {
    if (!S.q) return true;
    var hay = (p.item + ' ' + (p.qty || '') + ' ' + (p.note || '') + ' ' + s.name).toLowerCase();
    return S.q.toLowerCase().split(/\s+/).filter(Boolean).every(function (w) { return hay.indexOf(w) > -1; });
  }
  function field(id, label, val, wide) {
    return '<label class="ch-f' + (wide ? ' wide' : '') + '"><span>' + label + '</span><input id="sp_' + id + '" value="' + esc(val || '') + '"></label>';
  }

  function contactBlock(s) {
    if (S.editing === s.id) {
      return '<div class="sp-form">' +
        field('name', 'Business name', s.name) + field('contact_name', 'Your contact', s.contact_name) +
        field('email', 'Email', s.email) + field('phone', 'Phone', s.phone) +
        field('address', 'Address', s.address, true) + field('order_url', 'Order or upload page link', s.order_url, true) +
        field('how_to_order', 'How to order', s.how_to_order, true) + field('notes', 'Notes', s.notes, true) +
        '<div class="sp-actions"><button class="ch-btn red" onclick="NuiSuppliers.saveContact(' + s.id + ')">Save</button>' +
        '<button class="ch-btn" onclick="NuiSuppliers.cancel()">Cancel</button></div></div>';
    }
    var rows = [];
    if (s.contact_name) rows.push(['Contact', esc(s.contact_name)]);
    if (s.email) rows.push(['Email', esc(s.email)]);
    if (s.phone) rows.push(['Phone', esc(s.phone)]);
    if (s.address) rows.push(['Address', esc(s.address)]);
    if (s.how_to_order) rows.push(['How to order', esc(s.how_to_order)]);
    if (s.notes) rows.push(['Notes', esc(s.notes)]);
    var btns = '';
    if (s.email) btns += '<a class="ch-btn red" target="_blank" rel="noopener" href="' + gmailUrl(s) + '">' + I.mail + 'Email ' + esc(firstName(s)) + '</a>';
    if (s.order_url) btns += '<a class="ch-btn red" target="_blank" rel="noopener" href="' + esc(s.order_url) + '">' + I.upload + 'Upload an order</a>';
    if (s.phone) {
      var d = s.phone.replace(/\D/g, '');
      var tel = d.length === 10 ? '+1' + d : (d.length === 11 && d[0] === '1' ? '+' + d : d);
      btns += '<a class="ch-btn" href="tel:' + esc(tel) + '" title="' + esc(s.phone) + '">' + I.phone + 'Call ' + esc(s.contact_name ? firstName(s) : s.name) + '</a>';
    }
    btns += '<button class="ch-btn" onclick="NuiSuppliers.editContact(' + s.id + ')">' + I.edit + 'Edit details</button>';
    var missing = [];
    if (!s.email && !s.order_url) missing.push('an email or an upload link');
    return '<dl class="sp-dl">' + rows.map(function (r) { return '<dt>' + r[0] + '</dt><dd>' + r[1] + '</dd>'; }).join('') + '</dl>' +
      (missing.length ? '<p class="ch-empty">Add ' + missing.join(' and ') + ' with Edit details.</p>' : '') +
      '<div class="sp-actions">' + btns + '</div>';
  }

  function priceRow(p) {
    if (S.editPrice === p.id) {
      return '<tr class="sp-edit"><td><input id="pp_item" value="' + esc(p.item) + '"></td><td><input id="pp_qty" value="' + esc(p.qty || '') + '"></td>' +
        '<td><input id="pp_cost" inputmode="decimal" value="' + esc(p.cost == null ? '' : p.cost) + '"></td><td><input id="pp_note" value="' + esc(p.note || '') + '"></td>' +
        '<td class="sp-end"><button class="ch-btn red" onclick="NuiSuppliers.savePrice(' + p.id + ',' + p.supplier_id + ')">Save</button> <button class="ch-btn" onclick="NuiSuppliers.cancel()">Cancel</button></td></tr>';
    }
    return '<tr><td>' + esc(p.item) + '</td><td>' + esc(p.qty || '') + '</td><td class="sp-cost">' + money(p.cost) + '</td><td>' + esc(p.note || '') + '</td>' +
      '<td class="sp-end"><button class="ch-icon" aria-label="Edit price" onclick="NuiSuppliers.editPriceRow(' + p.id + ')">' + I.edit + '</button>' +
      '<button class="ch-icon" aria-label="Delete price" onclick="NuiSuppliers.delPrice(' + p.id + ')">' + I.trash + '</button></td></tr>';
  }

  function priceBlock(s) {
    var rows = (s.prices || []).filter(function (p) { return matches(p, s); });
    var adding = S.editPrice === 'new' + s.id;
    var body = rows.map(priceRow).join('');
    if (adding) {
      body += '<tr class="sp-edit"><td><input id="pp_item" placeholder="Item"></td><td><input id="pp_qty" placeholder="How many"></td>' +
        '<td><input id="pp_cost" inputmode="decimal" placeholder="Your cost"></td><td><input id="pp_note" placeholder="Note"></td>' +
        '<td class="sp-end"><button class="ch-btn red" onclick="NuiSuppliers.savePrice(0,' + s.id + ')">Save</button> <button class="ch-btn" onclick="NuiSuppliers.cancel()">Cancel</button></td></tr>';
    }
    if (!body) body = '<tr><td colspan="5" class="ch-empty">' + (S.q ? 'No prices match "' + esc(S.q) + '" here.' : 'No prices yet. Add the first one below.') + '</td></tr>';
    return '<h4 class="sp-h">What ' + esc(s.name.split(' (')[0]) + ' charges you</h4>' +
      '<div class="sp-scroll"><table class="sp-table"><thead><tr><th>Item</th><th>How many</th><th>Your cost</th><th>Note</th><th></th></tr></thead><tbody>' + body + '</tbody></table></div>' +
      '<button class="ch-btn" onclick="NuiSuppliers.addPrice(' + s.id + ')">Add a price</button>';
  }

  function render() {
    var el = panel(); if (!el) return;
    var cards = S.list.map(function (s) {
      return '<section class="ch-card sp-card"><h3>' + esc(s.name) + '</h3>' + contactBlock(s) + priceBlock(s) + '</section>';
    }).join('');
    el.innerHTML = '<div class="ch"><div class="ch-top"><div><h1 class="ch-h1">Suppliers</h1>' +
      '<p class="ch-sub">Who prints for you, how to reach them, and what they charge you.</p></div></div>' +
      '<div class="ch-card ch-table"><div class="ch-tools"><label class="ch-search"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m21 21-4-4"/></svg>' +
      '<input id="spSearch" placeholder="Search a price, like flyers or banner" value="' + esc(S.q) + '" oninput="NuiSuppliers.search(this.value)"></label></div></div>' +
      '<div class="sp-grid">' + (cards || '<p class="ch-empty">No suppliers yet.</p>') + '</div></div>';
  }

  return {
    load: function () {
      var el = panel(); if (!el) return;
      el.innerHTML = '<div class="ch"><p class="ch-empty">Loading suppliers…</p></div>';
      return call('GET').then(function (j) { S.list = j.suppliers || []; S.editing = null; S.editPrice = null; render(); })
        .catch(function (e) { el.innerHTML = '<div class="ch"><div class="ch-card"><p class="ch-empty">Could not load suppliers: ' + esc(e.message) + '</p><button class="ch-btn" onclick="NuiSuppliers.load()">Try again</button></div></div>'; });
    },
    search: function (v) {
      S.q = v;
      render();
      var el = document.getElementById('spSearch'); if (el) { el.focus(); el.setSelectionRange(v.length, v.length); }
    },
    editContact: function (id) { S.editing = id; S.editPrice = null; render(); },
    cancel: function () { S.editing = null; S.editPrice = null; render(); },
    saveContact: function (id) {
      var f = {};
      ['name', 'contact_name', 'email', 'phone', 'address', 'order_url', 'how_to_order', 'notes'].forEach(function (k) { f[k] = document.getElementById('sp_' + k).value; });
      var u = (f.order_url || '').trim();
      if (u && !/^https?:\/\//i.test(u)) { toast('The upload link must start with https://', true); return; }
      call('POST', { action: 'save_supplier', id: id, fields: f }).then(function () { toast('Saved'); return NuiSuppliers.load(); })
        .catch(function (e) { toast(e.message, true); });
    },
    addPrice: function (sid) { S.editPrice = 'new' + sid; S.editing = null; render(); var i = document.getElementById('pp_item'); if (i) i.focus(); },
    editPriceRow: function (id) { S.editPrice = id; S.editing = null; render(); },
    savePrice: function (id, sid) {
      var f = { item: document.getElementById('pp_item').value, qty: document.getElementById('pp_qty').value, cost: document.getElementById('pp_cost').value, note: document.getElementById('pp_note').value };
      if (!f.item.trim()) { toast('Type what the item is', true); return; }
      call('POST', { action: 'save_price', id: id || undefined, supplier_id: sid, fields: f }).then(function () { toast('Saved'); return NuiSuppliers.load(); })
        .catch(function (e) { toast(e.message, true); });
    },
    delPrice: function (id) {
      if (!window.confirm('Delete this price?')) return;
      call('POST', { action: 'delete_price', id: id }).then(function () { toast('Deleted'); return NuiSuppliers.load(); })
        .catch(function (e) { toast(e.message, true); });
    }
  };
})();
window.loadAdminSuppliersPanel = function () { return window.NuiSuppliers.load(); };
