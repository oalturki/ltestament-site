/* Copy and share verses (the owner, Dec 6 2026): from a long press on a word in the Mushaf. The reader picks the
   verses (from / to), the script — the Mushaf's own (Uthmani), the plain script with its vowels, or without them —
   and what goes with them: the surah and verse numbers, the translation (other languages), the Mushaf's link.
   Copied as text, shared as text, or shared as a picture in the Mushaf's script (the Uthmani script copied as text
   shows broken in apps whose fonts lack it; the picture keeps it whole). The choices are kept for next time.
   Data: /data/mushaf/p<N>.json (the Uthmani words), /data/text-simple/<s>.json, /data/tr/<key>/<s>.json,
   /data/quran-pages.json. Opened by js/book.js: LtShare.open({s, a, lang, name, arName}). */
(function () {
  var L = {
    ar: { t: 'نسخ الآيات ومشاركتها', from: 'من آية', to: 'إلى آية', sc: 'الرسم', uth: 'العثماني', iml: 'الإملائي بالتشكيل', bare: 'الإملائي بلا تشكيل',
          ref: 'اسم السورة ورقم الآية', tr: 'الترجمة', link: 'رابط المصحف', copy: 'نسخ', share: 'مشاركة', img: 'صورة', ok: 'نُسخت الآيات', site: 'مصحف العهد الأخير' },
    en: { t: 'Copy and share verses', from: 'From verse', to: 'To verse', sc: 'Script', uth: 'Uthmani (Mushaf)', iml: 'Plain, with vowels', bare: 'Plain, no vowels',
          ref: 'Surah and verse number', tr: 'Translation', link: 'Link to the Mushaf', copy: 'Copy', share: 'Share', img: 'Image', ok: 'Verses copied', site: 'The Quran — The Last Testament' },
    fr: { t: 'Copier et partager des versets', from: 'Du verset', to: 'Au verset', sc: 'Écriture', uth: 'Othmanienne (Moushaf)', iml: 'Simple, vocalisée', bare: 'Simple, sans voyelles',
          ref: 'Sourate et numéro du verset', tr: 'Traduction', link: 'Lien vers le Moushaf', copy: 'Copier', share: 'Partager', img: 'Image', ok: 'Versets copiés', site: 'Le Coran — Le Dernier Testament' },
    es: { t: 'Copiar y compartir aleyas', from: 'Desde la aleya', to: 'Hasta la aleya', sc: 'Escritura', uth: 'Uzmaní (Mushaf)', iml: 'Simple, con vocales', bare: 'Simple, sin vocales',
          ref: 'Sura y número de aleya', tr: 'Traducción', link: 'Enlace al Mushaf', copy: 'Copiar', share: 'Compartir', img: 'Imagen', ok: 'Aleyas copiadas', site: 'El Corán — El Último Testamento' },
    ru: { t: 'Копировать и поделиться аятами', from: 'С аята', to: 'По аят', sc: 'Письмо', uth: 'Усмани (Мусхаф)', iml: 'Простое, с огласовками', bare: 'Простое, без огласовок',
          ref: 'Сура и номер аята', tr: 'Перевод', link: 'Ссылка на Мусхаф', copy: 'Копировать', share: 'Поделиться', img: 'Картинка', ok: 'Аяты скопированы', site: 'Коран — Последний Завет' },
    ur: { t: 'آیات کاپی اور شیئر کریں', from: 'آیت سے', to: 'آیت تک', sc: 'رسم الخط', uth: 'عثمانی (مصحف)', iml: 'املائی، اعراب کے ساتھ', bare: 'املائی، بغیر اعراب',
          ref: 'سورت اور آیت نمبر', tr: 'ترجمہ', link: 'مصحف کا لنک', copy: 'کاپی', share: 'شیئر', img: 'تصویر', ok: 'آیات کاپی ہو گئیں', site: 'قرآنِ مجید — آخری عہد نامہ' }
  };
  var TR = { en: 'english_saheeh', fr: 'french_montada', es: 'spanish_montada_latin', ru: 'russian_aboadel', ur: 'urdu_junagarhi' };
  var MAX = 40;                                       // verses in one share
  var cache = {};
  function get(u) { if (!cache[u]) { cache[u] = fetch(u).then(function (r) { if (!r.ok) throw r.status; return r.json(); }); cache[u].catch(function () { delete cache[u]; }); } return cache[u]; }
  function ar(n) { return String(n).replace(/[0-9]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[d]; }); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function load() { try { return JSON.parse(localStorage.getItem('lt_share') || '{}'); } catch (e) { return {}; } }
  function save(o) { try { localStorage.setItem('lt_share', JSON.stringify(o)); } catch (e) {} }
  var VOW = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/g;

  // the Uthmani words of the verses (from the Mushaf's own pages), {a: "words"}
  function uthmani(s, a1, a2) {
    return get('/data/quran-pages.json').then(function (m) {
      var pgs = [];
      m.pages.forEach(function (r, i) {
        var lo = r[0] * 1000 + r[1], hi = r[2] * 1000 + r[3];
        if (hi >= s * 1000 + a1 && lo <= s * 1000 + a2) pgs.push(i + 1);
      });
      return Promise.all(pgs.map(function (p) { return get('/data/mushaf/p' + p + '.json'); }));
    }).then(function (ds) {
      var out = {};
      ds.forEach(function (d) {
        (d.l || []).forEach(function (line) {
          if (line[0] !== 'a') return;
          line[2].forEach(function (w) {
            var k = w[1].split(':'), ss = +k[0], aa = +k[1];
            if (ss !== s || aa < a1 || aa > a2 || /^[٠-٩]+$/.test(w[2])) return;
            out[aa] = out[aa] ? out[aa] + ' ' + w[2] : w[2];
          });
        });
      });
      return out;
    });
  }

  function open(o) {
    var lang = L[o.lang] ? o.lang : 'en', T = L[lang], rtl = lang === 'ar' || lang === 'ur';
    var st = load(); if (!st.sc) st.sc = 'uth'; if (st.ref == null) st.ref = true; if (st.link == null) st.link = true; if (st.tr == null) st.tr = true;
    var ov = document.createElement('div'); ov.className = 'lt-shov';
    ov.innerHTML = '<div class="lt-sh" dir="' + (rtl ? 'rtl' : 'ltr') + '"><button type="button" class="lt-shx" aria-label="×">×</button><h3>' + esc(T.t) + '</h3>' +
      '<div class="lt-shr"><label>' + esc(T.from) + ' <select data-k="a1"></select></label><label>' + esc(T.to) + ' <select data-k="a2"></select></label></div>' +
      '<div class="lt-shr lt-shsc"><span>' + esc(T.sc) + ':</span>' + ['uth', 'iml', 'bare'].map(function (k) {
        return '<label><input type="radio" name="lt-sc" value="' + k + '"' + (st.sc === k ? ' checked' : '') + '> ' + esc(T[k]) + '</label>'; }).join('') + '</div>' +
      '<div class="lt-shr lt-shck"><label><input type="checkbox" data-k="ref"' + (st.ref ? ' checked' : '') + '> ' + esc(T.ref) + '</label>' +
        (TR[lang] ? '<label><input type="checkbox" data-k="tr"' + (st.tr ? ' checked' : '') + '> ' + esc(T.tr) + '</label>' : '') +
        '<label><input type="checkbox" data-k="link"' + (st.link ? ' checked' : '') + '> ' + esc(T.link) + '</label></div>' +
      '<div class="lt-shpv" dir="rtl" lang="ar">…</div>' +
      '<div class="lt-shb"><button type="button" data-do="copy">' + esc(T.copy) + '</button><button type="button" data-do="share">' + esc(T.share) + '</button><button type="button" data-do="img">' + esc(T.img) + '</button></div></div>';
    document.body.appendChild(ov);
    var q = function (x) { return ov.querySelector(x); }, pv = q('.lt-shpv'), s1 = q('[data-k="a1"]'), s2 = q('[data-k="a2"]');
    var shut = function () { ov.remove(); };
    ov.addEventListener('click', function (e) { if (e.target === ov) shut(); });
    q('.lt-shx').onclick = shut;
    var cur = { text: '', ayahs: [], trs: [], refTxt: '', url: '', rtlTr: lang === 'ur' };

    get('/data/quran-pages.json').then(function (m) {
      var n = m.verses[o.s - 1] || o.a, opts = '';
      for (var i = 1; i <= n; i++) opts += '<option value="' + i + '">' + (rtl ? ar(i) : i) + '</option>';
      s1.innerHTML = opts; s2.innerHTML = opts; s1.value = String(o.a); s2.value = String(o.a);
      build();
    });
    var fix = function (which) {
      var a1 = +s1.value, a2 = +s2.value;
      if (a2 < a1) { if (which === 'a1') s2.value = String(a1); else s1.value = String(a2); }
      if (+s2.value - +s1.value >= MAX) { if (which === 'a1') s2.value = String(+s1.value + MAX - 1); else s1.value = String(+s2.value - MAX + 1); }
    };
    s1.onchange = function () { fix('a1'); build(); };
    s2.onchange = function () { fix('a2'); build(); };
    ov.querySelectorAll('input').forEach(function (x) {
      x.onchange = function () {
        if (x.name === 'lt-sc') st.sc = x.value; else st[x.getAttribute('data-k')] = x.checked;
        save(st); build();
      };
    });

    function build() {
      var s = o.s, a1 = +s1.value, a2 = +s2.value, many = a2 > a1;
      var txtP = st.sc === 'uth' ? uthmani(s, a1, a2)
        : get('/data/text-simple/' + s + '.json').then(function (t) {
            var out = {}; for (var a = a1; a <= a2; a++) out[a] = st.sc === 'bare' ? (t[a - 1] || '').replace(VOW, '') : (t[a - 1] || ''); return out; });
      var trP = TR[lang] && st.tr ? get('/data/tr/' + TR[lang] + '/' + s + '.json').catch(function () { return []; }) : Promise.resolve(null);
      Promise.all([txtP, trP]).then(function (v) {
        var words = v[0], trs = v[1], ayahs = [];
        for (var a = a1; a <= a2; a++) ayahs.push((words[a] || '') + (many ? ' (' + ar(a) + ')' : ''));
        var range = a1 === a2 ? ar(a1) : ar(a1) + '–' + ar(a2);
        var refAr = '[' + o.arName + ': ' + range + ']';
        var refOther = '(' + o.name + ' ' + s + ':' + (a1 === a2 ? a1 : a1 + '-' + a2) + ')';
        var arabic = '﴿' + ayahs.join(' ') + '﴾' + (st.ref ? ' ' + refAr : '');
        var trLines = [];
        if (trs) for (var b = a1; b <= a2; b++) {
          var r = trs.filter(function (x) { return x.aya === b; })[0];
          if (r) trLines.push((many ? '(' + b + ') ' : '') + r.translation.replace(/\[\d+\]/g, '').replace(/\s{2,}/g, ' ').trim());
        }
        var p = 1;
        // the page the first verse is on, for the link
        get('/data/quran-pages.json').then(function (m) {
          m.pages.forEach(function (rr, i) { if (rr[0] * 1000 + rr[1] <= s * 1000 + a1) p = i + 1; });
          var base = lang === 'ar' ? '/book/' : '/' + lang + '/book/';
          cur.url = 'https://ltestament.com' + base + '#p=' + p;
          cur.ayahs = ayahs; cur.trs = trLines; cur.refTxt = st.ref ? (rtl ? refAr : refOther) : '';
          cur.text = arabic + (trLines.length ? '\n\n' + trLines.join('\n') + (st.ref && lang !== 'ar' ? ' ' + refOther : '') : '') +
            (st.link ? '\n\n' + T.site + '\n' + cur.url : '');
          pv.className = 'lt-shpv' + (st.sc === 'uth' ? ' uth' : '');
          pv.textContent = cur.text;
        });
      });
    }

    var toast = function (t) { var d = document.createElement('div'); d.className = 'bk-toast'; d.textContent = t; document.body.appendChild(d); setTimeout(function () { d.remove(); }, 1800); };
    q('[data-do="copy"]').onclick = function () {
      var done = function () { toast(T.ok); };
      if (navigator.clipboard) navigator.clipboard.writeText(cur.text).then(done, fallback); else fallback();
      function fallback() { var ta = document.createElement('textarea'); ta.value = cur.text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (e) {} ta.remove(); }
    };
    q('[data-do="share"]').onclick = function () {
      if (navigator.share) navigator.share({ text: cur.text }).catch(function () {});
      else q('[data-do="copy"]').onclick();
    };
    q('[data-do="img"]').onclick = function () {
      picture(cur, st, T).then(function (blob) {
        var f = new File([blob], 'ayah.png', { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [f] })) return navigator.share({ files: [f] }).catch(function () {});
        var u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = 'ayah.png'; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(u); }, 4000);
      });
    };
  }

  // the picture: the verses in the Mushaf's script on the Mushaf's paper, a gold frame, the reference and the site
  function picture(cur, st, T) {
    var W = 1080, P = 90, fam = st.sc === 'uth' ? '"KFGQPC Hafs"' : '"Amiri", "KFGQPC Hafs", serif';
    var fs = cur.ayahs.join(' ').length > 600 ? 40 : cur.ayahs.join(' ').length > 250 ? 48 : 58;
    return (document.fonts ? document.fonts.load(fs + 'px ' + fam) : Promise.resolve()).then(function () {
      var c = document.createElement('canvas'), x = c.getContext('2d');
      var wrap = function (text, font, width) {
        x.font = font; var lines = [], line = '';
        text.split(/\s+/).forEach(function (w) {
          var t = line ? line + ' ' + w : w;
          if (x.measureText(t).width > width && line) { lines.push(line); line = w; } else line = t;
        });
        if (line) lines.push(line); return lines;
      };
      var fA = fs + 'px ' + fam, fT = '30px -apple-system, "Segoe UI", sans-serif';
      var aL = wrap('﴿' + cur.ayahs.join(' ') + '﴾', fA, W - 2 * P);
      var tL = []; cur.trs.forEach(function (t) { tL = tL.concat(wrap(t, fT, W - 2 * P)); });
      var lh = fs * 1.9, H = P + aL.length * lh + (cur.refTxt ? 70 : 20) + (tL.length ? 30 + tL.length * 44 : 0) + (st.link ? 90 : 40) + P;
      c.width = W; c.height = Math.round(H);
      x.fillStyle = '#fbf6e9'; x.fillRect(0, 0, W, H);
      x.strokeStyle = '#c9a544'; x.lineWidth = 6; x.strokeRect(28, 28, W - 56, H - 56);
      x.lineWidth = 2; x.strokeRect(42, 42, W - 84, H - 84);
      x.fillStyle = '#2b2416'; x.textAlign = 'center'; x.direction = 'rtl';
      var y = P + fs * 1.3;
      x.font = fA; aL.forEach(function (l) { x.fillText(l, W / 2, y); y += lh; });
      if (cur.refTxt) { x.font = '34px "Amiri", serif'; x.fillStyle = '#8a6d1f'; x.fillText(cur.refTxt, W / 2, y); y += 70; }
      if (tL.length) {
        x.direction = cur.rtlTr ? 'rtl' : 'ltr'; x.font = fT; x.fillStyle = '#4a4232'; y += 10;
        tL.forEach(function (l) { x.fillText(l, W / 2, y); y += 44; });
      }
      if (st.link) { x.direction = st.urlOnly ? 'ltr' : 'rtl'; x.font = '28px -apple-system, "Segoe UI", sans-serif'; x.fillStyle = '#8a7a50'; x.fillText(st.urlOnly ? cur.url.replace(/^https:\/\//, '') : T.site + ' · ltestament.com', W / 2, H - P + 20); }
      return new Promise(function (res) { c.toBlob(res, 'image/png'); });
    });
  }

  /* quick copy from the search's results (the owner, Dec 14 2026): one verse, one tap — with vowels, without them, or
     a picture in the Mushaf's script; the verse, its surah and number, and the link only when asked (the link alone,
     without the Mushaf's name). prep() gathers it all when the menu opens, so the tap itself copies at once (Safari
     lets a page write to the clipboard or share only straight from the tap). */
  function quickPrep(o) {
    var s = o.s, a = o.a, lang = L[o.lang] ? o.lang : 'en';
    var base = lang === 'ar' ? '/book/' : '/' + lang + '/book/';
    var ref = '[' + o.arName + ': ' + ar(a) + ']', out = { ready: false };
    out.p = Promise.all([get('/data/text-simple/' + s + '.json'), get('/data/quran-pages.json'), uthmani(s, a, a)]).then(function (v) {
      var t = v[0][a - 1] || '', p = 1;
      v[1].pages.forEach(function (rr, i) { if (rr[0] * 1000 + rr[1] <= s * 1000 + a) p = i + 1; });
      out.url = 'https://ltestament.com' + base + '#p=' + p + '&a=' + s + ':' + a;
      out.iml = '﴿' + t + '﴾ ' + ref; out.bare = '﴿' + t.replace(VOW, '').replace(/\s{2,}/g, ' ').trim() + '﴾ ' + ref;
      out.cur = { ayahs: [v[2][a] || t], trs: [], refTxt: ref, url: out.url };
      out.ready = true; return out;
    });
    return out;
  }
  function copyText(txt) {
    return new Promise(function (ok) {
      var fb = function () { var ta = document.createElement('textarea'); ta.value = txt; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (e) {} ta.remove(); ok(); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(ok, fb); else fb();
    });
  }
  function quickText(q, kind, link) { return q[kind] + (link ? '\n' + q.url : ''); }
  function quickImg(q, link) {
    return picture(q.cur, { sc: 'uth', link: link, urlOnly: true }, {}).then(function (blob) {
      var f = new File([blob], 'ayah.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [f] })) return navigator.share({ files: [f] }).catch(function () {});
      var u = URL.createObjectURL(blob), el = document.createElement('a'); el.href = u; el.download = 'ayah.png'; document.body.appendChild(el); el.click(); el.remove();
      setTimeout(function () { URL.revokeObjectURL(u); }, 4000);
    });
  }

  window.LtShare = { open: open, prep: quickPrep, text: quickText, copy: copyText, img: quickImg };
})();
