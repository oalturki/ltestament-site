/* منبّه الصلاة — the iPhone app only (iOS 26+). A real alarm (Apple's AlarmKit, through the app's own PrayerAlarm
   plugin): it rings though the phone is silent, until stopped — to wake for the Fajr, to remind at work or at home,
   and, if chosen, to silence the phone. One bell for each chosen prayer, at the time chosen around its adhan; on it
   «إيقاف» and «أعِد التذكير» (again after the minutes chosen). If chosen, a bell after the prayer to put the phone back.
   The prayer times are reckoned on the phone by Umm al-Qura (adhan-js, MIT) from the reader's location. Friday's
   noon is the Jumu'ah, at the Dhuhr's time (as in the Kingdom), with its own setting. On trial (the owner, Dec 8 2026). */
(function () {
  'use strict';
  var KEY = 'lt_palarm';
  var PR = [['fajr', 'الفجر'], ['dhuhr', 'الظهر'], ['asr', 'العصر'], ['maghrib', 'المغرب'], ['isha', 'العشاء'], ['jumua', 'الجمعة']];
  var DAYS = 5;             // days scheduled ahead; renewed whenever the app is opened
  var MAXB = 180, MAXA = 30; // minutes allowed before and after the adhan
  var CITIES = [['مكة المكرمة', 21.4225, 39.8262], ['المدينة المنورة', 24.4672, 39.6111], ['الرياض', 24.7136, 46.6753], ['جدة', 21.4858, 39.1925],
    ['الدمام', 26.4207, 50.0888], ['الخبر', 26.2172, 50.1971], ['الطائف', 21.2703, 40.4158], ['بريدة', 26.3592, 43.9818], ['حائل', 27.5114, 41.7208],
    ['تبوك', 28.3838, 36.5550], ['أبها', 18.2164, 42.5053], ['جازان', 16.8892, 42.5511], ['نجران', 17.5656, 44.2289], ['الأحساء', 25.3833, 49.5860]];

  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var arN = function (s) { return String(s).replace(/\d/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[d]; }); };
  var hm = function (d) { return arN(String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')); };

  function cfg() {
    var c = { on: false, again: 5, silence: 0, back: 0, lat: null, lng: null, place: '', p: {} };
    try { var s = JSON.parse(localStorage.getItem(KEY) || '{}'); for (var k in s) c[k] = s[k]; } catch (e) {}
    // from the first trial's settings: the same prayers, the same time around the adhan
    if (c.prayers && !Object.keys(c.p).length) {
      PR.forEach(function (x) {
        var o = x[0] === 'jumua' ? -(c.jumua || 0) : (c.off || 0);
        c.p[x[0]] = { on: x[0] === 'jumua' ? (c.prayers.dhuhr ? 1 : 0) : (c.prayers[x[0]] ? 1 : 0), side: o < 0 ? -1 : o > 0 ? 1 : 0, min: Math.abs(o) };
      });
      c.silence = 1; delete c.prayers; delete c.off; delete c.rep; delete c.jumua; delete c.jback;
    }
    PR.forEach(function (x) { if (!c.p[x[0]]) c.p[x[0]] = { on: 1, side: 0, min: 0 }; });
    return c;
  }
  function save(c) { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) {} }

  // the native side: Capacitor's own bridge call, which reaches a plugin registered by the app's shell
  function nat(method, opts) {
    var C = window.Capacitor;
    if (!C) return Promise.reject(new Error('no-app'));
    if (C.Plugins && C.Plugins.PrayerAlarm && C.Plugins.PrayerAlarm[method]) return C.Plugins.PrayerAlarm[method](opts || {});
    if (C.nativePromise) return C.nativePromise('PrayerAlarm', method, opts || {});
    return Promise.reject(new Error('no-bridge'));
  }

  var adhanP = null;
  function adhan() {
    if (window.adhan) return Promise.resolve(window.adhan);
    if (!adhanP) adhanP = new Promise(function (ok, no) {
      var s = document.createElement('script'); s.src = '/js/vendor/adhan.min.js'; s.onload = function () { ok(window.adhan); }; s.onerror = no; document.head.appendChild(s);
    });
    return adhanP;
  }
  // Umm al-Qura: the Fajr at 18.5° under the horizon, the Isha 90 minutes after the Maghrib — 120 in Ramadan (the
  // calendar's own rule, which the library leaves to us)
  var ramadan = function (day) {
    try { return new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { month: 'numeric' }).format(day) === '9'; } catch (e) { return false; }
  };
  function times(A, c, day) {
    var p = A.CalculationMethod.UmmAlQura();
    if (ramadan(day)) p.ishaInterval = 120;
    return new A.PrayerTimes(new A.Coordinates(c.lat, c.lng), day, p);
  }
  var offOf = function (s) { return (s.side || 0) * Math.min(s.side < 0 ? MAXB : MAXA, Math.max(0, +s.min || 0)); };

  function plan(A, c) {
    var out = [], now = Date.now(), d0 = new Date(); d0.setHours(12, 0, 0, 0);
    for (var i = 0; i < DAYS; i++) {
      var day = new Date(d0.getTime() + i * 864e5), t = times(A, c, day), fri = day.getDay() === 5;
      PR.forEach(function (x) {
        var k = x[0];
        if (k === 'jumua' ? !fri : (fri && k === 'dhuhr')) return;          // Friday's noon: the Jumu'ah's own setting
        var s = c.p[k]; if (!s || !s.on) return;
        var adh = t[k === 'jumua' ? 'dhuhr' : k].getTime(), off = offOf(s), name = 'صلاة ' + x[1], at = adh + off * 60000;
        var g = day.toISOString().slice(0, 10) + '-' + k;
        var title = (off < 0 ? 'اقترب وقت ' : 'حان وقت ') + name + (c.silence ? ' — صمّت جوالك' : '');
        if (at > now + 30000) out.push({ at: at, title: title, group: g, prayer: x[1], stop: 'إيقاف', again: c.again || 5 });
        var back = c.back ? (k === 'jumua' ? c.back + 25 : c.back) : 0;     // the Jumu'ah: its khutbah too
        if (c.silence && back > 0 && adh + back * 60000 > now + 30000)
          out.push({ at: adh + back * 60000, title: 'انقضت ' + name + ' — أعِد جوالك إلى وضعه', group: g + '-back', prayer: x[1] + ' (إعادة)', stop: 'أعدتُه', again: c.again || 5 });
      });
    }
    return out;
  }

  var applying = null;
  function apply() {
    var c = cfg();
    if (!c.on || c.lat == null) return nat('cancelAll').catch(function () {});
    if (applying) return applying;
    applying = adhan().then(function (A) { return nat('schedule', { alarms: plan(A, c) }); })
      .then(function (r) { try { localStorage.setItem('lt_palarm_at', String(Date.now())); } catch (e) {} applying = null; return r; },
            function (e) { applying = null; throw e; });
    return applying;
  }

  // the section in the Mushaf's settings
  function mount(box) {
    box.innerHTML = '<div class="pa-wrap"><p class="pa-st">…</p><div class="pa-body" hidden></div></div>';
    var st = box.querySelector('.pa-st'), body = box.querySelector('.pa-body');
    nat('status').then(function (s) {
      if (!s || !s.supported) { st.textContent = 'هذه الميزة تحتاج iOS 26 أو أحدث.'; return; }
      st.hidden = true; body.hidden = false; draw(body);
    }, function () { st.textContent = 'هذه الميزة في تطبيق «مصحف العهد» على الآيفون فقط.'; });
  }

  function draw(body) {
    var c = cfg();
    var opt = function (v, t, cur) { return '<option value="' + v + '"' + (String(v) === String(cur) ? ' selected' : '') + '>' + esc(t) + '</option>'; };
    var pRow = function (x) {
      var s = c.p[x[0]];
      return '<div class="pa-pr' + (s.on ? '' : ' off') + '" data-pr="' + x[0] + '">' +
        '<label class="pa-row"><span>' + x[1] + ' <small class="pa-t" data-t="' + x[0] + '"></small></span><input type="checkbox" data-on' + (s.on ? ' checked' : '') + '></label>' +
        '<div class="pa-when"><select class="pa-sel" data-side>' + opt(-1, 'قبل الأذان', s.side) + opt(0, 'مع الأذان', s.side) + opt(1, 'بعد الأذان', s.side) + '</select>' +
        '<input class="pa-min" type="number" inputmode="numeric" min="1" max="' + (s.side < 0 ? MAXB : MAXA) + '" value="' + (s.min || '') + '"' + (s.side ? '' : ' hidden') + '><span class="pa-u"' + (s.side ? '' : ' hidden') + '>دقيقة</span>' +
        '<small class="pa-at"></small></div></div>';
    };
    body.innerHTML =
      '<p class="pa-note">جرس كمنبّه الجوال: يرنّ ولو كان الجوال صامتًا، ويبقى حتى توقفه — يوقظك للفجر، ويذكّرك بالصلاة في عملك أو بيتك. الميزة في طور التجربة.</p>' +
      '<label class="pa-row pa-main"><span>تفعيل منبّه الصلاة</span><input type="checkbox" data-k="on"' + (c.on ? ' checked' : '') + '></label>' +
      '<div class="pa-grp"><b>الموقع</b><p class="pa-place">' + esc(c.place || 'لم يُحدَّد بعد') + '</p>' +
        '<button type="button" class="pa-btn" data-a="geo">تحديد موقعي</button>' +
        '<select class="pa-sel" data-k="city"><option value="">أو اختر مدينة…</option>' + CITIES.map(function (x, i) { return opt(i, x[0], ''); }).join('') + '</select></div>' +
      '<div class="pa-grp"><b>الصلوات وموعد الجرس</b>' + PR.map(pRow).join('') + '</div>' +
      '<div class="pa-grp"><b>الجرس</b><label class="pa-row"><span>«أعِد التذكير» بعد</span><span><input class="pa-min" type="number" inputmode="numeric" min="1" max="30" data-k="again" value="' + (c.again || 5) + '"> <span class="pa-u">دقائق</span></span></label>' +
        '<label class="pa-row"><span>أضف تذكير تصميت الجوال</span><input type="checkbox" data-k="silence"' + (c.silence ? ' checked' : '') + '></label>' +
        '<label class="pa-row pa-backrow"' + (c.silence ? '' : ' hidden') + '><span>التذكير بإعادة الجوال إلى وضعه</span><select class="pa-sel" data-k="back">' +
        opt(0, 'بلا تذكير', c.back) + opt(20, 'بعد الأذان بـ ٢٠ دقيقة', c.back) + opt(25, 'بعد الأذان بـ ٢٥ دقيقة', c.back) + opt(30, 'بعد الأذان بـ ٣٠ دقيقة', c.back) +
        opt(40, 'بعد الأذان بـ ٤٠ دقيقة', c.back) + opt(45, 'بعد الأذان بـ ٤٥ دقيقة', c.back) + opt(60, 'بعد الأذان بساعة', c.back) + '</select></label>' +
        '<p class="pa-hint pa-backhint"' + (c.silence ? '' : ' hidden') + '>وفي الجمعة بعدها بـ ٢٥ دقيقة أخرى، للخطبة.</p></div>' +
      '<p class="pa-sum"></p>' +
      '<div class="pa-grp pa-test"><b>التجربة</b><button type="button" class="pa-btn" data-a="test">جرّب الجرس بعد دقيقة</button>' +
        '<button type="button" class="pa-btn pa-lite" data-a="log">سجل الجرس</button><div class="pa-log" hidden></div></div>';

    var sum = body.querySelector('.pa-sum'), today = null;
    var showAt = function () {
      if (!today) return;
      var c2 = cfg();
      body.querySelectorAll('.pa-pr').forEach(function (r) {
        var k = r.getAttribute('data-pr'), s = c2.p[k], a = new Date(today[k === 'jumua' ? 'dhuhr' : k].getTime() + offOf(s) * 60000);
        r.querySelector('.pa-at').textContent = s.on ? 'الجرس ' + hm(a) : '';
      });
    };
    var showTimes = function () {
      var c2 = cfg();
      if (c2.lat == null) return;
      adhan().then(function (A) {
        today = times(A, c2, new Date());
        body.querySelectorAll('.pa-t').forEach(function (e) { var k = e.getAttribute('data-t'); e.textContent = 'الأذان ' + hm(today[k === 'jumua' ? 'dhuhr' : k]); });
        showAt();
      });
    };
    var refresh = function () {
      var c2 = cfg();
      showAt();
      if (!c2.on) { sum.textContent = 'المنبّه متوقف.'; return; }
      if (c2.lat == null) { sum.textContent = 'حدّد موقعك أو مدينتك ليبدأ المنبّه.'; return; }
      sum.textContent = '…';
      apply().then(function (r) {
        sum.textContent = r && r.scheduled != null ? 'جُدول ' + arN(r.scheduled) + ' جرسًا للأيام الخمسة القادمة.' + (r.errors ? ' (تعذّر ' + arN(r.errors) + ')' : '') : 'تم.';
      }, function (e) { sum.textContent = 'تعذّرت الجدولة: ' + (e && e.message || e); });
    };
    var ensureAuth = function () {
      return nat('status').then(function (s2) {
        if (s2.auth === 'authorized') return true;
        return nat('request').then(function (r) { return r && r.auth === 'authorized'; });
      });
    };
    var setC = function (fn) { var c2 = cfg(); fn(c2); save(c2); refresh(); };

    body.querySelector('[data-k="on"]').onchange = function () {
      var el = this;
      if (!el.checked) { setC(function (c2) { c2.on = false; }); return; }
      ensureAuth().then(function (ok) {
        if (!ok) { el.checked = false; sum.textContent = 'لم يُسمح للتطبيق بالمنبّه. يمكنك السماح له من الإعدادات ← مصحف العهد.'; return; }
        setC(function (c2) { c2.on = true; });
      });
    };
    body.querySelector('[data-a="geo"]').onclick = function () {
      var pl = body.querySelector('.pa-place'); pl.textContent = 'جارِ تحديد الموقع…';
      if (!navigator.geolocation) { pl.textContent = 'تعذّر تحديد الموقع — اختر مدينتك.'; return; }
      navigator.geolocation.getCurrentPosition(function (p) {
        var c2 = cfg(); c2.lat = p.coords.latitude; c2.lng = p.coords.longitude; c2.place = 'موقعك الحالي (' + arN(c2.lat.toFixed(2)) + '، ' + arN(c2.lng.toFixed(2)) + ')';
        save(c2); pl.textContent = c2.place; showTimes(); refresh();
      }, function () { pl.textContent = 'تعذّر تحديد الموقع — اختر مدينتك.'; }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 3600000 });
    };
    body.querySelector('[data-k="city"]').onchange = function () {
      if (this.value === '') return;
      var x = CITIES[+this.value], c2 = cfg(); c2.lat = x[1]; c2.lng = x[2]; c2.place = x[0]; save(c2);
      body.querySelector('.pa-place').textContent = x[0]; showTimes(); refresh();
    };
    body.querySelectorAll('.pa-pr').forEach(function (r) {
      var k = r.getAttribute('data-pr'), on = r.querySelector('[data-on]'), side = r.querySelector('[data-side]'), mn = r.querySelector('.pa-min'), u = r.querySelector('.pa-u');
      on.onchange = function () { r.classList.toggle('off', !on.checked); setC(function (c2) { c2.p[k].on = on.checked ? 1 : 0; }); };
      side.onchange = function () {
        var v = +side.value; mn.hidden = u.hidden = !v;
        mn.max = v < 0 ? MAXB : MAXA;
        if (v && !(+mn.value)) mn.value = v < 0 ? 15 : 5;
        if (+mn.value > +mn.max) mn.value = mn.max;
        setC(function (c2) { c2.p[k].side = v; c2.p[k].min = v ? (+mn.value || 0) : 0; });
      };
      mn.onchange = function () {
        var v = Math.max(1, Math.min(+mn.max, Math.round(+mn.value || 0))); mn.value = v;
        setC(function (c2) { c2.p[k].min = v; });
      };
    });
    body.querySelector('[data-k="again"]').onchange = function () {
      var v = Math.max(1, Math.min(30, Math.round(+this.value || 5))); this.value = v;
      setC(function (c2) { c2.again = v; });
    };
    body.querySelector('[data-k="silence"]').onchange = function () {
      var on = this.checked;
      body.querySelector('.pa-backrow').hidden = body.querySelector('.pa-backhint').hidden = !on;
      setC(function (c2) { c2.silence = on ? 1 : 0; });
    };
    body.querySelector('[data-k="back"]').onchange = function () { var v = +this.value; setC(function (c2) { c2.back = v; }); };
    body.querySelector('[data-a="test"]').onclick = function () {
      var b = this, c2 = cfg();
      ensureAuth().then(function (ok) {
        if (!ok) { sum.textContent = 'لم يُسمح للتطبيق بالمنبّه.'; return; }
        return nat('schedule', { append: true, alarms: [{ at: Date.now() + 60000, title: 'تجربة: حان وقت الصلاة', group: 'test-' + Date.now(), prayer: 'تجربة', stop: 'إيقاف', again: c2.again || 5 }] })
          .then(function () { b.textContent = 'سيرنّ الجرس بعد دقيقة — أقفل الجوال وانتظر'; setTimeout(function () { b.textContent = 'جرّب الجرس بعد دقيقة'; }, 60000); });
      }).catch(function (e) { sum.textContent = 'تعذّرت التجربة: ' + (e && e.message || e); });
    };
    body.querySelector('[data-a="log"]').onclick = function () {
      var lg = body.querySelector('.pa-log');
      if (!lg.hidden) { lg.hidden = true; return; }
      nat('log').then(function (r) {
        var a = (r && r.entries) || [];
        var AC = { silenced: 'إيقاف', later: 'أعِد التذكير' };
        lg.innerHTML = a.length ? a.slice().reverse().slice(0, 60).map(function (e) {
          var at = new Date(e.at), pr = new Date(e.pressed), dl = Math.round((e.pressed - e.at) / 1000);
          var act = e.action === 'silenced' && /إعادة/.test(e.prayer || '') ? 'أعدتُه' : (AC[e.action] || e.action);
          return '<div class="pa-li"><b>' + esc(e.prayer || '') + '</b> موعده ' + hm(at) + ' · ضُغط ' + hm(pr) + ' (' + arN(dl) + ' ث) · ' + esc(act) + '</div>';
        }).join('') : '<div class="pa-li">لا شيء بعد. يُسجَّل هنا كل ضغط على أزرار الجرس مع موعده.</div>';
        lg.hidden = false;
      });
    };
    showTimes(); refresh();
  }

  // renewed whenever the app comes back, so the days ahead are always scheduled (and the times follow the location)
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) return;
    var last = +(localStorage.getItem('lt_palarm_at') || 0);
    if (cfg().on && Date.now() - last > 6 * 3600e3) apply().catch(function () {});
  });
  setTimeout(function () { if (cfg().on && window.Capacitor) apply().catch(function () {}); }, 4000);

  window.LtPrayerAlarm = { mount: mount, apply: apply };
})();
