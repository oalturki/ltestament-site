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
    var C = window.Capacitor, h = C && C.PluginHeaders;
    if (!h) return false;
    var p = h.filter(function (x) { return x.name === 'PrayerAlarm'; })[0];
    return !!(p && p.methods && p.methods.some(function (m) { return m.name === 'dhikrStart'; }));
  }
  function buzz() { try { if (navigator.vibrate) navigator.vibrate(120); } catch (e) {} var C = window.Capacitor; if (C && C.Plugins && C.Plugins.Haptics) try { C.Plugins.Haptics.vibrate({ duration: 120 }); } catch (e) {} }

  function mount(sec) {
    var o = load(), on = false, seen = {}, sub = null, edit = false;
    var hear = canHear();
    var draw = function () {
      sec.innerHTML = '<div class="dz">' +
        (hear ? '<button type="button" class="dz-go' + (on ? ' on' : '') + '">' + (on ? 'إيقاف الاستماع' : 'ابدأ الاستماع') + '</button>' +
          '<p class="dz-hint">' + (on ? 'يستمع… قل الذكر، يُعدّ وحده.' : '(ضع الجوال بقربك وقل الذكر، فيُعدّ وحده. ويمكنك الضغط على الذكر لعدّه.)') + '</p>'
          : '<p class="dz-hint">(اضغط على الذكر لعدّه.)</p>') +
        '<div class="dz-list">' + o.l.map(function (d) {
          var full = d.n >= d.goal;
          return '<div class="dz-row' + (full ? ' full' : '') + '"><button type="button" class="dz-tap" data-id="' + esc(d.id) + '"><span class="dz-t">' + esc(d.t) + '</span>' +
            '<span class="dz-n">' + arN(d.n) + ' / ' + arN(d.goal) + '</span></button>' +
            (edit ? '<button type="button" class="dz-del" data-del="' + esc(d.id) + '" aria-label="حذف">×</button>' : '') + '</div>';
        }).join('') + '</div>' +
        (edit ? '<div class="dz-add"><label><span>نص الذكر:</span><input class="dz-at" type="text" maxlength="120"></label>' +
          '<label><span>العدد:</span><select class="dz-ag">' + [3, 7, 10, 33, 34, 100, 1000].map(function (n) { return '<option value="' + n + '"' + (n === 33 ? ' selected' : '') + '>' + arN(n) + '</option>'; }).join('') + '</select></label>' +
          '<button type="button" class="dz-ab">إضافة</button></div>' : '') +
        '<div class="dz-foot"><button type="button" class="dz-zero">تصفير العدّادات</button><button type="button" class="dz-ed">' + (edit ? 'تمّ' : 'تعديل القائمة') + '</button></div></div>';
      var $ = function (q) { return sec.querySelector(q); };
      sec.querySelectorAll('.dz-tap').forEach(function (b) { b.onclick = function () { add(b.dataset.id, 1); }; });
      sec.querySelectorAll('[data-del]').forEach(function (b) { b.onclick = function () { o.l = o.l.filter(function (d) { return d.id !== b.dataset.del; }); keep(o); draw(); }; });
      $('.dz-zero').onclick = function () { o.l.forEach(function (d) { d.n = 0; }); keep(o); draw(); };
      $('.dz-ed').onclick = function () { edit = !edit; draw(); };
      if ($('.dz-ab')) $('.dz-ab').onclick = function () {
        var t = $('.dz-at').value.trim(); if (!t) return;
        o.l.push({ id: 'u' + Date.now(), t: t, goal: +$('.dz-ag').value || 33, n: 0 }); keep(o); draw();
      };
      if ($('.dz-go')) $('.dz-go').onclick = function () { on ? stop() : start(); };
    };
    var add = function (id, k) {
      var d = o.l.filter(function (x) { return x.id === id; })[0]; if (!d || k <= 0) return;
      var was = d.n < d.goal; d.n += k; keep(o);
      if (was && d.n >= d.goal) buzz();
      var row = sec.querySelector('[data-id="' + id + '"]');
      if (row) { row.querySelector('.dz-n').textContent = arN(d.n) + ' / ' + arN(d.goal); row.parentNode.classList.toggle('full', d.n >= d.goal); row.classList.remove('dz-hit'); void row.offsetWidth; row.classList.add('dz-hit'); }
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
      seen = {};
      if (!sub && P.addListener) { var r = P.addListener('dhikr', heard); if (r && r.then) r.then(function (h) { sub = h; }); else sub = r; }
      P.dhikrStart({}).then(function (r) {
        if (r && r.ok) { on = true; draw(); }
        else { draw(); var h = sec.querySelector('.dz-hint'); if (h) h.textContent = 'اسمح للتطبيق بالميكروفون والتعرّف على الكلام من إعدادات الجوال.'; }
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
