// Money = Overview (the dashboard) + Every month + Invoices + a real "Record payment" button (writes to finance_payments).
(function () {
  var SOURCES = ['Cash App', 'Zelle', 'Stripe', 'Cash', 'Check', 'Venmo', 'PayPal', 'GCash', 'Bank', 'Other'];
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function token() { try { return localStorage.getItem('nui_admin_token') || ''; } catch (e) { return ''; } }

  function css() {
    if (document.getElementById('mtabCss')) return;
    var s = document.createElement('style'); s.id = 'mtabCss';
    s.textContent = [
      '.mtab-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 16px}',
      '.mtab{background:transparent;border:1px solid rgba(255,255,255,.35);color:#fff;padding:10px 18px;border-radius:8px;font-size:15px;cursor:pointer}',
      '.mtab.on{background:#fff;color:#111;border-color:#fff}',
      '.mtab-go{margin-left:auto;background:#fff;color:#111;border:0;padding:10px 18px;border-radius:8px;font-size:15px;font-weight:600;cursor:pointer}',
      '.mtab-modal{position:fixed;inset:0;background:rgba(0,0,0,.7);z-index:10000;display:flex;align-items:center;justify-content:center;padding:16px}',
      '.mtab-card{background:#111;color:#fff;border:1px solid rgba(255,255,255,.3);border-radius:12px;padding:22px;width:100%;max-width:420px;max-height:92vh;overflow:auto}',
      '.mtab-card h3{margin:0 0 14px;font-size:20px;color:#fff}',
      '.mtab-card label{display:block;margin:10px 0 4px;font-size:14px;color:#fff}',
      '.mtab-card input,.mtab-card select{width:100%;box-sizing:border-box;padding:10px;border-radius:8px;border:1px solid rgba(255,255,255,.4);background:#000;color:#fff;font-size:16px}',
      '.mtab-row{display:flex;gap:10px;margin-top:18px}',
      '.mtab-row button{flex:1;padding:12px;border-radius:8px;font-size:16px;cursor:pointer;border:1px solid rgba(255,255,255,.4);background:transparent;color:#fff}',
      '.mtab-row .save{background:#fff;color:#111;font-weight:600;border-color:#fff}',
      '.mtab-msg{margin-top:12px;font-size:15px;color:#fff}',
      '.mtab-done{background:#fff;color:#111;border-radius:8px;padding:10px 14px;margin:0 0 14px;font-weight:600}'
    ].join('');
    document.head.appendChild(s);
  }

  function decorate(panelId, active) {
    css();
    var el = document.getElementById(panelId);
    if (!el || el.querySelector('.mtab-bar')) return;
    var bar = document.createElement('div');
    bar.className = 'mtab-bar';
    bar.innerHTML = '<button class="mtab" data-t="dashboard">Overview</button>' +
      '<button class="mtab' + (active === 'money' ? ' on' : '') + '" data-t="money">Every month</button>' +
      '<button class="mtab' + (active === 'invoices' ? ' on' : '') + '" data-t="invoices">Invoices</button>' +
      '<button class="mtab-go" data-t="rec">Record payment</button>';
    el.insertBefore(bar, el.firstChild);
    if (window.NuiMoneyTabs && window.NuiMoneyTabs.noteUntil > Date.now()) {
      var n = document.createElement('div'); n.className = 'mtab-done'; n.textContent = window.NuiMoneyTabs.note;
      el.insertBefore(n, bar.nextSibling);
    }
    bar.onclick = function (e) {
      var t = e.target.getAttribute('data-t');
      if (t === 'rec') openRecord();
      else if (t && t !== active) showAdminPanel(t);
    };
  }

  function openRecord() {
    css();
    var d = (window.NuiMoney && window.NuiMoney.load) ? window.NuiMoney.load() : Promise.resolve({ customers: [] });
    d.then(function (data) {
      var names = (data.customers || []).map(function (c) { return c.name; });
      var today = new Date().toISOString().slice(0, 10);
      var m = document.createElement('div');
      m.className = 'mtab-modal';
      m.innerHTML = '<div class="mtab-card"><h3>Record a payment</h3>' +
        '<label for="mtCust">Who paid</label><input id="mtCust" list="mtList" autocomplete="off" placeholder="Start typing a name">' +
        '<datalist id="mtList">' + names.map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>' +
        '<label for="mtAmt">Amount in dollars</label><input id="mtAmt" type="number" inputmode="decimal" min="0" step="0.01">' +
        '<label for="mtDate">Date paid</label><input id="mtDate" type="date" value="' + today + '">' +
        '<label for="mtSrc">How they paid</label><select id="mtSrc">' + SOURCES.map(function (s) { return '<option>' + s + '</option>'; }).join('') + '</select>' +
        '<label for="mtMemo">Note (optional)</label><input id="mtMemo" maxlength="500">' +
        '<div class="mtab-msg" id="mtMsg"></div>' +
        '<div class="mtab-row"><button type="button" id="mtCancel">Cancel</button><button type="button" class="save" id="mtSave">Save payment</button></div></div>';
      document.body.appendChild(m);
      var msg = m.querySelector('#mtMsg');
      m.querySelector('#mtCancel').onclick = function () { m.remove(); };
      m.querySelector('#mtSave').onclick = function () {
        var btn = this; btn.disabled = true; msg.textContent = 'Saving...';
        fetch('/.netlify/functions/finance-summary', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token() },
          body: JSON.stringify({ action: 'add_payment', customer: m.querySelector('#mtCust').value, amount: m.querySelector('#mtAmt').value,
            paid_on: m.querySelector('#mtDate').value, source: m.querySelector('#mtSrc').value, memo: m.querySelector('#mtMemo').value })
        }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Not saved'); return j; }); })
          .then(function () {
            m.remove();
            return window.NuiMoney.reload();
          }).then(function () {
            window.NuiMoneyTabs.note = 'Saved. The payment is in your numbers.';
            window.NuiMoneyTabs.noteUntil = Date.now() + 8000;
            showAdminPanel('money');
          }).catch(function (e) { btn.disabled = false; msg.textContent = e.message; });
      };
      m.querySelector('#mtCust').focus();
    });
  }

  function wrap(name, panelId, key) {
    var orig = window[name];
    if (typeof orig !== 'function') return;
    window[name] = function () {
      var r = orig.apply(this, arguments);
      decorate(panelId, key);
      return r;
    };
  }
  wrap('loadAdminMoneyPanel', 'adminMoneyPanel', 'money');
  wrap('loadAdminInvoicesPanel', 'adminInvoicesPanel', 'invoices');
  if (typeof window._mnyRender === 'function') wrap('_mnyRender', 'adminMoneyPanel', 'money');
  window.NuiMoneyTabs = { decorate: decorate, openRecord: openRecord };
})();
