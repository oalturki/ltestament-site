/* Site-wide settings controlled from the admin panel (table public.site_settings):
   - dev_banner: { show: bool }                     -> the "under development" banner
   - social:     { x: {url, show}, youtube: {...} } -> icons in the footer
   The last known settings are cached in localStorage and applied immediately, to avoid a flash. */
// inside the iPhone app (the native shell shows the site to the screen's edges): the page is told to cover the whole
// screen, so its own safe-area margins keep the bars clear of the status bar and the home indicator (the owner,
// Dec 7 2026: the top bar sat under the clock). In Safari nothing changes
(function () {
  try {
    var app = !!(window.Capacitor) || /[?&]src=ios\b/.test(location.search);
    if (app) sessionStorage.setItem('lt_app', '1'); else app = sessionStorage.getItem('lt_app') === '1';
    if (!app) return;
    document.documentElement.classList.add('lt-app');
    // the way back to the Mushaf from the site's other pages, which the app opens in its own view (the owner, Dec 10 2026:
    // there was none — the app had to be closed). The Mushaf of the page's language
    if (!/\/book\/|\/admin\//.test(location.pathname)) {
      var put = function () {
        if (document.querySelector('.lt-appback')) return;
        var lg = (location.pathname.match(/^\/(en|fr|es|ru|ur)\//) || [])[1];
        var a = document.createElement('a'); a.className = 'lt-appback'; a.href = (lg ? '/' + lg : '') + '/book/?src=ios'; a.setAttribute('aria-label', 'المصحف');
        a.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5z"/><path d="M12 6.5v13"/></svg>';
        a.style.cssText = 'position:fixed;z-index:2147483000;left:calc(14px + env(safe-area-inset-left));bottom:calc(18px + env(safe-area-inset-bottom));width:54px;height:54px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:#b8892e;color:#fff;box-shadow:0 4px 14px rgba(0,0,0,.35);text-decoration:none';
        document.body.appendChild(a);
      };
      if (document.body) put(); else document.addEventListener('DOMContentLoaded', put);
    }
    var m = document.querySelector('meta[name="viewport"]');
    if (m && !/viewport-fit/.test(m.content)) m.content += ', viewport-fit=cover';
  } catch (e) {}
})();
// no text cursor anywhere but where one types (a tap on text, or caret browsing, would show one)
(function () {
  try {
    var st = document.createElement('style');
    st.textContent = 'body{caret-color:transparent}input,textarea,select,[contenteditable]:not([contenteditable="false"]){caret-color:auto}';
    (document.head || document.documentElement).appendChild(st);
  } catch (e) {}
})();
(function () {
  var URL = 'https://nikwwjswwlwcqekbnpzq.supabase.co/rest/v1/site_settings?select=key,value';
  var KEY = 'sb_publishable_k8fRjG4b4EMj5TH9yXR3qQ_w-fqi76l';
  var CACHE = 'lt_site_settings_v1';
  var lang = (document.documentElement.lang || 'ar').slice(0, 2);

  var NAMES = { x: 'X', youtube: 'YouTube', telegram: 'Telegram', instagram: 'Instagram',
                tiktok: 'TikTok', facebook: 'Facebook', whatsapp: 'WhatsApp' };
  var FOLLOW = { ar: 'تابعنا على', en: 'Follow us on', ur: 'ہمیں فالو کریں:', fr: 'Suivez-nous sur',
                 es: 'Síguenos en', ru: 'Мы в' };
  var P = 'viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="currentColor"';
  var ICONS = {
    x: '<svg ' + P + '><path d="M18.9 2H22l-6.8 7.8L23 22h-6.1l-4.8-6.3L6.6 22H3.5l7.3-8.3L1 2h6.3l4.3 5.7L18.9 2zm-1.1 18h1.7L6.3 3.9H4.5L17.8 20z"/></svg>',
    youtube: '<svg ' + P + '><path d="M23 7.2a3 3 0 0 0-2.1-2.1C19 4.6 12 4.6 12 4.6s-7 0-8.9.5A3 3 0 0 0 1 7.2 31 31 0 0 0 .5 12 31 31 0 0 0 1 16.8a3 3 0 0 0 2.1 2.1c1.9.5 8.9.5 8.9.5s7 0 8.9-.5a3 3 0 0 0 2.1-2.1 31 31 0 0 0 .5-4.8 31 31 0 0 0-.5-4.8zM9.8 15.1V8.9L15.6 12l-5.8 3.1z"/></svg>',
    telegram: '<svg ' + P + '><path d="M21.9 4.3 18.6 20c-.2 1.1-.9 1.4-1.8.9l-5-3.7-2.4 2.3c-.3.3-.5.5-1 .5l.4-5.1 9.2-8.3c.4-.4-.1-.6-.6-.2L6 13.6 1.1 12c-1.1-.3-1.1-1.1.2-1.6L20.5 3c.9-.3 1.7.2 1.4 1.3z"/></svg>',
    instagram: '<svg ' + P + '><path d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0 8.2a3.2 3.2 0 1 1 0-6.4 3.2 3.2 0 0 1 0 6.4zM17.3 5.5a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4zM12 1.5c-2.9 0-3.2 0-4.3.1C3.2 1.8 1.8 3.2 1.6 7.7 1.5 8.8 1.5 9.1 1.5 12s0 3.2.1 4.3c.2 4.5 1.6 5.9 6.1 6.1 1.1.1 1.4.1 4.3.1s3.2 0 4.3-.1c4.5-.2 5.9-1.6 6.1-6.1.1-1.1.1-1.4.1-4.3s0-3.2-.1-4.3c-.2-4.5-1.6-5.9-6.1-6.1-1.1-.1-1.4-.1-4.3-.1zm0 1.9c2.8 0 3.2 0 4.3.1 3.3.2 4.1 1.1 4.2 4.2.1 1.1.1 1.5.1 4.3s0 3.2-.1 4.3c-.1 3.1-.9 4-4.2 4.2-1.1.1-1.5.1-4.3.1s-3.2 0-4.3-.1c-3.3-.2-4.1-1.1-4.2-4.2-.1-1.1-.1-1.5-.1-4.3s0-3.2.1-4.3c.1-3.1.9-4 4.2-4.2 1.1-.1 1.5-.1 4.3-.1z"/></svg>',
    tiktok: '<svg ' + P + '><path d="M16.6 1.5h-3.7v14.2a3.1 3.1 0 1 1-2.2-3V8.9a6.8 6.8 0 1 0 5.9 6.8V8.5a8.4 8.4 0 0 0 4.9 1.6V6.4a4.9 4.9 0 0 1-4.9-4.9z"/></svg>',
    facebook: '<svg ' + P + '><path d="M22.5 12A10.5 10.5 0 1 0 10.4 22.4v-7.3H7.7V12h2.7V9.7c0-2.6 1.6-4.1 4-4.1 1.1 0 2.3.2 2.3.2v2.6h-1.3c-1.3 0-1.7.8-1.7 1.6V12h2.9l-.5 3.1h-2.4v7.3A10.5 10.5 0 0 0 22.5 12z"/></svg>',
    whatsapp: '<svg ' + P + '><path d="M12 1.5A10.4 10.4 0 0 0 3 17.2L1.5 22.5l5.4-1.4A10.4 10.4 0 1 0 12 1.5zm0 19a8.6 8.6 0 0 1-4.4-1.2l-.3-.2-3.2.8.9-3.1-.2-.3A8.6 8.6 0 1 1 12 20.5zm4.7-6.4c-.3-.1-1.5-.8-1.8-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.6.1a7 7 0 0 1-3.5-3c-.3-.5.3-.4.8-1.3.1-.2 0-.3 0-.5l-.8-1.9c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7.5-.1 1.5-.6 1.8-1.2.2-.6.2-1.1.1-1.2l-.6-.3z"/></svg>'
  };

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function safeUrl(u) { return /^https:\/\/[^\s"<>]+$/.test(u || '') ? u : null; }

  function apply(s) {
    if (!s) return;
    // Development banner
    var showBanner = !(s.dev_banner && s.dev_banner.show === false);
    document.documentElement.classList.toggle('no-dev-banner', !showBanner);
    // Social links in the footer
    var box = document.querySelector('[data-social]');
    if (box) {
      var html = '';
      var social = s.social || {};
      Object.keys(ICONS).forEach(function (id) {
        var it = social[id], url = it && it.show && safeUrl(it.url);
        if (!url) return;
        var label = (FOLLOW[lang] || FOLLOW.en) + ' ' + NAMES[id];
        html += '<a href="' + esc(url) + '" target="_blank" rel="noopener me" aria-label="' + esc(label) + '" title="' + esc(label) + '">' + ICONS[id] + '</a>';
      });
      box.innerHTML = html;
      box.hidden = !html;
    }
  }

  /* ---------- Anonymous interaction counter (no IP, no identity; daily totals only) ---------- */
  var LANGS = ['ar', 'en', 'ur', 'fr', 'es', 'ru'];
  var tl = LANGS.indexOf(lang) >= 0 ? lang : 'ar';
  function track(event, detail) {
    try {
      fetch('https://nikwwjswwlwcqekbnpzq.supabase.co/rest/v1/rpc/track_event', {
        method: 'POST', keepalive: true,
        headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_event: event, p_lang: tl, p_detail: String(detail || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40) })
      }).catch(function () {});
    } catch (e) {}
  }
  window.ltTrack = track;
  var path = location.pathname.replace(/^\/(en|ur|fr|es|ru)\//, '/');
  var page = /^\/ask\//.test(path) ? 'ask' : /^\/feedback\//.test(path) ? 'feedback' : /^\/book\//.test(path) ? 'book' : 'home';
  try {
    if (!sessionStorage.getItem('lt_session')) {
      sessionStorage.setItem('lt_session', '1'); track('session', page);
      // the visit's country, once a session: Cloudflare names it (/cdn-cgi/trace, «loc=SA»); only the two letters are
      // kept, counted by day — never the address (the owner, Dec 6 2026: are the visits ours, or from abroad?)
      fetch('/cdn-cgi/trace').then(function (r) { return r.text(); }).then(function (t) {
        var m = /(?:^|\n)loc=([A-Z0-9]{2})/.exec(t); if (!m) return;
        return fetch('https://nikwwjswwlwcqekbnpzq.supabase.co/rest/v1/rpc/track_country', {
          method: 'POST', keepalive: true,
          headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify({ p_country: m[1], p_lang: tl, p_page: page })
        });
      }).catch(function () {});
    }
  } catch (e) {}
  track('view', page);
  function wrap(name, before) {
    var fn = window[name];
    if (typeof fn !== 'function') return;
    window[name] = function () { try { before.apply(null, arguments); } catch (e) {} return fn.apply(this, arguments); };
  }
  wrap('openModal', function (key) { track('modal', key); });
  wrap('openReader', function () { track('reader_open'); });
  wrap('loadSurah', function () { var s = document.getElementById('surahSelect'); if (s && s.value) track('surah', s.value); });
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a');
    if (!a) return;
    if (a.closest('.lang-switch')) {
      var m = (a.getAttribute('href') || '').match(/^\/(en|ur|fr|es|ru)?\/?/);
      track('lang_switch', (m && m[1]) || 'ar');
    } else if (a.closest('[data-social]')) {
      track('social_click', (a.getAttribute('aria-label') || '').split(' ').pop());
    }
  }, true);

  var cached = null;
  try { cached = JSON.parse(localStorage.getItem(CACHE) || 'null'); } catch (e) {}
  apply(cached);

  fetch(URL, { headers: { apikey: KEY, Authorization: 'Bearer ' + KEY } })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (rows) {
      if (!rows) return;
      var s = {};
      rows.forEach(function (r) { s[r.key] = r.value; });
      apply(s);
      try { localStorage.setItem(CACHE, JSON.stringify(s)); } catch (e) {}
    })
    .catch(function () {});
})();

/* site search (js/search.js): the 🔍 button in the header and its panel */
(function () {
  if (document.querySelector('script[src="/js/search.js"]')) return;
  var s = document.createElement('script');
  s.src = '/js/search.js'; s.defer = true;
  document.head.appendChild(s);
})();

/* Deep links into the home page from the site search: /#m=<key> opens that verse window
   (openModal, defined on the home page); /#<section> scrolls as usual. */
(function () {
  function go() {
    var m = location.hash.match(/^#m=(\w+)$/);
    if (!m || typeof window.openModal !== 'function') return;
    try {
      var card = document.querySelector('[onclick="openModal(\'' + m[1] + '\')"]');
      if (card) card.scrollIntoView({ block: 'center' });
      window.openModal(m[1]);
      history.replaceState(null, '', location.pathname + location.search);   // closing the window leaves a clean address
    } catch (e) {}
  }
  window.addEventListener('hashchange', go);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
})();
