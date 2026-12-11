/* Khatmas (ختماتي): reading the whole Quran through in a set time — as in Mushaf apps.
   A khatma is the whole Mushaf (pages 1–604), divided by juz, hizb, quarter or pages (k.unit), a daily wird of so many
   of them (k.n, for juz, hizb and quarters), a duration in days, the reading days of the week, and a start date. With juz or
   hizb, each day's wird starts and ends where a juz or hizb does. (Khatmas made before this may hold part of the
   Mushaf, from k.from to k.to, divided by pages: they go on as they were.) Progress is automatic: a page
   of the range read in the khatma's own Mushaf («مصاحفي», js/mushafs.js) (open 20 s, heard to its end, or recited) is
   done (window event 'lt-page'); reading in the other Mushafs does not count.
   Today's wird starts at the first page not read yet; the reader sees whether he is on time or behind.

   Kept on this device (localStorage lt_kh_<profile|me>) and, for a family profile, in the account (table khatmas,
   one row per khatma, the khatma as JSON). Reminders: the reminder time is stored with the khatma; js/push.js
   sends it to the server for a phone notification.

   Khatma.list() / .save(k) / .remove(id) / .done(page) / .stat(k) / .active()
   Khatma.ui(el, {lang, show(page), close()})   the khatmas page in the settings drawer
   Khatma.stripText(lang)                       today's wird, for the line on the Mushaf page */
(function () {
  var load = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  var store = function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} };
  var AR = '٠١٢٣٤٥٦٧٨٩';
  var M = null, MP = null;
  function map() {
    if (!MP) MP = fetch('/data/quran-pages.json').then(function (r) { return r.json(); }).then(function (m) {
      var jStart = [], sFirst = [], sLast = [];
      m.juz.forEach(function (j, i) { if (!jStart[j - 1]) jStart[j - 1] = i + 1; });
      m.pages.forEach(function (r, i) {
        for (var s = r[0]; s <= r[2]; s++) { if (!sFirst[s - 1] && (s !== r[0] || r[1] === 1)) sFirst[s - 1] = i + 1; sLast[s - 1] = i + 1; }
      });
      M = { m: m, jStart: jStart, sFirst: sFirst, sLast: sLast };
      return M;
    });
    return MP;
  }
  function ymd(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function parse(s) { var p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function prof() {
    var F = window.Fam;
    if (F && F.current) return F.current();
    try { return JSON.parse(load('lt_profile') || 'null'); } catch (e) { return null; }
  }
  function key() { var p = prof(); return 'lt_kh_' + (p && p.id ? p.id : 'me'); }
  // a khatma's pages read are numbers, each once (Dec 11 2026: pages kept as text by a merge showed as «لم تُقرأ»)
  function norm(k) { if (k && k.done) { var o = []; k.done.forEach(function (p) { p = +p; if (p > 0 && o.indexOf(p) < 0) o.push(p); }); k.done = o; } return k; }
  function list() { try { return (JSON.parse(load(key()) || '[]') || []).map(norm); } catch (e) { return []; } }
  function keep(ls) { store(key(), JSON.stringify(ls)); }
  function uid() { return (crypto.randomUUID ? crypto.randomUUID() : 'k' + Date.now() + Math.random().toString(16).slice(2)); }

  // the account: a khatma saved whole (one row), a little after it changes
  var dirty = {}, dt = null;
  function push() {
    dt = null;
    var F = window.Fam, p = prof();
    if (!p || !p.id) { dirty = {}; return; }
    if (!F || !F.ready) { dt = setTimeout(push, 5000); return; }
    var ids = Object.keys(dirty); dirty = {};
    F.ready().then(function (c) {
      if (!c) return;
      var all = list();
      ids.forEach(function (id) {
        var k = all.filter(function (x) { return x.id === id; })[0];
        if (k) c.from('khatmas').upsert({ id: id, profile_id: p.id, data: k, updated_at: new Date().toISOString() }).then(function () {});
        else c.from('khatmas').delete().eq('id', id).then(function () {});
      });
    }).catch(function () {});
  }
  function changed(id) { dirty[id] = 1; if (!dt) dt = setTimeout(push, 3000); try { window.dispatchEvent(new CustomEvent('lt-khatma')); } catch (e) {} }
  // the account's khatmas for this profile, merged with this device's (the newer of each wins)
  function pull() {
    var F = window.Fam, p = prof();
    if (!p || !p.id || !F || !F.ready) return Promise.resolve(list());
    return F.ready().then(function (c) {
      if (!c) return list();
      return c.from('khatmas').select('id,data,updated_at').eq('profile_id', p.id).then(function (r) {
        if (r.error) return list();
        var mine = list(), by = {};
        mine.forEach(function (k) { by[k.id] = k; });
        (r.data || []).forEach(function (row) {
          var k = row.data || {}, l = by[row.id];
          if (!l || (k.t || 0) > (l.t || 0)) by[row.id] = k;
          else if (l && (l.t || 0) > (k.t || 0)) dirty[row.id] = 1;
          if (l && k.done) l.done = union(l.done || [], k.done);
        });
        mine.forEach(function (k) { if (!(r.data || []).some(function (x) { return x.id === k.id; })) dirty[k.id] = 1; });
        var out = Object.keys(by).map(function (id) { return by[id]; }).sort(function (a, b) { return (a.c || 0) - (b.c || 0); });
        keep(out); if (Object.keys(dirty).length && !dt) dt = setTimeout(push, 2000);
        return out;
      });
    }).catch(function () { return list(); });
  }
  function union(a, b) { var o = a.map(Number); b.forEach(function (x) { x = +x; if (o.indexOf(x) < 0) o.push(x); }); return o; }

  function save(k) {
    var ls = list(), i = -1;
    ls.forEach(function (x, j) { if (x.id === k.id) i = j; });
    k.t = Date.now(); if (!k.c) k.c = k.t;
    if (i >= 0) ls[i] = k; else ls.push(k);
    keep(ls); changed(k.id);
    return k;
  }
  function remove(id) { keep(list().filter(function (x) { return x.id !== id; })); changed(id); try { window.dispatchEvent(new CustomEvent('lt-khatma-removed', { detail: { id: id } })); } catch (e) {} }
  // the khatma whose Mushaf is open (the owner, Nov 29 2026: a khatma is read in the Mushaf tied to it, and only reading in it counts):
  // its id; '' for a khatma Mushaf not tied to one yet (it follows the first khatma under way); null in any other Mushaf
  function openKh() {
    var a = load('lt_mus_active') || 'g', ls = null;
    try { ls = JSON.parse(load('lt_mushafs') || 'null'); } catch (e) {}
    var m = (ls || []).filter(function (x) { return x.id === a && !x.deleted; })[0];
    if (!m && a === 'k' && !ls) m = { kind: 'khatma' };
    return !m ? null : m.kh ? m.kh : m.kind === 'khatma' ? '' : null;
  }
  // a page read in a khatma's Mushaf: done in that khatma
  // how a page was done (the owner, Dec 11 2026): read or heard — the report tells them apart, so no one takes a
  // khatma heard for a khatma read; k.src marks the heard pages, a page read later is read
  function done(page, how) {
    var kid = openKh(); if (kid == null) return;
    if (kid === '') { var a0 = active()[0]; if (!a0) return; kid = a0.id; }
    var ls = list(), ch = [];
    ls.forEach(function (k) {
      if (k.id !== kid || k.ended || page < k.from || page > k.to) return;
      k.done = k.done || [];
      if (k.done.indexOf(page) < 0) {
        k.done.push(page); k.dt = k.dt || {}; k.dt[page] = Date.now(); k.t = Date.now(); ch.push(k.id); if (k.done.length >= k.to - k.from + 1) k.fin = ymd(new Date());
        if (how === 'listen') { k.src = k.src || {}; k.src[page] = 'l'; }
      } else if (how !== 'listen' && k.src && k.src[page]) { delete k.src[page]; k.t = Date.now(); ch.push(k.id); }
    });
    if (ch.length) { keep(ls); ch.forEach(changed); }
  }

  // where each juz and hizb starts (Mushaf page; a juz or hizb starting inside a page counts from the next one)
  var JZ = [1,22,42,63,82,102,122,142,162,182,202,222,242,262,282,302,322,342,362,382,402,422,442,462,482,503,522,542,562,582];
  var HZ = [1,11,22,32,42,51,63,72,82,92,102,112,122,132,142,151,162,173,182,192,202,212,222,231,242,252,262,272,282,292,302,312,322,332,342,352,362,371,382,392,402,413,422,431,442,451,462,472,482,491,503,513,522,531,542,553,562,572,582,591];
  var RB = [1,5,7,9,11,14,17,19,22,24,27,29,32,34,37,39,42,44,46,49,51,54,56,59,63,64,67,69,72,74,77,79,82,84,87,89,92,94,97,100,102,104,106,109,112,114,117,119,122,124,126,129,132,134,137,140,142,144,146,148,151,154,156,158,162,164,167,170,173,175,177,179,182,184,187,189,192,194,196,199,202,204,206,209,212,214,217,219,222,224,226,228,231,233,236,238,242,244,247,249,252,254,256,259,262,264,267,270,272,275,277,280,282,284,287,289,292,295,297,299,302,304,306,309,312,315,317,319,322,324,326,329,332,334,336,339,342,344,347,350,352,354,356,359,362,364,367,369,371,374,377,379,382,384,386,389,392,394,396,399,402,404,407,410,413,415,418,420,422,425,426,429,431,433,436,439,442,444,446,449,451,454,456,459,462,464,467,469,472,474,477,479,482,484,486,488,491,493,496,499,503,505,507,510,513,515,517,519,522,524,526,529,531,534,536,539,542,544,547,550,553,554,558,560,562,564,566,569,572,575,577,579,582,585,587,589,591,594,596,600];                                       // the quarters (أرباع الأحزاب)
  function bounds(u) { return u === 'juz' ? JZ : u === 'hizb' ? HZ : u === 'rub' ? RB : null; }
  function units(k) { return k.from === 1 && k.to === 604 ? bounds(k.unit) : null; }
  // the reading days from the start, for the duration: [dates]
  function slots(k) {
    var out = [], d = parse(k.start);
    for (var i = 0; i < k.days; i++) {
      if ((k.rdays >> d.getDay()) & 1) out.push(ymd(d));
      d.setDate(d.getDate() + 1);
    }
    return out.length ? out : [k.start];
  }
  // ختمة الصلوات (the owner, Dec 10 2026): a wird after each prayer chosen, of k.pray.n pages. The prayer times: the
  // day's, as «مواقيت الصلاة» last worked them out (js/prayer-alarm.js keeps them in lt_pa_tt), else usual ones
  var PRN = { fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' }, PRK = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
  function ptimes() {
    var t = null; try { t = JSON.parse(load('lt_pa_tt') || 'null'); } catch (e) {}
    return t && t.fajr ? t : { fajr: '05:00', dhuhr: '11:50', asr: '15:00', maghrib: '17:15', isha: '18:45' };
  }
  // the prayers of the khatma from its making up to the moment given: [{ pr, at }], oldest first
  function pslots(k, upto) {
    var T = ptimes(), out = [], t0 = k.t0 || parse(k.start).getTime(), d = new Date(t0); d.setHours(0, 0, 0, 0);
    var pr = (k.pray.pr || PRK).slice().sort(function (a, b) { return PRK.indexOf(a) - PRK.indexOf(b); });
    for (var g = 0; d.getTime() <= upto && g < 4000; g++) {
      pr.forEach(function (x) { var h = String(T[x] || '12:00').split(':'), a = new Date(d); a.setHours(+h[0], +h[1], 0, 0); if (a.getTime() > t0 && a.getTime() <= upto) out.push({ pr: x, at: a.getTime() }); });
      d.setDate(d.getDate() + 1);
    }
    return out;
  }
  // the days of a prayers' khatma (the owner, Dec 10 2026): rounded, not up — the first pages are short (al-Fatiha,
  // the start of al-Baqara), so 4 pages with each of five prayers is 30 days, not 31; the last wird takes what is over
  function pdays(total, perDay) { return Math.max(1, Math.round(total / Math.max(1, perDay))); }
  // the wird of the prayer that came last before «at» (now, or a time ahead: then as if every wird before it was read)
  // where the reading goes on (the owner, Dec 11 2026): after the last page read, not back at a page that slipped
  // uncounted (a short page turned fast, a page heard and not finished) — those stay in the count as not read, and
  // are read again only when nothing is left after the last page
  function resume(k) {
    var d = (k.done || []).filter(function (p) { return p >= k.from && p <= k.to; }), hi = d.length ? Math.max.apply(null, d) : 0;
    for (var p = Math.max(k.from, hi + 1); p <= k.to; p++) if (d.indexOf(p) < 0) return p;
    for (p = k.from; p <= k.to; p++) if (d.indexOf(p) < 0) return p;
    return 0;
  }
  function pwird(k, at) {
    var P = k.pray, n = Math.max(1, +P.n || 4), total = k.to - k.from + 1, now = Date.now();
    var dn = (k.done || []).filter(function (p) { return p >= k.from && p <= k.to; }).length;
    var first = resume(k);
    var sl = pslots(k, at || now), cnt = sl.length, last = sl[cnt - 1];
    if (!cnt || !first) return { cnt: cnt, pr: last && last.pr, from: 0, to: 0, left: 0, behind: 0, dn: dn, first: first };
    var ahead = at && at > now ? cnt - pslots(k, now).length : 0, from, to;
    var np = (P.pr || PRK).length, S = pdays(total, n * np) * np, extra = Math.max(0, total - S * n);
    if (P.miss === 'shift') {
      // carried on: each prayer asks the next n pages, however many were missed (the khatma ends later)
      var dt = k.dt || {}, nowSl = ahead ? pslots(k, now) : null, cur = ahead ? nowSl[nowSl.length - 1] : last;
      var readIn = cur ? Object.keys(dt).filter(function (pg) { return dt[pg] >= cur.at; }).length : 0;
      if (ahead) {
        // ahead: the wird under way (what is left of it) and the ones between, read before it
        var restNow = cur ? Math.max(0, n - readIn) : 0;
        from = first + restNow + (ahead - 1) * n; to = Math.min(k.to, from + n - 1);
      } else { from = first; to = Math.min(k.to, from + n - readIn - 1); }
      if (extra && to >= from && k.to - to <= extra) to = k.to;          // the little left over goes with the last wird
      return { cnt: cnt, pr: last.pr, from: to >= from ? from : 0, to: to >= from ? to : 0, left: Math.max(0, to - from + 1), behind: 0, dn: dn, first: first, over: ahead ? 0 : Math.max(0, readIn - n) };
    }
    // added to the next: what should be read by this prayer, less what is read
    var want = cnt >= S ? total : Math.min(total, cnt * n), had = ahead ? Math.max(dn, Math.min(total, (cnt - 1) * n)) : dn;
    from = k.from + had; to = k.from + want - 1;
    if (!ahead) { from = first; to = Math.min(k.to, first + Math.max(0, want - dn) - 1); }
    return { cnt: cnt, pr: last.pr, from: to >= from ? from : 0, to: to >= from ? to : 0, left: Math.max(0, to - from + 1),
      behind: ahead ? 0 : Math.max(0, Math.min(total, (cnt - 1) * n) - dn), dn: dn, first: first, over: ahead ? 0 : Math.max(0, dn - want) };
  }
  // the gauge (the owner, Dec 10 2026, after his design): a half circle in a gold rim, from the left like a car's
  // dial — green what is read, red what is behind (it goes once he catches up), grey what is left — a gold needle on
  // what is read, the share read in its middle; big: the labels around it too
  var GID = 0;
  function gauge(s, lang, big) {
    // the owner's own gauge (Dec 10 2026): his gold frame and needle as pictures (img/gauge/), the colours drawn under
    // the frame — green what is read, red what is behind, grey what is left — and the needle turned to what is read
    var id = 'kg' + (++GID), cx = 399.4, cy = 400.6, ro = 376, ri = 250, bot = 413, T = s.total || 1;
    var d = s.done / T, w = s.fin ? d : Math.max(d, Math.min(1, (s.done + (s.behind || 0)) / T));
    var P = function (t, rr) { var a = Math.PI * Math.min(1, Math.max(0, t)); return (cx - rr * Math.cos(a)).toFixed(1) + ' ' + (cy - rr * Math.sin(a)).toFixed(1); };
    var band = function (t0, t1, fill) { if (t1 - t0 < 0.001) return '';
      return '<path d="M' + P(t0, ro) + ' A' + ro + ' ' + ro + ' 0 0 1 ' + P(t1, ro) + ' L' + P(t1, ri) + ' A' + ri + ' ' + ri + ' 0 0 0 ' + P(t0, ri) + ' Z" fill="' + fill + '"/>'; };
    var G = function (k) { return 'url(#' + id + k + ')'; };
    var rg = function (k, a, b) { return '<radialGradient id="' + id + k + '" cx="' + cx + '" cy="' + cy + '" r="' + ro + '" gradientUnits="userSpaceOnUse"><stop offset=".66" stop-color="' + a + '"/><stop offset="1" stop-color="' + b + '"/></radialGradient>'; };
    var col = function (t) { return t < d ? G('v') : t < w ? G('r') : G('y'); };
    var pc = function (n) { return num(n, lang) + (lang === 'ar' ? '٪' : '%'); };
    var tx = function (y, t, c, fs) { return '<text x="' + cx + '" y="' + y + '" text-anchor="middle" font-size="' + fs + '" font-weight="800" fill="' + c + '" stroke="#fbf5e6" stroke-width="' + (fs / 6).toFixed(1) + '" paint-order="stroke">' + esc(t) + '</text>'; };
    var base = '/';
    var h = '<defs>' + rg('v', '#16542f', '#46b06c') + rg('b', '#173f86', '#4a8fe0') + rg('r', '#8f1f1d', '#dc4a3e') + rg('y', '#a9aeb3', '#eceef0') + '</defs>' +
      band(0, 1, G('y')) + band(0, d, G('v')) + band(d - (s.over || 0) / T, d, G('b')) + band(d, w, G('r')) +
      '<rect x="' + (cx - ro - 2) + '" y="' + (cy - 1) + '" width="' + (ro - ri + 4) + '" height="' + (bot - cy + 1) + '" fill="' + col(0.0001) + '"/>' +
      '<rect x="' + (cx + ri - 2) + '" y="' + (cy - 1) + '" width="' + (ro - ri + 4) + '" height="' + (bot - cy + 1) + '" fill="' + col(0.9999) + '"/>' +
      '<image href="' + base + 'img/gauge/frame.png" x="0" y="0" width="800" height="427"/>' +
      '<g transform="translate(' + cx + ' ' + cy + ') rotate(' + (-90 + 180 * Math.min(1, Math.max(0, d))).toFixed(2) + ') scale(.49) translate(-67.35 -503.2)"><image href="' + base + 'img/gauge/needle.png" width="135" height="600"/></g>' +
      tx(cy - 118, pc(s.pct), '#a87a24', big ? 84 : 96) + tx(cy - 52, 'نسبة الإنجاز', '#7a5a1a', big ? 34 : 40);
    if (big) h += '<text x="' + (cx - ro + 60) + '" y="465" text-anchor="middle" font-size="30" font-weight="700" fill="#6b6250">' + pc(0) + '</text><text x="' + (cx + ro - 60) + '" y="465" text-anchor="middle" font-size="30" font-weight="700" fill="#6b6250">' + pc(100) + '</text>';
    var svg = '<svg class="kh-gsvg' + (big ? ' big' : '') + '" viewBox="0 0 800 ' + (big ? 480 : 450) + '" aria-hidden="true">' + h + '</svg>';
    if (!big) return svg;
    var k = function (c, t) { return '<span><i style="background:' + c + '"></i>' + esc(t) + '</span>'; };
    return svg + '<p class="kh-gkey">' + k('#2f7d4c', 'المنجز') + (s.over ? k('#2f6fc4', 'السبق') : '') + k('#c0392b', 'التأخر') + k('#d3d6d8', 'المتبقي') + '</p>';
  }
  // where a khatma stands today
  function stat(k) {
    if (k.pray) {
      var w = pwird(k), total0 = k.to - k.from + 1, per0 = (+k.pray.n || 4) * (k.pray.pr || PRK).length;
      var endD = new Date(k.pray.miss === 'shift' ? Date.now() : (k.t0 || parse(k.start).getTime()));
      endD.setDate(endD.getDate() + (k.pray.miss === 'shift' ? Math.max(1, Math.ceil(Math.max(0, total0 - w.dn - Math.max(0, total0 - pdays(total0, per0) * per0)) / per0)) - 1 : pdays(total0, per0) - 1));   // its last day
      // nothing to read now (before the first prayer, or this one's read): the next prayer's wird, ahead
      if (!w.left && w.dn < total0) {
        var T = ptimes(), nx = 0, pr = k.pray.pr || PRK;
        for (var dd = 0; dd < 60 && !nx; dd++) PRK.forEach(function (x) {
          if (nx || pr.indexOf(x) < 0) return;
          var h = String(T[x]).split(':'), a = new Date(); a.setDate(a.getDate() + dd); a.setHours(+h[0], +h[1], 0, 0);
          if (a.getTime() > Math.max(Date.now(), k.t0 || 0)) nx = a.getTime();
        });
        if (nx) { var w2 = pwird(k, nx + 1000); if (w2.to) { w2.dn = w.dn; w2.first = w.first; w2.behind = 0; w = w2; } }
      }
      return { notYet: (k.t0 || 0) > Date.now(), total: total0, done: w.dn, per: +k.pray.n || 4, want: 0, behind: w.behind, left: w.left, from: w.from, to: w.to, end: ymd(endD),
        fin: w.dn >= total0, isDay: true, dayN: Math.max(1, Math.floor((Date.now() - (k.t0 || parse(k.start).getTime())) / 864e5) + 1), dayT: pdays(total0, per0), perDay: per0, pct: Math.round(w.dn * 100 / total0), first: w.first, unit: 'page', pr: w.pr, prName: w.pr ? PRN[w.pr] : '', over: w.over || 0 };
    }
    var total = k.to - k.from + 1, sl = slots(k), t = ymd(new Date());
    var U = units(k), per = U ? Math.max(1, k.n || Math.ceil(U.length / sl.length)) : Math.ceil(total / sl.length);
    var past = sl.filter(function (d) { return d <= t; }).length;       // reading days up to today
    var isDay = sl.indexOf(t) >= 0;
    // pages that should be read after d reading days (by whole juz or hizb when divided so)
    var upto = function (d) { if (!U) return Math.min(total, per * d); var u = Math.min(U.length, per * d); return u >= U.length ? total : U[u] - 1; };
    var want = upto(past);
    var dn = (k.done || []).filter(function (p) { return p >= k.from && p <= k.to; }).length;
    var first = 0;
    first = resume(k);
    var todayLeft = Math.max(0, want - dn);                             // today's share, with any days missed before it
    var before = upto(past - (isDay ? 1 : 0));
    return { over: Math.max(0, dn - want), dayN: Math.max(1, past), dayT: sl.length, total: total, done: dn, per: per, want: want, behind: Math.max(0, before - dn), left: todayLeft,
      from: todayLeft ? first : 0, to: todayLeft ? Math.min(k.to, first + todayLeft - 1) : 0, end: sl[sl.length - 1], fin: dn >= total,
      isDay: isDay, pct: Math.round(dn * 100 / total), first: first, unit: U ? k.unit : 'page' };
  }
  function active() { return list().filter(function (k) { return !k.ended && stat(k).done < stat(k).total; }); }

  var T = {
    ar: { afterPr: 'مع كل صلاة', title: 'ختماتي', add: 'ختمة جديدة', none: 'لا ختمات بعد. أنشئ ختمة للقرآن كاملًا مقسَّمًا على أيام بالأجزاء أو الأحزاب أو الصفحات، ويُتابَع تقدمك فيها تلقائيًا من قراءتك.',
      name: 'الاسم', mine: 'ختمتي', range: 'تقسيم الختمة', by: ['بالأجزاء', 'بالأحزاب', 'بالأرباع', 'بالصفحات'], hz: 'الحزب',
      newK: 'ختمة جديدة', sugg: 'مقترحة', all: 'الكل', custom: 'ختمة مخصّصة', customS: 'تختار مدتها وأيام قراءتها وتقسيم وردها', kDays: 'ختمة', daily: 'الورد اليومي', approx: 'تقريبًا', from: 'من', to: 'إلى', juz: 'الجزء', page: 'صفحة', surah: 'سورة',
      days: 'المدة (الأيام)', rdays: 'أيام القراءة', every: 'كل يوم', wird: 'الورد', perDay: 'في كل يوم قراءة', start: 'تبدأ', remind: 'وقت التذكير',
      create: 'إنشاء', saveB: 'حفظ', cancel: 'إلغاء', del: 'حذف', edit: 'تعديل', delAsk: 'حذف هذه الختمة؟ يُحذف معها تقدّمك فيها، ومصحفها الخاص إن وُجد.', yesDel: 'نعم، احذف', read: 'اقرأ', today: 'ورد اليوم', pages: 'صفحات', p1: 'ص',
      onTime: 'في الموعد.', behind: 'متأخر', ahead: 'أتممت ورد اليوم.', ends: 'تنتهي', done: 'تمّت الختمة، تقبّل الله.', rest: 'لا ورد اليوم.',
      wd: ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'], cont: 'أكمل', of: 'من', jz: 'جزء', note: 'يُحتسب التقدم من الصفحات التي تقرؤها في مصحف الختمة.', finished: 'المكتملة', started: 'كل ختماتي',
      muT: 'مصحف الختمة', muQ: 'في أيّ مصحف تقرأ هذه الختمة؟ تُحسب فيها الصفحات التي تقرؤها في ذلك المصحف وحده.', muNew: 'مصحف خاص بهذه الختمة',
      muNewS: 'يُنشأ مصحف باسمها، له موضعه وإعداداته.', muBusy: 'مرتبط بختمة أخرى', muIn: 'تُقرأ في', muChg: 'تغيير المصحف', muLink: 'اربطها بمصحف', muNone: 'لم تُربط بمصحف بعد، فلا يُحسب فيها شيء.' },
    en: { afterPr: 'with each prayer', title: 'My khatmas', add: 'New khatma', none: 'No khatmas yet. Create one to read the whole Quran over a set number of days, divided by juz, hizb or pages; your progress is followed from your reading.',
      name: 'Name', mine: 'My khatma', range: 'Divide by', by: ['Juz', 'Hizb', 'Quarters', 'Pages'], hz: 'Hizb',
      newK: 'New khatma', sugg: 'Suggested', all: 'All', custom: 'Custom khatma', customS: 'Choose its duration, reading days and how the wird is divided', kDays: 'Khatma in', daily: 'Daily wird', approx: 'about', from: 'From', to: 'To', juz: 'Juz', page: 'Page', surah: 'Surah',
      days: 'Duration (days)', rdays: 'Reading days', every: 'Every day', wird: 'Daily portion', perDay: 'each reading day', start: 'Starts', remind: 'Reminder time',
      create: 'Create', saveB: 'Save', cancel: 'Cancel', del: 'Delete', edit: 'Edit', delAsk: 'Delete this khatma? Your progress in it goes with it, and its own Mushaf if it has one.', yesDel: 'Yes, delete', read: 'Read', today: 'Today', pages: 'pages', p1: 'p.',
      onTime: 'On time', behind: 'Behind', ahead: 'Today’s portion done', ends: 'Ends', done: 'Khatma completed.', rest: 'No reading today',
      wd: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], cont: 'Continue', of: 'of', jz: 'juz', note: 'Progress comes from the pages you read in the khatma’s Mushaf.', finished: 'completed', started: 'started',
      muT: 'The khatma’s Mushaf', muQ: 'Which Mushaf will you read this khatma in? Only the pages you read in it count.', muNew: 'A Mushaf of its own',
      muNewS: 'A Mushaf named after it, with its own place and settings.', muBusy: 'Tied to another khatma', muIn: 'Read in', muChg: 'Change the Mushaf', muLink: 'Tie it to a Mushaf', muNone: 'Not tied to a Mushaf yet, so nothing counts in it.' }
  };
  function L(lang) { return T[lang] || T.en; }
  function num(n, lang) { var s = String(n); return lang === 'ar' ? s.replace(/[0-9]/g, function (d) { return AR[d]; }) : s; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var COLORS = ['#2f6b45', '#c0392b', '#7a5c3e', '#e08a00', '#2a7fd4'];
  function hijri(s, lang) {
    try { return parse(s).toLocaleDateString(lang === 'ar' ? 'ar-SA-u-ca-islamic-umalqura' : 'en-u-ca-islamic-umalqura', { day: 'numeric', month: 'long' }); } catch (e) { return s; }
  }
  // Arabic counted nouns: 1 صفحة, 2 صفحتان, 3–10 صفحات, 11+ صفحة (and the same for the juz)
  function arCount(n, one, two, few, many) { return n === 1 ? one : n === 2 ? two : (n % 100 >= 3 && n % 100 <= 10) ? num(n, 'ar') + ' ' + few : num(n, 'ar') + ' ' + many; }
  function pagesText(n, lang) { return lang === 'ar' ? arCount(n, 'صفحة واحدة', 'صفحتان', 'صفحات', 'صفحة') : num(n, lang) + ' ' + L(lang).pages; }
  // the daily portion: in juz when it is about a whole number of juz (a juz is 20 pages), else in pages
  function amountText(p, lang) {
    var j = Math.round(p / 20);
    if (j >= 1 && Math.abs(p - j * 20) <= (j >= 2 ? 4 : 1)) return lang === 'ar' ? arCount(j, 'جزء واحد', 'جزآن', 'أجزاء', 'جزءًا') : num(j, lang) + ' ' + L(lang).jz;
    return pagesText(p, lang);
  }
  // the wird in the khatma's own unit: «جزء واحد», «حزبان», «٥ صفحات»
  function unitText(n, unit, lang) {
    if (unit === 'juz') return lang === 'ar' ? arCount(n, 'جزء واحد', 'جزآن', 'أجزاء', 'جزءًا') : num(n, lang) + ' juz';
    if (unit === 'hizb') return lang === 'ar' ? arCount(n, 'حزب واحد', 'حزبان', 'أحزاب', 'حزبًا') : num(n, lang) + ' hizb';
    if (unit === 'rub') return lang === 'ar' ? arCount(n, 'ربع', 'ربعان', 'أرباع', 'ربعًا') : num(n, lang) + (n === 1 ? ' quarter' : ' quarters');
    return pagesText(n, lang);
  }
  // today's wird named by its juz or hizb: «الجزء ٥» / «الحزب ٩–١٠»
  function unitName(s, lang) {
    if (!s.to || s.unit === 'page') return '';
    var U = s.unit === 'juz' ? JZ : HZ, a = 0, b = 0;      // quarters: named by their hizb
    for (var i = 0; i < U.length; i++) { if (U[i] <= s.from) a = i + 1; if (U[i] <= s.to) b = i + 1; }
    return (s.unit === 'juz' ? L(lang).juz : L(lang).hz) + ' ' + num(a, lang) + (b > a ? '–' + num(b, lang) : '');
  }
  // the khatma's number, in words where Arabic has them: «الختمة الثالثة»
  var ORD = ['الأولى', 'الثانية', 'الثالثة', 'الرابعة', 'الخامسة', 'السادسة', 'السابعة', 'الثامنة', 'التاسعة', 'العاشرة'];
  function nth(n, lang) {
    if (lang === 'ar') return 'الختمة ' + (n <= 10 ? ORD[n - 1] : 'رقم ' + num(n, lang));
    return 'Khatma #' + n;
  }
  function nextNo() { return list().reduce(function (m, k) { return Math.max(m, k.no || 0); }, 0) + 1; }
  // the line on the Mushaf page: today's wird of the first khatma that has one
  function stripText(lang, kid) {
    var l = L(lang), a = active();
    if (kid) a = a.filter(function (k) { return k.id === kid; });
    for (var i = 0; i < a.length; i++) {
      var s = stat(a[i]);
      if (s.to) return { k: a[i], h: a[i].pray && s.prName ? 'ورد ' + s.prName : l.today, v: l.p1 + ' ' + num(s.from, lang) + (s.to > s.from ? '–' + num(s.to, lang) : '') + ' · ' + esc(a[i].name), page: s.from };
    }
    return null;
  }

  // the settings page: the khatmas, and the form to make or change one
  function ui(el, o) {
    var lang = o.lang, l = L(lang), MU = function () { return window.LtMushafs; };
    // the Mushaf the khatma is read in: its name, or a button to tie it to one
    var muLine = function (k, short) {
      if (!MU()) return '';
      var m = MU().khMu(k.id);
      return m ? '<div class="kh-mu"><span>' + esc(short ? 'المصحف' : l.muIn) + ': <b>' + esc(short ? (m.kind === 'khatma' && m.s && 'lt_book_tajweed' in m.s ? (m.s.lt_book_tajweed === '1' ? 'مصحف التجويد (ملوّن)' : 'المصحف العام') : String(MU().name(m, lang)).split(' · ')[0]) : MU().name(m, lang)) + '</b></span><button type="button" class="kh-mul kh-mul2" data-mu="' + esc(k.id) + '">' + esc(l.muChg || l.edit) + '</button></div>'
        : '<div class="kh-mu kh-mu0"><span>' + esc(l.muNone) + '</span><button type="button" class="kh-mul" data-mu="' + esc(k.id) + '">' + esc(l.muLink) + '</button></div>';
    };
    // which Mushaf it is read in: one of his (not tied to another khatma), or a new one of its own
    var choose = function (k) {
      if (!MU()) return draw();
      // a Mushaf of its own (the owner, Dec 10 2026): a copy of the general Mushaf, or of the tajweed one
      var cur = MU().khMu(k.id), taj = !!(cur && cur.kind === 'khatma' && cur.s && cur.s.lt_book_tajweed === '1');
      var opt = function (v, t, on) { return '<label class="kh-mo"><input type="radio" name="khmu" value="' + v + '"' + (on ? ' checked' : '') + '><span><b>' + esc(t) + '</b></span></label>'; };
      el.innerHTML = '<div class="kh-form kh-muf"><h3>' + esc(l.muT) + ' · ' + esc(k.name) + '</h3><p class="kh-muq">' + esc(l.muQ) + '</p>' +
        opt('0', lang === 'ar' ? 'المصحف العام' : 'General Mushaf', !taj) + opt('1', lang === 'ar' ? 'مصحف التجويد (ملوّن)' : 'Tajweed Mushaf (coloured)', taj) +
        '<p class="kh-muq">' + esc(l.muNewS) + '</p>' +
        '<div class="kh-btns"><button type="button" class="kh-save">' + esc(l.saveB) + '</button><button type="button" class="kh-cancel">' + esc(l.cancel) + '</button></div></div>';
      el.querySelector('.kh-cancel').onclick = draw;
      el.querySelector('.kh-save').onclick = function () {
        var r = el.querySelector('input[name=khmu]:checked');
        MU().khOwn(k.id, r && r.value === '1');
        draw();
      };
    };
    // the daily report of a khatma (the owner's design, Dec 10 2026): the plan, the big gauge, the day, the key, the figures
    // what is on screen follows the reading as it happens (the owner, Dec 11 2026): a page read or heard while the list
    // or a report is open shows at once, where he is on it (not while a form is being filled)
    var view = null, liveT = null;
    window.addEventListener('lt-khatma', function () {
      if (!view || !el.isConnected || !el.offsetParent || el.querySelector('.kh-form')) return;
      clearTimeout(liveT);
      liveT = setTimeout(function () {
        if (el.querySelector('.kh-form')) return;
        var sc = el.parentNode ? el.parentNode.scrollTop : 0, st = el.scrollTop;
        if (view === 'list') draw(); else { var k2 = list().filter(function (x) { return x.id === view; })[0]; if (k2) report(k2, true); }
        el.scrollTop = st; if (el.parentNode) el.parentNode.scrollTop = sc;
      }, 300);
    });
    var report = function (k, live) {
      if (!k) return;
      view = k.id;
      if (window.__bkReadFlush && window.__bkReadFlush()) { setTimeout(function () { report(list().filter(function (x) { return x.id === k.id; })[0] || k); }, 500); }
      var s = stat(k), n = function (x) { return num(x, lang); }, T = s.total, bh = s.fin ? 0 : (s.behind || 0), rest = Math.max(0, T - s.done - bh);
      var plan = k.pray ? pagesText(s.per, lang) + ' ' + l.afterPr
        : (s.unit === 'page' ? amountText(s.per, lang) : unitText(s.per, s.unit, lang)) + ' ' + (k.rdays === 127 ? 'يوميًا' : l.perDay);
      var hy = function (d) { try { return parse(d).toLocaleDateString('ar-SA-u-ca-islamic-umalqura' + (lang === 'ar' ? '' : '-nu-latn'), { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return d; } };
      var box = function (t, v, c) { return '<div class="kh-rbox"><span style="background:' + c + '">' + esc(t) + '</span><b style="color:' + c + '">' + n(v) + ' <small>صفحة</small></b></div>'; };
      var key = function (c, t, d) { return '<li><i style="background:' + c + '"></i><b>' + esc(t) + ':</b> ' + esc(d) + '</li>'; };
      el.innerHTML = '<div class="kh-rep">' +
        '<h3>تقرير ' + esc(k.name) + '</h3>' +
        '<p class="kh-rplan"><b>الخطة:</b> ' + esc(plan) + (k.pray ? '<br>' + esc(pagesText(s.perDay, lang)) + ' يوميًا' : '') + '</p>' +
        '<p class="kh-rplan kh-rdates"><span><b>البداية:</b> ' + esc(hy(k.start)) + '</span><span><b>النهاية:</b> ' + esc(hy(s.end)) + '</span></p>' +
        gauge(s, lang, true) +
        '<p class="kh-rcnt">' + n(s.done) + ' صفحة من ' + n(T) + '</p>' +
        (function () { var hd = Object.keys(k.src || {}).filter(function (p) { return (k.done || []).indexOf(+p) >= 0; }).length;
          return s.done ? '<p class="kh-rsrc">(منها ' + esc(pagesText(s.done - hd, lang)) + ' قراءة' + (hd ? '، و' + esc(pagesText(hd, lang)) + ' سماع' : '') + '، وبقي ' + esc(pagesText(Math.max(0, T - s.done), lang)) + '.)</p>' : ''; })() +
        '<div class="kh-odo" data-odo="' + esc(k.id) + '"></div>' +
        (function () {
          if (s.fin) return '';
          // the wird due (today's, or a prayer's, with what is late): its pages not read yet
          var dn = k.done || [], due = [];
          if (s.to && s.from) for (var p = s.from; p <= s.to; p++) if (dn.indexOf(p) < 0) due.push(p);
          // the wird done: no «أكمل», but reading on ahead of it (the owner, Dec 11 2026)
          if (!due.length) return s.first ? '<button type="button" class="kh-read kh-rgo kh-rnext" data-k="' + esc(k.id) + '" data-p="' + s.first + '">القراءة من الورد القادم</button>' : '';
          return '<div class="kh-rwb"><button type="button" class="kh-read kh-rgo" data-k="' + esc(k.id) + '" data-p="' + due[0] + '">قراءة ورد اليوم</button>' +
            '<button type="button" class="kh-rgo kh-rplay" data-k="' + esc(k.id) + '" data-pp="' + due.join(',') + '">تشغيل الورد</button></div>';
        })() +
        (s.notYet ? '' : '<p class="kh-rday">اليوم ' + n(Math.min(s.dayN, s.dayT)) + ' من ' + n(s.dayT) + '</p>') +
        (s.fin ? '' : todayRow(k, s, true) + muLine(k, true)) +
        (s.over && !s.fin && !s.behind ? '<p class="kh-over kh-rover">سبقت الورد بـ' + esc(pagesText(s.over, lang)) + '.</p>' : '') +
        gapsHtml(k) +
        (bh ? '<p class="kh-rurge">بادر بتدارك ما فات ليختفي اللون الأحمر، وتتم الختمة في موعدها.</p>' : '') +
        '<div class="kh-rboxes">' + box('الهدف الكلي', T, '#1b2a3a') + box('المنجز', s.done, '#2f7d4c') + box('التأخر', bh, '#c0392b') + box('المتبقي', rest, '#6f7377') + '</div>' +
        '<div class="kh-rbtns"><button type="button" class="kh-rback">‹ ' + esc(l.title) + '</button><button type="button" class="kh-rback" data-e="' + esc(k.id) + '">' + esc(l.edit) + '</button></div></div>';
      el.querySelector('.kh-rback').onclick = draw; bind(); lettersFill();
      if (!live) { el.scrollTop = 0; if (el.parentNode) el.parentNode.scrollTop = 0; }
    };
    var draw = function () {
      view = 'list';
      if (window.__bkReadFlush && window.__bkReadFlush()) setTimeout(draw, 500);
      var ls = list();
      // number the khatmas made before numbering existed
      var mx = ls.reduce(function (m, x) { return Math.max(m, x.no || 0); }, 0);
      ls.forEach(function (k) { if (!k.no) { k.no = ++mx; save(k); } });
      var fins = ls.filter(function (k) { return stat(k).fin; }).length;
      var h = ls.length && lang === 'ar' ? '<p class="kh-sum2"><span><b>' + esc(l.finished) + ':</b> ' + num(fins, lang) + '</span><span><b>كل ختماتي:</b> ' + num(ls.length, lang) + '</span></p>'
        : ls.length ? '<div class="kh-sum"><b>' + num(fins, lang) + '</b><span>' + esc(l.finished) + '</span><b>' + num(ls.length, lang) + '</b><span>' + esc(l.started) + '</span></div>' : '<p class="kh-none">' + esc(l.none) + '</p>';
      ls.forEach(function (k) {
        var s = stat(k);
        var state = s.notYet ? '<span>' + esc(l.start) + ' ' + esc(hijri(k.start, lang)) + '</span>' : s.fin ? '<span class="kh-ok">' + esc(lang === 'ar' ? 'تمّت ' + nth(k.no || 1, lang) + '، تقبّل الله.' : l.done) + '</span>'
          : s.behind > 0 ? '<span class="kh-late">' + esc(l.behind) + ' ' + esc(pagesText(s.behind, lang)) + (lang === 'ar' ? '.' : '') + '</span>' + (lang === 'ar' ? '<span class="kh-urge">بادر بتدارك ما فات ليختفي اللون الأحمر، وتتم الختمة في موعدها.</span>' : '')
          : !s.isDay ? '<span>' + esc(l.rest) + '</span>'
          : s.left === 0 && s.over > 0 && lang === 'ar' ? '<span class="kh-over">سبقت الورد بـ' + esc(pagesText(s.over, lang)) + '.</span>'
          : s.left === 0 ? '<span class="kh-ok">' + esc(l.ahead) + '</span>' : '<span>' + esc(l.onTime) + '</span>';
        // in Arabic (the owner, Dec 10 2026): a title band and the essentials; a tap anywhere opens the full report
        if (lang === 'ar') {
          h += '<div class="kh-card kh-c2' + (s.fin ? ' fin' : '') + '" data-rp="' + esc(k.id) + '" role="button" style="--kc:' + esc(k.color || COLORS[0]) + '">' +
            '<div class="kh-ctop"><i>' + num(k.no || 1, lang) + '</i><b>' + esc(k.name) + '</b><span class="kh-cgo">التقرير ‹</span></div><div class="kh-cbody">' +
            '<p><b>نسبة الإنجاز:</b> ' + num(s.pct, lang) + '٪ <small>(' + num(s.done, lang) + ' صفحة من ' + num(s.total, lang) + '.)</small></p>' +
            '<p class="kh-cl" data-odo="' + esc(k.id) + '"></p>' +
            '<p class="kh-cst">' + state + '</p>' + todayRow(k, s) + '</div></div>';
          return;
        }
        h += '<div class="kh-card' + (s.fin ? ' fin' : '') + '" style="--kc:' + esc(k.color || COLORS[0]) + '"><div class="kh-top"><i class="kh-no">' + num(k.no || 1, lang) + '</i><b>' + esc(k.name) + '</b>' +
          '<button type="button" class="kh-edit" data-e="' + k.id + '">' + esc(l.edit) + '</button></div>' +
          '<div class="kh-gauge"' + (lang === 'ar' ? ' data-rp="' + esc(k.id) + '" role="button"' : '') + '>' + gauge(s, lang) + '<div class="kh-meta"><span>' + num(s.done, lang) + ' / ' + num(s.total, lang) + '</span>' + state + '</div></div>' +
          (s.fin ? '' : '<div class="kh-today"><span><b>' + esc(k.pray && s.prName ? 'ورد ' + s.prName : l.today) + ':</b> ' + (s.to ? (unitName(s, lang) ? esc(unitName(s, lang)) + ' · ' : '') + esc(l.p1) + ' ' + num(s.from, lang) + (s.to > s.from ? '–' + num(s.to, lang) : '') : '—') + '</span>' +
            '<button type="button" class="kh-read" data-k="' + esc(k.id) + '" data-p="' + (s.first || k.from) + '">' + esc(s.done ? l.cont : l.read) + '</button></div>') +
          (s.fin ? '' : muLine(k)) +
          '<div class="kh-end">' + esc(l.wird) + ': ' + esc(s.unit === 'page' ? amountText(s.per, lang) : unitText(s.per, s.unit, lang)) + (k.pray ? ' ' + esc(l.afterPr) : '') + ' · ' + esc(l.ends) + ' ' + esc(hijri(s.end, lang)) + '</div></div>';
      });
      h += '<button type="button" class="kh-add">+ ' + esc(l.add) + '</button><p class="kh-note">' + esc(l.note) + '</p>';
      el.innerHTML = h;
      el.querySelector('.kh-add').onclick = pick;
      bind(); lettersFill();
    };
    // the wird row: what to read now (or next), with «اقرأ»; nothing when there is none
    // the letters read (the owner, Dec 10 2026): like a car's odometer in the report, a short line on the card
    var lettersFill = function () {
      if (!el.querySelector('[data-odo]')) return;
      var RS = window.ReadStats;
      if (!RS || !RS.pageStats) { if (!lettersFill.ld) { lettersFill.ld = 1; var sc = document.createElement('script'); sc.src = '/js/readstats.js?v=6'; sc.onload = lettersFill; document.head.appendChild(sc); } return; }
      RS.pageStats().then(function (ps) {
        var t0 = new Date(); t0.setHours(0, 0, 0, 0);
        var grp = function (x) { return '\u2066' + num(x, lang).replace(/\B(?=([0-9٠-٩]{3})+(?![0-9٠-٩]))/g, lang === 'ar' ? '٬' : ',') + '\u2069'; };
        el.querySelectorAll('[data-odo]').forEach(function (o) {
          var k = list().filter(function (x) { return x.id === o.dataset.odo; })[0]; if (!k) return;
          var all = 0, day = 0;
          (k.done || []).forEach(function (p) { if (p < k.from || p > k.to) return; var c = (ps[p - 1] || [0, 0])[1] || 0; all += c; if (k.dt && k.dt[p] >= t0.getTime()) day += c; });
          if (o.tagName === 'P') { o.innerHTML = '<b>الحروف المقروءة:</b> ' + grp(all); return; }
          var ds = String(all); while (ds.length < 6) ds = '0' + ds;
          o.innerHTML = '<p class="kh-odol">الحروف المقروءة في الختمة:</p><div class="kh-odod" dir="ltr">' + ds.split('').map(function (c) { return '<i>' + num(+c, lang) + '</i>'; }).join('') + '</div>' +
            (day ? '<p class="kh-odot">وفي ورد اليوم: ' + grp(day) + ' ' + (lang === 'ar' ? (day === 1 ? 'حرف' : day === 2 ? 'حرفان' : day % 100 >= 3 && day % 100 <= 10 ? 'أحرف' : 'حرفًا') : '') + '.</p>' : '') +
            '<p class="kh-odoh">(من قرأ حرفًا من كتاب الله فله به حسنة، والحسنة بعشر أمثالها.)<br><small>حديث صحيح، رواه الترمذي.</small></p>';
        });
      });
    };
    // a khatma is its pages one by one (the owner, Dec 11 2026): a page passed and not read is named in the report, and
    // a tap opens it in the khatma's Mushaf
    var gapsHtml = function (k) {
      var d = (k.done || []).filter(function (p) { return p >= k.from && p <= k.to; }), hi = d.length ? Math.max.apply(null, d) : 0, g = [];
      for (var p = k.from; p < hi; p++) if (d.indexOf(p) < 0) g.push(p);
      if (!g.length) return '';
      var bt = function (p, i) { return '<button type="button" class="kh-gap"' + (i >= 5 ? ' hidden' : '') + ' data-gk="' + esc(k.id) + '" data-gp="' + p + '">' + num(p, lang) + '</button>'; };
      return '<div class="kh-gaps"><b>صفحات لم تُقرأ:</b> ' + g.map(bt).join('') +
        (g.length > 5 ? '<button type="button" class="kh-gapm" onclick="this.parentNode.querySelectorAll(\'.kh-gap[hidden]\').forEach(function(x){x.hidden=false});this.remove()">المزيد</button>' : '') + '</div>';
    };
    var todayRow = function (k, s, noBtn) {
      if (s.fin || !s.to) return '';
      if (noBtn) return '<div class="kh-today"><span><b>' + esc(k.pray && s.prName ? 'ورد ' + s.prName : l.today) + ':</b> ' + (unitName(s, lang) ? esc(unitName(s, lang)) + ' · ' : '') + esc(l.p1) + ' ' + num(s.from, lang) + (s.to > s.from ? '–' + num(s.to, lang) : '') + '</span></div>';
      return '<div class="kh-today"><span><b>' + esc(k.pray && s.prName ? 'ورد ' + s.prName : l.today) + ':</b> ' + (unitName(s, lang) ? esc(unitName(s, lang)) + ' · ' : '') + esc(l.p1) + ' ' + num(s.from, lang) + (s.to > s.from ? '–' + num(s.to, lang) : '') + '</span>' +
        '<button type="button" class="kh-read" data-k="' + esc(k.id) + '" data-p="' + (s.first || k.from) + '">' + esc(s.done ? l.cont : l.read) + '</button></div>';
    };
    var bind = function () {
      el.querySelectorAll('.kh-rplay').forEach(function (b) { b.onclick = function () {
        var pp = b.dataset.pp.split(',').map(Number), M = window.LtMushafs, m = M && M.khMu ? M.khMu(b.dataset.k) : null;
        o.close();
        if (m && M.active && M.active() && M.active().id !== m.id) {
          try { sessionStorage.setItem('lt_wird_play', JSON.stringify({ p: pp, t: Date.now() })); } catch (e) {}
          M.openKh(b.dataset.k, pp[0]);
        } else if (window.__ltBook && window.__ltBook.playPages) window.__ltBook.playPages(pp);
      }; });
      el.querySelectorAll('[data-gp]').forEach(function (b) { b.onclick = function () { o.close(); var M = window.LtMushafs; if (M && M.openKh) M.openKh(b.dataset.gk, +b.dataset.gp); }; });
      el.querySelectorAll('[data-e]').forEach(function (b) { b.onclick = function () { var k1 = list().filter(function (x) { return x.id === b.dataset.e; })[0]; (k1 && k1.pray ? formP : form)(k1); }; });
      el.querySelectorAll('[data-mu]').forEach(function (b) { b.onclick = function () { choose(list().filter(function (x) { return x.id === b.dataset.mu; })[0]); }; });
      el.querySelectorAll('[data-rp]').forEach(function (g) { g.onclick = function () { report(list().filter(function (x) { return x.id === g.dataset.rp; })[0]); }; });
      el.querySelectorAll('.kh-read').forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); o.close(); if (window.LtMushafs && window.LtMushafs.openKh) window.LtMushafs.openKh(b.dataset.k, +b.dataset.p); else o.show(+b.dataset.p); }; });
    };
    // a new khatma: the usual ones by duration (the wird in quarters, hizbs or juz), or one of his own
    var PRE = [240, 120, 80, 60, 40, 30, 20, 15, 10, 7, 3];
    var preset = function (d) {
      var r = Math.ceil(240 / d), u = r % 8 === 0 ? 'juz' : r % 4 === 0 ? 'hizb' : 'rub';
      return { days: d, unit: u, n: u === 'juz' ? r / 8 : u === 'hizb' ? r / 4 : r, exact: 240 % d === 0 };
    };
    var pick = function () {
      var rowH = function (d) {
        var p = preset(d);
        return '<button type="button" class="kh-pre" data-pd="' + d + '"><span><b>' + esc(l.kDays) + ' ' + (lang === 'ar' ? arCount(d, 'يوم واحد', 'يومين', 'أيام', 'يومًا') : num(d, lang) + ' days') + '</b>' +
          '<small>' + esc(l.daily) + ': ' + esc(unitText(p.n, p.unit, lang)) + (p.exact ? '' : ' ' + esc(l.approx)) + '</small></span><i>‹</i></button>';
      };
      el.innerHTML = '<div class="kh-pick">' +
        // ختمة الصلوات first, marked (the owner, Dec 10 2026: it must be seen — the one he would have each reader start with)
        (lang === 'ar' ? '<button type="button" class="kh-pre kh-pray kh-pray1"><span><b>ختمة الصلوات</b><small>ورد مع كل صلاة</small></span><i>‹</i></button>' : '') +
        '<div class="kh-pt">' + esc(l.sugg) + '</div><div class="kh-pcard">' + [30, 60].map(rowH).join('') + '</div>' +
        '<div class="kh-pt">' + esc(l.all) + '</div><div class="kh-pcard">' + PRE.map(rowH).join('') +
        '<button type="button" class="kh-pre kh-own"><span><b>' + esc(l.custom) + '</b><small>' + esc(l.customS) + '</small></span><i>‹</i></button></div>' +
        '<button type="button" class="kh-cancel">' + esc(l.cancel) + '</button></div>';
      el.querySelectorAll('[data-pd]').forEach(function (b) {
        b.onclick = function () { var p = preset(+b.dataset.pd); form(null, { unit: p.unit, n: p.n, days: p.days }); };
      });
      el.querySelector('.kh-own').onclick = function () { form(null); };
      if (el.querySelector('.kh-pray')) el.querySelector('.kh-pray').onclick = function () { formP(null); };
      el.querySelector('.kh-cancel').onclick = draw;
      el.scrollTop = 0; if (el.parentNode) el.parentNode.scrollTop = 0;
    };
    // ختمة الصلوات (the owner, Dec 10 2026): the pages after each prayer, the prayers, what a missed wird does, and
    // the reminder — a notification, or a bell (silent, or a short tone) with its «stop» and «again»
    var formP = function (k0) {
      var no0 = k0 && k0.no || nextNo();
      var k = k0 ? JSON.parse(JSON.stringify(k0)) : { id: uid(), no: no0, name: 'ختمة الصلوات', color: COLORS[(no0 - 1) % COLORS.length], unit: 'page', n: 1, from: 1, to: 604,
        days: 30, rdays: 127, start: ymd(new Date()), t0: Date.now(), remind: { on: false, time: '20:00' }, done: [],
        pray: { n: 4, pr: PRK.slice(), miss: 'add', rem: 'note', again: 5, after: 5 } };
      var P = k.pray;
      var est = function () {
        var d = pdays(k.to - k.from + 1, P.n * P.pr.length);
        return '(تختم في نحو ' + (d >= 28 && d <= 32 ? 'شهر' : arCount(d, 'يوم واحد', 'يومين', 'أيام', 'يومًا')) + '.)';
      };
      var radio = function (nm, v, cur, t) { return '<label class="kh-mo"><input type="radio" name="' + nm + '" value="' + v + '"' + (v === cur ? ' checked' : '') + '><span><b>' + esc(t) + '</b></span></label>'; };
      el.innerHTML = '<div class="kh-form kh-prf">' +
        '<div class="kh-colors">' + COLORS.map(function (c) { return '<button type="button" data-c="' + c + '" style="--kc:' + c + '"' + (c === k.color ? ' class="on"' : '') + '></button>'; }).join('') + '</div>' +
        '<input class="kh-name" maxlength="40" value="' + esc(k.name) + '" aria-label="' + esc(l.name) + '">' +
        // a list to choose from, a page at least (the owner, Dec 10 2026: a page takes a minute or two)
        '<div class="kh-l">حدد مقدار الورد لكل صلاة</div>' +
        '<div class="kh-row"><span>الصفحات مع كل صلاة: <button type="button" class="kh-q" aria-label="?">?</button></span><select class="kh-pn">' + [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20].map(function (m) { return '<option value="' + m + '"' + (m === (+P.n || 4) ? ' selected' : '') + '>' + esc(pagesText(m, lang)) + '</option>'; }).join('') + '</select></div>' +
        '<p class="kh-qt" hidden>قراءة الصفحة لا تستغرق في الغالب أكثر من دقيقة أو دقيقتين، فأربع صفحات مع كل صلاة — نحو خمس دقائق — تختم بها القرآن في شهر.</p>' +
        '<p class="kh-pest"></p>' +
        // the start in the Hijri calendar (the owner, Dec 10 2026: khatmas often go with Ramadan and the seasons)
        '<div class="kh-l">حدد بداية الختمة</div>' +
        '<div class="kh-row kh-hj"><span>' + esc(l.start) + ':</span><select class="kh-hd"></select><select class="kh-hm"></select><select class="kh-hy"></select><input class="kh-start" type="hidden"></div>' +
        '<p class="kh-pest kh-gd"></p>' +
        // all prayers by default, nothing to do; chosen ones only when he asks (the owner, Dec 10 2026)
        '<div class="kh-l">الصلوات التي يشملها الورد</div>' + radio('khprs', 'all', P.pr.length === PRK.length ? 'all' : 'some', 'كل الصلوات') + radio('khprs', 'some', P.pr.length === PRK.length ? 'all' : 'some', 'صلوات مختارة') +
        '<div class="kh-wd kh-prs"' + (P.pr.length === PRK.length ? ' hidden' : '') + '>' + PRK.map(function (x) { return '<button type="button" data-pr="' + x + '"' + (P.pr.indexOf(x) >= 0 ? ' class="on"' : '') + '>' + esc(PRN[x]) + '</button>'; }).join('') + '</div>' +
        '<div class="kh-l">إذا فات الورد</div>' + radio('khmiss', 'add', P.miss, 'يُضاف إلى ورد الصلاة التالية') + radio('khmiss', 'shift', P.miss, 'يُرحَّل إلى الصلاة التالية (تتأخر الختمة.)') +
        '<div class="kh-l">ضبط التذكيرات</div>' + radio('khrem', 'note', P.rem, 'إشعار (مرة واحدة)') + radio('khrem', 'bellq', P.rem, 'منبّه صامت') + radio('khrem', 'bellt', P.rem, 'منبّه بنغمة قصيرة') +
        // when, then the repeat (the owner, Dec 11 2026): before the adhan, at it, or after it
        '<div class="kh-row kh-atr"><span>التنبيه لقراءة الورد:</span><select class="kh-side">' + [['1', 'بعد الأذان'], ['-1', 'قبل الأذان'], ['0', 'عند الأذان']].map(function (o) { var sd = +P.after ? String(P.side || 1) : '0'; return '<option value="' + o[0] + '"' + (o[0] === sd ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' +
          '<select class="kh-after"' + (+P.after ? '' : ' hidden') + '>' + [2, 5, 10, 15, 20, 25, 30].map(function (m) { return '<option value="' + m + '"' + (m === (+P.after || 5) ? ' selected' : '') + '>' + esc('بـ' + arCount(m, 'دقيقة', 'دقيقتين', 'دقائق', 'دقيقة')) + '</option>'; }).join('') + '</select></div>' +
        '<div class="kh-row kh-agr"><span>تكرار التنبيه بالورد بعد التنبيه الأول:</span><select class="kh-again">' + [1, 2, 3, 5, 10, 15, 20, 30].map(function (m) { return '<option value="' + m + '"' + (m === (+P.again || 5) ? ' selected' : '') + '>' + esc(arCount(m, 'دقيقة', 'دقيقتين', 'دقائق', 'دقيقة')) + '</option>'; }).join('') + '</select></div>' +
        '<div class="kh-btns"><button type="button" class="kh-save">' + esc(k0 ? l.saveB : l.create) + '</button><button type="button" class="kh-cancel">' + esc(l.cancel) + '</button>' +
        (k0 ? '<button type="button" class="kh-del">' + esc(l.del) + '</button>' : '') + '</div></div>';
      var $ = function (q) { return el.querySelector(q); };
      var show = function () {
        $('.kh-pest').textContent = P.pr.length ? est() : '';
        $('.kh-agr').hidden = P.rem === 'note';
      };
      $('.kh-q').onclick = function () { var t = $('.kh-qt'); t.hidden = !t.hidden; };
      $('.kh-pn').onchange = function () { P.n = Math.max(1, +this.value || 4); show(); };
      el.querySelectorAll('[data-pr]').forEach(function (b) { b.onclick = function () {
        var i = P.pr.indexOf(b.dataset.pr); if (i >= 0 && P.pr.length > 1) P.pr.splice(i, 1); else if (i < 0) P.pr.push(b.dataset.pr);
        b.classList.toggle('on', P.pr.indexOf(b.dataset.pr) >= 0); show(); }; });
      el.querySelectorAll('[data-c]').forEach(function (b) { b.onclick = function () { k.color = b.dataset.c; el.querySelectorAll('[data-c]').forEach(function (x) { x.classList.toggle('on', x === b); }); }; });
      el.querySelectorAll('input[name=khrem]').forEach(function (x) { x.onchange = function () { P.rem = x.value; show(); }; });
      if ($('.kh-side')) $('.kh-side').onchange = function () { $('.kh-after').hidden = this.value === '0'; };
      el.querySelectorAll('input[name=khprs]').forEach(function (x) { x.onchange = function () {
        var some = x.value === 'some'; $('.kh-prs').hidden = !some;
        if (!some) P.pr = PRK.slice();
        el.querySelectorAll('[data-pr]').forEach(function (b) { b.classList.toggle('on', P.pr.indexOf(b.dataset.pr) >= 0); }); show(); }; });
      el.querySelectorAll('input[name=khmiss]').forEach(function (x) { x.onchange = function () { P.miss = x.value; }; });
      $('.kh-cancel').onclick = draw;
      if ($('.kh-del')) $('.kh-del').onclick = function () {
        var bx = $('.kh-btns');
        bx.outerHTML = '<div class="kh-delq"><p>' + esc(l.delAsk) + '</p><div class="kh-btns"><button type="button" class="kh-delok">' + esc(l.yesDel) + '</button><button type="button" class="kh-delno">' + esc(l.cancel) + '</button></div></div>';
        $('.kh-delok').onclick = function () { remove(k.id); prayAlarm(); draw(); };
        $('.kh-delno').onclick = function () { formP(k0); };
      };
      // the start (the owner, Dec 10 2026): he knows when he began; a khatma made now begins from tomorrow's dawn, or —
      // started today — from the next prayer
      var tmw = new Date(); tmw.setDate(tmw.getDate() + 1);
      $('.kh-start').value = k0 ? k.start : ymd(tmw);
      // Umm al-Qura days, from a month before (or the khatma's own start) to a year and more ahead
      var HJ = (function () {
        var f = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'numeric', year: 'numeric' });
        var a = new Date(); a.setHours(12, 0, 0, 0); a.setDate(a.getDate() - 30);
        var s0 = parse($('.kh-start').value); if (s0 && s0 < a) { a = new Date(s0); a.setHours(12, 0, 0, 0); }
        var out = [];
        for (var i = 0; i < 800; i++) {
          var d = new Date(a); d.setDate(a.getDate() + i);
          var o = {}; f.formatToParts(d).forEach(function (x) { if (x.type !== 'literal') o[x.type] = parseInt(x.value, 10); });
          out.push({ g: ymd(d), d: o.day, m: o.month, y: o.year });
        }
        return out;
      })();
      var arN = function (n) { return String(n).replace(/[0-9]/g, function (c) { return '٠١٢٣٤٥٦٧٨٩'[c]; }); };
      var HM = ['محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة', 'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة'];
      var opts = function (sel, list, cur) { sel.innerHTML = list.map(function (v) { return '<option value="' + v[0] + '"' + (v[0] === cur ? ' selected' : '') + '>' + esc(v[1]) + '</option>'; }).join(''); };
      var hjSet = function (g) {
        var c = HJ.filter(function (x) { return x.g === g; })[0] || HJ[30];
        $('.kh-start').value = c.g;
        var ys = []; HJ.forEach(function (x) { if (ys.indexOf(x.y) < 0) ys.push(x.y); });
        opts($('.kh-hy'), ys.map(function (y) { return [y, arN(y) + 'هـ']; }), c.y);
        var ms = []; HJ.forEach(function (x) { if (x.y === c.y && ms.indexOf(x.m) < 0) ms.push(x.m); });
        opts($('.kh-hm'), ms.map(function (m) { return [m, HM[m - 1]]; }), c.m);
        opts($('.kh-hd'), HJ.filter(function (x) { return x.y === c.y && x.m === c.m; }).map(function (x) { return [x.d, arN(x.d)]; }), c.d);
        try { $('.kh-gd').textContent = '(' + parse(c.g).toLocaleDateString('ar-SA-u-ca-gregory-nu-arab', { day: 'numeric', month: 'long', year: 'numeric' }) + '.)'; } catch (e) { $('.kh-gd').textContent = ''; }
      };
      var hjPick = function () {
        var y = +$('.kh-hy').value, m = +$('.kh-hm').value, d = +$('.kh-hd').value;
        var inM = HJ.filter(function (x) { return x.y === y && x.m === m; });
        if (!inM.length) inM = HJ.filter(function (x) { return x.y === y; });
        var c = inM.filter(function (x) { return x.d === d; })[0] || inM[inM.length - 1];
        hjSet(c.g);
      };
      ['.kh-hd', '.kh-hm', '.kh-hy'].forEach(function (q) { $(q).onchange = hjPick; });
      hjSet($('.kh-start').value);
      $('.kh-save').onclick = function () {
        var st = $('.kh-start').value || ymd(new Date());
        if (!k0 || st !== k0.start) { k.start = st; k.t0 = st === ymd(new Date()) ? Date.now() : parse(st).getTime(); }
        k.name = $('.kh-name').value.trim() || 'ختمة الصلوات';
        P.again = +$('.kh-again').value || 5;
        var sd = +$('.kh-side').value; P.side = sd < 0 ? -1 : 1; P.after = sd ? (+$('.kh-after').value || 5) : 0;
        save(k); prayAlarm();
        if (!k0 && MU()) choose(k); else draw();
      };
      show();
      el.scrollTop = 0; if (el.parentNode) el.parentNode.scrollTop = 0;
    };
    // the reminders of the prayers' khatmas live with the prayer times' (js/prayer-alarm.js), in the app
    var prayAlarm = function () { if (window.LtPrayerAlarm && window.LtPrayerAlarm.apply) window.LtPrayerAlarm.apply(); else try { window.dispatchEvent(new CustomEvent('lt-khatma')); } catch (e) {} };
    var form = function (k0, pre) {
      map().then(function (mm) {
        var no0 = k0 && k0.no || nextNo();
        var k = k0 ? JSON.parse(JSON.stringify(k0)) : { id: uid(), no: no0, name: nth(no0, lang), color: COLORS[(no0 - 1) % COLORS.length], unit: 'juz', n: 1, from: 1, to: 604,
          days: 30, rdays: 127, start: ymd(new Date()), remind: { on: false, time: '20:00' }, done: [] };
        if (pre) Object.assign(k, pre);
        // an older khatma of part of the Mushaf keeps its range, divided by pages
        var whole = k.from === 1 && k.to === 604;
        if (!whole || ['juz', 'hizb', 'rub', 'page'].indexOf(k.unit) < 0) k.unit = 'page';
        el.innerHTML = '<div class="kh-form">' +
          '<div class="kh-colors">' + COLORS.map(function (c) { return '<button type="button" data-c="' + c + '" style="--kc:' + c + '"' + (c === k.color ? ' class="on"' : '') + '></button>'; }).join('') + '</div>' +
          '<input class="kh-name" maxlength="40" value="' + esc(k.name) + '" aria-label="' + esc(l.name) + '">' +
          '<div class="kh-l">' + esc(l.range) + '</div>' +
          '<div class="kh-seg">' + (whole ? ['juz', 'hizb', 'rub', 'page'] : ['page']).map(function (u, i) { return '<button type="button" data-u="' + u + '"' + (u === k.unit ? ' class="on"' : '') + '>' + esc(l.by[['juz', 'hizb', 'rub', 'page'].indexOf(u)]) + '</button>'; }).join('') + '</div>' +
          '<div class="kh-row"><span>' + esc(l.days) + '</span><span class="kh-step"><button type="button" data-d="1">+</button><input class="kh-days" type="number" inputmode="numeric" min="1" max="3650"><button type="button" data-d="-1">−</button></span></div>' +
          '<div class="kh-row kh-rdays"><span>' + esc(l.rdays) + '</span><span class="kh-wd">' + l.wd.map(function (w, i) { return '<button type="button" data-w="' + i + '">' + esc(w) + '</button>'; }).join('') + '</span></div>' +
          '<div class="kh-row"><span>' + esc(l.wird) + '</span><span class="kh-step"><button type="button" data-a="1">+</button><b class="kh-amt"></b><button type="button" data-a="-1">−</button></span></div>' +
          '<div class="kh-row"><span>' + esc(l.start) + '</span><input class="kh-start" type="date"></div>' +
          // the reminder: web notifications, which the iPhone app cannot receive — not shown there (the owner, Dec 9 2026)
          '<div class="kh-row"' + (window.Capacitor ? ' hidden' : '') + '><span>' + esc(l.remind) + '</span><span class="kh-rem"><input class="kh-time" type="time"><input class="kh-on" type="checkbox"></span></div>' +
          '<p class="kh-push"' + (window.Capacitor ? ' hidden' : '') + '></p>' +
          '<div class="kh-btns"><button type="button" class="kh-save">' + esc(k0 ? l.saveB : l.create) + '</button><button type="button" class="kh-cancel">' + esc(l.cancel) + '</button>' +
          (k0 ? '<button type="button" class="kh-del">' + esc(l.del) + '</button>' : '') + '</div></div>';
        var $ = function (s) { return el.querySelector(s); };
        var dI = $('.kh-days');
        var U = function () { return bounds(k.unit); };
        var total = function () { return U() ? U().length : k.to - k.from + 1; };       // in the khatma's unit
        var nSlots = function () { return slots(k).length; };
        var show = function () {
          dI.value = String(k.days);
          el.querySelectorAll('.kh-wd button').forEach(function (b) { b.classList.toggle('on', !!((k.rdays >> +b.dataset.w) & 1)); });
          var per = Math.ceil(total() / nSlots());
          if (U()) k.n = per;
          $('.kh-amt').textContent = (U() ? unitText(per, k.unit, lang) : amountText(per, lang)) + ' ' + l.perDay;
        };
        // the duration that gives a wird of np units a day
        var daysFor = function (np) {
          var want = Math.max(1, Math.ceil(total() / np)), perWeek = 0;     // reading days needed
          for (var i = 0; i < 7; i++) if ((k.rdays >> i) & 1) perWeek++;
          k.days = Math.max(1, Math.ceil(want * 7 / perWeek));
          while (k.days > 1 && slots(Object.assign({}, k, { days: k.days - 1 })).length >= want) k.days--;
        };
        show();
        $('.kh-start').value = k.start; $('.kh-time').value = k.remind.time; $('.kh-on').checked = !!k.remind.on;
        el.querySelectorAll('[data-c]').forEach(function (b) { b.onclick = function () { k.color = b.dataset.c; el.querySelectorAll('[data-c]').forEach(function (x) { x.classList.toggle('on', x === b); }); }; });
        el.querySelectorAll('[data-u]').forEach(function (b) {
          b.onclick = function () {
            k.unit = b.dataset.u; el.querySelectorAll('[data-u]').forEach(function (x) { x.classList.toggle('on', x === b); });
            if (U()) daysFor(Math.max(1, Math.round(total() / nSlots())));       // a whole number of juz or hizb a day
            show();
          };
        });
        el.querySelectorAll('[data-d]').forEach(function (b) { b.onclick = function () { k.days = Math.max(1, Math.min(3650, k.days + +b.dataset.d)); show(); }; });
        dI.onchange = function () { k.days = Math.max(1, Math.min(3650, +dI.value || 1)); show(); };
        el.querySelectorAll('[data-w]').forEach(function (b) {
          b.onclick = function () { var nb = k.rdays ^ (1 << +b.dataset.w); if (nb) { k.rdays = nb; show(); } };
        });
        // the daily portion up or down: the duration follows (one page; a juz when the portion is a juz or more)
        el.querySelectorAll('[data-a]').forEach(function (b) {
          b.onclick = function () {
            var per = Math.ceil(total() / nSlots()), up = +b.dataset.a > 0, np;
            if (U()) np = Math.max(1, Math.min(total(), per + (up ? 1 : -1)));
            else if (per >= 19) { var j = Math.round(per / 20) + (up ? 1 : -1); np = j >= 1 ? j * 20 : 15; }
            else np = Math.max(1, per + (up ? 1 : -1));
            daysFor(np); show();
          };
        });
        var pushNote = function () {
          var P = window.LtPush, el2 = $('.kh-push');
          if (!P || !$('.kh-on').checked) { el2.textContent = ''; return; }
          el2.textContent = P.hint(lang);
        };
        $('.kh-on').onchange = pushNote; pushNote();
        $('.kh-cancel').onclick = draw;
        // deleting: asked on the page (no browser dialogs), in place of the form's buttons
        if ($('.kh-del')) $('.kh-del').onclick = function () {
          var bx = $('.kh-btns'), keepH = bx.innerHTML;
          bx.outerHTML = '<div class="kh-delq"><p>' + esc(l.delAsk) + '</p><div class="kh-btns"><button type="button" class="kh-delok">' + esc(l.yesDel) + '</button>' +
            '<button type="button" class="kh-delno">' + esc(l.cancel) + '</button></div></div>';
          $('.kh-delok').onclick = function () { remove(k.id); if (window.LtPush) window.LtPush.sync(); draw(); };
          $('.kh-delno').onclick = function () { form(k0); };
          $('.kh-delq').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        };
        $('.kh-save').onclick = function () {
          k.name = $('.kh-name').value.trim() || l.mine;
          k.start = $('.kh-start').value || ymd(new Date());
          k.remind = { on: $('.kh-on').checked, time: $('.kh-time').value || '20:00' };
          if (k0 && (k0.from !== k.from || k0.to !== k.to)) k.done = (k.done || []).filter(function (p) { return p >= k.from && p <= k.to; });
          save(k);
          // a new khatma: which Mushaf it is read in
          var after = function () { if (!k0 && MU()) choose(k); else draw(); if (window.LtPush) window.LtPush.sync(); };
          if (k.remind.on && window.LtPush) window.LtPush.enable(lang).then(after, after); else after();
        };
      });
    };
    draw();
    pull().then(draw);
  }

  // the khatma's front: the highest page read (hi) and where the reading goes on (go)
  function front(kid) {
    var k = list().filter(function (x) { return x.id === kid; })[0]; if (!k) return null;
    var d = (k.done || []).filter(function (p) { return p >= k.from && p <= k.to; });
    return { hi: d.length ? Math.max.apply(null, d) : 0, go: resume(k) };
  }
  window.Khatma = { front: front, resume: resume, list: list, save: save, remove: remove, done: done, stat: stat, active: active, ui: ui, stripText: stripText, pull: pull, slots: slots, pwird: pwird, PRN: PRN };
  window.addEventListener('lt-page', function (e) { if (e.detail && e.detail.page) done(+e.detail.page, e.detail.how); });
})();
