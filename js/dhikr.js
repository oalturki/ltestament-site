/* عدّاد الأذكار (the owner, Dec 11 2026) — in «الصلوات والأذكار», the iPhone app.
   The phone is put down beside the reader; while it listens (the phone's own Arabic speech recognition, native
   dhikrStart/dhikrStop, text sent as «dhikr» events), each phrase of the list heard is counted; a tap on a phrase
   counts it too. The list is the reader's own: the usual adhkar to begin with, his own added, each with its number;
   reaching it, the phone gives a short buzz and the phrase turns green. Kept on the device (lt_dhikr).
   LtDhikr.mount(sec) */
(function () {
  var KEY = 'lt_dhikr';
  var BASE = [
    ['سبحان الله', 33], ['الحمد لله', 33], ['الله أكبر', 34], ['لا إله إلا الله', 100],
    ['لا حول ولا قوة إلا بالله', 100], ['لا إله إلا أنت سبحانك إني كنت من الظالمين', 100]
  ];
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var arN = function (n) { return String(n).replace(/[0-9]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[d]; }); };
  function load() {
    try { var o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (o && o.l && o.l.length) return o; } catch (e) {}
    return { l: BASE.map(function (b, i) { return { id: 'b' + i, t: b[0], goal: b[1], n: 0 }; }) };
  }
  function keep(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {} }
  // the words as heard: no marks, one form of alif, ya and ta marbuta, no «ال» doubled spaces
  function nz(s) {
    return ' ' + String(s).replace(/[ً-ٰٟـ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
      .replace(/[^ء-ي\s]/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  }
  // how many times each phrase is in a text (the longest first, each stretch counted once)
  function count(text, l) {
    var w = function (x) { return nz(x).replace(/ و(?=(ال|سبحان|لا |استغفر))/g, ' '); };   // «والحمد لله» is «الحمد لله»
    var t = w(text), out = {};
    l.slice().sort(function (a, b) { return nz(b.t).length - nz(a.t).length; }).forEach(function (d) {
      var p = w(d.t), n = 0, i;
      if (p.trim().length < 3) { out[d.id] = 0; return; }
      while ((i = t.indexOf(p)) >= 0) { n++; t = t.slice(0, i) + ' ' + t.slice(i + p.length - 1); }
      out[d.id] = n;
    });
    return out;
  }
  function plugin() {
    var C = window.Capacitor; if (!C) return null;
    return (C.Plugins && C.Plugins.PrayerAlarm) || (C.registerPlugin ? C.registerPlugin('PrayerAlarm') : null);
  }
  // only on an app that has the listening (from build 35)
  function canHear() {
    if (window.LtDhikr && window.LtDhikr.hear) return true;
    var C = window.Capacitor, h = C && C.PluginHeaders;
    if (!h) return false;
    var p = h.filter(function (x) { return x.name === 'PrayerAlarm'; })[0];
    return !!(p && p.methods && p.methods.some(function (m) { return m.name === 'dhikrStart'; }));
  }
  function buzz() { try { if (navigator.vibrate) navigator.vibrate(120); } catch (e) {} var C = window.Capacitor; if (C && C.Plugins && C.Plugins.Haptics) try { C.Plugins.Haptics.vibrate({ duration: 120 }); } catch (e) {} }

  function mount(sec) {
    var o = load(), on = false, seen = {}, sub = null, edit = false, last = null;
    var hear = canHear();
    // each phrase: its count in this sitting (n, set back to 0 by its own ↺), and all it was ever said (all, kept);
    // a number to reach or none; counted up, or down from the number to «تمّ» (the owner, Dec 11 2026)
    o.l.forEach(function (d) { if (d.all == null) d.all = d.n || 0; });
    var shown = function (d) {
      if (!d.goal) return arN(d.n);
      if (d.down) return d.n >= d.goal ? 'تمّ' : arN(d.goal - d.n);
      return arN(d.n) + ' / ' + arN(d.goal);
    };
    var row = function (d) {
      var full = d.goal && d.n >= d.goal;
      return '<div class="dz-row' + (full ? ' full' : '') + '"><button type="button" class="dz-tap" data-id="' + esc(d.id) + '"><span class="dz-tx"><span class="dz-t">' + esc(d.t) + '</span>' +
        '<small class="dz-all">الإجمالي: ' + arN(d.all) + '</small></span><span class="dz-n">' + shown(d) + '</span></button>' +
        (edit ? '<button type="button" class="dz-del" data-del="' + esc(d.id) + '" aria-label="حذف">×</button>'
          : '<button type="button" class="dz-zero" data-z="' + esc(d.id) + '" aria-label="تصفير">↺</button>') + '</div>';
    };
    var draw = function () {
      sec.innerHTML = '<div class="dz">' +
        (hear ? '<button type="button" class="dz-go' + (on ? ' on' : '') + '">' + (on ? 'إيقاف' : 'ابدأ الذكر') + '</button>' +
          (on ? '<div class="dz-live"><p class="dz-lt">الجوال يستمع لذكرك ويعدّه.</p><p class="dz-lw"></p><p class="dz-ln"></p></div>'
            : '<p class="dz-hint">(ضع الجوال قريبًا ليسمع صوتك، ويمكنك الضغط على الذكر لعدّه. يتم التعرّف آليًا دون تسجيل.)</p>')
          : '<p class="dz-hint">(اضغط على الذكر لعدّه.)</p>') +
        '<div class="dz-list">' + o.l.map(row).join('') + '</div>' +
        (edit ? '<div class="dz-add"><label class="dz-al"><span>اكتب الذكر:</span><input class="dz-at" type="text" maxlength="120"></label>' +
          '<label><span>العدد المطلوب:</span><select class="dz-ag"><option value="0">بلا عدد</option>' + [3, 7, 10, 33, 34, 100, 200, 1000].map(function (n) { return '<option value="' + n + '"' + (n === 100 ? ' selected' : '') + '>' + arN(n) + '</option>'; }).join('') + '</select></label>' +
          '<label><span>العدّ:</span><select class="dz-ad"><option value="up">تصاعدي</option><option value="down">تنازلي</option></select></label>' +
          '<button type="button" class="dz-ab">إضافة</button></div>' : '') +
        '<div class="dz-foot"><button type="button" class="dz-ed">' + (edit ? 'تمّ' : 'تعديل القائمة') + '</button></div></div>';
      var $ = function (q) { return sec.querySelector(q); };
      sec.querySelectorAll('.dz-tap').forEach(function (b) { b.onclick = function () { add(b.dataset.id, 1); }; });
      sec.querySelectorAll('[data-del]').forEach(function (b) { b.onclick = function () { o.l = o.l.filter(function (d) { return d.id !== b.dataset.del; }); keep(o); draw(); }; });
      sec.querySelectorAll('[data-z]').forEach(function (b) { b.onclick = function () { var d = o.l.filter(function (x) { return x.id === b.dataset.z; })[0]; if (d) { d.n = 0; keep(o); draw(); } }; });
      $('.dz-ed').onclick = function () { edit = !edit; draw(); };
      if ($('.dz-ab')) $('.dz-ab').onclick = function () {
        var t = $('.dz-at').value.trim(); if (!t) return;
        o.l.push({ id: 'u' + Date.now(), t: t, goal: +$('.dz-ag').value || 0, down: $('.dz-ad').value === 'down', n: 0, all: 0 }); keep(o); draw();
      };
      if ($('.dz-go')) $('.dz-go').onclick = function () { on ? stop() : start(); };
      if (last) live(last);
    };
    // the screen follows what is said: the phrase just heard, large, with its count
    var live = function (d) {
      var w = sec.querySelector('.dz-lw'), n = sec.querySelector('.dz-ln'); if (!w || !d) return;
      w.textContent = d.t; n.textContent = shown(d);
      var b = sec.querySelector('.dz-live'); b.classList.remove('dz-hit'); void b.offsetWidth; b.classList.add('dz-hit');
    };
    var add = function (id, k) {
      var d = o.l.filter(function (x) { return x.id === id; })[0]; if (!d || k <= 0) return;
      var was = !d.goal || d.n < d.goal; d.n += k; d.all = (d.all || 0) + k; keep(o);
      if (d.goal && was && d.n >= d.goal) buzz();
      last = d;
      var el = sec.querySelector('[data-id="' + id + '"]');
      if (el) {
        el.querySelector('.dz-n').textContent = shown(d); el.querySelector('.dz-all').textContent = 'الإجمالي: ' + arN(d.all);
        el.parentNode.classList.toggle('full', !!(d.goal && d.n >= d.goal)); el.classList.remove('dz-hit'); void el.offsetWidth; el.classList.add('dz-hit');
      }
      live(d);
    };
    // a stretch heard: what it holds now, less what was counted of it before
    var heard = function (e) {
      if (!on || !e) return;
      var c = count(e.text || '', o.l), g = e.gen || 0, before = seen[g] || {};
      Object.keys(c).forEach(function (id) { var d = c[id] - (before[id] || 0); if (d > 0) add(id, d); });
      seen[g] = c;
    };
    var start = function () {
      var P = plugin(); if (!P) return;
      seen = {}; last = null;
      if (!sub && P.addListener) { var r = P.addListener('dhikr', heard); if (r && r.then) r.then(function (h) { sub = h; }); else sub = r; }
      P.dhikrStart({}).then(function (r) {
        if (r && r.ok) { on = true; draw(); }
        else { draw(); var h = sec.querySelector('.dz-hint'); if (h) h.textContent = 'اسمح للتطبيق باستخدام الميكروفون والتعرّف على الكلام من إعدادات الجوال.'; }
      }).catch(function () {});
    };
    var stop = function () { var P = plugin(); on = false; if (P) P.dhikrStop({}).catch(function () {}); draw(); };
    // left (another section, the app hidden): the listening ends
    document.addEventListener('visibilitychange', function () { if (document.hidden && on) stop(); });
    draw();
    return { stop: stop };
  }
  window.LtDhikr = { mount: mount, count: count };
})();
