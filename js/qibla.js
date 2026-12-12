// القبلة — a compass with the Kaaba on its ring (the owner, Dec 9 2026, after «إلا صلاتي»). The place is the prayer
// alarm's (lt_palarm: the reader's location or chosen city); the bearing from js/vendor/adhan.min.js (Qibla). The phone's
// heading: in the iPhone app from its own compass (PrayerAlarm.heading, CoreLocation's true north); in a browser from
// the device orientation (Safari's webkitCompassHeading, Chrome's absolute alpha). The dial turns with the phone; the
// pointer at the top is where the phone points; at the qibla (±3°) it turns green.
(function () {
  'use strict';
  var KAABA = [21.4225, 39.8262];
  // the words in the Mushaf's own language (the owner: these settings follow the reader's language, Dec 9 2026)
  var T = {
    ar: { upd: 'حدّث «مصحف العهد» من TestFlight لتعمل البوصلة.', dir: 'اتجاه القبلة', km: 'كم عن مكة', ph: 'اتجاه الجوال', acc: 'دقة البوصلة', g: 'جيدة', m: 'متوسطة', w: 'ضعيفة', cal: 'حرّك الجوال في الهواء على شكل ٨ لمعايرة البوصلة، وابتعد عن المعادن والمغناطيس.',
          noc: 'لا توجد بوصلة في هذا الجهاز.', loc: 'حدّد موقعك ليُعرف اتجاه القبلة.', locB: 'تحديد موقعي', here: 'موقعي', start: 'تشغيل البوصلة', tap: 'اضغط «تشغيل البوصلة»', deny: 'لم يُسمح بالوصول إلى البوصلة.', none: 'لم تصل قراءة البوصلة.', nol: 'تعذّر تحديد الموقع.', card: ['شمال', 'شرق', 'جنوب', 'غرب'] },
    ur: { upd: 'قطب نما کے لیے «مصحف العهد» کو TestFlight سے اپڈیٹ کریں۔', dir: 'سمتِ قبلہ', km: 'کلومیٹر مکہ سے', ph: 'فون کا رخ', acc: 'قطب نما کی درستی', g: 'اچھی', m: 'درمیانی', w: 'کمزور', cal: 'قطب نما درست کرنے کے لیے فون کو ہوا میں ۸ کی شکل میں گھمائیں، اور دھات و مقناطیس سے دور رہیں۔',
          noc: 'اس آلے میں قطب نما نہیں۔', loc: 'سمتِ قبلہ کے لیے اپنا مقام بتائیں۔', locB: 'میرا مقام', here: 'میرا مقام', start: 'قطب نما شروع کریں', tap: '«قطب نما شروع کریں» دبائیں', deny: 'قطب نما کی اجازت نہیں ملی۔', none: 'قطب نما کی ریڈنگ نہیں آئی۔', nol: 'مقام معلوم نہ ہو سکا۔', card: ['شمال', 'مشرق', 'جنوب', 'مغرب'] },
    en: { upd: 'Update «مصحف العهد» from TestFlight for the compass to work.', dir: 'Qibla direction', km: 'km from Makkah', ph: 'Phone heading', acc: 'Compass accuracy', g: 'good', m: 'fair', w: 'poor', cal: 'Move the phone in a figure 8 to calibrate the compass, away from metal and magnets.',
          noc: 'This device has no compass.', loc: 'Set your location to find the qibla.', locB: 'Use my location', here: 'My location', start: 'Start the compass', tap: 'Tap «Start the compass»', deny: 'Access to the compass was not allowed.', none: 'No compass reading came.', nol: 'The location could not be found.', card: ['North', 'East', 'South', 'West'] },
    fr: { upd: 'Mettez à jour «مصحف العهد» depuis TestFlight pour la boussole.', dir: 'Direction de la qibla', km: 'km de La Mecque', ph: 'Cap du téléphone', acc: 'Précision de la boussole', g: 'bonne', m: 'moyenne', w: 'faible', cal: 'Décrivez un 8 avec le téléphone pour calibrer la boussole, loin du métal et des aimants.',
          noc: 'Cet appareil n’a pas de boussole.', loc: 'Indiquez votre position pour trouver la qibla.', locB: 'Ma position', here: 'Ma position', start: 'Lancer la boussole', tap: 'Touchez «Lancer la boussole»', deny: 'Accès à la boussole refusé.', none: 'Aucune lecture de la boussole.', nol: 'Position introuvable.', card: ['Nord', 'Est', 'Sud', 'Ouest'] },
    es: { upd: 'Actualiza «مصحف العهد» desde TestFlight para usar la brújula.', dir: 'Dirección de la alquibla', km: 'km de La Meca', ph: 'Rumbo del teléfono', acc: 'Precisión de la brújula', g: 'buena', m: 'media', w: 'baja', cal: 'Mueve el teléfono en forma de 8 para calibrar la brújula, lejos de metales e imanes.',
          noc: 'Este dispositivo no tiene brújula.', loc: 'Indica tu ubicación para hallar la alquibla.', locB: 'Mi ubicación', here: 'Mi ubicación', start: 'Iniciar la brújula', tap: 'Pulsa «Iniciar la brújula»', deny: 'No se permitió el acceso a la brújula.', none: 'No llegó lectura de la brújula.', nol: 'No se pudo hallar la ubicación.', card: ['Norte', 'Este', 'Sur', 'Oeste'] },
    ru: { upd: 'Обновите «مصحف العهد» через TestFlight, чтобы работал компас.', dir: 'Направление киблы', km: 'км до Мекки', ph: 'Направление телефона', acc: 'Точность компаса', g: 'хорошая', m: 'средняя', w: 'низкая', cal: 'Опишите телефоном восьмёрку, чтобы откалибровать компас, вдали от металла и магнитов.',
          noc: 'В этом устройстве нет компаса.', loc: 'Укажите своё место, чтобы найти киблу.', locB: 'Моё место', here: 'Моё место', start: 'Включить компас', tap: 'Нажмите «Включить компас»', deny: 'Доступ к компасу не разрешён.', none: 'Компас не передал данных.', nol: 'Не удалось определить место.', card: ['Север', 'Восток', 'Юг', 'Запад'] }
  };
  var L = T.ar, LANG = 'ar';
  var arN = function (s) {
    var dev = true; try { dev = new Intl.NumberFormat().format(1) !== '1'; } catch (e) {}
    var d = ''; try { d = (JSON.parse(localStorage.getItem('lt_palarm') || '{}').calc || {}).digits || ''; } catch (e) {}
    var ar = d === 'ar' ? true : d === 'en' ? false : (LANG === 'ar' || LANG === 'ur') && dev;
    return ar ? String(s).replace(/\d/g, function (x) { return '٠١٢٣٤٥٦٧٨٩'[x]; }) : String(s);
  };
  var nat = function (m, o) { return window.Capacitor && window.Capacitor.nativePromise ? window.Capacitor.nativePromise('PrayerAlarm', m, o || {}) : Promise.reject(new Error('web')); };
  var place = function () { try { var c = JSON.parse(localStorage.getItem('lt_palarm') || '{}'); if (c.lat != null) return c; } catch (e) {} return null; };
  var bearing = function (lat, lng) {
    var r = Math.PI / 180, f1 = lat * r, f2 = KAABA[0] * r, dl = (KAABA[1] - lng) * r;
    var y = Math.sin(dl), x = Math.cos(f1) * Math.tan(f2) - Math.sin(f1) * Math.cos(dl);
    return (Math.atan2(y, x) / r + 360) % 360;
  };
  var km = function (lat, lng) {
    var r = Math.PI / 180, a = Math.sin((KAABA[0] - lat) * r / 2), b = Math.sin((KAABA[1] - lng) * r / 2);
    var h = a * a + Math.cos(lat * r) * Math.cos(KAABA[0] * r) * b * b;
    return 12742 * Math.asin(Math.sqrt(h));
  };

  function dial() {
    var s = '<svg class="qb-dial" viewBox="-110 -110 220 220">';
    s += '<circle r="103" class="qb-ring"/><circle r="86" class="qb-in"/>';
    for (var i = 0; i < 360; i += 5) {
      var long = i % 30 === 0, a = i * Math.PI / 180, r1 = long ? 90 : 95, r2 = 102;
      s += '<line x1="' + (Math.sin(a) * r1).toFixed(2) + '" y1="' + (-Math.cos(a) * r1).toFixed(2) + '" x2="' + (Math.sin(a) * r2).toFixed(2) + '" y2="' + (-Math.cos(a) * r2).toFixed(2) + '" class="' + (long ? 'qb-tl' : 'qb-ts') + '"/>';
    }
    return s + '</svg>';
  }

  function mount(box, lang) {
    LANG = T[lang] ? lang : 'ar'; L = T[LANG];
    var rtl = LANG === 'ar' || LANG === 'ur';
    box.innerHTML = '<div class="qb" dir="' + (rtl ? 'rtl' : 'ltr') + '"><p class="qb-top"></p><p class="qb-pl"></p><button type="button" class="pa-btn qb-loc" hidden>' + L.locB + '</button>' +
      '<div class="qb-wrap"><div class="qb-ptr"></div><div class="qb-rot">' + dial() + '</div>' +
        L.card.map(function (c, i) { return '<span class="qb-cd' + (i ? '' : ' qb-n') + '" data-a="' + (i * 90) + '">' + c + '</span>'; }).join('') +
        '<span class="qb-kab" aria-hidden="true"><svg viewBox="0 0 40 40"><path d="M6 13 20 7l14 6v16l-14 6-14-6z" fill="#141414"/><path d="M6 13l14 6 14-6M20 19v16" stroke="#3a3a3a" stroke-width="1" fill="none"/><path d="M6 16.5l14 6 14-6v3l-14 6-14-6z" fill="#d4ae3c"/><path d="M24 26.5l3-1.3v5l-3 1.3z" fill="#b8892e"/></svg></span></div>' +
      '<p class="qb-now"></p><p class="qb-acc"></p><p class="qb-hint" hidden></p>' +
      '<button type="button" class="pa-btn qb-go" hidden>' + L.start + '</button></div>';
    var top = box.querySelector('.qb-top'), pl = box.querySelector('.qb-pl'), rot = box.querySelector('.qb-rot');
    var now = box.querySelector('.qb-now'), acc = box.querySelector('.qb-acc'), hint = box.querySelector('.qb-hint'), go = box.querySelector('.qb-go'), wrap = box.querySelector('.qb-wrap');
    var locB = box.querySelector('.qb-loc');
    var cds = box.querySelectorAll('.qb-cd'), kab = box.querySelector('.qb-kab');
    // the four directions and the Kaaba stay upright; they ride round the ring as the dial turns
    var put = function (el, deg, r) { var a = deg * Math.PI / 180; el.style.left = (50 + Math.sin(a) * r) + '%'; el.style.top = (50 - Math.cos(a) * r) + '%'; };
    var place2 = function () {
      cds.forEach(function (e) { put(e, +e.getAttribute('data-a') + shown, 30); });
      if (q != null) { kab.hidden = false; put(kab, q + shown, 47); } else kab.hidden = true;
    };
    var q = null, head = null, shown = 0, running = false, timer = null, webOn = false;
    place2();   // the four directions in their places from the start (before, they lay one on another until a reading came)
    var setPlace = function () {
      var c = place();
      if (!c) { q = null; top.textContent = L.dir; pl.textContent = '(' + L.loc + ')'; locB.hidden = false; return; }
      locB.hidden = true;
      q = bearing(c.lat, c.lng);
      top.textContent = L.dir + ' ' + arN(Math.round(q)) + '°';
      var nm = c.place || ''; if (LANG !== 'ar' && /[\u0600-\u06ff]/.test(nm) && /\(/.test(nm)) nm = L.here;
      pl.textContent = (nm ? nm + ' · ' : '') + arN(Math.round(km(c.lat, c.lng))) + ' ' + L.km;
      place2();
    };
    var draw = function (h, a) {
      head = h;
      // the shortest way round, so the dial does not spin back through 360
      var t = -h; while (t - shown > 180) t -= 360; while (t - shown < -180) t += 360; shown = t;
      rot.style.transform = 'rotate(' + shown.toFixed(1) + 'deg)';
      place2();
      now.textContent = L.ph + ' ' + arN(Math.round((h + 360) % 360)) + '°';
      var d = q == null ? 999 : Math.abs(((h - q + 540) % 360) - 180);
      wrap.classList.toggle('on', d <= 3);
      if (a != null && a >= 0) {
        acc.textContent = L.acc + ': ' + (a <= 10 ? L.g : a <= 25 ? L.m : L.w) + ' (±' + arN(Math.round(a)) + '°)';
        hint.hidden = a <= 25; hint.textContent = L.cal;
      }
    };
    var tick = function () {
      nat('heading').then(function (r) { if (r && r.ok) draw(r.heading, r.accuracy); }).catch(function () {});
    };
    var onWeb = function (e) {
      var h = e.webkitCompassHeading != null ? e.webkitCompassHeading : (e.absolute && e.alpha != null ? 360 - e.alpha : null);
      if (h != null) draw(h, e.webkitCompassAccuracy != null ? e.webkitCompassAccuracy : null);
    };
    var start = function () {
      if (running) return; running = true; setPlace();
      // an app installed before the compass came (build 18) has no «headingStart»: say to update it
      if (window.Capacitor) { nat('headingStart').then(function (r) { if (r && r.available === false) now.textContent = L.noc; }).catch(function () { now.textContent = L.upd; }); timer = setInterval(tick, 120); return; }
      var need = window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function';
      if (need && !webOn) { go.hidden = false; now.textContent = L.tap; return; }
      listen();
    };
    var listen = function () {
      webOn = true; go.hidden = true;
      window.addEventListener('deviceorientationabsolute', onWeb, true); window.addEventListener('deviceorientation', onWeb, true);
      setTimeout(function () { if (head == null) now.textContent = L.none; }, 3000);
    };
    go.onclick = function () {
      DeviceOrientationEvent.requestPermission().then(function (s) { if (s === 'granted') listen(); else now.textContent = L.deny; }).catch(function () {});
    };
    // the place, when the prayer alarm has none yet (kept there, so both use it)
    locB.onclick = function () {
      var got = function (lat, lng) {
        var c = {}; try { c = JSON.parse(localStorage.getItem('lt_palarm') || '{}'); } catch (e) {}
        c.lat = lat; c.lng = lng; c.place = L.here; c.auto = 1;
        try { localStorage.setItem('lt_palarm', JSON.stringify(c)); } catch (e) {}
        setPlace();
      };
      nat('locate').then(function (r) { got(r.lat, r.lng); }, function () {
        if (!navigator.geolocation) { pl.textContent = L.nol; return; }
        navigator.geolocation.getCurrentPosition(function (p) { got(p.coords.latitude, p.coords.longitude); }, function () { pl.textContent = L.nol; }, { timeout: 15000, maximumAge: 3600000 });
      });
    };
    var stop = function () {
      if (!running) return; running = false;
      clearInterval(timer); timer = null;
      if (window.Capacitor) nat('headingStop').catch(function () {});
      window.removeEventListener('deviceorientationabsolute', onWeb, true); window.removeEventListener('deviceorientation', onWeb, true);
    };
    // the compass runs only while its page is on screen
    setInterval(function () { var vis = !!box.offsetParent && !document.hidden; if (vis) start(); else stop(); }, 400);
    setPlace();
  }

  // the widget's «القبلة» opens the app at this page (ltestament://qibla)
  function pending() {
    nat('pendingOpen').then(function (r) { if (r && r.url && /qibla/.test(r.url) && window.LtOpenSec) window.LtOpenSec('qibla'); }).catch(function () {});
  }
  if (window.Capacitor) { setTimeout(pending, 600); document.addEventListener('visibilitychange', function () { if (!document.hidden) setTimeout(pending, 300); }); }

  window.LtQibla = { mount: mount, bearing: bearing };
})();
