// ==================== OWNER HOME (Welcome dashboard) ====================
// The first screen after sign-in: money trend, profit, jobs, active customers,
// where the money comes from, and the customer list one tap away.
// Data: NuiMoney (finance-summary) — real ledger, business money only.

var _home = { q: '', off: 0, sel: null, months: [] };

function _homeStyles() {
    if (document.getElementById('homeStyles')) return;
    var s = document.createElement('style');
    s.id = 'homeStyles';
    s.textContent = [
        '#adminDashboardPanel{--h-bg:#151518;--h-card:#1d1d21;--h-raise:#26262b;--h-line:rgba(255,255,255,.09);--h-ink:#f6f6f8;--h-ink2:#cfcfd6;--h-red:#e5242b;--h-red2:#ff5a5f;--h-green:#2fd27a;--h-amber:#f5b83d;font-family:"Inter Tight",Inter,system-ui,sans-serif;color:var(--h-ink)}',
        '.hm{display:grid;gap:18px}',
        '.hm-top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px}',
        '.hm-hi{font-size:30px;font-weight:700;letter-spacing:-.02em;margin:0}',
        '.hm-date{font-size:14px;color:var(--h-ink2);margin-top:2px}',
        '.hm-quick{display:flex;flex-wrap:wrap;gap:8px}',
        '.hm-q{display:inline-flex;align-items:center;gap:8px;padding:10px 14px;border-radius:12px;border:1px solid var(--h-line);background:var(--h-card);color:var(--h-ink);font:600 14px/1 inherit;cursor:pointer;transition:background .15s,border-color .15s}',
        '.hm-q:hover{background:var(--h-raise);border-color:rgba(255,255,255,.18)}',
        '.hm-q.red{background:var(--h-red);border-color:var(--h-red);color:#fff}.hm-q.red:hover{background:#c81e24}',
        '.hm-q:focus-visible,.hm-c:focus-visible,.hm-row:focus-visible{outline:2px solid var(--h-red2);outline-offset:2px}',
        '.hm-card{background:var(--h-card);border:1px solid var(--h-line);border-radius:18px;padding:22px}',
        '.hm-h{font-size:16px;font-weight:700;margin:0 0 4px}.hm-sub{font-size:13px;color:var(--h-ink2);margin:0}',
        '.hm-hero{background:radial-gradient(120% 140% at 100% 0%,rgba(229,36,43,.22),transparent 55%),var(--h-card);padding:26px 26px 18px}',
        '.hm-hero-top{display:flex;flex-wrap:wrap;justify-content:space-between;gap:18px;align-items:flex-end}',
        '.hm-big{font-size:56px;font-weight:700;letter-spacing:-.03em;line-height:1;margin:6px 0 8px;font-variant-numeric:tabular-nums}',
        '.hm-delta{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:700;padding:4px 10px;border-radius:999px}',
        '.hm-delta.up{background:rgba(47,210,122,.14);color:var(--h-green)}.hm-delta.dn{background:rgba(229,36,43,.16);color:var(--h-red2)}',
        '.hm-legend{display:flex;gap:16px;font-size:13px;color:var(--h-ink2);align-items:center}',
        '.hm-legend i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;vertical-align:-1px}',
        '.hm-nav{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:14px;flex-wrap:wrap}.hm-range{font-size:13px;color:var(--h-ink2);font-weight:600}.hm-nav .hm-link:disabled{opacity:.35;cursor:default}.hm-read{margin-top:10px;font-size:14px;color:var(--h-ink);background:var(--h-raise);border:1px solid var(--h-line);border-radius:10px;padding:9px 12px;min-height:20px}.hm-hit:focus{outline:none}.hm-hit:focus-visible{outline:2px solid var(--h-red2)}',
        '.hm-chart{margin-top:10px;width:100%;height:auto;display:block;overflow:visible}',
        '.hm-kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:18px}',
        '.hm-k{cursor:pointer;text-align:left;font:inherit;color:inherit}',
        '.hm-k .v{font-size:30px;font-weight:700;letter-spacing:-.02em;margin:6px 0 2px;font-variant-numeric:tabular-nums}',
        '.hm-k .l{font-size:14px;font-weight:600}.hm-k .n{font-size:13px;color:var(--h-ink2)}',
        '.hm-grid{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);gap:18px}',
        '.hm-search{display:flex;align-items:center;gap:8px;background:var(--h-bg);border:1px solid var(--h-line);border-radius:12px;padding:9px 12px;margin:14px 0 6px}',
        '.hm-search input{flex:1;background:none;border:0;outline:0;color:var(--h-ink);font:500 14px inherit}',
        '.hm-row{display:grid;grid-template-columns:38px minmax(0,1fr) auto;gap:12px;align-items:center;padding:10px 8px;border-radius:12px;cursor:pointer;border:0;background:none;color:inherit;font:inherit;width:100%;text-align:left}',
        '.hm-row:hover{background:var(--h-raise)}',
        '.hm-av{width:38px;height:38px;border-radius:50%;background:var(--h-raise);display:grid;place-items:center;font-weight:700;font-size:13px}',
        '.hm-row b{display:block;font-weight:600;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
        '.hm-row span{font-size:13px;color:var(--h-ink2)}',
        '.hm-amt{text-align:right;font-weight:700;font-variant-numeric:tabular-nums}',
        '.hm-src{display:grid;grid-template-columns:150px 1fr;gap:18px;align-items:center;margin-top:12px}',
        '.hm-src-l div{display:flex;justify-content:space-between;gap:10px;font-size:14px;padding:6px 0;border-bottom:1px solid var(--h-line)}',
        '.hm-src-l div:last-child{border-bottom:0}',
        '.hm-dot{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:8px}',
        '.hm-years{display:flex;align-items:flex-end;gap:10px;height:150px;margin-top:16px}',
        '.hm-y{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;gap:6px}',
        '.hm-y .bar{width:100%;max-width:46px;border-radius:8px 8px 3px 3px;background:#3a3a42}',
        '.hm-y.on .bar{background:linear-gradient(180deg,var(--h-red2),var(--h-red))}',
        '.hm-y small{font-size:12px;font-weight:700;font-variant-numeric:tabular-nums}.hm-y em{font-style:normal;font-size:13px;color:var(--h-ink2)}',
        '.hm-link{background:none;border:0;color:var(--h-ink);font:600 13px inherit;cursor:pointer;text-decoration:underline;text-underline-offset:3px;padding:0}',
        '.hm-msg{padding:40px;text-align:center;font-weight:600}',
        '.hm-sh{border-color:rgba(229,36,43,.35)}',
        '.hm-sh-cols{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:22px;margin-top:14px}',
        '.hm-sh-t{font-size:13px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;margin:0 0 8px;display:flex;align-items:center;gap:8px}',
        '.hm-sh-n{background:var(--h-raise);border-radius:999px;padding:2px 8px;font-size:12px}',
        '.hm-it{display:grid;grid-template-columns:10px minmax(0,1fr) auto;gap:12px;align-items:start;padding:11px 0;border-bottom:1px solid var(--h-line)}',
        '.hm-it:last-child{border-bottom:0}',
        '.hm-it i{width:10px;height:10px;border-radius:50%;margin-top:5px;background:var(--h-amber)}.hm-it i.problem{background:var(--h-red2)}.hm-it i.done{background:var(--h-green)}.hm-it i.decision{background:#f6f6f8}',
        '.hm-it b{display:block;font-size:14px;font-weight:600;line-height:1.35}.hm-it span{font-size:13px;color:var(--h-ink2)}',
        '.hm-done{padding:7px 12px;border-radius:10px;border:1px solid var(--h-line);background:var(--h-raise);color:var(--h-ink);font:600 13px/1 inherit;cursor:pointer;white-space:nowrap}',
        '.hm-done:hover{border-color:var(--h-green)}.hm-done.ok{background:rgba(47,210,122,.16);border-color:var(--h-green);color:var(--h-green)}',
        '.hm-owed{color:var(--h-amber);font-weight:700}',
        '.hm-goal{background:#0b5a3a;border-color:#1c8a5c;color:#fff;padding:26px}',
        '.hm-goal .hm-h,.hm-goal .hm-sh-t{color:#fff}.hm-goal .hm-sub,.hm-goal span{color:#e3f5ec}',
        '.hm-goal .hm-big{color:#fff}.hm-goal .hm-big small{font-size:20px;font-weight:600;letter-spacing:0;margin-left:10px}',
        '.hm-track{position:relative;height:16px;border-radius:999px;background:rgba(0,0,0,.35);overflow:hidden;margin:16px 0 10px}',
        '.hm-track i{position:absolute;top:0;bottom:0;left:0;border-radius:999px;background:#fff}.hm-track i.soon{background:#5cc797}',
        '.hm-goal-ask{font-size:15px;font-weight:600;margin:0}',
        '.hm-goal .hm-sh-cols{grid-template-columns:repeat(3,minmax(0,1fr))}',
        '.hm-g{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;width:100%;padding:11px 0;border:0;border-bottom:1px solid rgba(255,255,255,.2);background:none;color:#fff;font:inherit;text-align:left;cursor:pointer}',
        '.hm-g:last-child{border-bottom:0}.hm-g:hover b{text-decoration:underline;text-underline-offset:3px}.hm-g:focus-visible{outline:2px solid #fff;outline-offset:2px}',
        '.hm-g b{display:block;font-size:14px;font-weight:600;line-height:1.35}.hm-g span span{font-size:13px}.hm-g strong{font-size:15px;font-variant-numeric:tabular-nums;white-space:nowrap}',
        '@media(max-width:900px){.hm-sh-cols,.hm-goal .hm-sh-cols{grid-template-columns:1fr}}',
        '@media(max-width:1100px){.hm-kpis{grid-template-columns:1fr 1fr}.hm-grid{grid-template-columns:1fr}}',
        '@media(max-width:600px){.hm-big{font-size:40px}.hm-hi{font-size:24px}.hm-src{grid-template-columns:1fr}.hm-src svg{max-width:160px;margin:0 auto}.hm-card{padding:18px}.hm-k .v{font-size:24px}}'
    ].join('\n');
    document.head.appendChild(s);
}

var _HM_ICON = {
    order: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>',
    client: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/></svg>',
    invoice: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8"/></svg>',
    video: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="6" width="13" height="12" rx="2"/><path d="m22 8-7 4 7 4z"/></svg>',
    money: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>',
    search: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.3-4.3"/></svg>'
};

function _hmMonthKey(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
function _hmPct(a, b) { if (!b) return null; return Math.round((a - b) / b * 100); }
function _hmDelta(p, label) {
    if (p == null) return '';
    return '<span class="hm-delta ' + (p >= 0 ? 'up' : 'dn') + '">' + (p >= 0 ? '+' : '') + p + '% ' + label + '</span>';
}
function _hmInitials(n) { return String(n || '?').replace(/\(.*?\)/g, ' ').replace(/[^A-Za-z0-9\s]/g, ' ').trim().split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join('') || '?'; }
function _hmSourceGroup(src) {
    var s = String(src || '').toLowerCase();
    if (s.indexOf('stripe') > -1) return 'Stripe (cards)';
    if (s.indexOf('zelle') > -1) return 'Zelle';
    if (s.indexOf('cash app') > -1) return 'Cash App';
    if (s.indexOf('wave') > -1) return 'Wave';
    return 'Cash and checks';
}

// 12 months at a time (Back / Forward to move through 4 years): revenue bars with a profit line on top.
// Hover, tap or use the arrow keys on a month to read its numbers above the chart.
function _hmWindow(all) {
    var end = all.length - _home.off;
    return all.slice(Math.max(0, end - 12), end);
}
function _hmReadout(m) {
    if (!m) return 'Tap a month to see its numbers.';
    var pr = m.inc - m.out;
    return '<b>' + m.label + '</b> &nbsp; ' + _mnyFmt(m.inc) + ' collected &nbsp;&middot;&nbsp; ' + _mnyFmt(m.out) + ' bills &nbsp;&middot;&nbsp; <span style="color:' + (pr >= 0 ? '#2fd27a' : '#ff5a5f') + '">' + (pr >= 0 ? '' : '-') + _mnyFmt(Math.abs(pr)) + ' ' + (pr >= 0 ? 'profit' : 'loss') + '</span>';
}
function _hmTrendSvg(months) {
    var W = 1000, L = 64, top = 16, base = 210, n = months.length, gap = (W - L) / n, bw = gap * 0.58;
    var max = Math.max.apply(null, months.map(function (m) { return m.inc; }).concat([1]));
    var y = function (v) { return base - Math.max(0, v) / max * (base - top); };
    var nowKey = _hmMonthKey(new Date());
    var bars = months.map(function (m, i) {
        var x = L + i * gap + (gap - bw) / 2, h = base - y(m.inc), on = m.key === nowKey, thisYear = m.key.slice(0, 4) === nowKey.slice(0, 4), sel = _home.sel === m.key;
        return '<rect class="hm-bar" data-k="' + m.key + '" x="' + x.toFixed(1) + '" y="' + y(m.inc).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(2, h).toFixed(1) + '" rx="5" fill="' + (sel ? '#ffffff' : on ? '#ff5a5f' : thisYear ? '#e5242b' : '#3a3a42') + '"/>' +
            '<text x="' + (x + bw / 2).toFixed(1) + '" y="232" text-anchor="middle" font-size="13" font-weight="600" fill="' + (sel ? '#ffffff' : thisYear ? '#f6f6f8' : '#a9a9b2') + '">' + m.label.slice(0, 3) + '</text>' +
            ((m.key.slice(5) === '01' || i === 0) ? '<text x="' + (x + bw / 2).toFixed(1) + '" y="249" text-anchor="middle" font-size="12" font-weight="700" fill="#cfcfd6">' + m.key.slice(0, 4) + '</text>' : '');
    }).join('');
    var pts = months.map(function (m, i) { return (L + i * gap + gap / 2).toFixed(1) + ',' + y(m.inc - m.out).toFixed(1); }).join(' ');
    var dots = months.map(function (m, i) { return '<circle cx="' + (L + i * gap + gap / 2).toFixed(1) + '" cy="' + y(m.inc - m.out).toFixed(1) + '" r="' + (_home.sel === m.key ? 6 : 3.5) + '" fill="#2fd27a" stroke="#151518" stroke-width="1.5" pointer-events="none"/>'; }).join('');
    var hits = months.map(function (m, i) {
        return '<rect class="hm-hit" data-k="' + m.key + '" x="' + (L + i * gap).toFixed(1) + '" y="0" width="' + gap.toFixed(1) + '" height="252" fill="transparent" tabindex="0" role="button" aria-label="' + m.label + ': ' + _mnyFmt(m.inc) + ' collected, ' + _mnyFmt(m.inc - m.out) + ' profit" style="cursor:pointer"/>';
    }).join('');
    var grid = [0.5, 1].map(function (f) { var yy = y(max * f); return '<line x1="' + L + '" x2="' + W + '" y1="' + yy + '" y2="' + yy + '" stroke="rgba(255,255,255,.08)"/><text x="' + (L - 10) + '" y="' + (yy + 4) + '" text-anchor="end" font-size="12" fill="#cfcfd6">' + _mnyFmt(max * f) + '</text>'; }).join('') + '<line x1="' + L + '" x2="' + W + '" y1="' + base + '" y2="' + base + '" stroke="rgba(255,255,255,.12)"/>';
    return '<svg class="hm-chart" viewBox="0 0 ' + W + ' 252" role="group" aria-label="Money collected each month, with profit line. Choose a month to read its numbers.">' + grid + bars +
        '<polyline points="' + pts + '" fill="none" stroke="#2fd27a" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" pointer-events="none"/>' + dots + hits + '</svg>';
}
function _hmChartHtml() {
    var win = _hmWindow(_home.months), old = _home.off < _home.months.length - 12, nw = _home.off > 0;
    var cur = win.filter(function (m) { return m.key === _home.sel; })[0];
    return '<div class="hm-nav"><button class="hm-link" id="hmBack"' + (old ? '' : ' disabled') + '>Back 12 months</button>' +
        '<span class="hm-range">' + win[0].label + ' to ' + win[win.length - 1].label + '</span>' +
        '<button class="hm-link" id="hmFwd"' + (nw ? '' : ' disabled') + '>Forward 12 months</button></div>' +
        '<div class="hm-read" id="hmRead" role="status">' + _hmReadout(cur) + '</div>' + _hmTrendSvg(win);
}
function _hmWireChart() {
    var box = document.getElementById('hmChartBox');
    if (!box) return;
    var draw = function () { box.innerHTML = _hmChartHtml(); _hmWireChart(); };
    var pick = function (k) { _home.sel = k; var m = _home.months.filter(function (x) { return x.key === k; })[0]; var r = document.getElementById('hmRead'); if (r) r.innerHTML = _hmReadout(m); box.querySelectorAll('.hm-bar').forEach(function (b) { b.setAttribute('fill', b.dataset.k === k ? '#ffffff' : b.getAttribute('data-f')); }); };
    box.querySelectorAll('.hm-bar').forEach(function (b) { b.setAttribute('data-f', b.getAttribute('fill')); });
    var sel = _home.sel; if (sel) box.querySelectorAll('.hm-bar').forEach(function (b) { if (b.dataset.k === sel) b.setAttribute('data-f', b.dataset.k === _hmMonthKey(new Date()) ? '#ff5a5f' : (b.dataset.k.slice(0, 4) === String(new Date().getFullYear()) ? '#e5242b' : '#3a3a42')); });
    box.querySelectorAll('.hm-hit').forEach(function (h) {
        var go = function () { _home.sel = h.dataset.k; draw(); var again = box.querySelector('.hm-hit[data-k="' + h.dataset.k + '"]'); if (again && h._kb) again.focus(); };
        h.addEventListener('click', go);
        h.addEventListener('mouseenter', function () { var m = _home.months.filter(function (x) { return x.key === h.dataset.k; })[0]; var r = document.getElementById('hmRead'); if (r) r.innerHTML = _hmReadout(m); });
        h.addEventListener('mouseleave', function () { var m = _home.months.filter(function (x) { return x.key === _home.sel; })[0]; var r = document.getElementById('hmRead'); if (r) r.innerHTML = _hmReadout(m); });
        h.addEventListener('keydown', function (e) {
            var all = [].slice.call(box.querySelectorAll('.hm-hit')), i = all.indexOf(h);
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); h._kb = true; go(); }
            else if (e.key === 'ArrowRight' && all[i + 1]) { e.preventDefault(); all[i + 1].focus(); }
            else if (e.key === 'ArrowLeft' && all[i - 1]) { e.preventDefault(); all[i - 1].focus(); }
        });
    });
    var bk = document.getElementById('hmBack'), fw = document.getElementById('hmFwd');
    if (bk) bk.onclick = function () { if (_home.off < _home.months.length - 12) { _home.off = Math.min(_home.months.length - 12, _home.off + 12); draw(); } };
    if (fw) fw.onclick = function () { if (_home.off > 0) { _home.off = Math.max(0, _home.off - 12); draw(); } };
}

function _hmDonut(parts) {
    var total = parts.reduce(function (a, p) { return a + p.v; }, 0) || 1, r = 60, c = 2 * Math.PI * r, off = 0;
    var arcs = parts.map(function (p) {
        var len = p.v / total * c, seg = '<circle r="' + r + '" cx="75" cy="75" fill="none" stroke="' + p.color + '" stroke-width="22" stroke-dasharray="' + len.toFixed(2) + ' ' + (c - len).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '" transform="rotate(-90 75 75)"><title>' + p.k + ': ' + _mnyFmt(p.v) + '</title></circle>';
        off += len; return seg;
    }).join('');
    return '<svg viewBox="0 0 150 150" width="150" height="150" role="img" aria-label="Share of money by payment method">' + arcs +
        '<text x="75" y="72" text-anchor="middle" font-size="12" fill="#cfcfd6">This year</text><text x="75" y="92" text-anchor="middle" font-size="18" font-weight="700" fill="#f6f6f8">' + _mnyFmt(total) + '</text></svg>';
}

function loadAdminDashboardPanel() {
    _homeStyles();
    if (typeof _mnyStyles === 'function') _mnyStyles();
    var el = document.getElementById('adminDashboardPanel');
    if (!el) return;
    var first = (window.currentUser && currentUser.name ? currentUser.name.split(' ')[0] : 'there');
    var hour = new Date().getHours();
    var hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
    var quick = '<div class="hm-quick">' +
        '<button class="hm-q red" onclick="showAdminPanel(\'neworder\')">' + _HM_ICON.order + 'New order</button>' +
        '<button class="hm-q" onclick="showAdminPanel(\'clients\');setTimeout(function(){window.NuiClientHub&&NuiClientHub.addClient()},400)">' + _HM_ICON.client + 'Add client</button>' +
        '<button class="hm-q" onclick="showAdminPanel(\'invoices\')">' + _HM_ICON.invoice + 'Send invoice</button>' +
        '<button class="hm-q" onclick="showAdminPanel(\'money\')">' + _HM_ICON.money + 'Money &amp; Profit</button>' +
        '<button class="hm-q" onclick="NuiVideo.start()">' + _HM_ICON.video + 'Start video call</button></div>';
    el.innerHTML = '<div class="hm"><div class="hm-top"><div><h2 class="hm-hi">' + hello + ', ' + _mnyEsc(first) + '</h2><div class="hm-date">' +
        new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) + '</div></div>' + quick + '</div>' +
        '<div id="hmBody"><div class="hm-card hm-msg">Loading your numbers…</div></div></div>';
    window.NuiMoney.load().then(function (d) { _hmRender(d); }).catch(function (e) {
        var b = document.getElementById('hmBody');
        if (b) b.innerHTML = '<div class="hm-card hm-msg">' + _mnyEsc(e.message) + '. Sign out and back in to refresh your numbers.</div>';
    });
}

function _hmRender(d) {
    var body = document.getElementById('hmBody');
    if (!body) return;
    var ps = window.NuiMoney.business(d), E = d.expenses, now = new Date();
    var Y = String(now.getFullYear()), LY = String(now.getFullYear() - 1), thisKey = _hmMonthKey(now);
    var lastKey = _hmMonthKey(new Date(now.getFullYear(), now.getMonth() - 1, 1));
    var sumP = function (f) { return _mnySum(ps.filter(f), function (p) { return p.amount; }); };
    var sumE = function (f) { return _mnySum(E.filter(f), function (e) { return e.amount; }); };
    var md = String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');

    var mIn = sumP(function (p) { return p.paid_on.slice(0, 7) === thisKey; });
    var lmIn = sumP(function (p) { return p.paid_on.slice(0, 7) === lastKey; });
    var yIn = sumP(function (p) { return p.paid_on.slice(0, 4) === Y; });
    var lySame = sumP(function (p) { return p.paid_on.slice(0, 4) === LY && p.paid_on.slice(5) <= md; });
    var yOut = sumE(function (e) { return e.spent_on.slice(0, 4) === Y; });
    var profit = yIn - yOut, margin = yIn ? Math.round(profit / yIn * 100) : 0;
    var jobs = window.NuiMoney.jobs(d), jobsYear = jobs.filter(function (j) { return String(j.date).slice(0, 4) === Y; }).length;
    var cut = new Date(now - 90 * 864e5).toISOString().slice(0, 10);
    var active = {}; ps.forEach(function (p) { if (!p.name_pending && p.paid_on >= cut) active[p.customer] = 1; });
    var activeN = Object.keys(active).length;
    var named = ps.filter(function (p) { return !p.name_pending && p.paid_on.slice(0, 4) === Y; });
    var avgJob = named.length ? _mnySum(named, function (p) { return p.amount; }) / named.length : 0;

    var months = [];
    for (var i = 47; i >= 0; i--) {
        var dt = new Date(now.getFullYear(), now.getMonth() - i, 1), k = _hmMonthKey(dt);
        months.push({ key: k, short: _MNY_MONTHS[dt.getMonth()].charAt(0), label: _MNY_MONTHS[dt.getMonth()] + ' ' + dt.getFullYear(),
            inc: sumP(function (p) { return p.paid_on.slice(0, 7) === k; }), out: sumE(function (e) { return e.spent_on.slice(0, 7) === k; }) });
    }

    var hero = '<section class="hm-card hm-hero"><div class="hm-hero-top"><div><p class="hm-sub">Collected in ' + Y + '</p><div class="hm-big">' + _mnyFmt(yIn) + '</div>' +
        _hmDelta(_hmPct(yIn, lySame), 'vs this time last year') + '</div>' +
        '<div class="hm-legend"><span><i style="background:#e5242b"></i>Money in</span><span><i style="background:#2fd27a;height:3px;border-radius:2px"></i>Profit</span><button class="hm-link" onclick="showAdminPanel(\'money\')">See every month</button></div></div>' +
        '<div id="hmChartBox"></div></section>';
    _home.months = months; if (!_home.sel) _home.sel = thisKey;

    var kpi = function (label, value, note, panel, cls) {
        return '<button class="hm-card hm-k" onclick="showAdminPanel(\'' + panel + '\')"><div class="l">' + label + '</div><div class="v"' + (cls ? ' style="color:' + cls + '"' : '') + '>' + value + '</div><div class="n">' + note + '</div></button>';
    };
    var lmDelta = _hmPct(mIn, lmIn);
    var kpis = '<div class="hm-kpis">' +
        kpi(_MNY_MONTHS[now.getMonth()] + ' so far', _mnyFmt(mIn), !mIn ? 'Nothing in yet this month. ' + _MNY_MONTHS[(now.getMonth() + 11) % 12] + ' brought in ' + _mnyFmt(lmIn) + '.' : lmDelta == null ? 'Nothing last month to compare' : (lmDelta >= 0 ? 'Up ' : 'Down ') + Math.abs(lmDelta) + '% from ' + _MNY_MONTHS[(now.getMonth() + 11) % 12] + ' (' + _mnyFmt(lmIn) + ')', 'money') +
        kpi('Profit in ' + Y, _mnyFmt(profit), margin + '% of what came in, after ' + _mnyFmt(yOut) + ' in bills', 'money', '#2fd27a') +
        kpi('Jobs done', jobs.length.toLocaleString(), jobsYear + ' this year, ' + _mnyFmt(avgJob) + ' average payment', 'orders') +
        kpi('Active customers', activeN, 'Paid you in the last 90 days', 'clients') + '</div>';

    // Customers, most recent first — search covers everyone on file.
    var byC = {};
    ps.forEach(function (p) {
        if (p.name_pending || /^\(/.test(p.customer)) return;
        var c = byC[p.customer] = byC[p.customer] || { name: p.customer, total: 0, last: '' };
        c.total += Number(p.amount); if (p.paid_on > c.last) c.last = p.paid_on;
    });
    (d.customers || []).forEach(function (c) { if (!byC[c.name]) byC[c.name] = { name: c.name, total: 0, last: '', aka: (c.aliases || []).join(' ') }; else byC[c.name].aka = (c.aliases || []).join(' '); });
    _home.customers = Object.keys(byC).map(function (k) { return byC[k]; }).sort(function (a, b) { return (b.last || '').localeCompare(a.last || '') || b.total - a.total; });
    var clients = '<section class="hm-card"><div style="display:flex;justify-content:space-between;gap:12px;align-items:baseline"><div><h3 class="hm-h">Your clients</h3><p class="hm-sub">' + _home.customers.length + ' on file. Tap a name to open their profile.</p></div>' +
        '<button class="hm-link" onclick="showAdminPanel(\'clients\')">All clients</button></div>' +
        '<label class="hm-search">' + _HM_ICON.search + '<input id="hmSearch" placeholder="Find a client by name or business" value="' + _mnyEsc(_home.q) + '" oninput="_hmSearch(this.value)" aria-label="Find a client"></label>' +
        '<div id="hmClients"></div></section>';

    var groups = {};
    ps.filter(function (p) { return p.paid_on.slice(0, 4) === Y; }).forEach(function (p) { var g = _hmSourceGroup(p.source); groups[g] = (groups[g] || 0) + Number(p.amount); });
    var colors = { 'Zelle': '#e5242b', 'Stripe (cards)': '#f6f6f8', 'Cash App': '#2fd27a', 'Wave': '#f5b83d', 'Cash and checks': '#8b8b96' };
    var parts = Object.keys(groups).map(function (k) { return { k: k, v: groups[k], color: colors[k] }; }).sort(function (a, b) { return b.v - a.v; });
    var src = '<section class="hm-card"><h3 class="hm-h">How customers pay you</h3><p class="hm-sub">' + Y + ' so far</p><div class="hm-src">' + _hmDonut(parts) +
        '<div class="hm-src-l">' + parts.map(function (p) { return '<div><span><i class="hm-dot" style="background:' + p.color + '"></i>' + p.k + '</span><b>' + _mnyFmt(p.v) + '</b></div>'; }).join('') + '</div></div></section>';

    var years = {}; ps.forEach(function (p) { var yy = p.paid_on.slice(0, 4); if (yy >= '2020') years[yy] = (years[yy] || 0) + Number(p.amount); });
    var ys = Object.keys(years).sort(), maxY = Math.max.apply(null, ys.map(function (k) { return years[k]; }).concat([1]));
    var yearCard = '<section class="hm-card"><h3 class="hm-h">Year by year</h3><p class="hm-sub">Business money collected since 2020</p><div class="hm-years">' +
        ys.map(function (k) { return '<div class="hm-y' + (k === Y ? ' on' : '') + '"><small>' + _mnyFmt(years[k]) + '</small><div class="bar" style="height:' + Math.max(4, years[k] / maxY * 110) + 'px"></div><em>' + k + '</em></div>'; }).join('') + '</div></section>';

    var cal = '<section class="hm-card"><div style="display:flex;justify-content:space-between;align-items:baseline"><h3 class="hm-h">Calendar</h3><button class="hm-link" onclick="showAdminPanel(\'calendar\')">Open calendar</button></div>' +
        (typeof renderDashCalendar === 'function' ? renderDashCalendar() : '') + '</section>';

    body.innerHTML = _hmGoal(d.goal) + _hmStartHere(d.startHere) + hero + '<div style="height:18px"></div>' + kpis + '<div style="height:18px"></div>' +
        '<div class="hm-grid">' + clients + '<div style="display:grid;gap:18px;align-content:start">' + src + yearCard + '</div></div>' +
        '<div style="height:18px"></div>' + cal;
    var cb = document.getElementById('hmChartBox'); if (cb) { cb.innerHTML = _hmChartHtml(); _hmWireChart(); }
    _hmSearch(_home.q);
}

// ==================== THE GOAL ====================
// Always first: monthly money now against the goal, what is about to start, who owes.
function _hmGoal(g) {
    if (!g || !g.goal) return '';
    var soon = _mnySum(g.coming, function (c) { return c.amount || 0; }), pct = function (n) { return Math.min(100, n / g.goal * 100).toFixed(1) + '%'; };
    var cents = function (n) { return '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); };
    var short = function (n) { return String(n).replace(/\s*\(.*?\)/g, ''); };
    var row = function (x, note) {
        return '<button class="hm-g" data-goal-client="' + _mnyEsc(x.client) + '"><span><b>' + _mnyEsc(short(x.client)) + '</b>' + (note ? '<span>' + _mnyEsc(note) + '</span>' : '') + '</span><strong>' + (x.amount ? cents(x.amount) : 'Price not set') + '</strong></button>';
    };
    var col = function (title, rows, none) { return '<div><p class="hm-sh-t">' + title + '</p>' + (rows.join('') || '<p class="hm-sub">' + none + '</p>') + '</div>'; };
    var left = Math.max(0, g.goal - g.now);
    return '<section class="hm-card hm-goal" aria-label="Monthly goal"><h3 class="hm-h">The goal: ' + _mnyFmt(g.goal) + ' a month</h3>' +
        '<div class="hm-big">' + _mnyFmt(g.now) + '<small>a month now</small></div>' +
        '<div class="hm-track" role="img" aria-label="' + _mnyFmt(g.now) + ' of ' + _mnyFmt(g.goal) + ' a month"><i class="soon" style="width:' + pct(g.now + soon) + '"></i><i style="width:' + pct(g.now) + '"></i></div>' +
        '<p class="hm-goal-ask">' + (left ? _mnyFmt(left) + ' a month to go.' + (soon ? ' ' + _mnyFmt(g.now + soon) + ' once the next ones start.' : '') + ' Does what you are doing right now get you closer?' : 'You hit it. Time to set a bigger one.') + '</p>' +
        '<div class="hm-sh-cols">' + col('Paying every month', g.paying.map(function (x) { return row(x); }), 'Nobody yet.') +
        col('Starting next', g.coming.map(function (x) { return row(x, x.when); }), 'Nobody lined up. Find the next one.') +
        col('Still owe you', g.owed.map(function (x) { return row(x); }), 'Nobody owes you.') + '</div></section><div style="height:18px"></div>';
}
document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-goal-client]');
    if (b) openCustomerProfile(b.dataset.goalClient);
});

// ==================== START HERE ====================
// Top of the dashboard: what needs you, NU Flyers orders not paid yet, and what got
// done this week. Fed by the work log (work_items) and NU Flyers orders (flyer_orders).
function _hmDay(s) { return s ? new Date(String(s).slice(0, 10) + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''; }

function _hmStartHere(sh) {
    if (!sh) return '';
    if (sh.error) return '<section class="hm-card hm-sh"><h3 class="hm-h">Start here</h3><p class="hm-sub">Your to-do list didn\'t load this time. Refresh the page to try again.</p></section><div style="height:18px"></div>';
    var work = sh.work || [], orders = sh.flyerOrders || [];
    var open = work.filter(function (w) { return w.status === 'open'; }).sort(function (a, b) {
        return (a.kind === 'problem' ? 0 : 1) - (b.kind === 'problem' ? 0 : 1) || String(b.day).localeCompare(String(a.day));
    });
    var weekAgo = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
    var done = work.filter(function (w) { return w.status !== 'open' && w.day >= weekAgo; }).slice(0, 8);
    var owed = orders.filter(function (o) { return o.payment_status !== 'paid'; });
    var owedSum = _mnySum(owed, function (o) { return o.total || 0; });
    var item = function (w, btn) {
        var dot = w.status === 'open' ? (w.kind === 'problem' ? 'problem' : '') : (w.kind === 'decision' ? 'decision' : 'done');
        return '<div class="hm-it"><i class="' + dot + '"></i><div><b>' + _mnyEsc(w.title) + '</b><span>' + _mnyEsc(w.client || '') + (w.client ? ' · ' : '') + _hmDay(w.day) +
            (w.kind === 'problem' ? ' · Problem' : '') + '</span></div>' +
            (btn ? '<button class="hm-done" data-work="' + w.id + '" aria-label="Mark done: ' + _mnyEsc(w.title) + '">Done</button>' : '<span></span>') + '</div>';
    };
    var orderRow = function (o) {
        var st = { new: 'New, not started', in_progress: 'Being designed', proof_sent: 'Proof sent', revision: 'Changes asked for', delivered: 'Delivered' }[o.status] || o.status;
        return '<div class="hm-it"><i class="problem"></i><div><b>' + _mnyEsc(o.client_name || 'No name') + ': ' + _mnyEsc(o.event_name || 'Flyer') + '</b><span>' + _mnyEsc(st) + ' · ' + _mnyEsc(o.order_number) + '</span></div>' +
            '<span class="hm-owed">' + (o.total ? _mnyFmt(o.total) + ' owed' : 'Price not set') + '</span></div>';
    };
    var needs = open.slice(0, 10).map(function (w) { return item(w, true); }).join('') +
        (open.length > 10 ? '<p class="hm-sub" style="padding-top:8px">' + (open.length - 10) + ' more open items.</p>' : '');
    return '<section class="hm-card hm-sh"><div style="display:flex;justify-content:space-between;gap:12px;align-items:baseline;flex-wrap:wrap">' +
        '<div><h3 class="hm-h">Start here</h3><p class="hm-sub">' + (open.length ? open.length + ' things need you' : 'Nothing waiting on you') +
        (owed.length ? ' · ' + owed.length + ' flyer order' + (owed.length > 1 ? 's' : '') + ' not paid (' + _mnyFmt(owedSum) + ')' : '') + '</p></div></div>' +
        '<div class="hm-sh-cols"><div><p class="hm-sh-t">Needs you <span class="hm-sh-n">' + open.length + '</span></p>' +
        (needs || '<p class="hm-sub">You\'re all caught up.</p>') + '</div>' +
        '<div><p class="hm-sh-t">Flyer orders not paid <span class="hm-sh-n">' + owed.length + '</span></p>' +
        (owed.map(orderRow).join('') || '<p class="hm-sub">Every NU Flyers order is paid.</p>') +
        '<p class="hm-sh-t" style="margin-top:18px">Done this week <span class="hm-sh-n">' + done.length + '</span></p>' +
        (done.map(function (w) { return item(w, false); }).join('') || '<p class="hm-sub">Nothing logged as done this week yet.</p>') + '</div></div></section>' +
        '<div style="height:18px"></div>';
}

// One delegated listener for the Done buttons (the card re-renders on each load).
document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.hm-done[data-work]');
    if (!b || b.disabled) return;
    b.disabled = true; b.textContent = 'Saving…';
    window.NuiMoney.closeWork(Number(b.dataset.work)).then(function () {
        b.classList.add('ok'); b.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" style="vertical-align:-2px;margin-right:4px"><path d="M20 6 9 17l-5-5"/></svg>Done';
        window.NuiMoney._p = null; // next dashboard load shows it under "Done this week"
    }).catch(function (err) { b.disabled = false; b.textContent = 'Try again'; b.title = err.message; });
});

function _hmSearch(v) {
    _home.q = v || '';
    var box = document.getElementById('hmClients');
    if (!box || !_home.customers) return;
    var q = _home.q.toLowerCase();
    var list = q ? _home.customers.filter(function (c) { return (c.name + ' ' + (c.aka || '')).toLowerCase().indexOf(q) > -1; }) : _home.customers.slice(0, 8);
    box.innerHTML = list.slice(0, 12).map(function (c) {
        return '<button class="hm-row" data-name="' + _mnyEsc(c.name) + '"><span class="hm-av">' + _mnyEsc(_hmInitials(c.name)) + '</span><span><b>' + _mnyEsc(c.name) + '</b><span>' +
            (c.last ? 'Last paid ' + new Date(c.last + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'No payments since 2020') + '</span></span>' +
            '<span class="hm-amt">' + (c.total ? _mnyFmt(c.total) : '') + '</span></button>';
    }).join('') || '<p class="hm-sub" style="padding:14px 8px">No client matches “' + _mnyEsc(v) + '”. Check the spelling or open All clients.</p>';
    box.querySelectorAll('.hm-row').forEach(function (b) { b.onclick = function () { openCustomerProfile(b.dataset.name); }; });
}
