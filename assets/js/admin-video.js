// Free video calls (Jitsi Meet). One button makes a private room, opens it and copies the link.
window.NuiVideo = (function () {
  var HOST = 'https://meet.jit.si/';
  function room() {
    var a = new Uint8Array(8), s = '';
    (window.crypto || window.msCrypto).getRandomValues(a);
    a.forEach(function (b) { s += (b % 36).toString(36); });
    return 'NUI-' + s;
  }
  function toast(msg) {
    var t = document.getElementById('nuiVideoToast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'nuiVideoToast';
      t.setAttribute('role', 'status');
      t.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:99999;background:#12151c;color:#fff;border:1px solid #2a2f3a;border-radius:12px;padding:12px 18px;font:600 14px/1.3 inherit;display:flex;align-items:center;gap:10px;box-shadow:0 10px 30px rgba(0,0,0,.5)';
      document.body.appendChild(t);
    }
    t.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#22c55e" stroke-width="3"><path d="M20 6 9 17l-5-5"/></svg><span></span>';
    t.lastChild.textContent = msg;
    t.style.display = 'flex';
    clearTimeout(t._h);
    t._h = setTimeout(function () { t.style.display = 'none'; }, 3500);
  }
  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    return Promise.reject();
  }
  return {
    // Start a call now: opens the room, copies the link to send to a client.
    start: function () {
      var url = HOST + room();
      window.open(url, '_blank', 'noopener');
      copy(url).then(function () { toast('Video call started. Link copied, paste it to your client.'); },
                     function () { toast('Video call started. Copy the link from the new tab.'); });
      return url;
    },
    // Make a link only (for a calendar event or message), without opening it.
    link: function () {
      var url = HOST + room();
      copy(url).then(function () { toast('Meeting link copied.'); }, function () { toast(url); });
      return url;
    }
  };
})();
