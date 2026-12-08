/* تنبيه الصلاة — the iPhone app only (iOS 26+): at the adhan a real alarm (Apple's AlarmKit, through the app's own
   PrayerAlarm plugin) asks the reader to silence his phone, once, twice or three times, four minutes apart, until he
   taps «صمّتُّه». The prayer times are reckoned here, on the phone, by Umm al-Qura (adhan-js, MIT), from his location.
   On trial first (the owner, Dec 8 2026): offered to others only if it proves reliable. */
(function () {
  'use strict';
  var KEY = 'lt_palarm';
  var PR = [['fajr', 'الفجر'], ['dhuhr', 'الظهر'], ['asr', 'العصر'], ['maghrib', 'المغرب'], ['isha', 'العشاء']];
  var GAP = 4;              // minutes between the reminders of one prayer
  var DAYS = 5;             // days scheduled ahead; renewed whenever the app is opened
  var CITIES = [['مكة المكرمة', 21.4225, 39.8262], ['المدينة المنورة', 24.4672, 39.6111], ['الرياض', 24.7136, 46.6753], ['جدة', 21.4858, 39.1925],
    ['الدمام', 26.4207, 50.0888], ['الخبر', 26.2172, 50.1971], ['الطائف', 21.2703, 40.4158], ['بريدة', 26.3592, 43.9818], ['حائل', 27.5114, 41.7208],
    ['تبوك', 28.3838, 36.5550], ['أبها', 18.2164, 42.5053], ['جازان', 16.8892, 42.5511], ['نجران', 17.5656, 44.2289], ['الأحساء', 25.3833, 49.5860]];

  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var arN = function (s) { return String(s).replace(/\d/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[d]; }); };
  var hm = function (d) { return arN(String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')); };

  function cfg() {
    var c = { on: false, prayers: { fajr: 1, dhuhr: 1, asr: 1, maghrib: 1, isha: 1 }, rep: 2, off: 0, back: 0, jumua: 0, jback: 0, lat: null, lng: null, place: '' };
    try { var s = JSON.parse(localStorage.getItem(KEY) || '{}'); for (var k in s) c[k] = s[k]; } catch (e) {}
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

  // the alarms for the days ahead (the owner, Dec 8 2026): each chosen prayer at the time chosen around its adhan —
  // before it, with it or after it — again GAP minutes later as many times as chosen; and, if chosen, a bell some
  // minutes after the adhan to put the phone back as it was. Friday's noon: the Jumu'ah, with its own two times.
  function plan(A, c) {
    var out = [], now = Date.now(), d0 = new Date(); d0.setHours(12, 0, 0, 0);
    for (var i = 0; i < DAYS; i++) {
      var day = new Date(d0.getTime() + i * 864e5), t = times(A, c, day), fri = day.getDay() === 5;
      PR.forEach(function (p) {
        if (!c.prayers[p[0]]) return;
        var adh = t[p[0]].getTime(), jm = fri && p[0] === 'dhuhr', name = jm ? 'صلاة الجمعة' : 'صلاة ' + p[1];
        var off = jm ? -(c.jumua || 0) : (c.off || 0), back = jm ? (c.jback || 0) : (c.back || 0);
        var at = adh + off * 60000, title = (off < 0 ? 'اقتربت ' : 'حان وقت ') + name + ' — صمّت جوالك';
        var g = day.toISOString().slice(0, 10) + '-' + p[0];
        for (var r = 0; r < (c.rep || 1); r++) {
          var a = at + r * GAP * 60000;
          if (a > now + 30000) out.push({ at: a, title: title, group: g, prayer: p[1] });
        }
        if (back > 0 && adh + back * 60000 > now + 30000)
          out.push({ at: adh + back * 60000, title: 'انقضت ' + name + ' — أعِد جوالك إلى وضعه', group: g + '-back', prayer: p[1] + ' (إعادة)', stop: 'أعدتُه' });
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
      st.hidden = true; body.hidden = false; draw(body, s);
    }, function () { st.textContent = 'هذه الميزة في تطبيق «مصحف العهد» على الآيفون فقط.'; });
  }

  function draw(body, s) {
    var c = cfg();
    var opt = function (v, t, cur) { return '<option value="' + v + '"' + (String(v) === String(cur) ? ' selected' : '') + '>' + esc(t) + '</option>'; };
    body.innerHTML =
      '<p class="pa-note">في الموعد الذي تختاره حول الأذان يرنّ جرس يذكّرك بتصميت جوالك، ويعود إن لم تضغط «صمّتُّه»، وإن شئت ذكّرك بعد الصلاة بإعادته. الميزة في طور التجربة.</p>' +
      '<label class="pa-row pa-main"><span>تفعيل تنبيه الصلاة</span><input type="checkbox" data-k="on"' + (c.on ? ' checked' : '') + '></label>' +
      '<div class="pa-grp"><b>الموقع</b><p class="pa-place">' + esc(c.place || 'لم يُحدَّد بعد') + '</p>' +
        '<button type="button" class="pa-btn" data-a="geo">تحديد موقعي</button>' +
        '<select class="pa-sel" data-k="city"><option value="">أو اختر مدينة…</option>' + CITIES.map(function (x, i) { return opt(i, x[0], ''); }).join('') + '</select></div>' +
      '<div class="pa-grp"><b>الصلوات</b>' + PR.map(function (p) {
        return '<label class="pa-row"><span>' + p[1] + ' <small class="pa-t" data-t="' + p[0] + '"></small></span><input type="checkbox" data-p="' + p[0] + '"' + (c.prayers[p[0]] ? ' checked' : '') + '></label>';
      }).join('') + '</div>' +
      '<div class="pa-grp"><b>موعد التنبيه</b><label class="pa-row"><span>التنبيه بالتصميت</span><select class="pa-sel" data-k="off">' +
        opt(-30, 'قبل الأذان بـ ٣٠ دقيقة', c.off) + opt(-20, 'قبل الأذان بـ ٢٠ دقيقة', c.off) + opt(-15, 'قبل الأذان بـ ١٥ دقيقة', c.off) +
        opt(-10, 'قبل الأذان بـ ١٠ دقائق', c.off) + opt(-5, 'قبل الأذان بـ ٥ دقائق', c.off) + opt(0, 'مع الأذان', c.off) +
        opt(5, 'بعد الأذان بـ ٥ دقائق', c.off) + opt(10, 'بعد الأذان بـ ١٠ دقائق', c.off) + opt(15, 'بعد الأذان بـ ١٥ دقيقة', c.off) + '</select></label>' +
        '<label class="pa-row"><span>عدد مرات التنبيه</span><select class="pa-sel" data-k="rep">' +
        opt(1, 'مرة واحدة', c.rep) + opt(2, 'مرتان', c.rep) + opt(3, 'ثلاث مرات', c.rep) + '</select></label>' +
        '<p class="pa-hint">بين كل تنبيه والذي بعده ٤ دقائق، ويتوقف التكرار إذا ضغطت «صمّتُّه».</p>' +
        '<label class="pa-row"><span>التذكير بإعادة الجوال إلى وضعه</span><select class="pa-sel" data-k="back">' +
        opt(0, 'بلا تذكير', c.back) + opt(20, 'بعد الأذان بـ ٢٠ دقيقة', c.back) + opt(25, 'بعد الأذان بـ ٢٥ دقيقة', c.back) + opt(30, 'بعد الأذان بـ ٣٠ دقيقة', c.back) +
        opt(40, 'بعد الأذان بـ ٤٠ دقيقة', c.back) + opt(45, 'بعد الأذان بـ ٤٥ دقيقة', c.back) + opt(60, 'بعد الأذان بساعة', c.back) + '</select></label></div>' +
      '<div class="pa-grp"><b>الجمعة</b><label class="pa-row"><span>التنبيه بالتصميت</span><select class="pa-sel" data-k="jumua">' +
        opt(0, 'مع أذان الظهر', c.jumua) + opt(30, 'قبله بنصف ساعة', c.jumua) + opt(45, 'قبله بثلاثة أرباع الساعة', c.jumua) + opt(60, 'قبله بساعة', c.jumua) + opt(90, 'قبله بساعة ونصف', c.jumua) + '</select></label>' +
        '<label class="pa-row"><span>التذكير بإعادة الجوال</span><select class="pa-sel" data-k="jback">' +
        opt(0, 'بلا تذكير', c.jback) + opt(30, 'بعد الأذان بنصف ساعة', c.jback) + opt(45, 'بعد الأذان بـ ٤٥ دقيقة', c.jback) + opt(60, 'بعد الأذان بساعة', c.jback) + opt(75, 'بعد الأذان بساعة وربع', c.jback) + '</select></label></div>' +
      '<p class="pa-sum"></p>' +
      '<div class="pa-grp pa-test"><b>التجربة</b><button type="button" class="pa-btn" data-a="test">جرّب الجرس بعد دقيقة</button>' +
        '<button type="button" class="pa-btn pa-lite" data-a="log">سجل التنبيهات</button><div class="pa-log" hidden></div></div>';

    var sum = body.querySelector('.pa-sum');
    var showTimes = function () {
      var c2 = cfg();
      if (c2.lat == null) return;
      adhan().then(function (A) {
        var t = times(A, c2, new Date());
        body.querySelectorAll('.pa-t').forEach(function (e) { e.textContent = hm(t[e.getAttribute('data-t')]); });
      });
    };
    var refresh = function () {
      var c2 = cfg();
      if (!c2.on) { sum.textContent = 'التنبيه متوقف.'; return; }
      if (c2.lat == null) { sum.textContent = 'حدّد موقعك أو مدينتك ليبدأ التنبيه.'; return; }
      sum.textContent = '…';
      apply().then(function (r) {
        sum.textContent = r && r.scheduled != null ? 'جُدول ' + arN(r.scheduled) + ' تنبيهًا للأيام الخمسة القادمة.' + (r.errors ? ' (تعذّر ' + arN(r.errors) + ')' : '') : 'تم.';
      }, function (e) { sum.textContent = 'تعذّرت الجدولة: ' + (e && e.message || e); });
    };
    var ensureAuth = function () {
      return nat('status').then(function (s2) {
        if (s2.auth === 'authorized') return true;
        return nat('request').then(function (r) { return r && r.auth === 'authorized'; });
      });
    };

    body.querySelector('[data-k="on"]').onchange = function () {
      var el = this, c2 = cfg();
      if (!el.checked) { c2.on = false; save(c2); refresh(); return; }
      ensureAuth().then(function (ok) {
        if (!ok) { el.checked = false; sum.textContent = 'لم يُسمح للتطبيق بالمنبّه. يمكنك السماح له من الإعدادات ← مصحف العهد.'; return; }
        c2.on = true; save(c2); refresh();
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
    body.querySelectorAll('[data-p]').forEach(function (b) {
      b.onchange = function () { var c2 = cfg(); c2.prayers[b.getAttribute('data-p')] = b.checked ? 1 : 0; save(c2); refresh(); };
    });
    ['rep', 'off', 'back', 'jumua', 'jback'].forEach(function (k) {
      body.querySelector('[data-k="' + k + '"]').onchange = function () { var c2 = cfg(); c2[k] = +this.value; save(c2); refresh(); };
    });
    body.querySelector('[data-a="test"]').onclick = function () {
      var b = this;
      ensureAuth().then(function (ok) {
        if (!ok) { sum.textContent = 'لم يُسمح للتطبيق بالمنبّه.'; return; }
        return nat('schedule', { append: true, alarms: [{ at: Date.now() + 60000, title: 'تجربة: حان وقت الصلاة — صمّت جوالك', group: 'test-' + Date.now(), prayer: 'تجربة' }] })
          .then(function () { b.textContent = 'سيرنّ الجرس بعد دقيقة — أقفل الجوال وانتظر'; setTimeout(function () { b.textContent = 'جرّب الجرس بعد دقيقة'; }, 60000); });
      }).catch(function (e) { sum.textContent = 'تعذّرت التجربة: ' + (e && e.message || e); });
    };
    body.querySelector('[data-a="log"]').onclick = function () {
      var lg = body.querySelector('.pa-log');
      if (!lg.hidden) { lg.hidden = true; return; }
      nat('log').then(function (r) {
        var a = (r && r.entries) || [];
        lg.innerHTML = a.length ? a.slice().reverse().slice(0, 60).map(function (e) {
          var at = new Date(e.at), pr = new Date(e.pressed), dl = Math.round((e.pressed - e.at) / 1000);
          return '<div class="pa-li"><b>' + esc(e.prayer || '') + '</b> موعده ' + hm(at) + ' · ضُغط ' + hm(pr) + ' (' + arN(dl) + ' ث) · ' + (e.action === 'silenced' ? (/إعادة/.test(e.prayer || '') ? 'أعدتُه' : 'صمّتُّه') : 'لاحقًا') + '</div>';
        }).join('') : '<div class="pa-li">لا شيء بعد. يُسجَّل هنا كل ضغط على «صمّتُّه» أو «لاحقًا» مع موعد الجرس.</div>';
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
