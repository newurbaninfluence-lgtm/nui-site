// Inbox: new texts and emails in one list, matched to customers, plus follow-ups that are due.
// Also exposes NuiCrm (saved replies + follow-up reminders) which the client profile uses.
window.NuiCrm = (function () {
  var cache = null;
  function token() { try { return localStorage.getItem('nui_admin_token') || ''; } catch (e) { return ''; } }
  function call(method, body, fn) {
    return fetch('/.netlify/functions/' + (fn || 'crm-data'), {
      method: method,
      headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token() },
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong'); return j; });
    });
  }
  return {
    get: function (fresh) {
      if (!cache || fresh) cache = call('GET').catch(function (e) { cache = null; throw e; });
      return cache;
    },
    post: function (body) { cache = null; return call('POST', body); },
    pullEmail: function () { return call('POST', {}, 'email-pull'); }
  };
})();

window.NuiInbox = (function () {
  var S = { items: [], reminders: [], busy: false, note: '', matchCache: {} };
  var CHECK = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M5 12l5 5L20 7"/></svg>';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function panel() { return document.getElementById('adminInboxPanel'); }
  function toast(msg, bad) {
    var t = document.getElementById('nuiInboxToast');
    if (!t) { t = document.createElement('div'); t.id = 'nuiInboxToast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.className = 'ch-toast' + (bad ? ' bad' : '');
    t.innerHTML = (bad ? '' : CHECK) + '<span></span>';
    t.lastChild.textContent = msg;
    t.style.display = 'flex';
    clearTimeout(t._h);
    t._h = setTimeout(function () { t.style.display = 'none'; }, 3200);
  }
  function digits(p) { return String(p || '').replace(/\D/g, '').slice(-10); }
  function ago(iso) {
    var d = new Date(iso), s = (Date.now() - d.getTime()) / 1000;
    if (s < 3600) return Math.max(1, Math.round(s / 60)) + ' min ago';
    if (s < 86400) return Math.round(s / 3600) + ' hr ago';
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  function today() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function sender(m) {
    var md = m.metadata || {};
    return { email: String(md.from || '').toLowerCase(), phone: digits(md.from), name: md.from_name || '' };
  }
  function customerFor(list, m) {
    var s = sender(m);
    return list.find(function (c) {
      return (s.email && c.email && String(c.email).trim().toLowerCase() === s.email) ||
        (s.phone.length === 10 && digits(c.phone) === s.phone);
    }) || null;
  }

  function render() {
    var el = panel(); if (!el) return;
    var due = S.reminders.filter(function (r) { return !r.done && r.due_on <= today(); });
    var unread = S.items.filter(function (m) { return !m.read; });
    var h = '<div class="ch"><div class="ch-card"><div class="ch-bar"><h3>Inbox</h3>' +
      '<span><button class="ch-btn" onclick="NuiInbox.load(true)"' + (S.busy ? ' disabled' : '') + '>' + (S.busy ? 'Checking…' : 'Check for new mail') + '</button>' +
      (unread.length ? ' <button class="ch-btn" onclick="NuiInbox.markAll()">Mark all read</button>' : '') + '</span></div>' +
      (S.note ? '<p class="ch-sub">' + esc(S.note) + '</p>' : '') + '</div>';
    if (due.length) {
      h += '<div class="ch-card"><h3>Follow up today</h3>' + due.map(function (r) {
        return '<div class="ch-svc"><div><b>' + esc(r.customer_name || 'Customer') + '</b><span>' + esc(r.note || 'Follow up') + ' · due ' + esc(r.due_on) + '</span></div>' +
          '<div class="ch-r"><button class="ch-btn" onclick="NuiInbox.openKey(\'' + esc(r.customer_key).replace(/'/g, '&#39;') + '\')">Open</button> ' +
          '<button class="ch-btn" onclick="NuiInbox.finish(' + Number(r.id) + ')">Done</button></div></div>';
      }).join('') + '</div>';
    }
    h += '<div class="ch-card"><h3>New messages</h3>';
    if (!S.items.length) h += '<p class="ch-empty">Nothing here yet. Texts and emails from customers show up in this list.</p>';
    S.items.forEach(function (m, i) {
      var s = sender(m), c = S.matchCache[m.id];
      var who = c ? c.name : (s.name || s.email || m.metadata && m.metadata.from || 'Unknown sender');
      var text = m.channel === 'email' ? (m.subject ? m.subject + ' — ' : '') + (m.message || '') : (m.message || '');
      h += '<div class="ch-svc" style="' + (m.read ? '' : 'font-weight:700') + '"><div><b>' + esc(who) + '</b>' +
        '<span>' + (m.channel === 'email' ? 'Email' : 'Text') + ' · ' + esc(ago(m.created_at)) + (c ? '' : ' · not matched to a customer') + '</span>' +
        '<span style="display:block;color:inherit;white-space:pre-wrap">' + esc(text.slice(0, 280)) + '</span></div>' +
        '<div class="ch-r">' + (c ? '<button class="ch-btn red" onclick="NuiInbox.reply(' + i + ')">Reply</button>' : '') +
        (m.read ? '' : ' <button class="ch-btn" onclick="NuiInbox.read(' + i + ')">Mark read</button>') + '</div></div>';
    });
    h += '</div></div>';
    el.innerHTML = h;
  }

  async function match() {
    var hub = window.NuiClientHub;
    if (!hub || !hub.customersList) return;
    var list = await hub.customersList();
    S.matchCache = {};
    S.items.forEach(function (m) { var c = customerFor(list, m); if (c) S.matchCache[m.id] = c; });
  }

  async function load(pull) {
    if (!panel()) return;
    S.busy = true; S.note = '';
    if (!S.items.length) panel().innerHTML = '<div class="ch"><p class="ch-empty">Loading inbox…</p></div>';
    else render();
    if (pull) {
      try {
        var p = await NuiCrm.pullEmail();
        S.note = p.ok === false ? 'Email check failed: ' + p.error : (p.saved ? p.saved + ' new email' + (p.saved === 1 ? '' : 's') + ' saved.' : 'No new email.') + (p.errors && p.errors.length ? ' ' + p.errors.join(' ') : '');
      } catch (e) { S.note = 'Email check failed: ' + e.message; }
    }
    try {
      var d = await NuiCrm.get(true);
      S.items = d.inbox || []; S.reminders = d.reminders || [];
      await match();
    } catch (e) { S.note = 'Could not load the inbox: ' + e.message; }
    S.busy = false;
    render();
  }

  return {
    load: load,
    read: async function (i) {
      var m = S.items[i]; if (!m) return;
      try { await NuiCrm.post({ action: 'mark_read', ids: [m.id] }); m.read = true; render(); toast('Marked read'); }
      catch (e) { toast('Not saved: ' + e.message, true); }
    },
    markAll: async function () {
      var ids = S.items.filter(function (m) { return !m.read; }).map(function (m) { return m.id; });
      try { await NuiCrm.post({ action: 'mark_read', ids: ids }); S.items.forEach(function (m) { m.read = true; }); render(); toast('All marked read'); }
      catch (e) { toast('Not saved: ' + e.message, true); }
    },
    reply: function (i) {
      var c = S.matchCache[(S.items[i] || {}).id]; if (c) this.openKey(c.key);
    },
    openKey: function (key) {
      showAdminPanel('clients');
      if (window.NuiClientHub) window.NuiClientHub.openByKey(key);
    },
    finish: async function (id) {
      try { await NuiCrm.post({ action: 'finish_reminder', id: id }); S.reminders.forEach(function (r) { if (r.id === id) r.done = true; }); render(); toast('Follow-up done'); }
      catch (e) { toast('Not saved: ' + e.message, true); }
    }
  };
})();

window.loadAdminInboxPanel = function () { return window.NuiInbox.load(true); };
