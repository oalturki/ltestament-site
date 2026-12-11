/* CarPlay (Dec 11 2026) — what the car shows comes from here; the car plays by itself (app/native, LTCar).
   carSync hands the native side: the khatmas' wird due today (their pages), the reciters that play ayah by ayah,
   the surahs' names and lengths and the Mushaf's page map. carHeard gives back the pages heard in full in the car;
   each is marked heard in its khatma (as heard, not read), or, played outside a khatma, in the khatma of the Mushaf
   open here, as any page heard is. Sent again whenever a khatma changes and when the app comes back to the front. */
(function () {
  var Cp = window.Capacitor; if (!Cp || !Cp.nativePromise || window.__ltCarOn) return;
  window.__ltCarOn = true;
  var N = function (m, o) { return Cp.nativePromise('PrayerAlarm', m, o || {}); };
  var B = window.BOOK || {};
  var LBL = {
    ar: { title: 'مصحف العهد', wird: 'ورد اليوم', surahs: 'السور', reciter: 'القارئ' },
    ur: { title: 'مصحف العهد', wird: 'آج کا ورد', surahs: 'سورتیں', reciter: 'قاری' },
    en: { title: 'The Last Testament Mushaf', wird: "Today's portion", surahs: 'Surahs', reciter: 'Reciter' },
    fr: { title: 'Mushaf du Dernier Testament', wird: 'Portion du jour', surahs: 'Sourates', reciter: 'Récitateur' },
    es: { title: 'Mushaf del Último Testamento', wird: 'Porción de hoy', surahs: 'Suras', reciter: 'Recitador' },
    ru: { title: 'Мусхаф Последнего Завета', wird: 'Порция на сегодня', surahs: 'Суры', reciter: 'Чтец' }
  };
  var send = function () {
    var L = window.__ltBook, M = L && L.map ? L.map() : null; if (!M || !M.pages) return setTimeout(send, 3000);
    var K = window.Khatma, wird = [];
    if (K && K.active) K.active().forEach(function (k) {
      var s = K.stat(k); if (!s || s.fin || !s.from || !s.to) return;
      var dn = k.done || [], due = [];
      for (var p = s.from; p <= s.to; p++) if (dn.indexOf(p) < 0) due.push(p);
      if (due.length) wird.push({ id: k.id, title: k.name || '', pages: due });
    });
    var recs = (B.reciters || []).filter(function (r) { return r.kind === 'ayah' && !r.then && !r.meaningOnly; })
      .map(function (r) { return { id: r.id, label: r.label, url: r.url }; });
    N('carSync', { lang: B.lang, labels: LBL[B.lang] || LBL.en, names: B.uiNames || B.arabicNames || [], verses: M.verses, pages: M.pages,
      recs: recs, rec: L.recId ? L.recId() : '', wird: wird }).catch(function () {});
  };
  var take = function () {
    N('carHeard').then(function (r) {
      var K = window.Khatma, ls = (r && r.list) || []; if (!K || !ls.length) return;
      ls.forEach(function (e) {
        var p = +e.p; if (!p) return;
        if (!e.k) { try { window.dispatchEvent(new CustomEvent('lt-page', { detail: { page: p, how: 'listen' } })); } catch (x) {} return; }
        var k = K.list().filter(function (x) { return x.id === e.k; })[0];
        if (!k || k.ended || p < k.from || p > k.to) return;
        k.done = k.done || [];
        if (k.done.indexOf(p) >= 0) return;
        k.done.push(p); k.dt = k.dt || {}; k.dt[p] = +e.t || Date.now(); k.src = k.src || {}; k.src[p] = 'l';
        K.save(k);
      });
    }).catch(function () {});
  };
  var tS = 0, later = function () { clearTimeout(tS); tS = setTimeout(send, 1500); };
  window.addEventListener('lt-khatma', later);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') { take(); later(); } });
  take(); send();
})();
