// Video calls on our own branded page: newurbaninfluence.com/call?r=ROOM.
// The call runs inside that page (8x8 free plan) once its keys are set, otherwise it opens on meet.jit.si.
// Faren opens the same page as host (&host=1), which gives him Share screen. Emails to clients are always previewed first, then sent by a tap.
window.NuiVideo = (function () {
  var SITE = 'https://newurbaninfluence.com/call?r=';
  function hostPage(r, link) {
    var w = /[?&]when=([^&]*)/.exec(String(link || ''));
    return '/call?r=' + r + (w ? '&when=' + w[1] : '') + '&host=1';
  }
  var OK = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#22c55e" stroke-width="3"><path d="M20 6 9 17l-5-5"/></svg>';
  var BAD = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#f87171" stroke-width="3"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  function room() {
    var a = new Uint8Array(8), s = '';
    (window.crypto || window.msCrypto).getRandomValues(a);
    a.forEach(function (b) { s += (b % 36).toString(36); });
    return 'NUI-' + s;
  }
  function invite_room(l) { return roomOf(l); }
  function roomOf(link) { var m = /[?&]r=(NUI-[a-z0-9]{8})/.exec(String(link || '')); return m ? m[1] : null; }
  function token() { try { return localStorage.getItem('nui_admin_token') || ''; } catch (e) { return ''; } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toast(msg, bad) {
    var t = document.getElementById('nuiVideoToast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'nuiVideoToast';
      t.setAttribute('role', 'status');
      t.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:100000;background:#12151c;color:#fff;border:1px solid #2a2f3a;border-radius:12px;padding:12px 18px;font:600 14px/1.3 inherit;display:flex;align-items:center;gap:10px;box-shadow:0 10px 30px rgba(0,0,0,.5);max-width:92vw';
      document.body.appendChild(t);
    }
    t.innerHTML = (bad ? BAD : OK) + '<span></span>';
    t.lastChild.textContent = msg;
    t.style.display = 'flex';
    clearTimeout(t._h);
    t._h = setTimeout(function () { t.style.display = 'none'; }, 3800);
  }
  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    return Promise.reject();
  }
  function api(body) {
    return fetch('/.netlify/functions/send-call-invite', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token() },
      body: JSON.stringify(body)
    }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong'); return j; }); });
  }
  function closeModal() { var m = document.getElementById('nuiInviteModal'); if (m) m.remove(); }

  return {
    // Start a call now: opens the room for Faren, copies the branded link to send to a client.
    start: function () {
      var r = room();
      window.open(hostPage(r), '_blank', 'noopener');
      copy(SITE + r).then(function () { toast('Video call started. Client link copied, paste it to your client.'); },
                          function () { toast('Video call started. Copy the link from the address bar of the new tab.'); });
      return SITE + r;
    },
    // Make a client link only (for a message or an invite), without opening anything.
    link: function () {
      var url = SITE + room();
      copy(url).then(function () { toast('Meeting link copied.'); }, function () { toast(url); });
      return url;
    },
    // Join a booked call from the calendar. Uses the saved room, or makes one for older bookings.
    join: function (meetingId, callLink) {
      var r = roomOf(callLink);
      if (r) { window.open(hostPage(r, callLink), '_blank', 'noopener'); toast('Call room opened.'); return; }
      var w = window.open('', '_blank');
      api({ meeting_id: meetingId, action: 'link' }).then(function (j) {
        var u = hostPage(invite_room(j.callUrl), j.callUrl);
        if (w) w.location = u; else window.open(u, '_blank');
        toast('Call room opened.');
        if (window.loadAdminCalendarPanel) window.loadAdminCalendarPanel();
      }).catch(function (e) { if (w) w.close(); toast(e.message, true); });
    },
    // Preview the booking email, then send it only when Faren taps Send.
    invite: function (meetingId) {
      api({ meeting_id: meetingId, action: 'preview' }).then(function (j) {
        closeModal();
        var m = document.createElement('div');
        m.id = 'nuiInviteModal';
        m.setAttribute('role', 'dialog');
        m.setAttribute('aria-modal', 'true');
        m.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.65);display:flex;align-items:center;justify-content:center;padding:16px';
        m.innerHTML = '<div style="background:var(--admin-card,#fff);color:var(--admin-text,#111);border:1px solid var(--admin-border,#ddd);border-radius:16px;width:min(640px,100%);max-height:92vh;display:flex;flex-direction:column;overflow:hidden">' +
          '<div style="padding:18px 20px;border-bottom:1px solid var(--admin-border,#ddd)"><div style="font-weight:700;font-size:18px">Send the booking email</div>' +
          '<div style="margin-top:6px;font-size:14px"><b>To:</b> ' + esc(j.to) + '<br><b>Subject:</b> ' + esc(j.subject) + '</div></div>' +
          '<iframe id="nuiInviteFrame" sandbox="" style="border:0;background:#fff;width:100%;height:min(420px,52vh)"></iframe>' +
          '<div id="nuiInviteErr" style="display:none;padding:10px 20px;color:#f87171;font-weight:600;font-size:14px"></div>' +
          '<div style="padding:14px 20px;display:flex;gap:10px;justify-content:flex-end;border-top:1px solid var(--admin-border,#ddd)">' +
          '<button id="nuiInviteCancel" class="btn-admin" style="padding:10px 18px">Cancel</button>' +
          '<button id="nuiInviteSend" class="btn-admin primary" style="padding:10px 18px">Send to client</button></div></div>';
        document.body.appendChild(m);
        document.getElementById('nuiInviteFrame').srcdoc = j.html;
        document.getElementById('nuiInviteCancel').onclick = closeModal;
        m.addEventListener('click', function (e) { if (e.target === m) closeModal(); });
        var send = document.getElementById('nuiInviteSend');
        send.onclick = function () {
          send.disabled = true; send.textContent = 'Sending…';
          api({ meeting_id: meetingId, action: 'send' }).then(function (r) {
            closeModal(); toast('Sent to ' + r.to);
            if (window.loadAdminCalendarPanel) window.loadAdminCalendarPanel();
          }).catch(function (e) {
            send.disabled = false; send.textContent = 'Send to client';
            var er = document.getElementById('nuiInviteErr'); er.textContent = 'Not sent: ' + e.message; er.style.display = 'block';
          });
        };
      }).catch(function (e) { toast(e.message, true); });
    }
  };
})();
