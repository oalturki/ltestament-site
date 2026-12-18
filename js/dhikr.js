/* عدّاد الأذكار (the owner, Dec 11 2026) — in «الصلوات والأذكار», the iPhone app.
   The phone is put down beside the reader; while it listens (the phone's own Arabic speech recognition, native
   dhikrStart/dhikrStop, text sent as «dhikr» events), each phrase of the list heard is counted; a tap on a phrase
   counts it too. The list is the reader's own: the usual adhkar to begin with, his own added, each with its number;
   reaching it, the phone gives a short buzz and the phrase turns green. Kept on the device (lt_dhikr).
   LtDhikr.mount(sec) */
(function () {
  var KEY = 'lt_dhikr';
  var BASE = [
    // no number to begin with: the reader writes one on the phrase's card when he wants, and it stays until he
    // changes it (the owner, Dec 12 2026)
    ['سبحان الله', 0], ['الحمد لله', 0], ['الله أكبر', 0], ['لا إله إلا الله', 0],
    ['لا حول ولا قوة إلا بالله', 0], ['لا إله إلا أنت سبحانك إني كنت من الظالمين', 0]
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
  var wn = function (x) { return nz(x).replace(/ و(?=(ال|سبحان|لا |استغفر))/g, ' '); };   // «والحمد لله» is «الحمد لله»
  // a phrase heard at the very end that begins a longer one of the list («لا إله إلا الله» of «لا إله إلا الله وحده
  // لا شريك له…»), and what follows it so far still fits that longer one: not counted yet — the reader may go on
  // (the owner, Dec 12 2026). Returns the text without that last stretch, or the text as it is.
  function settled(text, l) {
    var t = wn(text), ps = l.map(function (d) { return wn(d.t); }).filter(function (p) { return p.trim().length >= 3; });
    var best = -1;
    ps.forEach(function (p) {
      var longer = ps.filter(function (q) { return q.length > p.length && q.indexOf(p) === 0; });
      if (!longer.length) return;
      var i = t.lastIndexOf(p); if (i < 0) return;
      var rest = t.slice(i + p.length - 1);   // from the space after it
      var fits = longer.some(function (q) { var more = q.slice(p.length - 1); return rest.trim() === '' || (rest.trim().length < more.trim().length && more.indexOf(rest.replace(/\s+$/, ' ')) === 0); });
      if (fits && (best < 0 || i < best)) best = i;
    });
    return best < 0 ? t : t.slice(0, best) + ' ';
  }
  function count(text, l) {
    var w = wn;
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
  // the sound when a number is reached: two short soft notes, made here (no file to load)
  var actx = null;
  function ding() {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      [0, 0.13].forEach(function (t, i) {
        var o = actx.createOscillator(), g = actx.createGain(), at = actx.currentTime + t;
        o.type = 'sine'; o.frequency.value = i ? 1046 : 784;
        g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.25, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
        o.connect(g); g.connect(actx.destination); o.start(at); o.stop(at + 0.25);
      });
    } catch (e) {}
  }
  function buzz() { try { if (navigator.vibrate) navigator.vibrate(120); } catch (e) {} var C = window.Capacitor; if (C && C.Plugins && C.Plugins.Haptics) try { C.Plugins.Haptics.vibrate({ duration: 120 }); } catch (e) {} }

  function mount(sec) {
    var o = load(), on = false, seen = {}, sub = null, edit = false, last = null, opened = null, cur = null;
    var hear = canHear();
    // each phrase: its count in this sitting (n, set back to 0 by its own ↺), and all it was ever said (all, kept);
    // a number to reach or none; counted up, or down from the number to «تمّ» (the owner, Dec 11 2026)
    o.l.forEach(function (d) { if (d.all == null) d.all = d.n || 0; });
    // the count in its own box: up, what was said (✓ once the number is reached); down, what is left, then «تمّ»
    var shown = function (d) {
      if (!d.goal) return arN(d.n);
      if (d.down) return d.n >= d.goal ? 'تمّ' : arN(d.goal - d.n);
      return (d.n >= d.goal ? '✓ ' : '') + arN(d.n);
    };
    // on the card only the direction, the number to reach and the count, and a ⚙ for the rest (the owner, Dec 19 2026)
    // a phrase's card (the owner, Dec 12 2026): its words across the card, centred; under them seven equal boxes,
    // from the right: up or down, the number to reach, the count, all ever said; then ↺, ✎ (its words, what tells it
    // is done, whether the next follows) and delete. In «تعديل القائمة» a handle ≡ to drag it to its place
    var row = function (d) {
      var full = d.goal && d.n >= d.goal, id = esc(d.id);
      return '<div class="dz-row' + (full ? ' full' : '') + (cur === d.id ? ' cur' : '') + (opened === d.id ? ' open' : '') + '" data-row="' + id + '">' +
        (edit ? '<span class="dz-hd" data-hd="' + id + '" aria-hidden="true">≡</span>' : '') +
        '<div class="dz-card"><div role="button" tabindex="0" class="dz-tap" data-id="' + id + '"><span class="dz-t">' + esc(d.t) + '</span></div>' +
        '<div class="dz-bar" data-b="' + id + '">' +
        '<span class="dz-c"><small>العدّ</small><button type="button" class="dz-k dz-qd" aria-label="' + (d.down ? 'تنازلي' : 'تصاعدي') + '">' + '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"' + (d.down ? ' style="transform:rotate(180deg)"' : '') + '><path d="M12 20V5M5 11.5l7-7 7 7"/></svg></button></span>' +
        '<span class="dz-c"><small>المستهدف</small><input class="dz-k dz-qg" data-live type="text" inputmode="numeric" maxlength="6" placeholder="—" value="' + (d.goal ? arN(d.goal) : '') + '" aria-label="المستهدف"></span>' +
        '<span class="dz-c"><small>العدد</small><button type="button" class="dz-k dz-n" data-cnt="' + id + '">' + shown(d) + '</button></span>' +
        '<span class="dz-c"><small>تصفير</small><button type="button" class="dz-k dz-zero" data-z="' + id + '" aria-label="تصفير العدد">↺</button></span>' +
        '<span class="dz-c"><small>الإعدادات</small><button type="button" class="dz-k dz-fx' + (opened === d.id ? ' on' : '') + '" data-fx="' + id + '" aria-label="إعدادات الذكر">⚙</button></span>' +
        '</div></div></div>' +
        (opened === d.id ? form(d) : '');
    };
    var seg = function (k, opts, v) {
      return '<span class="dz-seg" data-k="' + k + '">' + opts.map(function (x) { return '<button type="button" data-v="' + x[0] + '"' + (String(v) === String(x[0]) ? ' class="on"' : '') + '>' + x[1] + '</button>'; }).join('') + '</span>';
    };
    var form = function (d) {
      return '<div class="dz-form" data-f="' + esc(d.id) + '">' +
        '<label class="dz-al"><span>الذكر:</span><input class="dz-ft" type="text" maxlength="120" value="' + esc(d.t) + '"></label>' +
        '<div class="dz-fr"><span>عند الإتمام:</span>' + seg('alert', [['sound', 'صوت'], ['buzz', 'اهتزاز'], ['both', 'كلاهما'], ['none', 'لا شيء']], d.alert || 'buzz') + '</div>' +
        '<label class="dz-fc"><input type="checkbox" class="dz-fn"' + (d.next ? ' checked' : '') + '><span>عند الإتمام ينتقل إلى الذكر التالي</span></label>' +
        '<div class="dz-fr"><span>الإجمالي:</span><b class="dz-all">' + arN(d.all || 0) + '</b></div>' +
        '<div class="dz-fbtn"><button type="button" class="dz-fs" data-fx="' + esc(d.id) + '">حفظ</button>' +
        '<button type="button" class="dz-fd" data-rm="' + esc(d.id) + '">حذف الذكر</button></div></div>';
    };
    var missing = function () { var have = {}; o.l.forEach(function (d) { have[d.id] = 1; }); return BASE.map(function (b, i) { return 'b' + i; }).filter(function (id) { return !have[id]; }); };
    var draw = function () {
      sec.innerHTML = '<div class="dz">' +
        (hear ? '<button type="button" class="dz-go' + (on ? ' on' : '') + '">' + (on ? 'إيقاف' : 'ابدأ الذكر') + '</button>' +
          (on ? '<div class="dz-live"><p class="dz-lt">الجوال يستمع لذكرك ويعدّه.</p><p class="dz-lw"></p><p class="dz-ln"></p></div>'
            : '<p class="dz-hint">(ضع الجوال قريبًا ليسمع صوتك، ويمكنك الضغط على الذكر لعدّه. يتم التعرّف آليًا دون تسجيل.)</p>')
          : '<p class="dz-hint">(اضغط على الذكر لعدّه.)</p>') +
        '<div class="dz-list">' + o.l.map(row).join('') + '</div>' +
        (edit ? '<div class="dz-add"><label class="dz-al"><span>اكتب الذكر:</span><input class="dz-at" type="text" maxlength="120"></label>' +
          '<label><span>العدد المطلوب:</span><input class="dz-ag" type="number" inputmode="numeric" min="0" max="100000" value="" placeholder="بلا عدد"></label>' +
          '<label><span>العدّ:</span><select class="dz-ad"><option value="up">تصاعدي</option><option value="down">تنازلي</option></select></label>' +
          '<button type="button" class="dz-ab">إضافة</button></div>' : '') +
        '<div class="dz-foot">' + (edit && missing().length ? '<button type="button" class="dz-rs">استعادة الأذكار الأساسية</button>' : '') +
        '<button type="button" class="dz-ed">' + (edit ? 'تمّ' : 'تعديل القائمة') + '</button></div></div>';
      var $ = function (q) { return sec.querySelector(q); };
      // the quick settings on the card: they count nothing
      sec.querySelectorAll('.dz-qg').forEach(function (inp) {
        var id = inp.closest('.dz-bar').dataset.b;
        var put = function () {
          var d = o.l.filter(function (x) { return x.id === id; })[0]; if (!d) return;
          var v = String(inp.value).replace(/[٠-٩]/g, function (c) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(c); }).replace(/[۰-۹]/g, function (c) { return '۰۱۲۳۴۵۶۷۸۹'.indexOf(c); });
          var g = Math.max(0, Math.min(100000, parseInt(v, 10) || 0)); if (g === (d.goal || 0)) { inp.value = g ? arN(g) : ''; return; }
          d.goal = g; keep(o); draw();
        };
        inp.addEventListener('change', put);
        inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } });
      });
      sec.querySelectorAll('.dz-qd').forEach(function (b) {
        b.onclick = function () { var d = o.l.filter(function (x) { return x.id === b.closest('.dz-bar').dataset.b; })[0]; if (d) {
          // the direction changed (the owner, Dec 19 2026): what was said this sitting carries over (up shows it, down
          // what is left of the number); a phrase already done starts a new round from zero
          if (d.goal && d.n >= d.goal) d.n = 0;
          d.down = !d.down; keep(o); draw(); } };
      });
      sec.querySelectorAll('.dz-tap').forEach(function (b) {
        b.onclick = function () { if (edit) { opened = opened === b.dataset.id ? null : b.dataset.id; draw(); return; } add(b.dataset.id, 1); };
      });
      sec.querySelectorAll('[data-cnt]').forEach(function (b) { b.onclick = function () { add(b.dataset.cnt, 1); }; });
      sec.querySelectorAll('[data-fx]').forEach(function (b) { b.onclick = function () { opened = opened === b.dataset.fx ? null : b.dataset.fx; draw(); }; });
      sec.querySelectorAll('[data-rm]').forEach(function (b) {
        b.onclick = function () {
          if (!window.confirm('هل تريد حذف هذا الذكر؟')) return;
          o.l = o.l.filter(function (x) { return x.id !== b.dataset.rm; }); if (opened === b.dataset.rm) opened = null; keep(o); draw();
        };
      });
      // a phrase's settings: each change kept as it is made
      var f = $('.dz-form');
      if (f) {
        var d = o.l.filter(function (x) { return x.id === f.dataset.f; })[0];
        var save = function () { keep(o); var r = sec.querySelector('[data-row="' + d.id + '"]'); if (r) { r.querySelector('.dz-t').textContent = d.t; r.querySelector('.dz-n').textContent = shown(d); r.classList.toggle('full', !!(d.goal && d.n >= d.goal)); } };
        f.querySelector('.dz-ft').oninput = function () { var t = this.value.trim(); if (t) { d.t = t; save(); } };
        f.querySelectorAll('.dz-seg').forEach(function (g) {
          g.onclick = function (e) {
            var b = e.target.closest('button'); if (!b) return;
            g.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
            d.alert = b.dataset.v; if (d.alert === 'sound' || d.alert === 'both') ding();
            save();
          };
        });
        f.querySelector('.dz-fn').onchange = function () { d.next = this.checked; save(); };
      }
      // the usual adhkar deleted come back, each to its own place among the rest
      if ($('.dz-rs')) $('.dz-rs').onclick = function () {
        missing().forEach(function (id) {
          var i = +id.slice(1), at = o.l.length;
          for (var k = 0; k < o.l.length; k++) { var m = /^b(\d+)$/.exec(o.l[k].id); if (m && +m[1] > i) { at = k; break; } }
          o.l.splice(at, 0, { id: id, t: BASE[i][0], goal: BASE[i][1], n: 0, all: 0 });
        });
        keep(o); draw();
      };
      // dragging by the handle: the row follows the finger, the others make room; let go, it stays there
      sec.querySelectorAll('[data-hd]').forEach(function (h) {
        h.addEventListener('pointerdown', function (e) {
          e.preventDefault(); opened = null;
          var list = $('.dz-list'), r0 = h.parentNode, rows = [].slice.call(list.querySelectorAll('.dz-row')), y0 = e.clientY;
          var tops = rows.map(function (r) { var b = r.getBoundingClientRect(); return b.top + b.height / 2; }), from = rows.indexOf(r0), to = from, hgt = r0.offsetHeight + 10;
          r0.classList.add('drag'); try { h.setPointerCapture(e.pointerId); } catch (x) {}
          var move = function (ev) {
            var dy = ev.clientY - y0, c = tops[from] + dy; r0.style.transform = 'translateY(' + dy + 'px)';
            to = from; tops.forEach(function (t, i) { if (i < from && c < t) to = Math.min(to, i); if (i > from && c > t) to = Math.max(to, i); });
            rows.forEach(function (r, i) { if (r === r0) return; var sh = (from < to && i > from && i <= to) ? -hgt : (from > to && i < from && i >= to) ? hgt : 0; r.style.transform = sh ? 'translateY(' + sh + 'px)' : ''; });
          };
          var up = function () {
            h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up);
            if (to !== from) { var it = o.l.splice(from, 1)[0]; o.l.splice(to, 0, it); keep(o); }
            draw();
          };
          h.addEventListener('pointermove', move); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
        });
      });
      sec.querySelectorAll('[data-z]').forEach(function (b) { b.onclick = function () { var d = o.l.filter(function (x) { return x.id === b.dataset.z; })[0]; if (d) { d.n = 0; keep(o); draw(); } }; });
      $('.dz-ed').onclick = function () { edit = !edit; opened = null; draw(); };
      if ($('.dz-ab')) $('.dz-ab').onclick = function () {
        var t = $('.dz-at').value.trim(); if (!t) return;
        o.l.push({ id: 'u' + Date.now(), t: t, goal: Math.max(0, Math.min(100000, parseInt($('.dz-ag').value, 10) || 0)), down: $('.dz-ad').value === 'down', n: 0, all: 0 }); keep(o); draw();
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
      var done = d.goal && was && d.n >= d.goal;
      if (done) {
        var al = d.alert || 'buzz';
        if (al === 'buzz' || al === 'both') buzz();
        if (al === 'sound' || al === 'both') ding();
      }
      last = d;
      // the phrase done, the next one is the one to say now: marked, brought into view, shown in the listening panel
      if (done && d.next) {
        var i = o.l.indexOf(d), nx = o.l[i + 1];
        if (nx) {
          cur = nx.id; last = nx;
          sec.querySelectorAll('.dz-row.cur').forEach(function (r) { r.classList.remove('cur'); });
          var nr = sec.querySelector('[data-row="' + nx.id + '"]'); if (nr) { nr.classList.add('cur'); try { nr.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (x) {} }
        }
      }
      var rw = sec.querySelector('[data-row="' + id + '"]');
      if (rw) {
        rw.querySelector('.dz-n').textContent = shown(d); var al = rw.querySelector('.dz-all'); if (al) al.textContent = arN(d.all);
        rw.classList.toggle('full', !!(d.goal && d.n >= d.goal));
        var el = rw.querySelector('.dz-card'); el.classList.remove('dz-hit'); void el.offsetWidth; el.classList.add('dz-hit');
      }
      live(last);
    };
    // a stretch heard: what it holds now, less what was counted of it before
    // while the words are still coming, a phrase that may be the start of a longer one waits; when the reader
    // stops (a moment of silence, or the phone's own end of a stretch) it is counted as it was said
    var hold = null;
    var tally = function (text, g) {
      var c = count(text, o.l), before = seen[g] || {};
      Object.keys(c).forEach(function (id) { var d = c[id] - (before[id] || 0); if (d > 0) add(id, d); });
      var keepC = {}; Object.keys(c).forEach(function (id) { keepC[id] = Math.max(c[id], before[id] || 0); });
      seen[g] = keepC;
    };
    var heard = function (e) {
      if (!on || !e) return;
      var g = e.gen || 0, text = e.text || '';
      clearTimeout(hold);
      if (e.final) { tally(text, g); return; }
      tally(settled(text, o.l), g);
      hold = setTimeout(function () { if (on) tally(text, g); }, 1300);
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
  window.LtDhikr = { mount: mount, count: count, settled: settled };
})();
