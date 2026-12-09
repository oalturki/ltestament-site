// القبلة — a compass with the Kaaba on its ring (the owner, Dec 9 2026, after «إلا صلاتي»). The place is the prayer
// alarm's (lt_palarm: the reader's location or chosen city); the bearing from js/vendor/adhan.min.js (Qibla). The phone's
// heading: in the iPhone app from its own compass (PrayerAlarm.heading, CoreLocation's true north); in a browser from
// the device orientation (Safari's webkitCompassHeading, Chrome's absolute alpha). The dial turns with the phone; the
// pointer at the top is where the phone points; at the qibla (±3°) it turns green.
(function () {
  'use strict';
  var KAABA = [21.4225, 39.8262];
  var arN = function (s) {
    var dev = true; try { dev = new Intl.NumberFormat().format(1) !== '1'; } catch (e) {}
    var d = ''; try { d = (JSON.parse(localStorage.getItem('lt_palarm') || '{}').calc || {}).digits || ''; } catch (e) {}
    var ar = d === 'ar' ? true : d === 'en' ? false : dev;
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
    s += '<circle r="104" class="qb-ring"/><circle r="84" class="qb-in"/>';
    for (var i = 0; i < 360; i += 5) {
      var long = i % 30 === 0, a = i * Math.PI / 180, r1 = long ? 90 : 95, r2 = 102;
      s += '<line x1="' + (Math.sin(a) * r1).toFixed(2) + '" y1="' + (-Math.cos(a) * r1).toFixed(2) + '" x2="' + (Math.sin(a) * r2).toFixed(2) + '" y2="' + (-Math.cos(a) * r2).toFixed(2) + '" class="' + (long ? 'qb-tl' : 'qb-ts') + '"/>';
    }
    [['ش', 0, 'qb-n'], ['ق', 90, ''], ['ج', 180, ''], ['غ', 270, '']].forEach(function (x) {
      var a = x[1] * Math.PI / 180;
      s += '<text x="' + (Math.sin(a) * 72).toFixed(2) + '" y="' + (-Math.cos(a) * 72 + 6).toFixed(2) + '" class="qb-card ' + x[2] + '" transform="rotate(' + x[1] + ' ' + (Math.sin(a) * 72).toFixed(2) + ' ' + (-Math.cos(a) * 72).toFixed(2) + ')">' + x[0] + '</text>';
    });
    s += '<g class="qb-kaaba"><circle r="13" cy="-104" class="qb-kb"/><rect x="-6" y="-110" width="12" height="12" rx="1.5" class="qb-kc"/><rect x="-6" y="-107" width="12" height="2" class="qb-kg"/></g>';
    return s + '</svg>';
  }

  function mount(box) {
    box.innerHTML = '<div class="qb"><p class="qb-top"></p><p class="qb-pl"></p>' +
      '<div class="qb-wrap"><div class="qb-ptr"></div><div class="qb-rot">' + dial() + '</div></div>' +
      '<p class="qb-now"></p><p class="qb-acc"></p><p class="qb-hint" hidden></p>' +
      '<button type="button" class="pa-btn qb-go" hidden>تشغيل البوصلة</button></div>';
    var top = box.querySelector('.qb-top'), pl = box.querySelector('.qb-pl'), rot = box.querySelector('.qb-rot'), kb = box.querySelector('.qb-kaaba');
    var now = box.querySelector('.qb-now'), acc = box.querySelector('.qb-acc'), hint = box.querySelector('.qb-hint'), go = box.querySelector('.qb-go'), wrap = box.querySelector('.qb-wrap');
    var q = null, head = null, shown = 0, running = false, timer = null, webOn = false;
    var setPlace = function () {
      var c = place();
      if (!c) { q = null; top.textContent = 'حدّد موقعك أولًا'; pl.textContent = 'من «منبّه الصلاة»: «تحديد موقعي» أو اختر مدينة.'; return; }
      q = bearing(c.lat, c.lng);
      top.textContent = 'اتجاه القبلة ' + arN(Math.round(q)) + '°';
      pl.textContent = (c.place || '') + ' · ' + arN(Math.round(km(c.lat, c.lng)).toLocaleString('en').replace(/,/g, '٬')) + ' كم عن مكة';
      kb.setAttribute('transform', 'rotate(' + q.toFixed(1) + ')');
    };
    var draw = function (h, a) {
      head = h;
      // the shortest way round, so the dial does not spin back through 360
      var t = -h; while (t - shown > 180) t -= 360; while (t - shown < -180) t += 360; shown = t;
      rot.style.transform = 'rotate(' + shown.toFixed(1) + 'deg)';
      now.textContent = 'اتجاه الجوال ' + arN(Math.round((h + 360) % 360)) + '°';
      var d = q == null ? 999 : Math.abs(((h - q + 540) % 360) - 180);
      wrap.classList.toggle('on', d <= 3);
      if (a != null && a >= 0) {
        acc.textContent = 'دقة البوصلة: ' + (a <= 10 ? 'جيدة' : a <= 25 ? 'متوسطة' : 'ضعيفة') + ' (±' + arN(Math.round(a)) + '°)';
        hint.hidden = a <= 25; hint.textContent = 'حرّك الجوال في الهواء على شكل ٨ لمعايرة البوصلة، وابتعد عن المعادن والمغناطيس.';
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
      if (window.Capacitor) { nat('headingStart').then(function (r) { if (r && r.available === false) now.textContent = 'لا توجد بوصلة في هذا الجهاز.'; }).catch(function () {}); timer = setInterval(tick, 120); return; }
      var need = window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function';
      if (need && !webOn) { go.hidden = false; now.textContent = 'اضغط «تشغيل البوصلة»'; return; }
      listen();
    };
    var listen = function () {
      webOn = true; go.hidden = true;
      window.addEventListener('deviceorientationabsolute', onWeb, true); window.addEventListener('deviceorientation', onWeb, true);
      setTimeout(function () { if (head == null) now.textContent = 'لم تصل قراءة البوصلة — جرّب من تطبيق «مصحف العهد» على الجوال.'; }, 3000);
    };
    go.onclick = function () {
      DeviceOrientationEvent.requestPermission().then(function (s) { if (s === 'granted') listen(); else now.textContent = 'لم يُسمح بالوصول إلى البوصلة.'; }).catch(function () {});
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
