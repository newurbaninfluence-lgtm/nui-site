// ==================== MONEY & PROFIT PANEL ====================
// Reads the locked ledger (finance_payments / finance_expenses) through the
// admin-only finance-summary function. Uses the back office's own panel styles.
var _mny = { P: [], E: [], loaded: false, personal: false, year: String(new Date().getFullYear()), month: null };

function _mnyFmt(n) { return '$' + Math.round(n).toLocaleString('en-US'); }
function _mnyEsc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function _mnySum(a, f) { return a.reduce(function (s, x) { return s + Number(f(x)); }, 0); }
function _mnyInY(d, y) { return d.slice(0, 4) === y; }
function _mnyInM(d, y, m) { return d.slice(0, 7) === y + '-' + String(m + 1).padStart(2, '0'); }
var _MNY_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Shared loader for the ledger — used by Money & Profit, Clients and the dashboard.
// One request per page load; NuiMoney.reload() refetches after an edit.
window.NuiMoney = {
    _p: null,
    load: function () {
        if (!this._p) {
            var token = '';
            try { token = localStorage.getItem('nui_admin_token') || ''; } catch (e) {}
            this._p = fetch('/.netlify/functions/finance-summary', { headers: { 'X-Admin-Token': token } })
                .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Could not load your numbers'); return j; }); })
                .catch(function (e) { window.NuiMoney._p = null; throw e; });
        }
        return this._p;
    },
    reload: function () { this._p = null; _mny.loaded = false; return this.load(); },
    saveCustomer: function (id, fields) {
        var token = '';
        try { token = localStorage.getItem('nui_admin_token') || ''; } catch (e) {}
        return fetch('/.netlify/functions/finance-summary', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token },
            body: JSON.stringify({ action: 'update_customer', id: id, fields: fields })
        }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Not saved'); return j.customer; }); });
    },
    // Start here: mark one work-log item done.
    closeWork: function (id) {
        var token = '';
        try { token = localStorage.getItem('nui_admin_token') || ''; } catch (e) {}
        return fetch('/.netlify/functions/finance-summary', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token },
            body: JSON.stringify({ action: 'close_work', id: id })
        }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Not saved'); return j.item; }); });
    },
    // Business money only (personal and foreign-currency rows left out).
    business: function (d) { return d.payments.filter(function (p) { return !p.is_personal && p.currency === 'USD'; }); },
    // Every finished job on record: old Wave invoices (duplicates left out) plus each
    // named payment that is not itself paying one of those invoices. Bank payouts
    // bundle several jobs, so they are not counted as jobs.
    jobs: function (d) {
        var out = (d.invoices || []).filter(function (i) { return i.status !== 'duplicate'; }).map(function (i) {
            var what = (i.items || []).filter(function (it) { return Number(it.amount) > 0; }).map(function (it) { return it.item; }).join(', ');
            return { date: i.invoiced_on, customer: i.customer, what: what || 'Invoice ' + i.invoice_no, amount: Number(i.total), how: i.source + ' #' + i.invoice_no,
                     paid: i.status === 'paid' ? 'Paid' : (Number(i.paid) > 0 ? 'Part paid, rest closed out' : 'Closed out') };
        });
        this.business(d).forEach(function (p) {
            if (p.name_pending || /\(bank\)/.test(p.source) || /Wave #\d/.test(p.memo || '')) return;
            out.push({ date: p.paid_on, customer: p.customer, what: p.memo || 'Payment', amount: Number(p.amount), how: p.source, paid: 'Paid' });
        });
        return out.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
    }
};

// ==================== ORDERS: PAST JOBS (DONE) ====================
var _pastJobsShowAll = false;
function renderPastJobs(searchTerm, statusFilter) {
    var box = document.getElementById('pastJobsContainer');
    if (!box) return;
    if (statusFilter && statusFilter !== 'all' && statusFilter !== 'delivered') { box.innerHTML = ''; return; }
    window.NuiMoney.load().then(function (d) {
        var all = window.NuiMoney.jobs(d);
        var q = String(searchTerm || '').toLowerCase();
        var rows = q ? all.filter(function (j) { return (j.customer + ' ' + j.what + ' ' + j.how).toLowerCase().indexOf(q) > -1; }) : all;
        var shown = _pastJobsShowAll ? rows : rows.slice(0, 40);
        var bump = function (id, n) { var el = document.getElementById(id); if (el) el.textContent = Number(el.dataset.base || 0) + n; };
        bump('ordersTotalNum', all.length); bump('ordersDoneNum', all.length);
        box.innerHTML = '<div class="form-section" style="margin-top:28px"><div class="form-section-title">Past jobs, all done (' + rows.length + ')</div>' +
            '<p style="margin:-8px 0 16px;font-size:13px;color:rgba(255,255,255,.8)">Every job from your money records since 2015. Tap a name to open the customer.</p>' +
            '<div class="mny-wrap"><table class="data-table"><thead><tr><th>Date</th><th>Customer</th><th>What</th><th>How</th><th class="mny-n">Amount</th><th>Status</th></tr></thead><tbody>' +
            (shown.map(function (j) {
                return '<tr><td style="white-space:nowrap">' + _mnyEsc(j.date) + '</td><td><a style="cursor:pointer;color:inherit;font-weight:600;text-decoration:underline;text-underline-offset:3px" data-cust="' + _mnyEsc(j.customer) + '">' + _mnyEsc(j.customer) + '</a></td><td>' + _mnyEsc(j.what) + '</td><td>' + _mnyEsc(j.how) + '</td><td class="mny-n">' + _mnyFmt(j.amount) + '</td><td><span class="mny-done">Done</span>' + (j.paid !== 'Paid' ? ' <span class="mny-tag">' + _mnyEsc(j.paid) + '</span>' : '') + '</td></tr>';
            }).join('') || '<tr><td colspan="6">No past jobs match.</td></tr>') +
            '</tbody></table></div>' +
            (rows.length > shown.length ? '<button class="btn-admin secondary" style="margin-top:16px" id="pastJobsMore">Show all ' + rows.length + ' jobs</button>' : '') + '</div>';
        var more = document.getElementById('pastJobsMore');
        if (more) more.onclick = function () { _pastJobsShowAll = true; renderPastJobs(searchTerm, statusFilter); };
        box.querySelectorAll('[data-cust]').forEach(function (a) { a.onclick = function () { openCustomerProfile(a.dataset.cust); }; });
    }).catch(function () { box.innerHTML = ''; });
}

// Open one customer's profile in Clients from anywhere in the back office.
function openCustomerProfile(name) {
    showAdminPanel('clients');
    if (window.NuiClientHub && window.NuiClientHub.openByName) window.NuiClientHub.openByName(name);
}

function _mnyStyles() {
    if (document.getElementById('mnyStyles')) return;
    var s = document.createElement('style');
    s.id = 'mnyStyles';
    s.textContent = [
        '.mny-hero{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:20px}',
        '.mny-hero .num{font-size:44px!important}',
        '.mny-sub{font-size:13px;margin-top:6px;opacity:.85}',
        '.mny-toggle{display:flex;align-items:center;gap:12px;font-size:13px;font-weight:600}',
        '.mny-bars{display:flex;align-items:flex-end;gap:12px;height:220px;padding-top:8px}',
        '.mny-bar{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;cursor:pointer;border-radius:10px;padding:6px 4px;transition:background .2s;border:0;background:none;color:inherit;font-family:inherit}',
        '.mny-bar:hover{background:rgba(255,255,255,.04)}',
        '.mny-bar .col{width:68%;max-width:60px;border-radius:6px 6px 0 0;min-height:3px;background:rgba(255,255,255,.18);transition:background .2s}',
        '.mny-bar.on .col{background:linear-gradient(180deg,#ff4444,#b91c1c)}',
        '.mny-bar .amt{font-size:12px;font-weight:700;margin-bottom:6px}',
        '.mny-bar .yr{font-size:13px;font-weight:700;margin-top:8px}',
        '.mny-bar.on .yr{color:#ff4444}',
        '.mny-n{text-align:right!important;font-variant-numeric:tabular-nums}',
        '.mny-pos{color:#10b981;font-weight:700}.mny-neg{color:#ef4444;font-weight:700}',
        '.mny-row{cursor:pointer}.mny-row.on{background:rgba(255,68,68,.08)!important}',
        '.mny-row.on td:first-child{box-shadow:inset 3px 0 0 #ff4444}',
        '.mny-total td{font-weight:800;border-top:1px solid rgba(255,255,255,.12)}',
        '.mny-tag{display:inline-block;font-size:11px;font-weight:700;padding:2px 8px;border-radius:100px;margin-left:6px;background:rgba(245,158,11,.18);color:#f59e0b}',
        '.mny-done{display:inline-block;font-size:11px;font-weight:700;padding:2px 8px;border-radius:100px;background:rgba(16,185,129,.18);color:#10b981}',
        '.mny-tag.p{background:rgba(255,255,255,.1);color:inherit}',
        '.mny-note{font-size:13px;margin-top:14px;opacity:.85}',
        '.mny-two{display:grid;grid-template-columns:1fr 1fr;gap:20px}',
        '.mny-msg{padding:48px;text-align:center;font-weight:600}',
        '#adminMoneyPanel .stat-card .lbl,#adminMoneyPanel .panel-subtitle{color:rgba(255,255,255,.78);font-size:13px}',
        '#adminMoneyPanel .data-table th{color:rgba(255,255,255,.7)}',
        '#adminMoneyPanel .data-table td:first-child{white-space:nowrap}',
        '@media(max-width:760px){.dash-money-grid{grid-template-columns:1fr 1fr!important}.mny-two{grid-template-columns:1fr}.mny-hero .num{font-size:34px!important}.mny-bars{height:170px;gap:4px}.mny-bar .amt{font-size:10px}.mny-wrap{overflow-x:auto}}'
    ].join('\n');
    document.head.appendChild(s);
}

function loadAdminMoneyPanel() {
    _mnyStyles();
    var el = document.getElementById('adminMoneyPanel');
    if (!el) return;
    if (_mny.loaded) { _mnyRender(); return; }
    el.innerHTML = '<div class="panel-header"><h2 class="panel-title">Money &amp; Profit</h2><p class="panel-subtitle">Everything you have collected, year by year and month by month</p></div><div class="form-section mny-msg">Loading your numbers…</div>';
    window.NuiMoney.load()
        .then(function (d) {
            _mny.P = d.payments.filter(function (p) { return p.currency === 'USD'; });
            _mny.E = d.expenses;
            _mny.loaded = true;
            var ys = _mnyYears();
            if (ys.indexOf(_mny.year) === -1) _mny.year = ys[ys.length - 1];
            _mnyRender();
        })
        .catch(function (e) {
            el.innerHTML = '<div class="panel-header"><h2 class="panel-title">Money &amp; Profit</h2></div><div class="form-section mny-msg">' + _mnyEsc(e.message) + '. Sign out and sign back in, then open this page again.</div>';
        });
}

function _mnyPay() { return _mny.P.filter(function (p) { return _mny.personal || !p.is_personal; }); }
function _mnyYears() {
    var seen = {};
    _mny.P.forEach(function (p) { seen[p.paid_on.slice(0, 4)] = 1; });
    return Object.keys(seen).sort();
}

function _mnyRender() {
    var el = document.getElementById('adminMoneyPanel');
    var ps = _mnyPay(), ys = _mnyYears(), Y = _mny.year, E = _mny.E;
    var all = _mnySum(ps, function (p) { return p.amount; });
    var yIn = _mnySum(ps.filter(function (p) { return _mnyInY(p.paid_on, Y); }), function (p) { return p.amount; });
    var yOut = _mnySum(E.filter(function (e) { return _mnyInY(e.spent_on, Y); }), function (e) { return e.amount; });
    var pend = ps.filter(function (p) { return p.name_pending && _mnyInY(p.paid_on, Y); });
    var yearTotals = ys.map(function (y) { return _mnySum(ps.filter(function (p) { return _mnyInY(p.paid_on, y); }), function (p) { return p.amount; }); });
    var maxY = Math.max.apply(null, yearTotals.concat([1]));

    var h = '<div class="panel-header"><h2 class="panel-title">Money &amp; Profit</h2><p class="panel-subtitle">Everything you have collected, year by year and month by month</p></div>';

    h += '<div class="stat-card highlight mny-hero" style="margin-bottom:16px"><div><div class="lbl" style="margin:0 0 4px">Total collected, all time</div><div class="num">' + _mnyFmt(all) + '</div>' +
        '<div class="mny-sub">' + ps.length + ' payments from Stripe, Cash App, Zelle, Wave and bank records · ' + (_mny.personal ? 'including personal money' : 'business only') + '</div></div>' +
        '<label class="mny-toggle"><span class="switch"><input type="checkbox" id="mnyPersonal"' + (_mny.personal ? ' checked' : '') + '><span class="slider round"></span></span>Include personal money</label></div>';

    h += '<div class="stat-cards">' +
        '<div class="stat-card"><div class="num">' + _mnyFmt(yIn) + '</div><div class="lbl">Collected in ' + Y + '</div></div>' +
        '<div class="stat-card"><div class="num">' + _mnyFmt(yOut) + '</div><div class="lbl">Business bills in ' + Y + '</div></div>' +
        '<div class="stat-card"><div class="num ' + (yIn - yOut >= 0 ? 'mny-pos' : 'mny-neg') + '">' + _mnyFmt(yIn - yOut) + '</div><div class="lbl">Profit in ' + Y + '</div></div>' +
        '<div class="stat-card"><div class="num">' + pend.length + '</div><div class="lbl">Payments with no name yet (' + _mnyFmt(_mnySum(pend, function (p) { return p.amount; })) + ')</div></div>' +
        '</div>';

    h += '<div class="form-section"><div class="form-section-title">Year by year</div><div class="mny-bars">' +
        ys.map(function (y, i) {
            var v = yearTotals[i];
            return '<button type="button" class="mny-bar' + (y === Y ? ' on' : '') + '" data-y="' + y + '"><span class="amt">' + _mnyFmt(v) + '</span><span class="col" style="height:' + Math.max(3, v / maxY * 160) + 'px"></span><span class="yr">' + y + '</span></button>';
        }).join('') + '</div></div>';

    var rows = _MNY_MONTHS.map(function (m, i) {
        var pin = ps.filter(function (p) { return _mnyInM(p.paid_on, Y, i); });
        var eo = E.filter(function (e) { return _mnyInM(e.spent_on, Y, i); });
        var a = _mnySum(pin, function (p) { return p.amount; }), b = _mnySum(eo, function (e) { return e.amount; });
        return { i: i, m: m, a: a, b: b, c: pin.length };
    });
    h += '<div class="form-section"><div class="form-section-title">' + Y + ', month by month</div><div class="mny-wrap"><table class="data-table"><thead><tr><th>Month</th><th class="mny-n">Payments</th><th class="mny-n">Collected</th><th class="mny-n">Business bills</th><th class="mny-n">Profit</th></tr></thead><tbody>' +
        rows.map(function (r) {
            return '<tr class="mny-row' + (_mny.month === r.i ? ' on' : '') + '" data-m="' + r.i + '"><td>' + r.m + '</td><td class="mny-n">' + r.c + '</td><td class="mny-n">' + _mnyFmt(r.a) + '</td><td class="mny-n">' + _mnyFmt(r.b) + '</td><td class="mny-n ' + (r.a - r.b >= 0 ? 'mny-pos' : 'mny-neg') + '">' + _mnyFmt(r.a - r.b) + '</td></tr>';
        }).join('') +
        '<tr class="mny-total"><td>Total</td><td class="mny-n">' + _mnySum(rows, function (r) { return r.c; }) + '</td><td class="mny-n">' + _mnyFmt(yIn) + '</td><td class="mny-n">' + _mnyFmt(yOut) + '</td><td class="mny-n">' + _mnyFmt(yIn - yOut) + '</td></tr></tbody></table></div>' +
        '<p class="mny-note">Tap a month to see every payment and bill. Bills here are software, printing and subscriptions; electricity, internet and worker payouts get added with your deductions.</p></div>';

    if (_mny.month != null) {
        var M = _mny.month;
        var pin = ps.filter(function (p) { return _mnyInM(p.paid_on, Y, M); });
        var eo = E.filter(function (e) { return _mnyInM(e.spent_on, Y, M); });
        h += '<div class="mny-two"><div class="form-section"><div class="form-section-title">Money in · ' + _MNY_MONTHS[M] + ' ' + Y + '</div><div class="mny-wrap"><table class="data-table"><thead><tr><th>Date</th><th>Who</th><th>How</th><th class="mny-n">Amount</th></tr></thead><tbody>' +
            (pin.map(function (p) {
                return '<tr><td>' + p.paid_on.slice(5) + '</td><td>' + _mnyEsc(p.customer) + (p.name_pending ? '<span class="mny-tag">name needed</span>' : '') + (p.is_personal ? '<span class="mny-tag p">personal</span>' : '') + '</td><td>' + _mnyEsc(p.source) + '</td><td class="mny-n">' + _mnyFmt(p.amount) + '</td></tr>';
            }).join('') || '<tr><td colspan="4">No payments this month.</td></tr>') +
            '</tbody></table></div></div><div class="form-section"><div class="form-section-title">Bills · ' + _MNY_MONTHS[M] + ' ' + Y + '</div><div class="mny-wrap"><table class="data-table"><thead><tr><th>Date</th><th>What</th><th class="mny-n">Amount</th></tr></thead><tbody>' +
            (eo.map(function (e) {
                return '<tr><td>' + e.spent_on.slice(5) + '</td><td>' + _mnyEsc(e.vendor) + '</td><td class="mny-n">' + _mnyFmt(e.amount) + '</td></tr>';
            }).join('') || '<tr><td colspan="3">No bills recorded.</td></tr>') + '</tbody></table></div></div></div>';
    }

    var byC = {};
    ps.filter(function (p) { return _mnyInY(p.paid_on, Y) && !p.name_pending; }).forEach(function (p) {
        byC[p.customer] = byC[p.customer] || { a: 0, c: 0 };
        byC[p.customer].a += Number(p.amount);
        byC[p.customer].c++;
    });
    var top = Object.keys(byC).map(function (k) { return [k, byC[k]]; }).sort(function (a, b) { return b[1].a - a[1].a; }).slice(0, 12);
    h += '<div class="form-section"><div class="form-section-title">Top customers · ' + Y + '</div><div class="mny-wrap"><table class="data-table"><thead><tr><th>Customer</th><th class="mny-n">Payments</th><th class="mny-n">Total</th></tr></thead><tbody>' +
        (top.map(function (t) { return '<tr><td>' + _mnyEsc(t[0]) + '</td><td class="mny-n">' + t[1].c + '</td><td class="mny-n">' + _mnyFmt(t[1].a) + '</td></tr>'; }).join('') || '<tr><td colspan="3">No named payments this year.</td></tr>') +
        '</tbody></table></div></div>';

    el.innerHTML = h;
    document.getElementById('mnyPersonal').onchange = function (e) { _mny.personal = e.target.checked; _mnyRender(); };
    el.querySelectorAll('.mny-bar').forEach(function (b) { b.onclick = function () { _mny.year = b.dataset.y; _mny.month = null; _mnyRender(); }; });
    el.querySelectorAll('tr[data-m]').forEach(function (t) {
        t.onclick = function () { var m = Number(t.dataset.m); _mny.month = _mny.month === m ? null : m; _mnyRender(); };
    });
}
