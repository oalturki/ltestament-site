/* Inside the iPhone app, the way back to the Mushaf from the site's other pages (the owner, Dec 10 2026: the app opens
   them in its own view, and there was no way back but to close it). A round button with the Mushaf at the lower left,
   to the Mushaf of the page's language. Nothing in Safari. (js/site.js does the same on the pages that load it.) */
(function () {
  try {
    var app = !!(window.Capacitor) || /[?&]src=ios\b/.test(location.search);
    if (app) sessionStorage.setItem('lt_app', '1'); else app = sessionStorage.getItem('lt_app') === '1';
    if (!app || /\/book\/|\/admin\//.test(location.pathname)) return;
    var put = function () {
      if (document.querySelector('.lt-appback')) return;
      var lg = (location.pathname.match(/^\/(en|fr|es|ru|ur)\//) || [])[1];
      var a = document.createElement('a'); a.className = 'lt-appback'; a.href = (lg ? '/' + lg : '') + '/book/?src=ios'; a.setAttribute('aria-label', 'المصحف');
      a.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5z"/><path d="M12 6.5v13"/></svg>';
      a.style.cssText = 'position:fixed;z-index:2147483000;left:calc(14px + env(safe-area-inset-left));bottom:calc(18px + env(safe-area-inset-bottom));width:54px;height:54px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:#b8892e;color:#fff;box-shadow:0 4px 14px rgba(0,0,0,.35);text-decoration:none';
      document.body.appendChild(a);
    };
    if (document.body) put(); else document.addEventListener('DOMContentLoaded', put);
  } catch (e) {}
})();
