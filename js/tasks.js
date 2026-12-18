/* «مواعيدي ومهامي» (the owner, Dec 17 2026): two lists in one tab of the menu (☰) — appointments, each on a day and
   at a time (a clock time, or after a prayer), and tasks, with a day or none, ticked off when done. Each may have a
   reminder (a notification or a bell, as the prayers' own) and may repeat.

   Kept in lt_tasks, which js/sync.js sends to the account (one list for every device he signs in on), or, with the
   switch «المزامنة مع أجهزتي الأخرى» off, in lt_tasks_dev on this device alone. A deleted item stays a while as
   {id, del: 1, t} so another device's copy does not bring it back.

   An item: {id, k: 'ap'|'tk', ti, d: 'YYYY-MM-DD'|'', tm: 'HH:MM'|'', pr: prayer|'', rk: 'none'|'note'|'bell', rt: a task's reminder 'HH:MM',
             rb: minutes before (0 = at the time), rp: ''|'d'|'w'|'m'|'y', done: ms|0, t, c}

   LtTasks.ui(el)        the tab's page
   LtTasks.due(day, t)   the reminders of the events on that day (t: the day's prayer times, or null), for
                         js/prayer-alarm.js, which schedules them with the prayers' own
   LtTasks.anyRem()      whether any item has a reminder */
(function () {
  if (window.LtTasks) return;
  var WD = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  var WD1 = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
  var PRK = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
  var PRN = { fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' };
  // for the order of the day's list only (the reminders take the true times from js/prayer-alarm.js)
  var APPROX = { fajr: '05:00', dhuhr: '12:00', asr: '15:15', maghrib: '17:45', isha: '19:15' };
  var AFTER = 30;            // «بعد المغرب»: the prayer over, this many minutes after its adhan (the owner, Dec 17 2026)
  var TASK_AT = '08:00';     // a task's reminder: on its day, at the hour he chooses (rt), this one at first
  var RB = [[5, '5 دقائق'], [10, '10 دقائق'], [15, '15 دقيقة'], [60, 'ساعة'], [1440, 'يوم']];
  var RP = [['', 'لا يتكرر'], ['d', 'يوميًا'], ['w', 'أسبوعيًا'], ['m', 'شهريًا'], ['y', 'سنويًا']];

  var get = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  var put = function (k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  // where they are kept (the owner, Dec 17 2026: nothing of them in our database): «على الجوال» — this device alone,
  // lt_tasks — or, chosen by the reader in the app, «في تقويم الجوال»: the phone's Calendar and Reminders, in a
  // calendar and a list of the app's own, the only place they are then kept (lt_tasks_cal is the last read of them, for
  // the list and the bells; lt_tasks_meta what the calendar has no field for: after which prayer, which reminder)
  var CAL_NAME = 'مصحف العهد';       // the calendar's name, till the app's name is settled (the owner, Dec 17 2026)
  var key = function () { return 'lt_tasks'; };
  // the switch of the first days (sync to the account) is gone: a list kept apart by it comes back to the device's
  (function () {
    var dv = get('lt_tasks_dev'); if (!dv) return;
    try { var a = JSON.parse(get('lt_tasks') || '[]'), b = JSON.parse(dv) || [], by = {}; a.concat(b).forEach(function (x) { if (!by[x.id] || (x.t || 0) > (by[x.id].t || 0)) by[x.id] = x; });
      put('lt_tasks', JSON.stringify(Object.keys(by).map(function (k) { return by[k]; }))); } catch (e) {}
    put('lt_tasks_dev', null); put('lt_tasks_sync', null);
  })();
  var nat = function (m, o) { var C = window.Capacitor; return C && C.nativePromise ? C.nativePromise('PrayerAlarm', m, o || {}) : Promise.reject(new Error('no app')); };
  var calOk = false;                 // this app build has the calendar (asked once below)
  var inCal = function () { return calOk && get('lt_tasks_mode') === 'cal'; };
  var jget = function (k, d) { try { var v = JSON.parse(get(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } };
  function all() {
    if (inCal()) return jget('lt_tasks_cal', []);
    var l = jget(key(), []); return Array.isArray(l) ? l : [];
  }
  var tA = null;
  function changed() {
    try { window.dispatchEvent(new CustomEvent('lt-tasks')); } catch (e) {}
    clearTimeout(tA);
    tA = setTimeout(function () { if (window.Capacitor && window.LtPrayerAlarm && window.LtPrayerAlarm.apply) window.LtPrayerAlarm.apply().catch(function () {}); }, 1500);
  }
  function keep(l) { put(key(), JSON.stringify(l)); changed(); }
  function live() { return all().filter(function (x) { return x && !x.del; }); }
  function uid() { return crypto.randomUUID ? crypto.randomUUID() : 't' + Date.now() + Math.random().toString(16).slice(2); }
  function save(it) {
    if (inCal()) return calSave(it);
    var l = all(), i = -1; it.t = Date.now(); if (!it.c) it.c = it.t; if (!it.id) it.id = uid();
    l.forEach(function (x, j) { if (x.id === it.id) i = j; });
    if (i >= 0) l[i] = it; else l.push(it);
    keep(l); return it;
  }
  function remove(id) {
    if (inCal()) { put('lt_tasks_cal', JSON.stringify(all().filter(function (x) { return x.id !== id; }))); var m = jget('lt_tasks_meta', {}); delete m[id]; put('lt_tasks_meta', JSON.stringify(m)); nat('calDelete', { id: id }).then(calRead, calRead); changed(); return; }
    keep(all().map(function (x) { return x.id === id ? { id: id, del: 1, t: Date.now() } : x; })); }
  // what is long gone: deletions after a month, tasks done after a week, appointments past (not repeating) after a month
  function purge() {
    if (inCal()) return;
    var now = Date.now(), l = all(), n = l.length;
    l = l.filter(function (x) {
      if (x.del) return now - (x.t || 0) < 30 * 864e5;
      if (x.k === 'tk' && x.done) return now - x.done < 7 * 864e5;
      if (x.k === 'ap' && !x.rp && x.d) return now - moment(x, x.d, null) < 30 * 864e5;
      return true;
    });
    if (l.length !== n) put(key(), JSON.stringify(l));
  }

  // the calendar's items in our form: an appointment's day and hour from its start (or, by our note, after which
  // prayer); its reminder a notification where the calendar has an alert, unless our note says a bell
  function fromCal(o) {
    var m = jget('lt_tasks_meta', {})[o.id] || {}, it = { id: o.id, k: o.k, ti: o.ti || '', rp: o.rp || '', done: o.done || 0, c: o.c || 0, t: 0 };
    if (o.k === 'ap') {
      var d = new Date(o.at); it.d = ymd(d); it.tm = m.pr ? '' : p2(d.getHours()) + ':' + p2(d.getMinutes()); it.pr = m.pr || '';
      it.rk = m.rk === 'bell' ? 'bell' : o.alarm != null ? 'note' : 'none'; it.rb = o.alarm != null ? o.alarm : (m.rb || 0);
    } else {
      it.d = o.d || ''; it.tm = ''; it.pr = ''; it.rt = o.rt || m.rt || '';
      it.rk = m.rk === 'bell' ? 'bell' : o.rt ? 'note' : 'none';
    }
    return it;
  }
  var calRendered = null;            // the page to draw again once the calendar has answered
  function calRead() {
    return nat('calList', { name: CAL_NAME }).then(function (r) {
      put('lt_tasks_cal', JSON.stringify(((r && r.items) || []).map(fromCal))); changed();
      if (calRendered) calRendered();
    }, function () {});
  }
  // an appointment's start for the calendar: its hour, or the prayer's true time on that day and a little after
  function startOf(it) {
    if (!it.pr || !window.LtPrayerAlarm || !window.LtPrayerAlarm.dayTimes) return Promise.resolve(moment(it, it.d, null));
    return window.LtPrayerAlarm.dayTimes(dOf(it.d)).then(function (t) { return moment(it, it.d, t); }, function () { return moment(it, it.d, null); });
  }
  function calSave(it) {
    var l = all().filter(function (x) { return x.id !== it.id; }); it.t = Date.now(); if (!it.c) it.c = it.t;
    var tmp = it.id || 'new-' + it.t; it.id = tmp; l.push(it); put('lt_tasks_cal', JSON.stringify(l)); changed();
    (it.k === 'ap' ? startOf(it) : Promise.resolve(0)).then(function (at) {
      return nat('calSave', { name: CAL_NAME, item: { id: tmp.indexOf('new-') === 0 ? '' : tmp, k: it.k, ti: it.ti, at: at, rk: it.rk === 'note' ? 'note' : 'none', rb: it.rb || 0, rp: it.rp || '', d: it.d || '', rt: it.rt || TASK_AT, done: it.done || 0 } });
    }).then(function (r) {
      var m = jget('lt_tasks_meta', {}); delete m[tmp]; if (r && r.id) m[r.id] = { pr: it.pr || '', rk: it.rk, rb: it.rb || 0, rt: it.rt || '' }; put('lt_tasks_meta', JSON.stringify(m));
    }).then(calRead, calRead);
    return it;
  }
  // from the device to the calendar (all, then the device's list emptied), and back (the calendar's copied here;
  // gone from the calendar if he says so)
  function toCal() {
    var L = jget(key(), []).filter(function (x) { return x && !x.del; });
    put('lt_tasks_mode', 'cal'); put('lt_tasks_cal', '[]');
    return L.reduce(function (p, it) { return p.then(function () { var c = JSON.parse(JSON.stringify(it)); c.id = ''; return new Promise(function (ok) { calSave(c); setTimeout(ok, 400); }); }); }, Promise.resolve())
      .then(function () { put(key(), '[]'); return calRead(); });
  }
  function toPhone(drop) {
    return calRead().then(function () {
      var L = jget('lt_tasks_cal', []).map(function (x) { x.id = uid(); x.t = Date.now(); return x; });
      put(key(), JSON.stringify(L)); put('lt_tasks_mode', 'local'); put('lt_tasks_cal', null); put('lt_tasks_meta', null);
      if (drop) return nat('calDropAll', { name: CAL_NAME }).catch(function () {});
    }).then(changed);
  }

  // the days
  var p2 = function (n) { return ('0' + n).slice(-2); };
  var ymd = function (d) { return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
  var dOf = function (s) { var a = s.split('-'); return new Date(+a[0], +a[1] - 1, +a[2], 12); };
  var today = function () { return ymd(new Date()); };
  var plus = function (s, n) { var d = dOf(s); d.setDate(d.getDate() + n); return ymd(d); };
  function addRep(s, rp) {
    var d = dOf(s), day = d.getDate();
    if (rp === 'd') d.setDate(day + 1);
    else if (rp === 'w') d.setDate(day + 7);
    else if (rp === 'm' || rp === 'y') {
      d.setDate(1); if (rp === 'm') d.setMonth(d.getMonth() + 1); else d.setFullYear(d.getFullYear() + 1);
      var last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); d.setDate(Math.min(day, last));
    } else return null;
    return ymd(d);
  }
  // whether a repeating item falls on a day
  function onDay(it, s) {
    if (!it.d) return false;
    if (it.d === s) return true;
    if (!it.rp || s < it.d) return false;
    var a = dOf(it.d), b = dOf(s);
    if (it.rp === 'd') return true;
    if (it.rp === 'w') return a.getDay() === b.getDay();
    var last = new Date(b.getFullYear(), b.getMonth() + 1, 0).getDate(), want = Math.min(a.getDate(), last);
    if (it.rp === 'm') return b.getDate() === want;
    if (it.rp === 'y') return b.getMonth() === a.getMonth() && b.getDate() === want;
    return false;
  }
  // an appointment's moment on a day: its clock time, or its prayer (the true time when given) and a little after
  function moment(it, s, t) {
    var d = dOf(s);
    if (it.pr) {
      if (t && t[it.pr]) return t[it.pr].getTime() + AFTER * 60000;
      var a = APPROX[it.pr].split(':'); d.setHours(+a[0], +a[1], 0, 0); return d.getTime() + AFTER * 60000;
    }
    var b = (it.tm || '00:00').split(':'); d.setHours(+b[0], +b[1], 0, 0); return d.getTime();
  }
  // the day an appointment is next on (a repeating one: the first not yet an hour past)
  function nextDay(it) {
    var s = it.d, now = Date.now(), n = 0;
    if (!it.rp) return s;
    while (moment(it, s, null) + 3600e3 < now && n++ < 4000) s = addRep(s, it.rp);
    return s;
  }

  // the words
  function hm12(tm) {
    var a = tm.split(':'), h = +a[0], ap = h < 12 ? 'ص' : 'م';
    h = h % 12 || 12; return h + ':' + a[1] + ' ' + ap;
  }
  var dm = function (s) { var d = dOf(s); return d.getDate() + '/' + (d.getMonth() + 1); };
  var prName = function (it, s) { return it.pr === 'dhuhr' && s && dOf(s).getDay() === 5 ? 'الجمعة' : PRN[it.pr]; };
  function timeWord(it, s) { return it.pr ? 'بعد ' + prName(it, s) : it.tm ? hm12(it.tm) : ''; }
  function dayWord(s) {
    var t0 = today();
    if (s === t0) return 'اليوم';
    if (s === plus(t0, 1)) return 'غدًا';
    return WD[dOf(s).getDay()] + ' ' + dm(s);
  }
  function repWord(it) {
    if (!it.rp) return '';
    if (it.rp === 'w' && it.d) return 'كل ' + WD1[dOf(it.d).getDay()];
    return { d: 'كل يوم', w: 'كل أسبوع', m: 'كل شهر', y: 'كل سنة' }[it.rp];
  }
  function remWord(it) {
    if (!it.rk || it.rk === 'none') return '';
    var w = it.rk === 'bell' ? 'منبّه' : 'إشعار';
    if (it.k === 'tk') return w + ' ' + hm12(it.rt || TASK_AT);
    if (!it.rb) return w + ' عند الموعد';
    var r = RB.filter(function (x) { return x[0] === it.rb; })[0];
    return w + ' قبل ' + (r ? r[1] : it.rb + ' دقيقة');
  }

  // the reminders of the events on a day, for js/prayer-alarm.js
  function due(day, t) {
    var s = ymd(day), out = [];
    live().forEach(function (it) {
      if (!it.rk || it.rk === 'none') return;
      if (inCal() && it.rk !== 'bell') return;   // the calendar's own alert gives the notification
      if (it.k === 'ap') {
        if (!onDay(it, s) || (it.pr && !t)) return;
        out.push({ id: it.id, at: moment(it, s, t) - (it.rb || 0) * 60000, title: it.ti, bell: it.rk === 'bell' });
      } else if (it.d === s && !it.done) {
        var d = dOf(s), q = (it.rt || TASK_AT).split(':'); d.setHours(+q[0], +q[1], 0, 0);
        out.push({ id: it.id, at: d.getTime(), title: it.ti, bell: it.rk === 'bell' });
      }
    });
    return out;
  }
  function anyRem() { return live().some(function (it) { return it.rk && it.rk !== 'none' && !(it.k === 'tk' && it.done); }); }

  // the line typed at the foot: «زيارة خالد الخميس بعد المغرب», «الطبيب غدًا 5 العصر»
  var DIG = '٠١٢٣٤٥٦٧٨٩';
  function parse(raw) {
    var s = raw.replace(/[\u064B-\u0652\u0640]/g, '').replace(/[٠-٩]/g, function (c) { return DIG.indexOf(c); }).replace(/\s+/g, ' ').trim();
    var n = s.replace(/[أإآ]/g, 'ا').replace(/ة(?=\s|$)/g, 'ه');      // one length: the cuts are made in s by n's places
    var cut = [], r = { d: '', tm: '', pr: '' }, m, t0 = today();
    var take = function (re) { var x = re.exec(n); if (x) { var a = x.index + (x[1] ? x[1].length : 0); cut.push([a, x.index + x[0].length]); } return x; };
    // the words of days and spans (the owner, Dec 17 2026): «بعد يومين», «بعد ٣ أيام», «بعد أسبوع», «الأسبوع القادم»,
    // «الشهر الجاي», «بعد شهر»
    var addM = function (k) { var x = dOf(t0); x.setMonth(x.getMonth() + k); return ymd(x); };
    if ((m = take(/(^|\s)بعد (\d{1,2}) (ايام|يوم|يوما)(?=\s|$)/))) r.d = plus(t0, +m[2]);
    else if (take(/(^|\s)بعد يومين(?=\s|$)/)) r.d = plus(t0, 2);
    else if (take(/(^|\s)بعد اسبوعين(?=\s|$)/)) r.d = plus(t0, 14);
    else if (take(/(^|\s)بعد اسبوع(?=\s|$)/)) r.d = plus(t0, 7);
    // «الأسبوع القادم» is the coming seven days, «الأسبوع بعد القادم» the days after them (the owner, Dec 17 2026):
    // a span, not a day — with a day's name, that day in it; alone, the span chosen and the day left to him
    else if (take(/(^|\s)الاسبوع بعد (القادم|الجاي|الياي|المقبل)(?=\s|$)/)) r.wk = '1';
    else if (take(/(^|\s)الاسبوع (القادم|الجاي|الياي|المقبل)(?=\s|$)/)) r.wk = '0';
    else if (take(/(^|\s)(بعد شهر|الشهر (القادم|الجاي|الياي|المقبل))(?=\s|$)/)) r.d = addM(1);
    else if (take(/(^|\s)(بعد غد|بعد بكره|بعد بكرا)(?=\s|$)/)) r.d = plus(t0, 2);
    else if (take(/(^|\s)(غدا|بكره|بكرا)(?=\s|$)/)) r.d = plus(t0, 1);
    else if (take(/(^|\s)اليوم(?=\s|$)/)) r.d = t0;
    // after a prayer: «بعد المغرب», «بعد صلاه العصر», «بعد الجمعه»
    if ((m = take(/(^|\s)بعد (صلاه )?(ال)?(فجر|ظهر|عصر|مغرب|عشاء|جمعه)(?=\s|$)/))) {
      var w = m[4]; r.pr = { فجر: 'fajr', ظهر: 'dhuhr', عصر: 'asr', مغرب: 'maghrib', عشاء: 'isha', جمعه: 'dhuhr' }[w];
      if (w === 'جمعه' && !r.d) { var f = new Date(); f.setDate(f.getDate() + ((5 - f.getDay() + 7) % 7 || 7)); r.d = ymd(f); }
    }
    if (!r.d && (m = take(/(^|\s)(يوم )?(ال)?(احد|اثنين|ثلاثاء|اربعاء|خميس|جمعه|سبت)( (القادم|الجاي|الياي|المقبل))?(?=\s|$)/))) {
      var wi = ['احد', 'اثنين', 'ثلاثاء', 'اربعاء', 'خميس', 'جمعه', 'سبت'].indexOf(m[4]), g = new Date();
      g.setDate(g.getDate() + ((wi - g.getDay() + 7) % 7 || 7) + (r.wk === '1' ? 7 : 0)); r.d = ymd(g);
    }
    if (!r.d && (m = take(/(^|\s)(\d{1,2})\/(\d{1,2})(\/(\d{2,4}))?(?=\s|$)/))) {
      var y = m[5] ? (+m[5] < 100 ? 2000 + +m[5] : +m[5]) : new Date().getFullYear(), dd = new Date(y, +m[3] - 1, +m[2], 12);
      if (!m[5] && ymd(dd) < t0) dd.setFullYear(y + 1);
      r.d = ymd(dd);
    }
    // the hour in words after «الساعة»: «الساعة خمس ونص»
    var NW = { 'واحده': 1, 'وحده': 1, 'ثنتين': 2, 'اثنين': 2, 'ثلاث': 3, 'اربع': 4, 'خمس': 5, 'ست': 6, 'سبع': 7, 'ثمان': 8, 'ثمانيه': 8, 'تسع': 9, 'عشر': 10, 'احدعش': 11, 'حدعش': 11, 'اثنعش': 12, 'ثنعش': 12 };
    n = n.replace(/(الساعه )(واحده|وحده|ثنتين|اثنين|ثلاث|اربع|خمس|ست|سبع|ثمانيه|ثمان|تسع|عشر|احدعش|حدعش|اثنعش|ثنعش)( (ونص|وربع|الا ربع|وثلث))?(?=\s|$)/, function (all, a, w, x, q) {
      var hh = NW[w], mi = q === 'ونص' ? 30 : q === 'وربع' ? 15 : q === 'وثلث' ? 20 : q === 'الا ربع' ? 45 : 0; if (q === 'الا ربع') hh = hh === 1 ? 12 : hh - 1;
      if (hh >= 1 && hh <= 7) hh += 12;
      r.tm = p2(hh) + ':' + p2(mi); r.amb = true;
      var off = arguments[arguments.length - 2]; cut.push([off, off + all.length]);
      return all.replace(/./g, ' ');
    });
    if (r.tm && r.amb && (!r.d || r.d === t0)) { var nw0 = new Date(), q0 = r.tm.split(':'); if (+q0[0] < 12 && +q0[0] * 60 + +q0[1] <= nw0.getHours() * 60 + nw0.getMinutes()) r.tm = p2(+q0[0] + 12) + ':' + q0[1]; }
    // a clock time: «الساعه 5», «5:30», «5 العصر», «9 م» (a bare number is the title's)
    var tmM = null;
    if (!r.pr && !r.tm && (tmM = m = take(/(^|\s)(الساعه )?(\d{1,2})(:(\d{2}))?( (ص|م|صباحا|مساء|الصبح|الفجر|الظهر|العصر|المغرب|العشاء|الليل|بالليل))?(?=\s|$)/)) && (m[2] || m[4] || m[6])) {
      var h = +m[3], mi = m[5] ? +m[5] : 0, sf = m[7] || '';
      if (/^(ص|صباحا|الصبح|الفجر)$/.test(sf)) { if (h === 12) h = 0; }
      else if (sf) { if (h < 12 && !(sf === 'الظهر' && h >= 10)) h += 12; }
      else { if (h >= 1 && h <= 7) h += 12; if (h !== 12 && h !== 0) r.amb = true; }   // «5» alone: morning or evening — he sees it before it is kept
      // an hour said without morning or evening, on today, already past: the evening's (Dec 17 2026: «اليوم 10:00» at 7 pm)
      if (r.amb && h < 12 && (!r.d || r.d === t0)) { var nw = new Date(); if (h * 60 + mi <= nw.getHours() * 60 + nw.getMinutes()) h += 12; }
      if (h < 24 && mi < 60) r.tm = p2(h) + ':' + p2(mi);
    } else if (tmM) cut.pop();
    // a prayer's name alone, as a time: «الخميس العصر»
    if (!r.pr && !r.tm && (m = take(/(^|\s)(ال)?(فجر|ظهر|عصر|مغرب|عشاء)(?=\s|$)/))) r.pr = { فجر: 'fajr', ظهر: 'dhuhr', عصر: 'asr', مغرب: 'maghrib', عشاء: 'isha' }[m[3]];
    cut.sort(function (a, b) { return b[0] - a[0]; }).forEach(function (c) { s = s.slice(0, c[0]) + ' ' + s.slice(c[1]); });
    var ti = s.replace(/\s+/g, ' ').trim().replace(/(^|\s)(في|يوم|الساعة|الساعه)$/, '').replace(/^(في|يوم) /, '').trim();
    r.ti = ti || raw.trim();
    if (r.tm || r.pr) {
      if (!r.d && !r.wk) { r.d = t0; if (moment(r, r.d, null) < Date.now()) r.d = plus(t0, 1); }
      r.k = 'ap';
    } else r.k = 'tk';
    return r;
  }

  var hasPlace = function () { try { var c = JSON.parse(get('lt_palarm') || '{}'); return c.lat != null; } catch (e) { return false; } };

  // the page
  function ui(el) {
    purge();
    var seg = { tk: 'tk', wr: 'wr' }[get('lt_tasks_seg')] || 'ap', doneOpen = false, pastOpen = false, f = null, bad = {};
    el.classList.add('tk-root');
    var chip = function (g, v, label, on, extra) { return '<button type="button" class="tk-ch' + (on ? ' on' : '') + '" data-g="' + g + '" data-v="' + esc(v) + '">' + esc(label) + (extra || '') + '</button>'; };
    var row = function (it, s, past) {
      var sub = [it.k === 'tk' && it.d ? '' : repWord(it), remWord(it)].filter(Boolean).join(' · ');
      var lead = it.k === 'ap' ? '<span class="tk-tm">' + esc(s === null ? '' : timeWord(it, s)) + '</span>'
        : '<span class="tk-ck' + (it.done ? ' on' : '') + '" data-ck="' + it.id + '"></span>';
      var dl = '';
      if (it.k === 'tk' && it.d) dl = '<span class="tk-dl' + (it.d < today() && !it.done ? ' late' : '') + '">' + esc(dayWord(it.d)) + (it.rp ? ' · ' + esc(repWord(it)) : '') + '</span>';
      var ic = it.rk === 'bell' ? '<svg class="tk-ic" viewBox="0 0 24 24"><circle cx="12" cy="13" r="7"/><path d="M12 10v3l2 2M5 4L3 6M19 4l2 2"/></svg>'
        : it.rk === 'note' ? '<svg class="tk-ic" viewBox="0 0 24 24"><path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 8 2.5 8h-17S6 15 6 9z"/><path d="M10.3 20.5a2 2 0 0 0 3.4 0"/></svg>' : '';
      return '<div class="tk-row' + (past ? ' past' : '') + (it.done ? ' done' : '') + '" data-id="' + it.id + '">' + lead +
        '<div class="tk-tx"><b>' + esc(it.ti) + '</b>' + (dl ? dl : '') + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</div>' + ic + '</div>';
    };
    function list() {
      var L = live(), h = '';
      var nA = L.filter(function (x) { return x.k === 'ap'; }).length, nT = L.filter(function (x) { return x.k === 'tk' && !x.done; }).length;
      // one bar at the top (the owner, Dec 17 2026): where they are kept at its right (the app that has the calendar),
      // the two lists, the adding at its left
      var ic = inCal();
      h += '<div class="tk-bar">' + (calOk && seg !== 'wr' ? '<button type="button" class="tk-syncb' + (ic ? ' on' : '') + '" aria-label="مكان الحفظ" title="مكان الحفظ">' +
           (ic ? '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>'
               : '<svg viewBox="0 0 24 24"><rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18.5h3"/></svg>') + '</button>' : '') +
           '<div class="tk-seg"><button type="button" data-seg="ap"' + (seg === 'ap' ? ' class="on"' : '') + '>المواعيد' + (nA ? ' (' + nA + ')' : '') + '</button>' +
           '<button type="button" data-seg="tk"' + (seg === 'tk' ? ' class="on"' : '') + '>المهام' + (nT ? ' (' + nT + ')' : '') + '</button>' +
           '<button type="button" data-seg="wr"' + (seg === 'wr' ? ' class="on"' : '') + '>الكاتب</button></div>' +
           '<button type="button" class="tk-plus" aria-label="+"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button></div>';
      if (seg === 'wr') { el.innerHTML = h + writerHtml(); writerWire(); return; }
      if (seg === 'ap') {
        var t0 = today(), t1 = plus(t0, 1), now = Date.now(), G = { a: [], b: [], c: [], p: [] };
        L.filter(function (x) { return x.k === 'ap' && x.d; }).forEach(function (it) {
          var s = nextDay(it), mo = moment(it, s, null);
          if (!it.rp && mo < now) { G.p.push({ it: it, s: s, mo: mo }); return; }   // over: at the foot (the owner, Dec 17 2026)
          (s === t0 ? G.a : s === t1 ? G.b : G.c).push({ it: it, s: s, mo: mo });
        });
        var srt = function (a, b) { return a.mo - b.mo; };
        if (G.a.length) h += '<div class="tk-sec">اليوم · ' + WD[dOf(t0).getDay()] + '</div>' + G.a.sort(srt).map(function (x) { return row(x.it, x.s); }).join('');
        if (G.b.length) h += '<div class="tk-sec">غدًا · ' + WD[dOf(t1).getDay()] + '</div>' + G.b.sort(srt).map(function (x) { return row(x.it, x.s); }).join('');
        if (G.c.length) h += '<div class="tk-sec">القادم</div>' + G.c.sort(srt).map(function (x) {
          return row(x.it, x.s).replace('<span class="tk-tm">', '<span class="tk-tm"><em>' + esc(WD[dOf(x.s).getDay()] + ' ' + dm(x.s)) + '</em>');
        }).join('');
        if (G.p.length) {
          h += '<button type="button" class="tk-sec tk-pa' + (pastOpen ? ' open' : '') + '">المواعيد السابقة (' + G.p.length + ')<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button>';
          if (pastOpen) h += G.p.sort(function (a, b) { return b.mo - a.mo; }).map(function (x) {
            return row(x.it, x.s, true).replace('<span class="tk-tm">', '<span class="tk-tm"><em>' + esc(dayWord(x.s)) + '</em>');
          }).join('');
        }
      } else {
        var T = L.filter(function (x) { return x.k === 'tk'; }), withD = T.filter(function (x) { return !x.done && x.d; }), noD = T.filter(function (x) { return !x.done && !x.d; }), dn = T.filter(function (x) { return x.done; });
        if (withD.length) h += '<div class="tk-sec">مجدولة</div>' + withD.sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : a.c - b.c; }).map(function (x) { return row(x); }).join('');
        if (noD.length) h += '<div class="tk-sec">غير مجدولة</div>' + noD.sort(function (a, b) { return a.c - b.c; }).map(function (x) { return row(x); }).join('');
        if (dn.length) {
          h += '<button type="button" class="tk-sec tk-dn' + (doneOpen ? ' open' : '') + '">المنجز (' + dn.length + ')<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button>';
          if (doneOpen) h += dn.sort(function (a, b) { return b.done - a.done; }).map(function (x) { return row(x); }).join('');
        }
      }

      el.innerHTML = h;
    }
    function quick() {
      var q = el.querySelector('.tk-q'), v = q.value.trim();
      if (!v) { edit(null); return; }
      var r = parse(v), it = { k: r.k, ti: r.ti, d: r.d || '', tm: r.tm || '', pr: r.pr || '', rk: r.k === 'ap' ? 'note' : 'none', rb: 15, rp: '', done: 0 };
      if (r.amb) { seg = it.k; edit(it); return; }
      save(it); seg = it.k; put('lt_tasks_seg', seg); list();
    }
    function edit(it) {
      f = it ? JSON.parse(JSON.stringify(it)) : { k: seg, ti: '', d: '', tm: '', pr: '', rk: seg === 'ap' ? 'note' : 'none', rb: 15, rp: '', done: 0 };
      bad = {}; form();
      var ti = el.querySelector('.tk-ti'); if (ti && !it) setTimeout(function () { ti.focus(); }, 50);
    }
    // the form in drop-down lists, one under another (the owner, Dec 17 2026: «قوائم منسدلة… بحيث ما تكون متناثرة»):
    // the kind; the week — «أسبوع قادم» is today and the six days after it, «الأسبوع بعد القادم» the seven after those (the owner, Dec 17 2026: «أسبوع لاحق» may not be understood); its
    // day; the hour and morning or evening (or after a prayer); the reminder and when; the repeating
    var opt = function (v, label, on) { return '<option value="' + esc(v) + '"' + (on ? ' selected' : '') + '>' + esc(label) + '</option>'; };
    var line = function (label, inner, isBad) { return '<div class="tk-line"><span class="tk-lb' + (isBad ? ' bad' : '') + '">' + label + '</span><div class="tk-sels">' + inner + '</div></div>'; };
    var sel = function (name, opts) { return '<select class="tk-sel" data-f="' + name + '">' + opts + '</select>'; };
    var gap = function (s) { return Math.round((dOf(s) - dOf(today())) / 864e5); };
    function weekOf() {
      if (f.wk != null) return f.wk;
      if (!f.d) return f.k === 'tk' ? 'n' : 't';
      var g = gap(f.d); return g === 0 ? 't' : g >= 1 && g <= 7 ? '0' : g >= 8 && g <= 15 ? '1' : 'x';
    }
    function form() {
      var t0 = today(), h = '', ap = f.k === 'ap', wk = weekOf();
      h += '<div class="tk-top"><button type="button" class="tk-cancel">إلغاء</button><b>' + (f.id ? 'تعديل' : 'إضافة') + '</b><button type="button" class="tk-save">حفظ</button></div>';
      // what it is about, under its kind (the owner, Dec 17 2026: «نكتب ايش الموضوع»)
      h += line('النوع:', sel('k', opt('ap', 'موعد', ap) + opt('tk', 'مهمة', !ap)));
      h += line('الموضوع:', '<input type="text" class="tk-ti' + (bad.ti ? ' bad' : '') + '" value="' + esc(f.ti) + '" placeholder="' + (ap ? 'موعد المستشفى' : 'ترتيب المكتبة') + '">', bad.ti);
      h += line('الفترة:', sel('wk', opt('t', 'اليوم', wk === 't') + opt('0', '7 أيام قادمة', wk === '0') + opt('1', '15 يومًا قادمة', wk === '1') + opt('x', 'تاريخ آخر…', wk === 'x') + (!ap ? opt('n', 'بلا تاريخ', wk === 'n') : '')), bad.d);
      if (wk === '0' || wk === '1') {
        // «7 أيام قادمة»: tomorrow and the six after; «15 يومًا قادمة»: the eight after those (the owner, Dec 17 2026:
        // today apart from them, so nothing is mistaken)
        var o = '', b0 = wk === '0' ? 1 : 8, b1 = wk === '0' ? 7 : 15;
        if (!f.d || gap(f.d) < b0 || gap(f.d) > b1) o += opt('', '—', true);
        for (var i = b0; i <= b1; i++) {
          var s2 = plus(t0, i), nm = i === 0 ? 'اليوم' : i === 1 ? 'غدًا · ' + WD[dOf(s2).getDay()] : WD[dOf(s2).getDay()] + ' ' + dm(s2);
          o += opt(s2, nm, f.d === s2);
        }
        h += line('اليوم:', sel('d', o), bad.d);
      } else if (wk === 'x') {
        h += line('التاريخ:', '<label class="tk-sel tk-fake">' + (f.d ? esc(WD[dOf(f.d).getDay()] + ' ' + dm(f.d)) : '—') + '<input type="date" class="tk-date" value="' + esc(f.d) + '"></label>', bad.d);
      }
      if (ap) {
        var to = opt('', '—', !f.tm && !f.pr), hh = f.tm ? +f.tm.split(':')[0] : -1, mm = f.tm ? f.tm.split(':')[1] : '';
        for (var hr = 1; hr <= 12; hr++) ['00', '15', '30', '45'].forEach(function (m) { to += opt(hr + ':' + m, hr + ':' + m, !!f.tm && (hh % 12 || 12) === hr && mm === m); });
        PRK.forEach(function (k) { to += opt('p:' + k, 'بعد ' + prName({ pr: k }, f.d), f.pr === k); });
        var tl = sel('tm', to);
        if (!f.pr) tl += sel('ampm', opt('am', 'صباحًا', f.tm ? hh < 12 : false) + opt('pm', 'مساءً', f.tm ? hh >= 12 : true));
        h += line('الوقت:', tl, bad.t);
      }
      if (ap || f.d) {
        var rl = sel('rk', opt('none', 'بدون', f.rk === 'none') + opt('note', 'إشعار', f.rk === 'note') + opt('bell', 'منبّه', f.rk === 'bell'));
        if (f.rk !== 'none') {
          if (ap) rl += sel('rb', opt('0', 'عند الموعد', !f.rb) + RB.map(function (x) { return opt(x[0], 'قبل ' + x[1], f.rb === x[0]); }).join(''));
          else {
            var ro = '', rt = f.rt || TASK_AT;
            for (var m2 = 4 * 60; m2 < 24 * 60; m2 += 30) { var v = p2(Math.floor(m2 / 60)) + ':' + p2(m2 % 60); ro += opt(v, hm12(v), rt === v); }
            rl += sel('rt', ro);
          }
        }
        h += line('التذكير:', rl);
        h += line('التكرار:', sel('rp', RP.map(function (x) { return opt(x[0], x[1], (f.rp || '') === x[0]); }).join('')));
      }
      if (f.id) h += '<button type="button" class="tk-del">حذف</button>';
      el.innerHTML = h;
    }
    // a list changed
    function pick(name, v) {
      if (name === 'k') { f.k = v; f.wk = null; if (v === 'ap' && f.rk === 'none' && !f.id) f.rk = 'note'; }
      else if (name === 'wk') {
        f.wk = v;
        if (v === 'n') { f.d = ''; f.rp = ''; }
        else if (v === 't') f.d = today();
        else if (v === '0' || v === '1') { var g = f.d ? gap(f.d) : -1, b0 = v === '0' ? 1 : 8, b1 = v === '0' ? 7 : 15; if (g < b0 || g > b1) f.d = ''; }
      }
      else if (name === 'd') f.d = v;
      else if (name === 'tm') {
        if (!v) { f.tm = ''; f.pr = ''; }
        else if (v.indexOf('p:') === 0) { f.pr = v.slice(2); f.tm = ''; }
        else {
          var pm = f.tm ? +f.tm.split(':')[0] >= 12 : true, a = v.split(':'), h0 = +a[0] % 12;
          f.pr = ''; f.tm = p2(h0 + (pm ? 12 : 0)) + ':' + a[1];
        }
      }
      else if (name === 'ampm' && f.tm) { var b = f.tm.split(':'), h1 = +b[0] % 12; f.tm = p2(h1 + (v === 'pm' ? 12 : 0)) + ':' + b[1]; }
      else if (name === 'rk') f.rk = v;
      else if (name === 'rb') f.rb = +v;
      else if (name === 'rt') f.rt = v;
      else if (name === 'rp') { f.rp = v; if (v && !f.d) { f.d = today(); f.wk = null; } }
      form();
    }
    function commit() {
      var ti = el.querySelector('.tk-ti'); if (ti) f.ti = ti.value.trim();
      // the line typed, read at «حفظ» too (the owner's phone, Dec 17 2026: the button was pressed with the keyboard up,
      // and the line was never read): what it says fills what is still empty
      var r = parse(f.ti || '');
      if (r.d || r.tm || r.pr || r.wk) {
        f.ti = r.ti; if (r.wk && !r.d && !f.d) f.wk = r.wk;
        if (r.tm || r.pr) { if (!f.tm && !f.pr) { f.k = 'ap'; f.tm = r.tm || ''; f.pr = r.pr || ''; } }
        if (r.d && !f.d) f.d = r.d;
      }
      bad = {};
      if (!f.ti) bad.ti = 1;
      if (f.k === 'ap') { if (!f.d) bad.d = 1; if (!f.tm && !f.pr) bad.t = 1; }
      if (bad.ti || bad.d || bad.t) { form(); return; }
      delete f.prOpen; delete f.wk;
      if (f.k === 'tk') { f.tm = ''; f.pr = ''; f.rb = 0; if (!f.d) { f.rk = 'none'; f.rp = ''; } }
      else if (f.pr) f.tm = '';
      var need = f.rk && f.rk !== 'none';
      save(f); seg = f.k; put('lt_tasks_seg', seg); f = null; list();
      // the permission to remind, asked once, as the prayers' reminders ask it
      if (need && window.LtPrayerAlarm && window.LtPrayerAlarm.auth) window.LtPrayerAlarm.auth().catch(function () {});
    }
    function tick(id) {
      var it = live().filter(function (x) { return x.id === id; })[0]; if (!it) return;
      if (it.done) it.done = 0;
      else if (it.rp && it.d) { var s = addRep(it.d, it.rp), n = 0; while (s < today() && n++ < 4000) s = addRep(s, it.rp); it.d = s; }
      else it.done = Date.now();
      save(it); list();
    }
    el.onclick = function (e) {
      var b = e.target.closest('button, .tk-ck, .tk-row, label');
      if (!b || !el.contains(b)) return;
      if (f) {
        var ti = el.querySelector('.tk-ti'); if (ti) f.ti = ti.value;
        if (b.classList.contains('tk-cancel')) { f = null; list(); return; }
        if (b.classList.contains('tk-save')) { commit(); return; }
        if (b.classList.contains('tk-del')) {
          var go = function () { remove(f.id); f = null; list(); };
          if (window.LtAsk) window.LtAsk.confirm('حذف «' + f.ti + '»؟', { danger: true }).then(function (ok) { if (ok) go(); }); else go();
          return;
        }
        if (b.dataset.k) { f.k = b.dataset.k; if (f.k === 'ap' && f.rk === 'none' && !f.id) f.rk = 'note'; form(); return; }
        var g = b.dataset.g, v = b.dataset.v;
        if (!g) return;
        if (g === 'd') f.d = v;
        else if (g === 'pm') { if (f.pr || f.prOpen) { f.pr = ''; f.prOpen = false; } else { f.prOpen = true; f.tm = ''; } }
        else if (g === 'pr') { f.pr = v; f.tm = ''; }
        else if (g === 'rk') f.rk = v;
        else if (g === 'rb') f.rb = +v;
        else if (g === 'rp') { f.rp = v; if (v && !f.d) f.d = today(); }
        form(); return;
      }
      if (b.dataset.seg && seg === 'wr' && b.dataset.seg !== 'wr') { var to = b.dataset.seg; wrLeave().then(function (go) { if (!go) return; wrStop(); seg = to; put('lt_tasks_seg', seg); list(); }); return; }
      if (b.dataset.seg) { seg = b.dataset.seg; put('lt_tasks_seg', seg); list(); return; }
      if (b.classList.contains('tk-ck')) { tick(b.dataset.ck); return; }
      if (b.classList.contains('tk-dn')) { doneOpen = !doneOpen; list(); return; }
      if (b.classList.contains('tk-pa')) { pastOpen = !pastOpen; list(); return; }
      if (b.classList.contains('tk-plus')) { if (seg === 'wr') {
          // a new, empty text; one not kept yet is asked about first
          wrStop();
          wrLeave().then(function (go) { if (!go) return; wr = { id: '', ti: '', cat: '', tx: '', catNew: false }; wrKeep(); list(); var t0 = el.querySelector('.wr-tx'); if (t0) t0.focus(); });
          return;
        } edit(null); return; }
      if (b.classList.contains('tk-syncb')) { where(); return; }
      if (b.dataset.where) { pickWhere(b.dataset.where); return; }
      if (b.classList.contains('tk-wback')) { list(); return; }
      if (b.classList.contains('tk-row')) { var it = live().filter(function (x) { return x.id === b.dataset.id; })[0]; if (it) edit(it); }
    };
    el.onchange = function (e) {
      var t = e.target;
      // a line typed in «الموضوع:» (the owner, Dec 17 2026): its day and time, where they are understood, fill the
      // lists under it, and the words left are the subject — seen, and set right, before «حفظ»
      if (f && t.classList.contains('tk-ti')) {
        var r = parse(t.value || '');
        if (r.d || r.tm || r.pr || r.wk) {
          f.ti = r.ti; if (r.d) f.d = r.d; f.wk = r.d ? null : (r.wk || null); if (r.wk && !r.d) f.d = '';
          if (r.tm || r.pr) { f.k = 'ap'; f.tm = r.tm || ''; f.pr = r.pr || ''; if (f.rk === 'none' && !f.id) f.rk = 'note'; }
          form();
        } else f.ti = t.value;
        return;
      }
      if (f && t.classList.contains('tk-sel') && t.dataset.f) { var ti0 = el.querySelector('.tk-ti'); if (ti0) f.ti = ti0.value; pick(t.dataset.f, t.value); }
      else if (f && t.classList.contains('tk-date')) { if (t.value) { f.d = t.value; f.wk = null; } form(); }
      else if (f && t.classList.contains('tk-rt')) { if (t.value) f.rt = t.value; form(); }
      else if (f && t.classList.contains('tk-time')) { if (t.value) { f.tm = t.value; f.pr = ''; f.prOpen = false; } form(); }

    };
    el.onkeydown = function (e) { if (e.key === 'Enter' && e.target.classList.contains('tk-q')) { e.preventDefault(); quick(); } };
    // «الكاتب» (the owner, Dec 18 2026): a free space to write — by the microphone above all, where nothing is sent by
    // mistake — then copied, shared (the phone's list: WhatsApp, messages, mail…) or kept, under a category of the
    // reader's own (no ready texts: people, customs and schools differ). Kept on this device only (lt_writer); the text
    // being written is kept too (lt_writer_draft), so nothing is lost when the menu is closed
    var wr = jget('lt_writer_draft', null) || { id: '', ti: '', cat: '', tx: '' }, wrOn = false, wrSub = null, wrBase = null;
    var wrAll = function () { var l = jget('lt_writer', []); return Array.isArray(l) ? l : []; };
    var wrKeep = function () { put('lt_writer_draft', JSON.stringify(wr)); };
    // the phone's own speech recognition: the iPhone app's (Android's is still to be written)
    var speech = function () { var C = window.Capacitor; if (!C || (C.getPlatform && C.getPlatform() !== 'ios')) return null; return (C.Plugins && C.Plugins.PrayerAlarm) || (C.registerPlugin ? C.registerPlugin('PrayerAlarm') : null); };
    function writerHtml() {
      // the drafts kept apart, with no category shown, till «حفظ» (the owner, Dec 18 2026)
      var L = wrAll(), cats = [], by = {}, drafts = L.filter(function (x) { return x.d; });
      L.forEach(function (x) { if (x.d) return; var c = x.cat || ''; if (!by[c]) { by[c] = []; cats.push(c); } by[c].push(x); });
      // his own categories for the list come from the kept texts and the drafts both
      drafts.forEach(function (x) { if (x.cat && !by[x.cat] && cats.indexOf(x.cat) < 0) cats.push(x.cat); });
      // the title; the category from a list (the owner, Dec 18 2026): «بدون», his own ones, or a new one written in
      // ready categories (the owner, Dec 18 2026), then his own
      var READY = ['تهنئة زواج', 'تهنئة مولود', 'تهنئة عيد', 'تهنئة نجاح', 'تهنئة بالشفاء', 'تعزية', 'شكر', 'دعوة'];
      var own = READY.concat(cats.filter(function (c) { return c && READY.indexOf(c) < 0; }).sort(function (a, b) { return a.localeCompare(b, 'ar'); })), isNew = wr.catNew || (wr.cat && own.indexOf(wr.cat) < 0);
      var h = '<input type="text" class="wr-ti" placeholder="العنوان" value="' + esc(wr.ti) + '">' +
        '<div class="tk-line"><span class="tk-lb">التصنيف:</span><div class="tk-sels"><select class="tk-sel wr-csel">' +
        '<option value=""' + (!wr.cat && !isNew ? ' selected' : '') + '>بدون</option>' +
        own.map(function (c) { return '<option value="' + esc(c) + '"' + (wr.cat === c && !isNew ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') +
        '<option value="+"' + (isNew ? ' selected' : '') + '>تصنيف جديد…</option></select></div></div>' +
        (isNew ? '<input type="text" class="wr-cat" placeholder="اكتب التصنيف" value="' + esc(wr.cat) + '">' : '') +
        '<textarea class="wr-tx" rows="7" placeholder="اكتب هنا، أو اضغط المايك وتكلّم">' + esc(wr.tx) + '</textarea>';
      if (speech()) h += '<div class="wr-micw"><button type="button" class="wr-mic' + (wrOn ? ' on' : '') + '" aria-label="المايك"><svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg></button><span>' + (wrOn ? 'اضغط للإيقاف' : 'اضغط وتكلّم') + '</span></div>';
      h += '<div class="wr-acts"><button type="button" class="wr-clear">مسح</button><button type="button" class="wr-copy">نسخ</button><button type="button" class="wr-share">مشاركة</button><button type="button" class="wr-save">حفظ</button></div>';
      if (wr.id) h += '<button type="button" class="tk-del wr-del">حذف</button>';
      var row = function (x) { return '<div class="tk-row wr-row" data-wid="' + x.id + '"><div class="tk-tx"><b>' + esc(x.ti || x.tx.slice(0, 40)) + '</b><small>' + esc(x.tx.replace(/\s+/g, ' ').slice(0, 60)) + '</small></div></div>'; };
      // the drafts right under the writing, to go back to them quickly: tap to edit, «حفظ» or «حذف» (the owner, Dec 18 2026)
      if (drafts.length) h += '<div class="wr-drafts"><div class="tk-sec">مسودات (' + drafts.length + ')</div>' + drafts.sort(function (a, b) { return b.t - a.t; }).map(function (x) {
        return '<div class="tk-row wr-row wr-drow' + (x.id === wr.id ? ' on' : '') + '" data-wid="' + x.id + '"><div class="tk-tx"><b>' + esc(x.ti || x.tx.slice(0, 40)) + '</b><small>' + esc(x.tx.replace(/\s+/g, ' ').slice(0, 60)) + '</small></div>' +
          '<button type="button" class="wr-dbtn wr-dsave" data-wid="' + x.id + '">حفظ</button><button type="button" class="wr-dbtn wr-ddel" data-wid="' + x.id + '">حذف</button></div>';
      }).join('') + '</div>';
      cats.filter(function (c) { return by[c]; }).sort(function (a, b) { return !a ? 1 : !b ? -1 : a.localeCompare(b, 'ar'); }).forEach(function (c) {
        h += '<div class="tk-sec">' + esc(c || 'بدون تصنيف') + '</div>' + by[c].sort(function (a, b) { return b.t - a.t; }).map(function (x) {
          return '<div class="tk-row wr-row" data-wid="' + x.id + '"><div class="tk-tx"><b>' + esc(x.ti || x.tx.slice(0, 40)) + '</b><small>' + esc(x.tx.replace(/\s+/g, ' ').slice(0, 60)) + '</small></div></div>';
        }).join('');
      });
      return h;
    }
    function wrRead() { var a = el.querySelector('.wr-ti'), b = el.querySelector('.wr-cat'), c = el.querySelector('.wr-tx'); if (a) wr.ti = a.value; if (b) wr.cat = b.value.trim(); if (c) wr.tx = c.value; wrKeep(); }
    function wrCat(v) { wrRead(); if (v === '+') { wr.catNew = true; wr.cat = ''; } else { wr.catNew = false; wr.cat = v; } wrKeep(); list(); if (v === '+') { var i = el.querySelector('.wr-cat'); if (i) i.focus(); } }
    // the text written and not kept (new, or changed since it was kept)
    function wrDirty() {
      if (!wr.tx.trim()) return false;
      if (!wr.id) return true;
      var x = wrAll().filter(function (y) { return y.id === wr.id; })[0];
      return !x || x.tx !== wr.tx || (x.ti || '') !== (wr.ti || '').trim() || (x.cat || '') !== (wr.cat || '');
    }
    // leaving it (another list, a new text, the menu closed) with a text not kept: kept in the drafts, or deleted
    // (the owner, Dec 18 2026); closed with ×: he stays
    function wrLeave() {
      wrRead();
      if (seg !== 'wr' || !el.isConnected || !el.offsetParent || !wrDirty() || !window.LtAsk || !window.LtAsk.choose) return Promise.resolve(true);
      return window.LtAsk.choose('النص لم يُحفظ.', { ok: 'حفظ في المسودات', no: 'حذف' }).then(function (a) {
        if (a === 'ok') {
          // a kept text changed: its draft is a new one, and the kept text stays as it was
          wrStop(); var o = wrAll().filter(function (x) { return x.id === wr.id; })[0], id = o && !o.d ? uid() : (wr.id || uid());
          var L = wrAll().filter(function (x) { return x.id !== id; }); L.push({ id: id, ti: (wr.ti || '').trim(), cat: wr.cat || '', tx: wr.tx, t: Date.now(), d: 1 }); put('lt_writer', JSON.stringify(L)); }
        if (a === 'ok' || a === 'no') { wrStop(); wr = { id: '', ti: '', cat: '', tx: '', catNew: false }; wrKeep(); return true; }
        return false;
      });
    }
    window.LtTasks.leave = wrLeave;
    function wrStop() { var P = speech(); if (wrOn && P) P.dhikrStop({}).catch(function () {}); wrOn = false; wrBase = null; }
    function wrFlash(cls, word) { var b = el.querySelector(cls); if (!b) return; var o = b.textContent; b.textContent = word; setTimeout(function () { b.textContent = o; }, 1400); }
    function writerWire() {
      var ta = el.querySelector('.wr-tx');
      el.querySelectorAll('.wr-ti, .wr-cat, .wr-tx').forEach(function (x) { x.oninput = wrRead; });
      var cs = el.querySelector('.wr-csel'); if (cs) cs.onchange = function (e) { e.stopPropagation(); wrCat(cs.value); };
      var mic = el.querySelector('.wr-mic');
      if (mic) mic.onclick = function () {
        var P = speech(); if (!P) return;
        if (wrOn) { wrStop(); wrRead(); list(); return; }
        wrRead();
        // what is said goes in at the cursor: the text before it and after it kept; each stretch heard (the recognition
        // starts again every minute) is its own piece, put in order
        var pos = ta.selectionStart != null ? ta.selectionStart : ta.value.length;
        wrBase = { before: ta.value.slice(0, pos), after: ta.value.slice(pos), seg: {} };
        if (!wrSub && P.addListener) { var r = P.addListener('dhikr', function (e) {
          if (!wrOn || !wrBase || !e) return;
          wrBase.seg[e.gen || 0] = e.text || '';
          var said = Object.keys(wrBase.seg).sort(function (a, b) { return a - b; }).map(function (k) { return wrBase.seg[k]; }).filter(Boolean).join(' ');
          var b0 = wrBase.before, sep = b0 && !/\s$/.test(b0) && said ? ' ' : '', t = el.querySelector('.wr-tx');
          if (t) { t.value = b0 + sep + said + wrBase.after; wr.tx = t.value; wrKeep(); }
        }); if (r && r.then) r.then(function (h) { wrSub = h; }); else wrSub = r; }
        P.dhikrStart({ write: true }).then(function (r) {
          if (r && r.ok) { wrOn = true; list(); }
          else if (window.LtAsk) window.LtAsk.alert('اسمح للتطبيق باستخدام الميكروفون والتعرّف على الكلام من إعدادات الجوال.');
        }).catch(function () {});
      };
      // «مسح» (the owner, Dec 18 2026): the writing space emptied, after a word — its name and category kept
      el.querySelector('.wr-clear').onclick = function () {
        wrRead(); if (!wr.tx) return;
        var go = function () { wrStop(); wr.tx = ''; wrKeep(); list(); var t = el.querySelector('.wr-tx'); if (t) t.focus(); };
        if (window.LtAsk) window.LtAsk.confirm('مسح النص؟', { ok: 'مسح', danger: true }).then(function (ok) { if (ok) go(); }); else go();
      };
      el.querySelector('.wr-copy').onclick = function () {
        wrRead(); if (!wr.tx.trim()) return;
        var done = function () { wrFlash('.wr-copy', 'نُسخ'); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(wr.tx).then(done, function () { ta.select(); try { document.execCommand('copy'); done(); } catch (x) {} });
        else { ta.select(); try { document.execCommand('copy'); done(); } catch (x) {} }
      };
      el.querySelector('.wr-share').onclick = function () {
        wrRead(); if (!wr.tx.trim()) return;
        if (navigator.share) navigator.share({ text: wr.tx }).catch(function () {});
        else el.querySelector('.wr-copy').click();
      };
      el.querySelector('.wr-save').onclick = function () {
        wrRead(); if (!wr.tx.trim()) { ta.focus(); return; }
        wrStop();
        var L = wrAll().filter(function (x) { return x.id !== wr.id; }), it = { id: wr.id || uid(), ti: wr.ti.trim(), cat: wr.cat, tx: wr.tx, t: Date.now() };
        L.push(it); put('lt_writer', JSON.stringify(L));
        wr = { id: '', ti: '', cat: '', tx: '', catNew: false }; wrKeep(); list();
      };
      var del = el.querySelector('.wr-del');
      if (del) del.onclick = function () {
        var go = function () { put('lt_writer', JSON.stringify(wrAll().filter(function (x) { return x.id !== wr.id; }))); wr = { id: '', ti: '', cat: '', tx: '', catNew: false }; wrKeep(); list(); };
        if (window.LtAsk) window.LtAsk.confirm('حذف «' + (wr.ti || wr.tx.slice(0, 30)) + '»؟', { danger: true }).then(function (ok) { if (ok) go(); }); else go();
      };
      // a draft kept from its row: out of «مسودات» into its category; deleted from its row, after a question
      el.querySelectorAll('.wr-dsave').forEach(function (b) { b.onclick = function (e) {
        e.stopPropagation(); var id = b.dataset.wid;
        put('lt_writer', JSON.stringify(wrAll().map(function (x) { if (x.id === id) { delete x.d; x.t = Date.now(); } return x; })));
        if (wr.id === id) { wrStop(); wr = { id: '', ti: '', cat: '', tx: '', catNew: false }; wrKeep(); }
        list();
      }; });
      el.querySelectorAll('.wr-ddel').forEach(function (b) { b.onclick = function (e) {
        e.stopPropagation(); var id = b.dataset.wid, x = wrAll().filter(function (y) { return y.id === id; })[0]; if (!x) return;
        var go = function () { put('lt_writer', JSON.stringify(wrAll().filter(function (y) { return y.id !== id; }))); if (wr.id === id) { wrStop(); wr = { id: '', ti: '', cat: '', tx: '', catNew: false }; wrKeep(); } list(); };
        if (window.LtAsk) window.LtAsk.confirm('حذف «' + (x.ti || x.tx.slice(0, 30)) + '»؟', { danger: true }).then(function (ok) { if (ok) go(); }); else go();
      }; });
      el.querySelectorAll('.wr-row').forEach(function (r) { r.onclick = function () {
        var x = wrAll().filter(function (y) { return y.id === r.dataset.wid; })[0]; if (!x) return;
        wrStop(); wr = { id: x.id, ti: x.ti, cat: x.cat, tx: x.tx, catNew: false }; wrKeep(); list(); var t = el.querySelector('.wr-tx'); if (t) t.scrollIntoView({ block: 'center' });
      }; });
    }
    document.addEventListener('visibilitychange', function () { if (document.hidden && wrOn) { wrStop(); if (el.isConnected && seg === 'wr') list(); } });

    // where they are kept: the choice of the two (the owner, Dec 17 2026)
    function where() {
      var ic = inCal(), row = function (v, t, d, on) { return '<button type="button" class="tk-wh' + (on ? ' on' : '') + '" data-where="' + v + '"><span class="tk-rd"></span><span><b>' + t + '</b><small>' + d + '</small></span></button>'; };
      el.innerHTML = '<div class="tk-top"><button type="button" class="tk-wback">رجوع</button><b>مكان الحفظ</b><span></span></div>' +
        row('local', 'على الجوال', '(لا يحتاج إذنًا، ويُحفظ في هذا الجهاز وحده.)', !ic) +
        row('cal', 'في تقويم الجوال', '(تُحفظ بيانات المواعيد والمهام في تقويم خاص باسم التطبيق على جوالك وفي آي كلاود الخاص بك، والتطبيق لا يقرأ تقاويمك الأخرى، ولا يرسل مواعيدك إلى أي جهة، ولا يطّلع عليها أحد غيرك.)', ic);
    }
    function pickWhere(v) {
      var ic = inCal();
      if ((v === 'cal') === ic) { list(); return; }
      if (v === 'cal') {
        nat('calRequest').then(function (r) {
          if (!r || !r.ev) { if (window.LtAsk) window.LtAsk.alert('لم يأذن الجوال بالوصول إلى التقويم. يمكنك السماح من إعدادات الجوال، ثم «' + CAL_NAME + '»، ثم «التقاويم».'); return; }
          return toCal().then(function () { list(); });
        }, function () {});
      } else {
        var go = function (drop) { toPhone(drop).then(function () { list(); }); };
        if (window.LtAsk) window.LtAsk.confirm('تُنقل المواعيد والمهام إلى الجوال. هل تُحذف أيضًا من تقويم الجوال؟', { ok: 'نعم، احذفها' }).then(go); else go(false);
      }
    }
    calRendered = function () { if (!f && el.isConnected && !el.querySelector('.tk-wh')) list(); };
    list();
    if (calOk && inCal()) calRead();
  }
  // does this app build have the calendar? (build 40 on); then the list read from it once
  nat('calStatus').then(function (st) {
    calOk = true;
    // the permission taken back in the phone's settings: back to the device, with the last read kept
    if (get('lt_tasks_mode') === 'cal' && st && st.ev !== 'full') { put(key(), JSON.stringify(jget('lt_tasks_cal', []))); put('lt_tasks_mode', 'local'); }
    if (inCal()) calRead(); else if (calRendered) calRendered();
  }, function () {});

  window.LtTasks = { ui: ui, due: due, anyRem: anyRem, parse: parse, list: live };
})();
