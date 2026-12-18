/* «الأدعية» and «الأذكار» (the owner, Dec 18 2026): two tabs of the settings, each with the reader's own lists —
   «أدعيتي» / «أذكاري» and lists he makes himself — and a library to add from. He adds, writes his own, deletes and
   puts them in his order: the lists are his, not a set handed to him.

   The library: data/adhkar/quran.json (the Quran's duas, their text taken word for word from the Mushaf's pages by
   tools/adhkar_quran.py); the Sunnah's duas and the adhkar follow, each from its source with its grading (the two
   Sahihs, or al-Albani's grading quoted).
   The lists: lt_adhkar, synced with the account (js/sync.js, kind 'adhkar'):
     { d: [ {id, n, it: [ {r: libraryId} | {id, tx} ]} ], z: [...] }   d = the duas, z = the adhkar; the first list of
   each is the default one («أدعيتي» / «أذكاري»).
   LtAdhkar.ui(el, 'd' | 'z')                                                                              */
(function () {
  if (window.LtAdhkar) return;
  var KEY = 'lt_adhkar';
  var get = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  var put = function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var uid = function () { return 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); };
  var DIG = function (n) { return String(n).replace(/[0-9]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[d]; }); };
  var T = {
    d: { mine: 'أدعيتي', lib: 'مكتبة الأدعية' },
    z: { mine: 'أذكاري', lib: 'مكتبة الأذكار' }
  };
  var SEC = { 'نب': 'أدعية الأنبياء في القرآن', 'قر': 'أدعية أخرى من القرآن', 'سن': 'أدعية من السنة' };

  function load() {
    var v = null; try { v = JSON.parse(get(KEY) || 'null'); } catch (e) {}
    if (!v || typeof v !== 'object') v = {};
    ['d', 'z'].forEach(function (k) {
      if (!Array.isArray(v[k]) || !v[k].length) v[k] = [{ id: 'my', n: T[k].mine, it: [] }];
    });
    return v;
  }
  function save(v) {
    put(KEY, JSON.stringify(v));
    if (window.LtSync && window.LtSync.touch) window.LtSync.touch('adhkar');
  }

  // the library, fetched once
  var LIB = null, libP = null;
  function lib() {
    if (LIB) return Promise.resolve(LIB);
    var j = function (u) { return fetch(u).then(function (r) { return r.json(); }).catch(function () { return []; }); };
    if (!libP) libP = Promise.all([j('/data/adhkar/quran.json?v=1'), j('/data/adhkar/sunnah.json?v=4'), j('/data/adhkar/adhkar.json?v=7')]).then(function (a) {
      LIB = { d: a[0].map(function (x) { x.k = 'q'; return x; }).concat(a[1]), z: (a[2] && a[2].it) || [] };
      if (a[2] && a[2].sec) Object.keys(a[2].sec).forEach(function (k) { SEC[k] = a[2].sec[k]; });
      LIB.by = {}; LIB.d.concat(LIB.z).forEach(function (x) { LIB.by[x.id] = x; });
      return LIB;
    }).catch(function () { libP = null; return { d: [], z: [], by: {} }; });
    return libP;
  }
  // the meta lines (the owner, Dec 18 2026): each a label in gold and its text, ending with a full stop
  var dot = function (t) { t = String(t).trim(); return /[.!؟?»)\]]$/.test(t) ? t : t + '.'; };
  function meta(x) {
    var L = [];
    if (x.who) L.push(['', x.who]);
    if (x.k === 'q' && x.a) L.push(['المصدر:', x.sn + ' ' + DIG(x.a[0]) + (x.a[1] !== x.a[0] ? '–' + DIG(x.a[1]) : '')]);
    else if (x.src) L.push(['المصدر:', x.src]);
    if (x.gr) L.push(['الحكم:', x.gr]);
    if (x.n) L.push(['العدد:', x.n]);
    return L.length ? '<div class="ad-meta">' + L.map(function (p) {
      return '<span>' + (p[0] ? '<b>' + p[0] + '</b> ' : '') + esc(dot(p[1])) + '</span>'; }).join('') + '</div>' : '';
  }
  // a card: a strip at its head (number, title, and a box to tick), the text (Naskh; the Quran in the Mushaf's font)
  // ending with a full stop, then the meta under a thin line
  function card(x, extra, o) {
    o = o || {};
    var q = x.k === 'q', tx = q ? '﴿' + esc(x.tx) + '﴾' : esc(dot(x.tx));
    var strip = (o.num || x.ti || o.box) ? '<div class="ad-chd"><span class="ad-cht">' + (o.num ? '<span class="ad-cn">' + o.num + '</span>' : '') +
      (x.ti ? '<span>' + esc(x.ti) + ':</span>' : '') + '</span>' + (o.box || '') + '</div>' : '';
    return strip + '<div class="ad-cbody"><div class="ad-tx' + (q ? ' q' : '') + '">' + tx + '</div>' + meta(x) + (extra || '') + '</div>';
  }
  // the count of a kind, in Arabic agreement
  function count(n, z) {
    var w = z ? ['ذكر واحد', 'ذكران', 'أذكار', 'ذكرًا'] : ['دعاء واحد', 'دعاءان', 'أدعية', 'دعاءً'];
    return n === 1 ? w[0] : n === 2 ? w[1] : DIG(n) + ' ' + (n <= 10 ? w[2] : w[3]);
  }

  function ui(el, k) {
    var V = load(), cur = 'my', inList = false, menu = false, libOn = false, sort = false, writing = false, open = null, pick = false, sel = null, picked = {}, kTop = 0, jump = null;
    el.classList.add('ad-root');
    var L = function () { return V[k].filter(function (l) { return l.id === cur; })[0] || V[k][0]; };
    function draw() {
      lib().then(function (B) {
        var lists = V[k], has = B[k].length > 0;
        // one bar (the owner, Dec 18 2026), from the right: the library, the lists («أذكاري»), and in «الأذكار» the
        // counter; it stays at the top, and each opens its own content under it. The lists show as rows (a person keeps a
        // few), with «قائمة جديدة…» under them; a row opens its list.
        var dz = el.parentNode && el.parentNode.querySelector(':scope > .bk-msitem'), hasDz = k === 'z' && dz && !dz.hidden;
        if (el.parentNode) el.parentNode.classList.toggle('ad-hasdz', !!hasDz);
        var h = '<div class="ad-chips">' + (has ? '<button type="button" class="ad-chip ad-libb' + (libOn ? ' on' : '') + '">' + esc(T[k].lib) + '</button>' : '') +
          '<button type="button" class="ad-chip ad-mine' + (libOn ? '' : ' on') + '">' + esc(T[k].mine) + '</button>' +
          (hasDz ? '<button type="button" class="ad-chip ad-dz">' + esc(dz.textContent.trim()) + '</button>' : '') + '</div>';
        if (libOn) h += libHtml(B);
        else if (!inList) h += lists.map(function (l) {
            return '<button type="button" class="ad-lrow2" data-l="' + esc(l.id) + '"><span class="ad-kt">' + esc(l.n) + ' <span class="ad-kc">(' + DIG(l.it.length) + ')</span></span><span class="ad-kar" aria-hidden="true">‹</span></button>';
          }).join('') + '<button type="button" class="ad-wbtn ad-new">قائمة جديدة…</button>';
        else h += '<div class="ad-head"><div class="ad-hrow"><button type="button" class="ad-back ad-back-list"><span aria-hidden="true">→</span> رجوع</button><span class="ad-htitle">' + esc(L().n) + ':</span></div></div>' + listHtml(B);
        var sc = el.closest('.bk-msheet'), top = sc ? sc.scrollTop : 0;
        el.innerHTML = h;
        wire(B);
        if (sc) { if (jump === 'top') { var r = el.getBoundingClientRect(), sr = sc.getBoundingClientRect(); sc.scrollTop = top + r.top - sr.top - (parseFloat(getComputedStyle(sc).getPropertyValue('--mshh')) || 0) - (parseFloat(getComputedStyle(sc).getPropertyValue('--mstabh')) || 0); } else sc.scrollTop = jump === null ? top : jump; jump = null; }
      });
    }
    function listHtml(B) {
      var l = L(), h = '';
      if (l.it.length) h += '<div class="ad-tools"><button type="button" class="ad-sort' + (sort ? ' on' : '') + '">ترتيب</button></div>';
      h += l.it.map(function (it, i) {
        var x = it.r ? B.by[it.r] : { tx: it.tx };
        if (!x) return '';
        var ctl = sort ? '<div class="ad-ctl"><button type="button" class="ad-up" data-i="' + i + '" aria-label="↑"' + (i ? '' : ' disabled') + '>↑</button>' +
          '<button type="button" class="ad-dn" data-i="' + i + '" aria-label="↓"' + (i < l.it.length - 1 ? '' : ' disabled') + '>↓</button>' +
          '<button type="button" class="ad-del" data-i="' + i + '">حذف</button></div>' : '';
        return '<div class="ad-item">' + card(x, ctl) + '</div>';
      }).join('');
      if (writing) h += '<div class="ad-write"><textarea class="ad-wtx" rows="4"></textarea><div class="ad-wacts"><button type="button" class="ad-wsave">حفظ</button></div></div>';
      else h += '<button type="button" class="ad-wbtn">كتابة ذكر أو دعاء</button>';
      if (sort && l.id !== 'my') h += '<button type="button" class="ad-ldel">حذف «' + esc(l.n) + '»</button>';
      return h;
    }
    // the library (the owner, Dec 18 2026): a numbered list of its kinds, each a plain row with its count; a kind opens
    // on its own, with «رجوع» back to the kinds, and in its head «إضافة بالتحديد» (boxes to tick, then «إضافة إلى…»)
    // and «إضافة الكل»; the library itself has «رجوع» back to the list
    function libHtml(B) {
      var secs = [], by = {};
      B[k].forEach(function (x) { if (!by[x.sec]) { by[x.sec] = []; secs.push(x.sec); } by[x.sec].push(x); });
      var opts = V[k].map(function (l) { return '<option value="' + esc(l.id) + '">' + esc(l.n) + '</option>'; }).join('');
      var head = function (c, title, end) { return '<div class="ad-head"><div class="ad-hrow"><button type="button" class="ad-back ' + c + '"><span aria-hidden="true">→</span> رجوع</button>' +
        '<span class="ad-htitle">' + title + '</span>' + (end ? '<span class="ad-hcount">' + end + '</span>' : '') + '</div></div>'; };
      if (!open || !by[open]) {
        return secs.map(function (sc, si) {
          return '<button type="button" class="ad-krow" data-sec="' + esc(sc) + '"><span class="ad-kn">' + DIG(si + 1) + '</span>' +
            '<span class="ad-kt">' + esc(SEC[sc] || sc) + ' <span class="ad-kc">(' + DIG(by[sc].length) + ')</span></span><span class="ad-kar" aria-hidden="true">‹</span></button>';
        }).join('');
      }
      // an open kind (the owner, Dec 18 2026): «اختيار الكل» ticks every item, and some can then be unticked; «اختيار بالتحديد»
      // clears them to tick by hand; nothing is added until «إضافة (n) إلى…»
      var sc = open, items = by[sc], lastWho = '', n = items.filter(function (x) { return picked[x.id]; }).length;
      var mode = n && n === items.length ? 'all' : sel;
      var h = head('ad-back-kind', esc(SEC[sc] || sc) + ':', count(items.length, k === 'z')) +
        '<div class="ad-sel"><button type="button" class="ad-opt' + (mode === 'all' ? ' on' : '') + '" data-m="all"><i></i>اختيار الكل</button>' +
        '<button type="button" class="ad-opt' + (mode === 'pick' ? ' on' : '') + '" data-m="pick"><i></i>اختيار بالتحديد</button></div><div class="ad-kind on">';
      h += items.map(function (x, i) {
        var whoHead = x.sec === 'نب' && x.who !== lastWho; lastWho = x.who;
        var ins = V[k].filter(function (l) { return l.it.some(function (it) { return it.r === x.id; }); });
        return (whoHead ? '<div class="ad-who">' + esc(x.who) + ':</div>' : '') +
          '<label class="ad-item pk' + (picked[x.id] ? ' on' : '') + '">' +
          card(x.sec === 'نب' ? { k: x.k, tx: x.tx, sn: x.sn, a: x.a } : x, ins.length ? '<div class="ad-inl">✓ ' + esc(ins.map(function (l) { return l.n; }).join('، ')) + '</div>' : '',
            { num: DIG(i + 1), box: '<input type="checkbox" class="ad-box" data-r="' + esc(x.id) + '"' + (picked[x.id] ? ' checked' : '') + '>' }) + '</label>';
      }).join('');
      h += '<div class="ad-pickbar"' + (n ? '' : ' hidden') + '><label class="ad-all ad-pickadd"><span>إضافة (<b class="ad-pn">' + DIG(n) + '</b>) إلى…</span><select data-sec="' + esc(sc) + '"><option value=""></option>' + opts + '</select></label></div>';
      return h + '</div>';
    }
    function wire(B) {
      el.querySelectorAll('.ad-lrow2[data-l]').forEach(function (b) { b.onclick = function () { cur = b.dataset.l; inList = true; sort = false; writing = false; jump = 'top'; draw(); }; });
      var mi = el.querySelector('.ad-mine'); if (mi) mi.onclick = function () { libOn = false; inList = false; open = null; sel = null; picked = {}; sort = false; writing = false; draw(); };
      var dzb = el.querySelector('.ad-dz'); if (dzb) dzb.onclick = function () { var d = el.parentNode.querySelector(':scope > .bk-msitem'); if (d) d.click(); };
      var bli = el.querySelector('.ad-back-list'); if (bli) bli.onclick = function () { inList = false; sort = false; writing = false; draw(); };
      var nb = el.querySelector('.ad-new');
      if (nb) nb.onclick = function () {
        if (!window.LtAsk) return;
        window.LtAsk.text('قائمة جديدة…').then(function (n) {
          n = (n || '').trim(); if (!n) return;
          var l = { id: uid(), n: n, it: [] }; V[k].push(l); save(V); cur = l.id; inList = true; libOn = false; draw();
        });
      };
      var lb = el.querySelector('.ad-libb'); if (lb) lb.onclick = function () { libOn = true; inList = false; open = null; pick = false; sort = false; writing = false; draw(); };
      var sb = el.querySelector('.ad-sort'); if (sb) sb.onclick = function () { sort = !sort; draw(); };
      el.querySelectorAll('.ad-up, .ad-dn').forEach(function (b) { b.onclick = function () {
        var it = L().it, i = +b.dataset.i, j = b.classList.contains('ad-up') ? i - 1 : i + 1;
        if (j < 0 || j >= it.length) return; var t = it[i]; it[i] = it[j]; it[j] = t; save(V); draw();
      }; });
      el.querySelectorAll('.ad-del').forEach(function (b) { b.onclick = function () { L().it.splice(+b.dataset.i, 1); save(V); draw(); }; });
      var ld = el.querySelector('.ad-ldel');
      if (ld) ld.onclick = function () {
        var l = L(), go = function () { V[k] = V[k].filter(function (x) { return x !== l; }); cur = 'my'; inList = false; sort = false; save(V); draw(); };
        if (window.LtAsk) window.LtAsk.confirm('حذف «' + l.n + '»؟', { danger: true }).then(function (ok) { if (ok) go(); }); else go();
      };
      var wb = el.querySelector('.ad-wbtn'); if (wb) wb.onclick = function () { writing = true; draw(); setTimeout(function () { var t = el.querySelector('.ad-wtx'); if (t) t.focus(); }, 50); };
      var ws = el.querySelector('.ad-wsave');
      if (ws) ws.onclick = function () {
        var t = el.querySelector('.ad-wtx'), v = t ? t.value.trim() : '';
        writing = false; if (v) { L().it.push({ id: uid(), tx: v }); save(V); } draw();
      };
      var addTo = function (lid, ids) {
        var l = V[k].filter(function (x) { return x.id === lid; })[0]; if (!l) return;
        ids.forEach(function (r) { if (!l.it.some(function (it) { return it.r === r; })) l.it.push({ r: r }); });
        save(V);
      };

      el.querySelectorAll('.ad-pickadd select').forEach(function (s) { s.onchange = function () {
        var ids = B[k].filter(function (x) { return x.sec === s.dataset.sec && picked[x.id]; }).map(function (x) { return x.id; });
        if (!ids.length) { s.value = ''; return; }
        addTo(s.value, ids); sel = null; picked = {}; draw();
      }; });
      el.querySelectorAll('.ad-opt').forEach(function (b) { b.onclick = function () {
        sel = b.dataset.m; picked = {};
        if (sel === 'all') B[k].forEach(function (x) { if (x.sec === open) picked[x.id] = true; });
        draw();
      }; });
      el.querySelectorAll('.ad-krow').forEach(function (b) { b.onclick = function () { var sc = el.closest('.bk-msheet'); kTop = sc ? sc.scrollTop : 0; open = b.dataset.sec; sel = null; picked = {}; jump = 'top'; draw(); }; });
      var bk = el.querySelector('.ad-back-kind'); if (bk) bk.onclick = function () { open = null; sel = null; picked = {}; jump = kTop; draw(); };
      var bl = el.querySelector('.ad-back-lib'); if (bl) bl.onclick = function () { libOn = false; open = null; jump = 'top'; draw(); };
      el.querySelectorAll('.ad-box').forEach(function (c) { c.onchange = function () {
        picked[c.dataset.r] = c.checked; if (!sel) sel = 'pick'; c.closest('.ad-item').classList.toggle('on', c.checked);
        var all = el.querySelectorAll('.ad-box'), n = 0; all.forEach(function (x) { if (x.checked) n++; });
        var bar = el.querySelector('.ad-pickbar'); if (bar) { bar.hidden = !n; bar.querySelector('.ad-pn').textContent = DIG(n); }
        el.querySelectorAll('.ad-opt').forEach(function (o) { o.classList.toggle('on', o.dataset.m === (n && n === all.length ? 'all' : sel)); });
      }; });
      el.querySelectorAll('.ad-add select').forEach(function (s) { s.onchange = function () {
        var l = V[k].filter(function (x) { return x.id === s.value; })[0]; if (!l) return;
        if (!l.it.some(function (it) { return it.r === s.dataset.r; })) { l.it.push({ r: s.dataset.r }); save(V); }
        draw();
      }; });
    }
    if (k === 'z' && window.MutationObserver) setTimeout(function () { var d = el.parentNode && el.parentNode.querySelector(':scope > .bk-msitem');
      if (d) new MutationObserver(function () { draw(); }).observe(d, { attributes: true, attributeFilter: ['hidden'] }); }, 0);
    window.addEventListener('lt-sync', function () { if (el.isConnected) { V = load(); draw(); } });
    draw();
  }
  window.LtAdhkar = { ui: ui };
})();
