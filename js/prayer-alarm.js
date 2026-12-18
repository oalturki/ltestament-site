/* منبّه الصلاة — the iPhone app only (iOS 26+). For each prayer up to three reminders, each chosen or not (the owner,
   Dec 8 2026): before the adhan (minutes chosen: to get ready), with it, and after it (minutes chosen: for one who heard
   it and was busy, or goes at the iqamah). Each one is a silent notification, a notification with a sound, or a bell —
   a real alarm (Apple's AlarmKit, through the app's own PrayerAlarm plugin) that rings though the phone is silent,
   until stopped, with «إيقاف» and «أعِد التذكير». The prayer times are reckoned on the phone by Umm al-Qura
   (adhan-js, MIT) from the reader's location. Friday's noon is the Jumu'ah, at the Dhuhr's time, with its own setting.
   Silencing the phone (Shortcuts) comes next. On trial. */
(function () {
  'use strict';
  var KEY = 'lt_palarm';
  var PR = [['fajr', 'الفجر'], ['dhuhr', 'الظهر'], ['asr', 'العصر'], ['maghrib', 'المغرب'], ['isha', 'العشاء'], ['jumua', 'الجمعة']];
  // the reminders' rows: the prayers and the sunrise (to wake before it, Fajr's last moment, or to know when the time
  // after it that prayer is not offered has passed — the owner, Dec 9 2026). The sunrise has no silencing and is not
  // in «الكل» (that row is for the prayers)
  var RR = [PR[0], ['sunrise', 'الشروق']].concat(PR.slice(1));
  var DAYS = 5;             // days scheduled ahead; renewed whenever the app is opened
  var MAXB = 180, MAXA = 60; // minutes allowed before and after the adhan
  // other reminders (the owner, Dec 9 2026): each set by minutes after one time or before another
  var XR = [['duha', 'صلاة الضحى', [['sunrise', 'بعد الشروق', 1], ['dhuhr', 'قبل الظهر', -1]], 20],
            ['sabah', 'أذكار الصباح', [['fajr', 'بعد الفجر', 1], ['dhuhr', 'قبل الظهر', -1]], 30],
            ['masa', 'أذكار المساء', [['asr', 'بعد العصر', 1], ['maghrib', 'قبل المغرب', -1]], 30]];
  var MAXX = 300;
  var NOTE_CAP = 60;        // the phone keeps 64 notifications scheduled at most
  // the bells (the owner, Dec 10 2026): the phone's sound, none (its buttons without a sound, for the mosque), or a
  // short soft tone
  var isBell = function (k) { return k === 'bell' || k === 'bellq' || k === 'bellt'; };
  var bellSnd = function (k) { return k === 'bellq' ? 'silent' : k === 'bellt' ? 'tone' : ''; };
  var KINDS = [['bell', 'منبّه'], ['bellq', 'منبّه صامت'], ['bellt', 'منبّه بنغمة قصيرة'], ['sound', 'إشعار بصوت'], ['note', 'إشعار صامت']];
  var CITIES = [['مكة المكرمة', 21.4225, 39.8262], ['المدينة المنورة', 24.4672, 39.6111], ['الرياض', 24.7136, 46.6753], ['جدة', 21.4858, 39.1925],
    ['الدمام', 26.4207, 50.0888], ['الخبر', 26.2172, 50.1971], ['الطائف', 21.2703, 40.4158], ['بريدة', 26.3592, 43.9818], ['حائل', 27.5114, 41.7208],
    ['تبوك', 28.3838, 36.5550], ['أبها', 18.2164, 42.5053], ['جازان', 16.8892, 42.5511], ['نجران', 17.5656, 44.2289], ['الأحساء', 25.3833, 49.5860]];

  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  // the digits as the phone shows them (its language and region settings): ١١:٤٥ where it writes Arabic digits, else 11:45
  var DEVAR = (function () { try { return new Intl.NumberFormat().format(1) !== '1'; } catch (e) { return true; } })();
  var digAr = function () { try { var d = (JSON.parse(localStorage.getItem('lt_palarm') || '{}').calc || {}).digits; return d === 'ar' ? true : d === 'en' ? false : DEVAR; } catch (e) { return DEVAR; } };
  var arN = function (s) { return digAr() ? String(s).replace(/\d/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[d]; }) : String(s); };
  var hm = function (d) { return arN(String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')); };

  var dflt = function (k) { return { on: 1, pre: { on: 0, min: 10, kind: 'note' }, adh: { on: k === 'sunrise' ? 0 : 1, kind: k === 'fajr' ? 'bell' : 'sound' }, post: { on: 0, min: k === 'sunrise' ? 15 : 5, kind: 'note' } }; };
  function cfg() {
    var c = { on: false, again: 5, lat: null, lng: null, place: '', p: {}, sil: {} };
    try { var s = JSON.parse(localStorage.getItem(KEY) || '{}'); for (var k in s) c[k] = s[k]; } catch (e) {}
    RR.forEach(function (x) {
      var o = c.p[x[0]];
      if (!o) { c.p[x[0]] = dflt(x[0]); return; }
      if (o.adh) return;
      // from the trial's single bell: it becomes the reminder at the same place around the adhan
      var n = dflt(x[0]); n.on = o.on ? 1 : 0; n.adh.on = 0;
      var w = o.side < 0 ? 'pre' : o.side > 0 ? 'post' : 'adh';
      n[w].on = 1; n[w].kind = 'bell'; if (w !== 'adh') n[w].min = o.min || n[w].min;
      c.p[x[0]] = n;
    });
    // a prayer turned off (the earlier settings): its reminders off — in the table each reminder stands alone
    RR.forEach(function (x) { var o = c.p[x[0]]; if (!o.on) { o.pre.on = o.adh.on = o.post.on = 0; o.on = 1; } });
    c.x = c.x || {};
    XR.forEach(function (x) { if (!c.x[x[0]]) c.x[x[0]] = { on: 0, kind: 'sound', from: x[2][0][0], min: x[3] }; });
    if (c.sil.p) PR.forEach(function (x) { var r = c.sil.p[x[0]]; if (r && !r.kind) r.kind = c.sil.kind || 'dnd'; });
    delete c.silence; delete c.back;
    if (c.auto == null) c.auto = c.place && /^موقع/.test(c.place) ? 1 : 0;   // a place taken by the phone before the switch came: automatic
    // silencing the phone (Shortcuts does it): Do Not Disturb or the airplane mode; by a button on the bell or by
    // itself at a time around the adhan; until some minutes after the adhan, for each prayer
    var sd = { on: 0, kind: 'dnd', mode: 'button', side: 0, min: 0, dur: { fajr: 25, dhuhr: 20, asr: 20, maghrib: 15, isha: 20, jumua: 50 } };
    for (var q in sd) if (c.sil[q] == null) c.sil[q] = sd[q];
    PR.forEach(function (x) { if (c.sil.dur[x[0]] == null) c.sil.dur[x[0]] = sd.dur[x[0]]; });
    // since Dec 9 2026 each prayer has its own start (before, at or after the adhan, by minutes) and its own length,
    // counted from the start; the button on the bell is gone (it took the place of «أعِد التذكير»)
    if (!c.sil.p) {
      c.sil.p = {};
      PR.forEach(function (x) {
        var k = x[0], side = c.sil.mode === 'auto' ? (+c.sil.side || 0) : 0, mn = side ? Math.max(1, +c.sil.min || 5) : 0, end = +c.sil.dur[k] || 0;
        var len = Math.max(5, end - side * mn);
        c.sil.p[k] = { on: end > 0 ? 1 : 0, side: side, min: mn || 10, dur: k === 'jumua' && c.sil.mode !== 'auto' ? Math.max(len, 50) : len };
      });
    }
    PR.forEach(function (x) { if (!c.sil.p[x[0]]) c.sil.p[x[0]] = { on: 1, side: 0, min: 10, dur: x[0] === 'jumua' ? 60 : 20 }; });
    c.sil.mode = 'auto';
    PR.forEach(function (x) { var r = c.sil.p && c.sil.p[x[0]]; if (r && !r.kind) r.kind = c.sil.kind || 'dnd'; });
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
  // the ways of reckoning (the owner's list from «إلا صلاتي», Dec 9 2026): the library's own, and those it lacks by
  // their angles
  var METHODS = [
    ['ummalqura', 'أم القرى (السعودية)', function (A) { return A.CalculationMethod.UmmAlQura(); }],
    ['mwl', 'رابطة العالم الإسلامي', function (A) { return A.CalculationMethod.MuslimWorldLeague(); }],
    ['egypt', 'الهيئة المصرية العامة للمساحة', function (A) { return A.CalculationMethod.Egyptian(); }],
    ['karachi', 'جامعة العلوم الإسلامية بكراتشي', function (A) { return A.CalculationMethod.Karachi(); }],
    ['isna', 'الجمعية الإسلامية لأمريكا الشمالية (إسنا)', function (A) { return A.CalculationMethod.NorthAmerica(); }],
    ['moon', 'لجنة رؤية الهلال', function (A) { return A.CalculationMethod.MoonsightingCommittee(); }],
    ['dubai', 'هيئة الشؤون الإسلامية (الإمارات)', function (A) { return A.CalculationMethod.Dubai(); }],
    ['kuwait', 'الكويت', function (A) { return A.CalculationMethod.Kuwait(); }],
    ['qatar', 'قطر', function (A) { return A.CalculationMethod.Qatar(); }],
    ['algeria', 'وزارة الشؤون الدينية (الجزائر)', function (A) { var p = A.CalculationMethod.Other(); p.fajrAngle = 18; p.ishaAngle = 17; return p; }],
    ['tunisia', 'وزارة الشؤون الدينية (تونس)', function (A) { var p = A.CalculationMethod.Other(); p.fajrAngle = 18; p.ishaAngle = 18; return p; }],
    ['singapore', 'المجلس الديني الإسلامي (سنغافورة)', function (A) { return A.CalculationMethod.Singapore(); }],
    ['malaysia', 'دائرة التنمية الإسلامية (ماليزيا)', function (A) { var p = A.CalculationMethod.Other(); p.fajrAngle = 20; p.ishaAngle = 18; return p; }],
    ['indonesia', 'وزارة الشؤون الدينية (إندونيسيا)', function (A) { var p = A.CalculationMethod.Other(); p.fajrAngle = 20; p.ishaAngle = 18; return p; }],
    ['turkey', 'رئاسة الشؤون الدينية (تركيا)', function (A) { return A.CalculationMethod.Turkey(); }],
    ['tehran', 'معهد الجيوفيزياء (طهران)', function (A) { return A.CalculationMethod.Tehran(); }]
  ];
  // «تلقائي»: Umm al-Qura inside the Kingdom (by the place), else the country's way by the phone's time zone, else the
  // Muslim World League
  var TZM = { 'Africa/Cairo': 'egypt', 'Asia/Karachi': 'karachi', 'Asia/Dubai': 'dubai', 'Asia/Muscat': 'dubai', 'Asia/Kuwait': 'kuwait',
    'Asia/Qatar': 'qatar', 'Asia/Bahrain': 'qatar', 'Africa/Algiers': 'algeria', 'Africa/Tunis': 'tunisia', 'Asia/Singapore': 'singapore',
    'Asia/Kuala_Lumpur': 'malaysia', 'Asia/Jakarta': 'indonesia', 'Europe/Istanbul': 'turkey', 'Asia/Tehran': 'tehran', 'Asia/Riyadh': 'ummalqura' };
  var inKSA = function (c) { return c.lat != null && c.lat > 16 && c.lat < 32.3 && c.lng > 34.4 && c.lng < 55.7; };
  function methodOf(c) {
    var m = c.calc && c.calc.method;
    if (m && m !== 'auto') return m;
    if (inKSA(c)) return 'ummalqura';
    var tz = ''; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
    return TZM[tz] || (/^America\//.test(tz) ? 'isna' : 'mwl');
  }
  // the minute of caution (as «مؤذني», which the mosques of the Kingdom follow): the sunrise a minute earlier, Asr,
  // Maghrib and Isha a minute later; on by itself with Umm al-Qura
  // the minute of caution: now only for those who ask it (the owner, Dec 10 2026) — the rounding below already keeps
  // every prayer from being called before its time
  var ihtiyat = function (c) { var v = c.calc && c.calc.ihtiyat; return !!v; };
  var PK = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
  // the day's times, each a Date on the whole minute: the method, the Asr's school, Ramadan's Isha in Umm al-Qura,
  // the caution and the reader's own minutes
  function times(A, c, day) {
    var mk = methodOf(c), p = (METHODS.filter(function (x) { return x[0] === mk; })[0] || METHODS[0])[2](A);
    if (mk === 'ummalqura' && ramadan(day)) p.ishaInterval = 120;
    if (c.calc && c.calc.madhab === 'hanafi') p.madhab = A.Madhab.Hanafi;
    p.rounding = A.Rounding.None;
    var t = new A.PrayerTimes(new A.Coordinates(c.lat, c.lng), day, p), ih = ihtiyat(c), adj = (c.calc && c.calc.adj) || {}, out = {};
    PK.forEach(function (k) {
      var m = (+adj[k] || 0) + (+((c.calc && c.calc.hrs) || 0)) * 60 + (ih ? (k === 'sunrise' ? -1 : (k === 'asr' || k === 'maghrib' || k === 'isha') ? 1 : 0) : 0);
      // as the tables of the times have it (the owner, Dec 10 2026): a prayer up to the next whole minute, the sunrise
      // down to the one before — none called before its time, the sunrise never late
      var ms = t[k].getTime() + m * 60000;
      out[k] = new Date((k === 'sunrise' ? Math.floor(ms / 60000) : Math.ceil(ms / 60000)) * 60000);
    });
    return out;
  }

  var mins = function (w, v) { return Math.max(1, Math.min(w === 'pre' ? MAXB : MAXA, Math.round(+v || 0))); };
  var arMin = function (n) { return arN(n) + (n === 1 ? ' دقيقة' : n === 2 ? ' دقيقتين' : n <= 10 ? ' دقائق' : ' دقيقة'); };
  // short, so the alarm's one line shows it whole (the owner, Dec 10 2026): «العشاء بعد ١٠ د», «مضى على العشاء ١٠ د»
  var words = function (w, k, n, m) {
    var d = arN(m) + ' د';
    if (k === 'sunrise') return w === 'pre' ? 'تشرق الشمس بعد ' + d : w === 'adh' ? 'طلعت الشمس' : 'مضى على الشروق ' + d;
    var nm = k === 'jumua' ? 'الجمعة' : n;
    return w === 'pre' ? nm + ' بعد ' + d : w === 'adh' ? 'أذان ' + nm : 'مضى على ' + nm + ' ' + d;
  };
  // every reminder of the days ahead: bells (alarms) and notifications, each in its own list
  // the prayers' khatmas under way (js/khatma.js, when loaded)
  function prayKh() {
    if (!window.Khatma || !window.Khatma.pwird) return [];
    return window.Khatma.list().filter(function (k) { return k.pray && !k.ended && !window.Khatma.stat(k).fin; });
  }
  function plan(A, c, days) {
    var bells = [], notes = [], sil = [], iv = [], now = Date.now(), d0 = new Date(), KH = prayKh(); d0.setHours(12, 0, 0, 0);
    for (var i = 0; i < days; i++) {
      var day = new Date(d0.getTime() + i * 864e5), t = c.lat != null ? times(A, c, day) : null, fri = day.getDay() === 5;
      // «مواعيدي ومهامي» (js/tasks.js, the owner Dec 17 2026): each reminder of the day's appointments and tasks
      if (window.LtTasks) window.LtTasks.due(day, t).forEach(function (r) {
        if (r.at <= now + 30000) return;
        if (r.bell) bells.push({ at: r.at, title: r.title, group: 'tk-' + r.id + '-' + r.at, prayer: r.title, stop: 'إيقاف', again: c.again || 5, second: 'again', until: r.at, sound: '' });
        else notes.push({ at: r.at, title: r.title, body: '', sound: true });
      });
      if (!t) continue;                                               // no place: the prayers' own reminders wait for one
      // the silencing has its own page and switch (the owner, Dec 13 2026): it works with the prayer alarm off too
      RR.forEach(function (x) {
        var k = x[0];
        if (k === 'jumua' ? !fri : (fri && k === 'dhuhr')) return;          // Friday's noon: the Jumu'ah's own setting
        var s = c.p[k];
        var adh = t[k === 'jumua' ? 'dhuhr' : k].getTime(), g0 = day.toISOString().slice(0, 10) + '-' + k;
        if (c.on && s && s.on) ['pre', 'adh', 'post'].forEach(function (w) {
          var r = s[w]; if (!r || !r.on) return;
          var m = w === 'adh' ? 0 : mins(w, r.min), at = adh + (w === 'pre' ? -m : m) * 60000;
          if (at <= now + 30000) return;
          var title = words(w, k, x[1], m);
          if (isBell(r.kind)) bells.push({ at: at, title: title, group: g0 + '-' + w, prayer: x[1], stop: 'إيقاف', again: r.again || c.again || 5, second: 'again', until: adh, sound: bellSnd(r.kind) });
          else notes.push({ at: at, title: title, body: '', sound: r.kind === 'sound' });
        });
        // silencing by itself: at the time chosen around the adhan, for the minutes chosen — gathered, then sent below
        var sp = c.sil.p && c.sil.p[k];
        if (c.sil.on && sp && sp.on && (sp.dur || 0) > 0) {
          var st = adh + (sp.side || 0) * Math.max(0, +sp.min || 0) * 60000;
          iv.push({ st: st, en: st + sp.dur * 60000, kind: sp.kind || c.sil.kind || 'dnd' });
        }
      });
      // the reader's own times (a meeting, a lecture): from an hour to an hour, on the days chosen
      if (c.sil.on) (c.sil.cx || []).forEach(function (o) {
        if (!o.days || o.days.indexOf(day.getDay()) < 0 || !o.from || !o.to) return;
        var a = o.from.split(':'), b = o.to.split(':'), d1 = new Date(day), d2 = new Date(day);
        d1.setHours(+a[0], +a[1], 0, 0); d2.setHours(+b[0], +b[1], 0, 0); if (d2 <= d1) d2 = new Date(d2.getTime() + 864e5);
        iv.push({ st: d1.getTime(), en: d2.getTime(), kind: o.kind || 'dnd' });
      });
      // the day's prayer times, for «ختمة الصلوات» (js/khatma.js counts its prayers by them)
      if (i === 0) try { var hh = function (d) { return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); };
        localStorage.setItem('lt_pa_tt', JSON.stringify({ fajr: hh(t.fajr), dhuhr: hh(t.dhuhr), asr: hh(t.asr), maghrib: hh(t.maghrib), isha: hh(t.isha) })); } catch (e) {}
      // ختمة الصلوات (the owner, Dec 10 2026): the wird after each prayer chosen — a notification (and, unread, another
      // when the prayer is over), or a bell, silent or with a short tone, with its «stop» and «again»
      KH.forEach(function (k) {
        var P = k.pray;
        (P.pr || []).forEach(function (x) {
          if (!t[x]) return;
          // the reminder before the adhan, at it, or after it (P.side, the owner Dec 11 2026); the wird is that prayer's
          var adh = t[x].getTime(), at = adh + (P.side < 0 ? -1 : 1) * (+P.after || 0) * 60000, nm = (PR.filter(function (y) { return y[0] === x; })[0] || [0, ''])[1];
          var w = window.Khatma.pwird(k, Math.max(at, adh) + 1000); if (!w.to || w.pr !== x) return;
          var rng = 'ص ' + arN(w.from) + (w.to > w.from ? '–' + arN(w.to) : '');
          if (isBell(P.rem)) { if (at > now + 30000) bells.push({ at: at, title: 'ورد ' + nm + ': ' + rng, group: day.toISOString().slice(0, 10) + '-wd-' + k.id + '-' + x, prayer: 'ورد ' + nm, stop: 'إيقاف', again: +P.again || 5, second: 'again', until: at, sound: bellSnd(P.rem) }); return; }
          if (at > now + 30000) notes.push({ at: at, title: 'ورد ' + nm + ': ' + rng, body: '', sound: false, page: w.from, kh: k.id });
          // the prayer over (its silencing ended, or half an hour after the adhan): the wird not read yet
          var sp = c.sil && c.sil.on && c.sil.p && c.sil.p[x], fin = sp && sp.on && sp.dur > 0 ? adh + (sp.side || 0) * Math.max(0, +sp.min || 0) * 60000 + sp.dur * 60000 + 60000 : adh + 30 * 60000;
          var w2 = window.Khatma.pwird(k, fin + 1000);
          if (fin > now + 30000 && fin > at && w2.to && w2.pr === x) notes.push({ at: fin, title: 'لم تقرأ ورد ' + nm + ' بعد: ص ' + arN(w2.from) + (w2.to > w2.from ? '–' + arN(w2.to) : ''), body: '', sound: false, page: w2.from, kh: k.id });
        });
      });
      // the other reminders: minutes after one time, or before another
      XR.forEach(function (x) {
        var r = c.x && c.x[x[0]]; if (!r || !r.on) return;
        var f = x[2].filter(function (y) { return y[0] === r.from; })[0] || x[2][0];
        var at = t[f[0]].getTime() + f[2] * Math.max(1, Math.min(MAXX, +r.min || x[3])) * 60000;
        if (at <= now + 30000) return;
        if (isBell(r.kind)) bells.push({ at: at, title: x[1], group: day.toISOString().slice(0, 10) + '-x-' + x[0], prayer: x[1], stop: 'إيقاف', again: r.again || c.again || 5, second: 'again', until: at, sound: bellSnd(r.kind) });
        else notes.push({ at: at, title: x[1], body: '', sound: r.kind === 'sound' });
      });
    }
    // the silencings, joined where they meet (a meeting into the noon prayer): each begins at its own time, and the
    // phone comes back only when the last of them ends; one under way is not begun again
    iv.sort(function (a, b) { return a.st - b.st; });
    for (var j = 0; j < iv.length;) {
      var grp = [iv[j]], E = iv[j].en; j++;
      while (j < iv.length && iv[j].st <= E) { grp.push(iv[j]); E = Math.max(E, iv[j].en); j++; }
      if (E <= now + 30000) continue;
      var kinds = {};
      grp.forEach(function (g) {
        kinds[g.kind] = 1;
        if (g.st < now + 30000) return;
        sil.push({ at: g.st, action: g.kind === 'air' ? 'airOn' : g.kind === 'silent' ? 'silOn' : 'dnd', until: E });
      });
      if (kinds.air) sil.push({ at: E, action: 'airOff', until: E });
      if (kinds.silent) sil.push({ at: E, action: 'silOff', until: E });
    }
    return { bells: bells, notes: notes, sil: sil };
  }
  // how many days the notifications can cover (the phone keeps 64 at most); the bells: always five
  function noteDays(c) {
    var perDay = 0;
    RR.forEach(function (x) {
      var s = c.p[x[0]]; if (!s || !s.on || x[0] === 'jumua') return;
      ['pre', 'adh', 'post'].forEach(function (w) { if (s[w] && s[w].on && !isBell(s[w].kind)) perDay++; });
    });
    XR.forEach(function (x) { var r = c.x && c.x[x[0]]; if (r && r.on && !isBell(r.kind)) perDay++; });
    prayKh().forEach(function (k) { if (!isBell(k.pray.rem)) perDay += 2 * (k.pray.pr || []).length; });
    if (c.sil && c.sil.on) (c.sil.cx || []).forEach(function (o) { perDay += (o.kind === 'dnd' ? 1 : 3) * Math.min(1, (o.days || []).length); });
    if (c.sil && c.sil.on && c.sil.p) PR.forEach(function (x) { var sp = c.sil.p[x[0]]; if (x[0] !== 'jumua' && sp && sp.on) perDay += (sp.kind || c.sil.kind) === 'dnd' ? 1 : 3; });
    return perDay ? Math.max(1, Math.min(DAYS, Math.floor(NOTE_CAP / perDay))) : DAYS;
  }

  var applying = null;
  function khLoad() {
    if (window.Khatma && window.Khatma.pwird) return Promise.resolve();
    return new Promise(function (ok) { var s = document.createElement('script'); s.src = '/js/khatma.js?v=46'; s.onload = ok; s.onerror = ok; document.head.appendChild(s); });
  }
  var khTried = false, tkTried = false;
  function tkLoad() {
    return new Promise(function (ok) { var s = document.createElement('script'); s.src = '/js/tasks.js?v=14'; s.onload = ok; s.onerror = ok; document.head.appendChild(s); });
  }
  // whether «مواعيدي ومهامي» has a reminder (read before js/tasks.js is loaded)
  var tkRem = function () { try { return /"rk":"(note|bell)"/.test((localStorage.getItem('lt_tasks') || '') + (localStorage.getItem('lt_tasks_dev') || '')); } catch (e) { return false; } };
  function apply() {
    // the prayers' khatmas: js/khatma.js first (once), then on as before
    if (!(window.Khatma && window.Khatma.pwird) && !khTried) { khTried = true; return khLoad().then(apply); }
    if (!window.LtTasks && !tkTried) { tkTried = true; return tkLoad().then(apply); }
    var c = cfg(), anyT = !!(window.LtTasks && window.LtTasks.anyRem());
    var anyX = XR.some(function (x) { return c.x && c.x[x[0]] && c.x[x[0]].on; }) || prayKh().length > 0;
    if ((!c.on && !anyX && !(c.sil && c.sil.on) && !anyT) || (c.lat == null && !anyT)) return Promise.all([nat('cancelAll').catch(function () {}), nat('scheduleNotes', { notes: [] }).catch(function () {}), nat('setSilence', { events: [] }).catch(function () {})]);
    if (applying) return applying;
    applying = adhan().then(function (A) {
      var pb = plan(A, c, DAYS), nd = noteDays(c), lim = Date.now() + nd * 864e5;
      var pn = plan(A, c, nd), notes = pn.notes.filter(function (n) { return n.at < lim; }).sort(function (a, b) { return a.at - b.at; }).slice(0, NOTE_CAP), sil = pn.sil.filter(function (n) { return n.at < lim; });
      return Promise.all([nat('schedule', { alarms: pb.bells }), nat('scheduleNotes', { notes: notes, again: c.again || 5 }), nat('setSilence', { events: sil }).catch(function () { return {}; })])
        .then(function (r) { return { bells: r[0] && r[0].scheduled, notes: r[1] && r[1].scheduled, errors: ((r[0] && r[0].errors) || 0) + ((r[1] && r[1].errors) || 0), noteDays: nd }; });
    }).then(function (r) { try { localStorage.setItem('lt_palarm_at', String(Date.now())); } catch (e) {} applying = null; return r; },
            function (e) { applying = null; throw e; });
    return applying;
  }

  function authAll() {
    return nat('status').then(function (s2) {
      var a = s2.auth === 'authorized' ? Promise.resolve(true) : nat('request').then(function (r) { return r && r.auth === 'authorized'; });
      return a.then(function (ok) {
        return nat('notesStatus').then(function (n) { return n.auth === 'authorized' ? true : nat('notesRequest').then(function (r) { return r && r.auth === 'authorized'; }); })
          .then(function (okN) { return { bell: ok, note: okN }; });
      });
    });
  }
  // «التذكيرات» — its own page in the settings (the owner, Dec 9 2026): صلاة الضحى، أذكار الصباح والمساء
  function mountX(box) {
    box.innerHTML = '<div class="pa-wrap"><div class="pa-body pa-xbody">' + xHtml(cfg()) + '</div></div>';
    xWireIn(box.querySelector('.pa-xbody'));
  }
  function xWireIn(root) {
    root.querySelectorAll('.pa-xc').forEach(function (b) {
      b.onclick = function () {
        var key = b.getAttribute('data-x'), x = XR.filter(function (y) { return y[0] === key; })[0], r0 = cfg().x[key];
        var kind = r0.on ? r0.kind : 'off', from = r0.from, m = +r0.min || x[3], own = false, ag = +r0.again || cfg().again || 5;
        var KD = [['off', 'لا تذكير'], ['note', 'إشعار صامت'], ['sound', 'إشعار بصوت'], ['bell', 'منبّه'], ['bellq', 'منبّه صامت'], ['bellt', 'منبّه بنغمة قصيرة']];
        var MS = [5, 10, 15, 20, 30, 45, 60, 90, 120, 150, 180, 240];
        var ov = document.createElement('div'); ov.className = 'pa-ov';
        var draw3 = function () {
          var ms = MS.slice(); if (ms.indexOf(m) < 0) { ms.push(m); ms.sort(function (p, q) { return p - q; }); }
          ov.innerHTML = '<div class="pa-ed"><b>' + esc('ضبط تذكير ' + x[1]) + '</b>' +
            '<label class="pa-edf"><span>نوع التنبيه</span><select data-kind>' + KD.map(function (y) {
              return '<option value="' + y[0] + '"' + (y[0] === kind ? ' selected' : '') + '>' + y[1] + '</option>'; }).join('') + '</select></label>' +
            (kind === 'off' ? '' :
              '<div class="pa-seg pa-seg2" data-from>' + x[2].map(function (y) { return '<button type="button" data-v="' + y[0] + '"' + (y[0] === from ? ' class="on"' : '') + '>' + y[1] + '</button>'; }).join('') + '</div>' +
              '<label class="pa-edf"><span>بـ</span><select data-min>' +
                ms.map(function (v) { return '<option value="' + v + '"' + (v === m && !own ? ' selected' : '') + '>' + arMin(v) + '</option>'; }).join('') +
                '<option value="own"' + (own ? ' selected' : '') + '>رقم آخر…</option></select></label>' +
              (own ? '<label class="pa-edf"><span>اكتب الدقائق</span><input data-own type="number" inputmode="numeric" min="1" max="' + MAXX + '" value="' + m + '"></label>' +
                '<p class="pa-edh">من ١ إلى ' + arN(MAXX) + ' دقيقة.</p>' : '')) +
            (isBell(kind) ? agHtml(ag) : '') + '<div class="pa-edb"><button type="button" class="pa-btn" data-ok>حفظ</button><button type="button" class="pa-btn pa-lite" data-x>إلغاء</button></div></div>';
          ov.querySelector('[data-kind]').onchange = function () { kind = this.value; draw3(); };
          var ag3 = ov.querySelector('[data-again]'); if (ag3) ag3.onchange = function () { ag = +this.value; };
          ov.querySelectorAll('[data-from] button').forEach(function (bt) { bt.onclick = function () { from = bt.getAttribute('data-v'); draw3(); }; });
          var sm = ov.querySelector('[data-min]');
          if (sm) sm.onchange = function () { if (this.value === 'own') { own = true; draw3(); var i = ov.querySelector('[data-own]'); i.focus(); i.select(); } else { own = false; m = +this.value; draw3(); } };
          var oi = ov.querySelector('[data-own]');
          if (oi) { oi.oninput = function () { if (this.value !== '') m = Math.max(1, Math.min(MAXX, Math.round(+this.value || 1))); }; oi.onchange = function () { this.value = m; }; }
          ov.querySelector('[data-x]').onclick = function () { ov.remove(); };
          ov.querySelector('[data-ok]').onclick = function () {
            ov.remove();
            var c3 = cfg(), r = c3.x[key]; r.on = kind === 'off' ? 0 : 1; if (kind !== 'off') r.kind = kind; r.from = from; r.min = m; if (isBell(kind)) r.again = ag;
            save(c3);
            (kind === 'off' ? Promise.resolve() : authAll()).then(function () { return apply(); }).catch(function () {});
            var g = root.querySelector('.pa-xg'), n = document.createElement('div'); n.innerHTML = xHtml(cfg()); g.replaceWith(n.firstChild); xWireIn(root);
          };
        };
        ov.onclick = function (e) { if (e.target === ov) ov.remove(); };
        draw3(); document.body.appendChild(ov);
      };
    });
  }

  // the silencing's trial (the owner, Dec 9 2026): half a minute, in silent mode, which neither cuts the internet nor
  // the calls; but if a prayer or a time of one's own is set to airplane mode or to do-not-disturb, that one is tried,
  // so the phone asks its leave now, at the setting up, and not first at a prayer
  function trialRun(b) {
    var k = b.getAttribute('data-k') || 'silent', box = b.closest('.pa-try'), t = box && box.querySelector('.pa-tryt');
    var say = function (m) { if (t) { t.textContent = m; t.hidden = !m; } };
    clearTimeout(trialRun.tm);
    nat('notesStatus').then(function (n) { return n.auth === 'authorized' ? true : nat('notesRequest').then(function (r) { return r.auth === 'authorized'; }); })
      .then(function (ok) {
        if (!ok) { say('لم يُسمح للتطبيق بالإشعارات'); return; }
        return nat('silenceTest', { kind: k, seconds: 30, minutes: 1 }).then(function () {
          say('يجري تفعيل الوضع المختار لمدة نصف دقيقة');
          trialRun.tm = setTimeout(function () { say(''); }, 30000);
        });
      }).catch(function (e) { say('تعذّرت التجربة، حاول مرة أخرى'); });
  }
  // the trial of each mode (the owner, Dec 9 2026): seen before it is chosen, and its leave asked at the setting up
  var tryHtml = function () {
    return '<div class="pa-try"><div class="pa-tryb">' +
      [['silent', 'الصامت'], ['dnd', 'عدم الإزعاج'], ['air', 'الطيران']].map(function (x) { return '<button type="button" class="pa-btn pa-lite" data-a="stest" data-k="' + x[0] + '">' + x[1] + '</button>'; }).join('') +
      '</div><p class="pa-tryt" hidden></p></div>';
  };
  // has the shortcut ever run? true, false, or null when the app cannot tell (a build before it could)
  function scSeen() { return nat('shortcutStatus').then(function (r) { return !!(r && r.seen); }, function () { return null; }); }
  // the window that asks for the shortcut, when the silencing is on and it has never run
  function scPop() {
    var ov = document.createElement('div'); ov.className = 'pa-ov';
    ov.innerHTML = '<div class="pa-ed pa-scpop"><b>خطوة واحدة قبل التصميت</b>' + setupBody(1) +
      '<div class="pa-edb"><button type="button" class="pa-btn pa-lite" data-x>لاحقًا</button></div></div>';
    ov.querySelector('[data-a="scadd"]').onclick = function () { location.href = SC_URL; };
    ov.querySelectorAll('[data-a="stest"]').forEach(function (b) { b.onclick = function () { trialRun(b); }; });
    ov.querySelector('[data-x]').onclick = function () { ov.remove(); };
    ov.onclick = function (e) { if (e.target === ov) ov.remove(); };
    document.body.appendChild(ov);
  }

  // «تصميت الجوال» — its own page in «الصلوات والأذكار» (the owner, Dec 13 2026): its table, its own times, and the
  // shortcut's one-time setup with the trials
  function mountS(box) {
    box.innerHTML = '<div class="pa-wrap"><p class="pa-st">…</p><div class="pa-body" hidden></div></div>';
    var st = box.querySelector('.pa-st'), body = box.querySelector('.pa-body');
    nat('status').then(function (s) {
      if (!s || !s.supported) { st.textContent = 'هذه الميزة تحتاج iOS 26 أو أحدث.'; return; }
      st.hidden = true; body.hidden = false; drawS(body);
    }, function () { st.textContent = 'هذه الميزة في تطبيق «مصحف العهد» على الآيفون فقط.'; });
  }
  function drawS(body) {
    body.innerHTML = '<div class="pa-pg pa-pmain"><div class="pa-grp">' + silSetupHtml() + silHtml(cfg()) + '</div></div>';
    var sg = body.querySelector('.pa-sil'), today = null;
    var showTimes = function () {
      var c2 = cfg(); if (c2.lat == null) return;
      adhan().then(function (A) {
        today = times(A, c2, new Date());
        body.querySelectorAll('.pa-t').forEach(function (e) { var k = e.getAttribute('data-t'); e.textContent = '(' + hm(today[k === 'jumua' ? 'dhuhr' : k]) + ')'; });
      });
    };
    var setC = function (fn) { var c2 = cfg(); fn(c2); save(c2); apply().catch(function () {}); };
    var silRe = function () { var c3 = cfg(); sg.outerHTML = silHtml(c3); sg = body.querySelector('.pa-sil'); silWire(); showTimes(); };
    var silSet = function (fn, redraw) { setC(function (c3) { fn(c3.sil); }); if (redraw) silRe(); };
    // a prayer's silencing: when it starts and for how long (the owner's arrangement, Dec 9 2026)
    var silEdit = function (k, f) {
      var S = cfg().sil, r0 = k === 'all' ? (silAll(S) || S.p.fajr) : S.p[k];
      var side = r0.side || 0, kind = r0.on ? (r0.kind || S.kind || 'dnd') : 'off', mn = r0.min || 10, dur = r0.dur || 20, ownM = false, ownD = false;
      if (!r0.on && f !== 'kind') f = 'kind';   // a prayer not silenced: its kind first
      var nm = k === 'all' ? 'لكل الصلوات' : k === 'jumua' ? 'لصلاة الجمعة' : 'لصلاة ' + PR.filter(function (x) { return x[0] === k; })[0][1];
      var MM = [1, 2, 3, 5, 10, 15, 20, 25, 30, 40, 45, 60], DD = [5, 10, 15, 20, 25, 30, 40, 45, 50, 60, 75, 90, 120];
      var ov = document.createElement('div'); ov.className = 'pa-ov';
      var list = function (vals, cur, own, attr) {
        if (vals.indexOf(cur) < 0) { vals = vals.concat([cur]).sort(function (a, b) { return a - b; }); }
        return '<select ' + attr + '>' + vals.map(function (v) { return '<option value="' + v + '"' + (v === cur && !own ? ' selected' : '') + '>' + arMin(v) + '</option>'; }).join('') +
          '<option value="own"' + (own ? ' selected' : '') + '>رقم آخر…</option></select>';
      };
      var draw3 = function () {
        var line = '';
        if (kind !== 'off' && today && k !== 'all') {
          var st = today[k === 'jumua' ? 'dhuhr' : k].getTime() + side * (side ? mn : 0) * 60000;
          line = 'يصمت الجوال من ' + hm(new Date(st)) + ' إلى ' + hm(new Date(st + dur * 60000)) + '.';
        } else if (kind !== 'off') line = 'يصمت الجوال ' + arMin(dur) + ' من ' + (side < 0 ? 'قبل الأذان بـ' + arMin(mn) : side > 0 ? 'بعد الأذان بـ' + arMin(mn) : 'الأذان') + '.';
        var FT = { kind: 'وضع التصميت ', start: 'بداية التصميت ', dur: 'مدة التصميت ' };
        ov.innerHTML = '<div class="pa-ed"><b>' + FT[f] + nm + '</b>' +
          (f !== 'kind' ? '' : '<label class="pa-edf"><span>الوضع</span><select data-skind>' + [['off', 'لا تصميت'], ['silent', 'صامت'], ['dnd', 'عدم الإزعاج'], ['air', 'وضع الطيران']].map(function (x) {
            return '<option value="' + x[0] + '"' + (x[0] === kind ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select></label>') +
          (f !== 'start' ? '' : '<label class="pa-edf"><span>البداية</span><select data-side>' + [[-1, 'قبل الأذان'], [0, 'عند الأذان'], [1, 'بعد الأذان']].map(function (x) {
            return '<option value="' + x[0] + '"' + (String(x[0]) === String(side) ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select></label>') +
          (f === 'start' && (side === -1 || side === 1) ? '<label class="pa-edf"><span>' + (side < 0 ? 'قبل الأذان بـ' : 'بعد الأذان بـ') + '</span>' + list(MM, mn, ownM, 'data-mn') + '</label>' +
            (ownM ? '<label class="pa-edf"><span>اكتب الدقائق</span><input data-ownm type="number" inputmode="numeric" min="1" max="120" value="' + mn + '"></label>' : '') : '') +
          (f === 'dur' ? '<label class="pa-edf"><span>المدة</span>' + list(DD, dur, ownD, 'data-du') + '</label>' +
            (ownD ? '<label class="pa-edf"><span>اكتب الدقائق</span><input data-ownd type="number" inputmode="numeric" min="1" max="240" value="' + dur + '"></label>' : '') : '') +
          (line ? '<p class="pa-edh">' + line + '</p>' : '') +
          '<div class="pa-edb"><button type="button" class="pa-btn" data-ok>حفظ</button><button type="button" class="pa-btn pa-lite" data-x>إلغاء</button></div></div>';
        if (ov.querySelector('[data-skind]')) ov.querySelector('[data-skind]').onchange = function () { kind = this.value; draw3(); };
        if (ov.querySelector('[data-side]')) ov.querySelector('[data-side]').onchange = function () { side = +this.value; draw3(); };
        var q = function (sel) { return ov.querySelector(sel); }, cl = function (v, mx) { return Math.max(1, Math.min(mx, Math.round(+v || 0))); };
        if (q('[data-mn]')) q('[data-mn]').onchange = function () { if (this.value === 'own') { ownM = true; draw3(); q('[data-ownm]').focus(); } else { ownM = false; mn = +this.value; draw3(); } };
        if (q('[data-du]')) q('[data-du]').onchange = function () { if (this.value === 'own') { ownD = true; draw3(); q('[data-ownd]').focus(); } else { ownD = false; dur = +this.value; draw3(); } };
        if (q('[data-ownm]')) q('[data-ownm]').onchange = function () { mn = cl(this.value, 120); draw3(); };
        if (q('[data-ownd]')) q('[data-ownd]').onchange = function () { dur = cl(this.value, 240); draw3(); };
        q('[data-x]').onclick = function () { ov.remove(); };
        q('[data-ok]').onclick = function () {
          var i1 = q('[data-ownm]'), i2 = q('[data-ownd]'); if (i1) mn = cl(i1.value, 120); if (i2) dur = cl(i2.value, 240);
          ov.remove();
          silSet(function (S2) {
            (k === 'all' ? PR.map(function (x) { return x[0]; }) : [k]).forEach(function (kk) {
              var r = S2.p[kk];
              if (f === 'kind') { r.on = kind === 'off' ? 0 : 1; if (kind !== 'off') { r.kind = kind; if (!r.dur) r.dur = dur; } }
              else if (f === 'start') { r.side = side; if (side) r.min = mn; }
              else r.dur = dur;
            });
          }, true);
        };
      };
      ov.onclick = function (e) { if (e.target === ov) ov.remove(); };
      draw3(); document.body.appendChild(ov);
    };
    // a time of the reader's own: a name, from, to, the days, and the kind
    var cxEdit = function (ix) {
      var S = cfg().sil, o0 = ix === 'new' ? { name: '', from: '09:00', to: '10:00', days: [0, 1, 2, 3, 4], kind: 'silent' } : S.cx[+ix];
      var o = JSON.parse(JSON.stringify(o0));
      var ov = document.createElement('div'); ov.className = 'pa-ov';
      var draw4 = function () {
        ov.innerHTML = '<div class="pa-ed"><b>' + (ix === 'new' ? 'إضافة وقت آخر' : 'ضبط ' + esc(o.name || 'وقت آخر')) + '</b>' +
          '<label class="pa-edf"><span>الاسم (اختياري)</span><input data-nm type="text" maxlength="30" value="' + esc(o.name || '') + '"></label>' +
          '<label class="pa-edf"><span>من</span><input data-fr type="time" value="' + o.from + '"></label>' +
          '<label class="pa-edf"><span>إلى</span><input data-to type="time" value="' + o.to + '"></label>' +
          '<div class="pa-edf pa-cxd"><span>الأيام</span><div>' + [6, 0, 1, 2, 3, 4, 5].map(function (i) {
            return '<button type="button" data-d="' + i + '"' + (o.days.indexOf(i) >= 0 ? ' class="on"' : '') + '>' + DN[i].replace(/^ال/, '') + '</button>'; }).join('') + '</div></div>' +
          '<label class="pa-edf"><span>نوع التصميت</span><select data-ck>' + [['silent', 'صامت'], ['dnd', 'عدم الإزعاج'], ['air', 'وضع الطيران']].map(function (x) {
            return '<option value="' + x[0] + '"' + (x[0] === o.kind ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select></label>' +
          '<div class="pa-edb"><button type="button" class="pa-btn" data-ok>حفظ</button>' +
            (ix === 'new' ? '' : '<button type="button" class="pa-btn pa-lite" data-del>حذف</button>') +
            '<button type="button" class="pa-btn pa-lite" data-x>إلغاء</button></div></div>';
        var q = function (sl) { return ov.querySelector(sl); };
        q('[data-nm]').oninput = function () { o.name = this.value.trim(); };
        q('[data-fr]').onchange = function () { if (this.value) o.from = this.value; };
        q('[data-to]').onchange = function () { if (this.value) o.to = this.value; };
        q('[data-ck]').onchange = function () { o.kind = this.value; };
        ov.querySelectorAll('[data-d]').forEach(function (b) {
          b.onclick = function () { var d = +b.getAttribute('data-d'), i = o.days.indexOf(d); if (i >= 0) o.days.splice(i, 1); else o.days.push(d); b.classList.toggle('on', i < 0); };
        });
        q('[data-x]').onclick = function () { ov.remove(); };
        if (q('[data-del]')) q('[data-del]').onclick = function () { ov.remove(); silSet(function (S2) { S2.cx.splice(+ix, 1); }, true); };
        q('[data-ok]').onclick = function () {
          if (!o.days.length || o.from === o.to) return;
          ov.remove();
          silSet(function (S2) { S2.cx = S2.cx || []; if (ix === 'new') S2.cx.push(o); else S2.cx[+ix] = o; }, true);
        };
      };
      ov.onclick = function (e) { if (e.target === ov) ov.remove(); };
      draw4(); document.body.appendChild(ov);
    };
    var silWire = function () {
      sg.querySelectorAll('[data-cx]').forEach(function (b) { b.onclick = function () { cxEdit(b.getAttribute('data-cx')); }; });
      sg.querySelector('[data-s="on"]').onchange = function () {
        var on = this.checked;
        if (on) nat('notesStatus').then(function (n) { if (n.auth !== 'authorized') return nat('notesRequest'); }).catch(function () {});
        silSet(function (S) { S.on = on ? 1 : 0; }, true);
        if (on) scSeen().then(function (v) { if (v === false) scPop(); });
      };
      var w0 = sg.querySelector('.pa-scw');
      if (w0 && cfg().sil.on) scSeen().then(function (v) { w0.hidden = v !== false; });
      if (w0) w0.querySelector('.pa-scwb').onclick = scPop;
      sg.querySelectorAll('.pa-seg[data-s] button').forEach(function (b) {
        b.onclick = function () { var k = b.parentNode.getAttribute('data-s'), v = b.getAttribute('data-v'); silSet(function (S) { S[k] = v; }, true); };
      });
      sg.querySelectorAll('[data-a="q"]').forEach(function (q) { q.onclick = function () { var t = q.closest('.pa-gt').nextElementSibling; t.hidden = !t.hidden; q.classList.toggle('on', !t.hidden); }; });
      sg.querySelectorAll('.pa-sc').forEach(function (bt) { bt.onclick = function () { silEdit(bt.getAttribute('data-sk'), bt.getAttribute('data-sf')); }; });
      document.querySelectorAll('[data-a="stest"]').forEach(function (b) { b.onclick = function () { trialRun(b); }; });
    };
    silWire();
    body.querySelectorAll('[data-a="scadd"]').forEach(function (b) { b.onclick = function () { location.href = SC_URL; }; });
    body.querySelectorAll('[data-a="stest"]').forEach(function (b) { b.onclick = function () { trialRun(b); }; });
    showTimes();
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

  // تصميت الجوال: the settings, and the one-time steps in the Shortcuts app
  var SC_URL = 'https://www.icloud.com/shortcuts/44cd8fe88a3745d2a2f27e44e2b8e3b4';
  var SKB = { silent: 'صامت', dnd: 'بلا إزعاج', air: 'طيران' };
  var silStart = function (r) {
    if (!r.on) return 'لا تصميت';
    return silWhen(r) + '<i class="pa-k pa-sk">' + SKB[r.kind || 'dnd'] + '</i>';
  };
  var silWhen = function (r) {
    return r.side < 0 ? 'قبل الأذان بـ' + arMin(r.min) : r.side > 0 ? 'بعد الأذان بـ' + arMin(r.min) : 'عند الأذان';
  };
  var silAll = function (S) {
    var f = S.p[PR[0][0]], same = PR.every(function (x) { var r = S.p[x[0]]; return r.on === f.on && r.kind === f.kind && r.side === f.side && (!r.side || r.min === f.min) && r.dur === f.dur; });
    return same ? f : null;
  };
  // a cell of the table (the owner, Dec 9 2026: the kind, the start and the length, each its own column); on «الكل»,
  // the value when every prayer has it, else «مختلف»
  var silF = function (r, f) {
    if (f === 'kind') return r.on ? SKB[r.kind || 'dnd'] : 'لا تصميت';
    if (!r.on) return '—';
    if (f === 'dur') return arN(r.dur) + ' د';
    return r.side < 0 ? 'قبل ' + arN(r.min) + ' د' : r.side > 0 ? 'بعد ' + arN(r.min) + ' د' : 'عند الأذان';
  };
  var silCol = function (S, k, f) {
    if (k !== 'all') return silF(S.p[k], f);
    var v = PR.map(function (x) { return silF(S.p[x[0]], f); });
    return v.every(function (x) { return x === v[0]; }) ? v[0] : 'مختلف';
  };
  // how the times are reckoned: the way, the Asr's school, the caution, and the reader's own minutes for each time
  var PKN = { fajr: 'الفجر', sunrise: 'الشروق', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' };
  function calcHtml(c) {
    var K = c.calc || {}, auto = METHODS.filter(function (x) { return x[0] === methodOf({ lat: c.lat, lng: c.lng }); })[0];
    var o = function (v, t, cur) { return '<option value="' + v + '"' + (String(v) === String(cur) ? ' selected' : '') + '>' + esc(t) + '</option>'; };
    var adj = K.adj || {}, sm = function (v) { return v > 0 ? '+' + arN(v) : v < 0 ? '−' + arN(-v) : '٠'; };
    var any = PK.some(function (k) { return +adj[k]; });
    var today0 = null; try { if (window.adhan && c.lat != null) today0 = times(window.adhan, c, new Date()); } catch (e) {}
    return '<div class="pa-grp pa-calc"><b>طريقة الحساب</b>' +
      '<select class="pa-sel" data-c="method">' + o('auto', 'تلقائي: ' + auto[1], K.method || 'auto') + METHODS.map(function (x) { return o(x[0], x[1], K.method); }).join('') + '</select>' +
      '<label class="pa-row"><span>الأرقام</span><select class="pa-sel pa-selw" data-c="digits">' + o('device', 'مثل الجهاز', K.digits || 'device') + o('en', 'عربية 123', K.digits) + o('ar', 'هندية ١٢٣', K.digits) + '</select></label>' +
      '<label class="pa-row"><span>مذهب العصر</span><select class="pa-sel pa-selw" data-c="madhab">' + o('shafi', 'الجمهور', K.madhab || 'shafi') + o('hanafi', 'الحنفي', K.madhab) + '</select></label>' +
      '<label class="pa-row"><span>احتياط دقيقة</span><input type="checkbox" data-c="ihtiyat"' + (ihtiyat(c) ? ' checked' : '') + '></label>' +
      '<p class="pa-hint">الشروق قبل دقيقة، والعصر والمغرب والعشاء بعد دقيقة، كما في «مؤذني» الذي تؤذّن عليه المساجد في المملكة.</p>' +
      // the times by hand, as «مؤذني» shows them (the owner, Dec 9 2026): each time, its minutes −/+; and hours
      '<details class="pa-steps pa-adj"' + (any || +K.hrs ? ' open' : '') + '><summary>تعديل الأوقات يدويًا</summary>' +
        PK.map(function (k) {
          var v = +adj[k] || 0, t = today0 ? hm(today0[k]) : '';
          return '<div class="pa-adjr"><span>' + PKN[k] + ' <b>' + t + '</b></span><span class="pa-adjv">' + arN(v) + ' د</span>' +
            '<span class="pa-adjs"><button type="button" data-adjd="' + k + '" data-d="-1">−</button><button type="button" data-adjd="' + k + '" data-d="1">+</button></span></div>';
        }).join('') +
        '<div class="pa-adjr pa-adjh"><span>ساعات</span><span class="pa-adjv">' + arN(+K.hrs || 0) + ' س</span>' +
          '<span class="pa-adjs"><button type="button" data-adjd="hrs" data-d="-1">−</button><button type="button" data-adjd="hrs" data-d="1">+</button></span></div>' +
      '</details>' +
      '</div>';
  }
  // the shortcut's setup, in the owner's own words (Dec 9 2026): in «الإعدادات العامة», and in the window that asks
  // for it when the silencing is turned on before the shortcut has ever run
  var SETUP_INTRO = 'نظام الجوال لا يسمح للتطبيق بتصميته مباشرة، أي باختيار أوضاع التصميت آليًا (وهي الأوضاع التي لا صوت فيها يزعج المصلين: مثل وضع الصامت، أو عدم الإزعاج، أو وضع الطيران). ولتفعيل هذه الأوضاع وضبطها آليًا مع أوقات الصلاة المتغيرة يلزم القيام بإعداد سريع لمرة واحدة في جوالك، ليقوم التطبيق بعدها بتنفيذ التصميت في كل صلاة آليًا.';
  // the steps as the owner's son wrote them after it worked for him (the owner, Dec 17 2026): the shortcut comes with
  // its automation switched off (Apple's rule for shared shortcuts), so it is switched on by hand, once
  var SETUP_1 = [
    'اضغط «إضافة الاختصار «تصميت الجوال»» هنا، فينتقل بك إلى تطبيق الاختصارات.',
    'اضغط «إضافة اختصار» في الأسفل.'
  ];
  var SETUP_2 = [
    'في تطبيق الاختصارات (Shortcuts)، اضغط على اختصار «تصميت الجوال» لفتحه.',
    'اضغط السهم الأزرق الصغير في الدائرة، بجانب عبارة «عندما أتلقى إشعارًا من مصحف العهد» (When I receive a notification from).',
    'فعّل الخيار الأول، ليعمل الاختصار تلقائيًا.'
  ];
  var SETUP_3 = [
    'عد إلى هنا وجرّب أحد الأوضاع في الأسفل (الصامت، عدم الإزعاج، الطيران)، فيعمل ٣٠ ثانية ثم يعود الجوال كما كان. وإن سألك الجوال عن السماح، فاختر «السماح دائمًا».'
  ];
  var olOf = function (a, st) { return '<ol class="pa-setup"' + (st ? ' start="' + st + '"' : '') + '>' + a.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ol>'; };
  var setupBody = function (pop) {
    return '<p class="pa-hint">' + SETUP_INTRO + '</p><p class="pa-sth">تفعيل تصميت الجوال عند الصلاة (مرة واحدة فقط):</p>' +
      olOf(SETUP_1) +
      '<button type="button" class="pa-btn" data-a="scadd">إضافة الاختصار «تصميت الجوال»</button>' +
      olOf(SETUP_2, 3) + olOf(SETUP_3, 6) + tryHtml() +
      (pop ? '<p class="pa-hint">(بعد ذلك تضبط التصميت لكل صلاة، أو لأوقات خاصة.)</p>' : '');
  };
  // the silencing's one-time setup (the shortcut), in «الإعدادات العامة»
  function silSetupHtml() {
    return '<b>تصميت الجوال:</b>' + setupBody();
  }
  // a bell's repeat, set with the bell itself (the owner, Dec 9 2026)
  var AG = [1, 2, 3, 5, 10, 15, 20, 30];
  var agHtml = function (ag) {
    var l = AG.indexOf(ag) < 0 ? AG.concat([ag]).sort(function (p, q) { return p - q; }) : AG;
    return '<label class="pa-edf"><span>تكرار التنبيه بعد</span><select data-again>' + l.map(function (v) {
      return '<option value="' + v + '"' + (v === ag ? ' selected' : '') + '>' + arMin(v) + '</option>'; }).join('') + '</select></label>';
  };
  var hasBell = function (c) {
    return RR.some(function (x) { var s = c.p[x[0]]; return s && ['pre', 'adh', 'post'].some(function (w) { return s[w] && s[w].on && isBell(s[w].kind); }); }) ||
      XR.some(function (x) { var r = c.x && c.x[x[0]]; return r && r.on && isBell(r.kind); });
  };
  var XK = { note: 'إشعار صامت', sound: 'إشعار بصوت', bell: 'منبّه', bellq: 'منبّه صامت', bellt: 'منبّه بنغمة قصيرة' };
  var xSum = function (x, r) {
    if (!r.on) return 'لا تذكير';
    var f = x[2].filter(function (y) { return y[0] === r.from; })[0] || x[2][0];
    return f[1] + ' بـ' + arMin(+r.min || x[3]) + ' · ' + XK[r.kind];
  };
  function xHtml(c) {
    return '<div class="pa-grp pa-xg"><b>تذكيرات أخرى</b>' + XR.map(function (x) {
      var r = c.x[x[0]];
      return '<button type="button" class="pa-xc' + (r.on ? '' : ' off') + '" data-x="' + x[0] + '"><b>' + x[1] + '</b><span>' + esc(xSum(x, r)) + '</span></button>';
    }).join('') + '</div>';
  }
  // the reader's own times of silence (the owner, Dec 9 2026)
  var DN = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  var cxDays = function (d) {
    d = (d || []).slice().sort();
    if (d.length === 7) return 'كل يوم';
    if (d.join() === '0,1,2,3,4') return 'أيام العمل';
    return d.map(function (i) { return DN[i]; }).join('، ');
  };
  var cxRow = function (o, i) {
    return '<button type="button" class="pa-cxr" data-cx="' + i + '"><b>' + esc(o.name || 'وقت آخر') + '</b>' +
      '<span><bdi dir="ltr">' + arN(o.from) + '–' + arN(o.to) + '</bdi> · ' + esc(cxDays(o.days)) + '</span><i class="pa-k pa-sk">' + SKB[o.kind || 'dnd'] + '</i></button>';
  };
  function silHtml(c) {
    var S = c.sil, opt = function (v, t, cur) { return '<option value="' + v + '"' + (String(v) === String(cur) ? ' selected' : '') + '>' + esc(t) + '</option>'; };
    // the third step, under the setup (the owner, Dec 13 2026): the table, and how its times are reckoned
    return '<div class="pa-sil' + (S.on ? '' : ' off') + '"><div class="pa-gt pa-sst"><b>ثالثًا: ضبط وقت التصميت بما يناسبك في الجدول التالي:</b><button type="button" class="pa-q" data-a="q" aria-label="?">?</button></div>' +
      '<div class="pa-qt" hidden><p>صامت: تصل المكالمات بالاهتزاز. عدم الإزعاج: تُحجب المكالمات إلا من تسمح لهم في إعدادات الجوال. وضع الطيران: ينقطع الجوال تمامًا.</p>' + '</div>' +
      '<p class="pa-hint">(يبدأ التصميت من الوقت المختار: قبل الأذان، أو عند الأذان، أو بعده، ويستمر المدة المختارة، ثم يعود الجوال إلى وضعه العادي.)</p>' +
      '<label class="pa-row"><span>تفعيل تصميت الجوال</span><input type="checkbox" data-s="on"' + (S.on ? ' checked' : '') + '></label>' +
      '<div class="pa-silb">' +
      '<p class="pa-scw" hidden>لن يعمل التصميت حتى تضيف اختصار «تصميت الجوال». <button type="button" class="pa-scwb">أضفه الآن</button></p>' +
      '<table class="pa-tb pa-stb"><thead><tr><th></th><th>الوضع</th><th>البداية</th><th>المدة</th></tr></thead><tbody>' +
        [['all', 'الكل', 'لكل الصلوات']].concat(PR).map(function (x) {
          var k = x[0], r = k === 'all' ? silAll(S) : S.p[k];
          return '<tr><th><b>' + x[1] + '</b>' + (k === 'all' ? '<small>' + x[2] + '</small>' : '<small class="pa-t" data-t="' + k + '"></small>') + '</th>' +
            ['kind', 'start', 'dur'].map(function (f) {
              return '<td><button type="button" class="pa-c pa-sc pa-sc-' + f + '" data-sk="' + k + '" data-sf="' + f + '">' + silCol(S, k, f) + '</button></td>'; }).join('') + '</tr>';
        }).join('') + '</tbody></table>' +
      '<div class="pa-cxl">' + (S.cx || []).map(cxRow).join('') + '<button type="button" class="pa-btn pa-lite pa-cxadd" data-cx="new">+ إضافة وقت آخر</button></div>' +
      '</div></div>';
  }

  function draw(body) {
    var c = cfg();
    var opt = function (v, t, cur) { return '<option value="' + v + '"' + (String(v) === String(cur) ? ' selected' : '') + '>' + esc(t) + '</option>'; };
    var WL = { pre: 'قبل الأذان', adh: 'عند الأذان', post: 'بعد الأذان' };
    // the table (the owner, Dec 8 2026): a row for each prayer (its adhan under its name), a column for each
    // reminder — before, with, after — and a first row «الكل» that sets a column for every prayer at once
    var KS = { bell: 'منبّه', bellq: 'منبّه صامت', bellt: 'منبّه بنغمة', sound: 'صوت', note: 'صامت' };
    var cell = function (k, w) {
      return '<button type="button" class="pa-c" data-k="' + k + '" data-w="' + w + '"></button>';
    };
    var tRow = function (x) {
      return '<tr data-pr="' + x[0] + '"><th><b>' + x[1] + '</b><small class="pa-t" data-t="' + x[0] + '"></small></th>' +
        cell(x[0], 'pre').replace(/^/, '<td>') + '</td><td>' + cell(x[0], 'adh') + '</td><td>' + cell(x[0], 'post') + '</td></tr>';
    };
    var table = '<table class="pa-tb"><thead><tr><th></th><th>قبل الأذان</th><th>عند الأذان</th><th>بعد الأذان</th></tr></thead><tbody>' +
      '<tr class="pa-all" data-pr="all"><th><b>الكل</b><small>لكل الصلوات</small></th><td>' + cell('all', 'pre') + '</td><td>' + cell('all', 'adh') + '</td><td>' + cell('all', 'post') + '</td></tr>' +
      RR.map(tRow).join('') + '</tbody></table>';
    body.innerHTML =
      '<div class="pa-pg pa-pmain">' +
      '<label class="pa-row pa-main"><span>تفعيل منبّه الصلاة</span><input type="checkbox" data-k="on"' + (c.on ? ' checked' : '') + '></label>' +
      '<p class="pa-sum"></p>' +
      '<div class="pa-grp"><div class="pa-gt"><b>تنبيهات الصلوات:</b><button type="button" class="pa-q" data-a="q" aria-label="?">?</button></div>' +
        '<p class="pa-qt" hidden>لكل صلاة حتى ثلاثة تذكيرات: قبل الأذان للتجهّز، ومعه، وبعده لمن انشغل. ولكل تذكير طريقته: إشعار صامت، أو إشعار بصوت، أو منبّه يرنّ ولو كان الجوال صامتًا ويبقى حتى توقفه — يوقظك للفجر. الميزة في طور التجربة.</p>' + table + '<p class="pa-hint">(اضغط أي خانة لضبطها. وصف «الكل» يضبط العمود لكل الصلوات دفعة واحدة.)</p>' +
        '</div>' +
      '</div>' +
      '<div class="pa-pg pa-pgen" hidden>' +
      '<div class="pa-ghd"><h3 class="pa-gh">الإعدادات العامة</h3><button type="button" class="pa-gx" data-a="ungen" aria-label="إغلاق">✕</button></div><div class="pa-gbody">' +
      '<p class="pa-hint">تُضبط مرة واحدة، ولا تحتاج إليها بعد ذلك إلا عند السفر أو لتغيير طريقة الحساب.</p>' +
      // the place, as in «مؤذني» (the owner, Dec 9 2026): automatic by the phone's location, or a chosen city
      '<div class="pa-grp pa-locg"><b>تحديد الموقع</b>' +
        '<div class="pa-row"><span class="pa-gt">تلقائي<button type="button" class="pa-q pa-qi" data-a="q" aria-label="ⓘ">i</button></span><input type="checkbox" data-k="auto"' + (c.auto ? ' checked' : '') + '></div>' +
        '<p class="pa-qt" hidden>يُحدَّد موقعك من الجوال عند فتح الصفحة، ويحدث تلقائياً عند تغير موقعك.</p>' +
        '<div class="pa-row pa-cenr"' + (c.auto ? '' : ' hidden') + '><span class="pa-gt">عدّل لمركز المدينة<button type="button" class="pa-q pa-qi" data-a="q" aria-label="ⓘ">i</button></span><input type="checkbox" data-k="center"' + (c.center !== 0 ? ' checked' : '') + '></div>' +
        '<p class="pa-qt" hidden>تُحسب المواقيت على مركز مدينتك لا على موقعك الدقيق، لتطابق مواقيت المساجد والتقويم.</p>' +
        '<div class="pa-row"><span>المدينة</span><span class="pa-place pa-pv"' + (c.auto ? '' : ' hidden') + '>' + esc(c.auto ? (c.place || '…') : '') + '</span>' +
          '<select class="pa-sel pa-selw pa-citys" data-k="city"' + (c.auto ? ' hidden' : '') + '>' +
          (c.lat != null && !CITIES.some(function (x) { return x[0] === c.place; }) ? '<option value="">' + esc(c.place || '—') + '</option>' : (c.lat == null ? '<option value="">اختر…</option>' : '')) +
          CITIES.map(function (x, i) { return opt(i, x[0], CITIES.findIndex(function (y) { return y[0] === c.place; })); }).join('') + '</select></div>' +
        '<div class="pa-row"><span>المنطقة الزمنية</span><span class="pa-pv" dir="ltr">' + esc((function () { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { return ''; } })()) + '</span></div>' +
        '<div class="pa-row"><span>الإحداثيات</span><span class="pa-pv pa-coord">' + (c.lat != null ? arN(c.lat.toFixed(2)) + '، ' + arN(c.lng.toFixed(2)) : '—') + '</span></div>' +
      '</div>' +
      calcHtml(c) +
      '</div></div>';

    var sum = body.querySelector('.pa-sum'), today = null;
    var cellText = function (r, w, adh) {
      if (!r || !r.on) return '<span class="pa-off">—</span>';
      var m = w === 'adh' ? 0 : mins(w, r.min);
      return (w === 'adh' ? '' : '<b>' + arN(m) + ' د</b>') + '<i class="pa-k pa-k-' + r.kind + '">' + KS[r.kind] + '</i>' +
        (adh ? '<small>' + hm(new Date(adh + (w === 'pre' ? -m : m) * 60000)) + '</small>' : '');
    };
    // «الكل»: a column's setting when all the prayers share it, else «مختلف»
    var allOf = function (c2, w) {
      var f = null, same = true;
      PR.forEach(function (x) { var r = c2.p[x[0]][w], key = r.on ? r.kind + ':' + (w === 'adh' ? 0 : mins(w, r.min)) : 'off'; if (f === null) f = key; else if (f !== key) same = false; });
      return same ? c2.p.fajr[w] : null;
    };
    var showAt = function () {
      var c2 = cfg();
      body.querySelectorAll('.pa-c:not(.pa-sc)').forEach(function (b) {
        var k = b.getAttribute('data-k'), w = b.getAttribute('data-w');
        if (k === 'all') { var a = allOf(c2, w); b.innerHTML = a ? cellText(a, w, 0) : '<span class="pa-off">مختلف</span>'; return; }
        var adh = today ? today[k === 'jumua' ? 'dhuhr' : k].getTime() : 0;
        b.innerHTML = cellText(c2.p[k][w], w, adh);
      });
    };
    var showTimes = function () {
      var c2 = cfg();
      if (c2.lat == null) return;
      adhan().then(function (A) {
        today = times(A, c2, new Date());
        body.querySelectorAll('.pa-t').forEach(function (e) { var k = e.getAttribute('data-t'); e.textContent = '(' + hm(today[k === 'jumua' ? 'dhuhr' : k]) + ')'; });
        showAt();
      });
    };
    var refresh = function () {
      var c2 = cfg();
      showAt();
      if (!c2.on) { sum.textContent = 'المنبّه متوقف.'; return; }
      if (c2.lat == null) { sum.textContent = 'حدّد موقعك أو مدينتك ليبدأ المنبّه.'; return; }
      sum.textContent = '';
      apply().then(function (r) {
        if (!r) { sum.textContent = ''; return; }
        // all well: nothing to read; a word only when something needs the reader
        sum.textContent = r.errors ? 'تعذّرت جدولة ' + arN(r.errors) + ' من التنبيهات — افتح «إعدادات المواقيت» وجرّب.' : '';
      }, function (e) { sum.textContent = 'تعذّر ضبط التنبيهات، حاول مرة أخرى'; });
    };
    var ensureAuth = function () {
      return nat('status').then(function (s2) {
        var a = s2.auth === 'authorized' ? Promise.resolve(true) : nat('request').then(function (r) { return r && r.auth === 'authorized'; });
        return a.then(function (ok) {
          return nat('notesStatus').then(function (n) { return n.auth === 'authorized' ? true : nat('notesRequest').then(function (r) { return r && r.auth === 'authorized'; }); })
            .then(function (okN) { return { bell: ok, note: okN }; });
        });
      });
    };
    var setC = function (fn) {
      var c2 = cfg(); fn(c2); save(c2); refresh();
    };

    body.querySelector('[data-k="on"]').onchange = function () {
      var el = this;
      if (!el.checked) { setC(function (c2) { c2.on = false; }); return; }
      ensureAuth().then(function (ok) {
        if (!ok.bell && !ok.note) { el.checked = false; sum.textContent = 'لم يُسمح للتطبيق بالمنبّه ولا بالإشعارات. يمكنك السماح له من الإعدادات ← مصحف العهد.'; return; }
        setC(function (c2) { c2.on = true; });
        if (!ok.bell || !ok.note) setTimeout(function () { sum.textContent += ' تنبيه: ' + (ok.bell ? 'الإشعارات' : 'المنبّه') + ' غير مسموح به، فلن يعمل ما اخترته منه.'; }, 1500);
      });
    };
    // the automatic place: the phone's location, named by the nearest city within 40 km, else «موقعك»
    var near = function (lat, lng) {
      var best = null, bd = 1e9;
      CITIES.forEach(function (x) { var d = Math.hypot((x[1] - lat) * 111, (x[2] - lng) * 111 * Math.cos(lat * Math.PI / 180)); if (d < bd) { bd = d; best = x[0]; } });
      return bd <= 40 ? best : 'موقعك';
    };
    var locate = function (quiet, force) {
      var pl = body.querySelector('.pa-place');
      if (!quiet) pl.textContent = 'جارِ التحديد…';
      var got = function (lat, lng) {
        var c2 = cfg();
        // a new reckoning when the times themselves change, not by a distance: the sun moves east to west, so going
        // north or south may change nothing while a shorter way east or west does (the owner, Dec 9 2026)
        var nm = near(lat, lng), cc = CITIES.filter(function (x) { return x[0] === nm; })[0];
        if (c2.center !== 0 && cc) { lat = cc[1]; lng = cc[2]; }          // «عدّل لمركز المدينة»: the city's own times
        var differ = function () {
          if (c2.lat == null || !window.adhan) return true;
          var d = new Date(), t0 = times(window.adhan, c2, d), c3 = JSON.parse(JSON.stringify(c2)); c3.lat = lat; c3.lng = lng;
          var t1 = times(window.adhan, c3, d);
          return PK.some(function (k) { return t0[k].getTime() !== t1[k].getTime(); });
        };
        var moved = !!force || c2.place !== nm || differ();
        c2.lat = lat; c2.lng = lng; c2.place = nm; save(c2); pl.textContent = c2.place;
        var co = body.querySelector('.pa-coord'); if (co) co.textContent = arN(lat.toFixed(2)) + '، ' + arN(lng.toFixed(2));
        if (moved) { calcRe(); showTimes(); refresh(); }
      };
      var fail = function () { pl.textContent = 'تعذّر — اسمح بالموقع أو اختر المدينة'; };
      // in the app, the phone's own location (one prompt, in the phone's language); in a browser, the browser's
      nat('locate').then(function (r) { got(r.lat, r.lng); }, function (e) {
        if (/denied/.test(String(e && e.message || e))) return fail();
        if (!navigator.geolocation) return fail();
        navigator.geolocation.getCurrentPosition(function (p) { got(p.coords.latitude, p.coords.longitude); }, fail, { enableHighAccuracy: false, timeout: 15000, maximumAge: 1800000 });
      });
    };
    body.querySelector('[data-k="auto"]').onchange = function () {
      var on = this.checked, c2 = cfg(); c2.auto = on ? 1 : 0; save(c2);
      body.querySelector('.pa-citys').hidden = on; body.querySelector('.pa-place').hidden = !on; body.querySelector('.pa-cenr').hidden = !on;
      body.querySelector('.pa-place').textContent = '';
      if (on) locate(false);
    };
    body.querySelector('[data-k="center"]').onchange = function () { var c2 = cfg(); c2.center = this.checked ? 1 : 0; save(c2); locate(false, true); };
    if (cfg().auto) locate(true);       // each time the page opens: the times follow the phone when it travels
    var calcWire = function () {
      var g = body.querySelector('.pa-calc');
      var set = function (fn) { var c2 = cfg(); c2.calc = c2.calc || {}; fn(c2.calc); save(c2); var n = document.createElement('div'); n.innerHTML = calcHtml(c2); g.replaceWith(n.firstChild); calcWire(); showTimes(); refresh(); };
      g.querySelector('[data-c="method"]').onchange = function () { var v = this.value; set(function (K) { K.method = v; delete K.ihtiyat; }); };
      g.querySelector('[data-c="digits"]').onchange = function () { var v = this.value; set(function (K) { K.digits = v; }); body.innerHTML = ''; draw(body); };
      g.querySelector('[data-c="madhab"]').onchange = function () { var v = this.value; set(function (K) { K.madhab = v; }); };
      g.querySelector('[data-c="ihtiyat"]').onchange = function () { var v = this.checked ? 1 : 0; set(function (K) { K.ihtiyat = v; }); };
      g.querySelectorAll('[data-adjd]').forEach(function (e) {
        e.onclick = function () {
          var k = e.getAttribute('data-adjd'), d = +e.getAttribute('data-d');
          set(function (K) {
            if (k === 'hrs') { K.hrs = Math.max(-3, Math.min(3, (+K.hrs || 0) + d)); return; }
            K.adj = K.adj || {}; K.adj[k] = Math.max(-30, Math.min(30, (+K.adj[k] || 0) + d));
          });
        };
      });
    };
    var calcRe = function () { var g = body.querySelector('.pa-calc'), n = document.createElement('div'); n.innerHTML = calcHtml(cfg()); g.replaceWith(n.firstChild); calcWire(); };
    calcWire();
    body.querySelector('[data-k="city"]').onchange = function () {
      if (this.value === '') return;
      var x = CITIES[+this.value], c2 = cfg(); c2.lat = x[1]; c2.lng = x[2]; c2.place = x[0]; save(c2);
      var co = body.querySelector('.pa-coord'); if (co) co.textContent = arN(x[1].toFixed(2)) + '، ' + arN(x[2].toFixed(2));
      calcRe(); showTimes(); refresh();
    };
    // a cell's editor: the kind (none, silent, sound, bell) and the minutes
    var WL = { pre: 'قبل الأذان', adh: 'عند الأذان', post: 'بعد الأذان' };
    body.querySelectorAll('.pa-c:not(.pa-sc)').forEach(function (b) {
      b.onclick = function () {
        var k = b.getAttribute('data-k'), w = b.getAttribute('data-w'), c2 = cfg();
        var cur = k === 'all' ? (allOf(c2, w) || { on: 1, kind: 'note', min: w === 'pre' ? 10 : 5 }) : c2.p[k][w];
        var kind = cur.on ? cur.kind : 'off', m = cur.min || (w === 'pre' ? 10 : 5), ag = +cur.again || c2.again || 5;
        var nm = k === 'all' ? 'كل الصلوات' : (RR.filter(function (x) { return x[0] === k; })[0] || [0, ''])[1];
        var ov = document.createElement('div'); ov.className = 'pa-ov';
        // the editor, as the owner arranged it (Dec 9 2026): a title that says what is set, then two lists — the kind and
        // the minutes — and a line saying what the kind does
        var KD = [['off', 'لا تذكير', 'لا شيء في هذا الوقت.'], ['note', 'إشعار صامت', 'يظهر على الشاشة بلا صوت.'],
          ['sound', 'إشعار بصوت', 'بصوت الإشعارات المعتاد.'], ['bell', 'منبّه', 'يرنّ حتى توقفه، ولو كان الجوال على الصامت.'],
          ['bellq', 'منبّه صامت', 'يظهر بزرّي الإيقاف والتكرار، بلا صوت.'], ['bellt', 'منبّه بنغمة قصيرة', 'يظهر بزرّي الإيقاف والتكرار، بنغمة خفيفة قصيرة.']];
        var MS = [1, 2, 3, 5, 10, 15, 20, 25, 30, 40, 45, 60, 75, 90, 120];
        var who = k === 'all' ? 'كل الصلوات' : nm;
        var sr = k === 'sunrise', ev = sr ? 'الشروق' : 'الأذان';
        var ttl = w === 'pre' ? 'ضبط المنبّه قبل ' + who : w === 'adh' ? (sr ? 'ضبط المنبّه عند الشروق' : 'ضبط المنبّه عند أذان ' + who) : 'ضبط المنبّه بعد ' + who;
        var own = false;
        var draw2 = function () {
          var ms = MS.filter(function (v) { return mins(w, v) === v; }); if (ms.indexOf(m) < 0) { ms.push(m); ms.sort(function (x, y) { return x - y; }); }
          var kd = KD.filter(function (x) { return x[0] === kind; })[0];
          ov.innerHTML = '<div class="pa-ed"><b>' + esc(ttl) + '</b>' +
            '<label class="pa-edf"><span>نوع التنبيه</span><select data-kind>' + KD.map(function (x) {
              return '<option value="' + x[0] + '"' + (x[0] === kind ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select></label>' +
            '<p class="pa-edh">' + kd[2] + '</p>' +
            (w === 'adh' || kind === 'off' ? '' : '<label class="pa-edf"><span>' + (w === 'pre' ? 'قبل ' + ev + ' بـ' : 'بعد ' + ev + ' بـ') + '</span><select data-min>' +
              ms.map(function (v) { return '<option value="' + v + '"' + (v === m && !own ? ' selected' : '') + '>' + arMin(v) + '</option>'; }).join('') +
              '<option value="own"' + (own ? ' selected' : '') + '>رقم آخر…</option></select></label>' +
              (own ? '<label class="pa-edf"><span>اكتب الدقائق</span><input data-own type="number" inputmode="numeric" min="1" max="' + (w === 'pre' ? MAXB : MAXA) + '" value="' + m + '"></label>' +
                '<p class="pa-edh">من ١ إلى ' + arN(w === 'pre' ? MAXB : MAXA) + ' دقيقة.</p>' : '')) +
            (isBell(kind) ? agHtml(ag) : '') + '<div class="pa-edb"><button type="button" class="pa-btn" data-ok>حفظ</button><button type="button" class="pa-btn pa-lite" data-x>إلغاء</button></div></div>';
          ov.querySelector('[data-kind]').onchange = function () { kind = this.value; draw2(); };
          var ag2 = ov.querySelector('[data-again]'); if (ag2) ag2.onchange = function () { ag = +this.value; };
          var sm2 = ov.querySelector('[data-min]');
          if (sm2) sm2.onchange = function () { if (this.value === 'own') { own = true; draw2(); var i = ov.querySelector('[data-own]'); i.focus(); i.select(); } else { own = false; m = +this.value; draw2(); } };
          var oi = ov.querySelector('[data-own]'); if (oi) oi.oninput = function () { if (this.value !== '') m = mins(w, this.value); };
          if (oi) oi.onchange = function () { m = mins(w, this.value); this.value = m; };
          ov.querySelector('[data-x]').onclick = function () { ov.remove(); };
          ov.querySelector('[data-ok]').onclick = function () {
            ov.remove();
            setC(function (c3) {
              (k === 'all' ? PR.map(function (x) { return x[0]; }) : [k]).forEach(function (kk) {
                var r = c3.p[kk][w]; r.on = kind === 'off' ? 0 : 1; if (kind !== 'off') r.kind = kind; if (w !== 'adh') r.min = m; if (isBell(kind)) r.again = ag;
                c3.p[kk].on = 1;
              });
            });
          };
        };
        ov.onclick = function (e) { if (e.target === ov) ov.remove(); };
        draw2(); document.body.appendChild(ov);
      };
    });
    // the one-time settings («إعدادات المواقيت», behind the gear): opened by itself while no place is set
    // the general settings (set once): a sheet over the page, opened by the gear in the page's head; closing it
    // leaves «مواقيت الصلاة» as it was (the owner, Dec 9 2026)
    body.querySelectorAll('[data-a="q"]').forEach(function (q) { q.onclick = function () { var t = (q.closest('.pa-row') || q.closest('.pa-gt')).nextElementSibling; t.hidden = !t.hidden; q.classList.toggle('on', !t.hidden); }; });
    var pGen = body.querySelector('.pa-pgen');
    var gen = function (on) { pGen.hidden = !on; if (on) { var gb = pGen.querySelector('.pa-gbody'); if (gb) gb.scrollTop = 0; } };
    body.querySelector('[data-a="ungen"]').onclick = function () { gen(false); };
    pGen.onclick = function (e) { if (e.target === pGen) gen(false); };
    var GEAR = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';
    var sec = body.closest('.bk-mssec') || body, head = (body.closest('.bk-msheet') || document).querySelector('.bk-mshead');
    var gear = document.querySelector('.pa-hgear');
    if (!gear && head) {
      gear = document.createElement('button'); gear.type = 'button'; gear.className = 'pa-hgear'; gear.setAttribute('aria-label', 'الإعدادات العامة'); gear.innerHTML = GEAR;
      var x0 = head.querySelector('.bk-msx'); head.insertBefore(gear, x0 || null);
    }
    if (gear) {
      gear.onclick = function () { gen(true); };
      var showG = function () { gear.hidden = !!sec.hidden; if (sec.hidden) gen(false); };
      new MutationObserver(showG).observe(sec, { attributes: true, attributeFilter: ['hidden'] }); showG();
    }
    body.querySelectorAll('[data-a="scadd"]').forEach(function (b) { b.onclick = function () { location.href = SC_URL; }; });
    body.querySelectorAll('[data-a="stest"]').forEach(function (b) { b.onclick = function () { trialRun(b); }; });
    if (cfg().lat == null) gen(true);
    showTimes(); refresh();
  }

  // renewed whenever the app comes back, so the days ahead are always scheduled (and the times follow the location)
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) return;
    var last = +(localStorage.getItem('lt_palarm_at') || 0);
    if ((cfg().on || cfg().sil.on || tkRem()) && Date.now() - last > 6 * 3600e3) apply().catch(function () {});
  });
  setTimeout(function () { if ((cfg().on || cfg().sil.on || tkRem()) && window.Capacitor) apply().catch(function () {}); }, 4000);

  // the trials for the site's team (the owner, Dec 9 2026): in «لوحة التحكم» opened inside the app, not for users
  function testBell() {
    var c2 = cfg();
    return authAll().then(function (ok) {
      if (!ok.bell) return 'لم يُسمح للتطبيق بالمنبّه.';
      return nat('schedule', { append: true, alarms: [{ at: Date.now() + 60000, title: 'تجربة: حان وقت الصلاة', group: 'test-' + Date.now(), prayer: 'تجربة', stop: 'إيقاف', again: c2.again || 5 }] })
        .then(function () { return 'سيرنّ المنبّه بعد دقيقة — أقفل الجوال وانتظر'; });
    }).catch(function () { return 'تعذّرت التجربة، حاول مرة أخرى'; });
  }
  function testNote() {
    return authAll().then(function (ok) {
      if (!ok.note) return 'لم يُسمح للتطبيق بالإشعارات.';
      return adhan().then(function (A) {
        var c2 = cfg(), nd = noteDays(c2), lim = Date.now() + nd * 864e5;
        var notes = c2.on && c2.lat != null ? plan(A, c2, nd).notes.filter(function (n) { return n.at < lim; }).slice(0, NOTE_CAP - 1) : [];
        notes.push({ at: Date.now() + 60000, title: 'تجربة: حان وقت الصلاة', body: 'إشعار بصوت', sound: true });
        return nat('scheduleNotes', { notes: notes, again: c2.again || 5 });
      }).then(function () { return 'سيصل الإشعار بعد دقيقة — أقفل الجوال وانتظر'; });
    }).catch(function () { return 'تعذّرت التجربة، حاول مرة أخرى'; });
  }
  function logHtml() {
    return nat('log').then(function (r) {
      var a = (r && r.entries) || [], AC = { silenced: 'إيقاف', later: 'أعِد التذكير' };
      return a.length ? a.slice().reverse().slice(0, 60).map(function (e) {
        var at = new Date(e.at), pr = new Date(e.pressed), dl = Math.round((e.pressed - e.at) / 1000);
        return '<div class="pa-li"><b>' + esc(e.prayer || '') + '</b> موعده ' + hm(at) + ' · ضُغط ' + hm(pr) + ' (' + arN(dl) + ' ث) · ' + esc(AC[e.action] || e.action) + '</div>';
      }).join('') : '<div class="pa-li">لا شيء بعد. يُسجَّل هنا كل ضغط على أزرار المنبّه مع موعده.</div>';
    });
  }
  var khT = null;
  window.addEventListener('lt-khatma', function () { if (!window.Capacitor) return; clearTimeout(khT); khT = setTimeout(function () { apply(); }, 4000); });
  // the prayers around now, for the floating clock on the Mushaf page (the owner, Dec 17 2026): yesterday's, today's
  // and tomorrow's adhans in order; Friday's noon is the Jumu'ah; nothing without a place
  function around() {
    var c = cfg(); if (c.lat == null) return Promise.resolve(null);
    return adhan().then(function (A) {
      var out = [], d0 = new Date(); d0.setHours(12, 0, 0, 0);
      [-1, 0, 1].forEach(function (i) {
        var day = new Date(d0.getTime() + i * 864e5), t = times(A, c, day), fri = day.getDay() === 5;
        PR.slice(0, 5).forEach(function (x) { out.push({ k: x[0], name: fri && x[0] === 'dhuhr' ? 'الجمعة' : x[1], at: t[x[0]].getTime() }); });
        if (t.sunrise) out.push({ k: 'sunrise', name: 'الشروق', at: t.sunrise.getTime() });
      });
      return out.sort(function (a, b) { return a.at - b.at; });
    });
  }
  // Do Not Disturb for the large clock (the owner, Dec 17 2026): on till the given time; «off» by a second's end
  // never less than a minute: a time already gone when the shortcut reaches it fails it («فشل التحكم التلقائي», the
  // owner's phone, Dec 17 2026) — so closing ends it a minute later
  function dnd(untilMs) { var sec = Math.max(60, Math.round((untilMs - Date.now()) / 1000)); return nat('silenceTest', { kind: 'dnd', seconds: sec }); }
  // its end, by its own signal (Dec 17 2026): «إطفاء عدم الإزعاج» for a shortcut that has that branch; an older app
  // build reads it as Do Not Disturb for the minute given, as before
  function dndOff() { return nat('silenceTest', { kind: 'dndOff', seconds: 60 }); }
  // one day's times, for «مواعيدي ومهامي» (an appointment after a prayer, written in the phone's calendar)
  function dayTimes(day) { var c = cfg(); if (c.lat == null) return Promise.reject(new Error('no place')); return adhan().then(function (A) { return times(A, c, day); }); }
  window.LtPrayerAlarm = { auth: authAll, dayTimes: dayTimes, around: around, scSeen: scSeen, dnd: dnd, dndOff: dndOff, arN: arN, mount: mount, mountX: mountX, mountS: mountS, apply: apply, testBell: testBell, testNote: testNote, logHtml: logHtml };
})();
