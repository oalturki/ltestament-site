/* The first opening of the app (the owner, Dec 19 2026): four short screens before the Mushaf —
   1 the language (the phone's own preselected), 2 the account (keep the reading record and settings; or a guest),
   3 the location (for the prayer times), 4 the notifications (the reminders). Each is shown once; a step already
   settled is passed over (signed in already, a place already taken). Apple's sign-in on the iPhone and Google's on
   Android join the account screen once their keys are set (APPLE / GOOGLE below).
   LtWelcome.start(o)   o = { lang, force }  */
(function () {
  var GOOGLE = false;      // turned on when Google's sign-in is in place (Apple's shows by itself in a build that has it)
  var DONE = 'lt_onb', STEP = 'lt_onb_step';
  var T = {
    ar: { appleErr: 'تعذّر الدخول بحساب Apple، فحاول مرة أخرى.', lang: 'اللغة:', langH: '(اختر لغة التطبيق.)', next: 'متابعة', accT: 'احفظ قراءتك وإعداداتك:', accH: '(يُحفظ سجل قراءتك وختماتك وإعداداتك، وينتقل معك إلى أي جهاز.)',
          apple: 'المتابعة بحساب Apple', google: 'المتابعة بحساب Google', email: 'المتابعة بالبريد الإلكتروني', guest: 'المتابعة ضيفًا', later: '(يمكنك التسجيل لاحقًا من الإعدادات، وتنتقل إليه قراءتك.)',
          locT: 'مواقيت الصلاة:', locH: '(نحتاج موقعك لتحديد مواقيت الصلاة في التطبيق، ولتنبيهك بمواعيدها إن رغبت. لا يُرسل موقعك إلى أي جهة.)', locY: 'السماح بالموقع',
          ntT: 'المنبّهات:', ntH: '(لتذكيرك بوِردك وبمواقيت الصلاة.)', ntY: 'السماح بالإشعارات', no: 'لاحقًا', back: '→ رجوع' },
    en: { appleErr: 'Signing in with Apple failed. Please try again.', lang: 'Language:', langH: '(Choose the app’s language.)', next: 'Continue', accT: 'Keep your reading and settings:', accH: '(Your reading record, khatmas and settings are kept and follow you to any device.)',
          apple: 'Continue with Apple', google: 'Continue with Google', email: 'Continue with email', guest: 'Continue as a guest', later: '(You can sign up later from the settings, and your reading moves to the account.)',
          locT: 'Prayer times:', locH: '(We need your location to set the prayer times in the app, and to remind you of them if you wish. Your location is sent to no one.)', locY: 'Allow location',
          ntT: 'Reminders:', ntH: '(To remind you of your daily reading and the prayer times.)', ntY: 'Allow notifications', no: 'Later', back: '← Back' },
    fr: { appleErr: 'La connexion avec Apple a échoué. Réessayez.', lang: 'Langue :', langH: '(Choisissez la langue de l’application.)', next: 'Continuer', accT: 'Gardez votre lecture et vos réglages :', accH: '(Votre historique de lecture, vos khatmas et vos réglages sont gardés et vous suivent sur tout appareil.)',
          apple: 'Continuer avec Apple', google: 'Continuer avec Google', email: 'Continuer avec l’e-mail', guest: 'Continuer en invité', later: '(Vous pourrez vous inscrire plus tard depuis les réglages ; votre lecture passera au compte.)',
          locT: 'Heures de prière :', locH: '(Votre position sert à fixer les heures de prière dans l’application et à vous les rappeler si vous le souhaitez. Elle n’est envoyée à personne.)', locY: 'Autoriser la position',
          ntT: 'Rappels :', ntH: '(Pour vous rappeler votre lecture quotidienne et les heures de prière.)', ntY: 'Autoriser les notifications', no: 'Plus tard', back: '← Retour' },
    es: { appleErr: 'No se pudo entrar con Apple. Inténtalo de nuevo.', lang: 'Idioma:', langH: '(Elige el idioma de la aplicación.)', next: 'Continuar', accT: 'Guarda tu lectura y tus ajustes:', accH: '(Tu registro de lectura, tus jatmas y tus ajustes se guardan y te siguen en cualquier dispositivo.)',
          apple: 'Continuar con Apple', google: 'Continuar con Google', email: 'Continuar con el correo', guest: 'Continuar como invitado', later: '(Puedes registrarte más tarde desde los ajustes, y tu lectura pasará a la cuenta.)',
          locT: 'Horarios de oración:', locH: '(Necesitamos tu ubicación para fijar los horarios de oración en la aplicación y avisarte de ellos si lo deseas. No se envía a nadie.)', locY: 'Permitir la ubicación',
          ntT: 'Recordatorios:', ntH: '(Para recordarte tu lectura diaria y los horarios de oración.)', ntY: 'Permitir notificaciones', no: 'Más tarde', back: '← Volver' },
    ru: { appleErr: 'Не удалось войти через Apple. Попробуйте ещё раз.', lang: 'Язык:', langH: '(Выберите язык приложения.)', next: 'Продолжить', accT: 'Сохраните чтение и настройки:', accH: '(Журнал чтения, хатмы и настройки сохраняются и доступны на любом устройстве.)',
          apple: 'Продолжить с Apple', google: 'Продолжить с Google', email: 'Продолжить с эл. почтой', guest: 'Продолжить как гость', later: '(Зарегистрироваться можно позже в настройках — ваше чтение перейдёт в аккаунт.)',
          locT: 'Время молитв:', locH: '(Местоположение нужно, чтобы рассчитать время молитв в приложении и напоминать о нём, если хотите. Оно никому не передаётся.)', locY: 'Разрешить местоположение',
          ntT: 'Напоминания:', ntH: '(Чтобы напоминать о ежедневном чтении и времени молитв.)', ntY: 'Разрешить уведомления', no: 'Позже', back: '← Назад' },
    ur: { appleErr: 'Apple کے ساتھ داخلہ نہیں ہو سکا، دوبارہ کوشش کریں۔', lang: 'زبان:', langH: '(ایپ کی زبان منتخب کریں۔)', next: 'جاری رکھیں', accT: 'اپنی تلاوت اور ترتیبات محفوظ کریں:', accH: '(آپ کی تلاوت کا ریکارڈ، ختم اور ترتیبات محفوظ رہتی ہیں اور ہر آلے پر آپ کے ساتھ رہتی ہیں۔)',
          apple: 'Apple کے ساتھ جاری رکھیں', google: 'Google کے ساتھ جاری رکھیں', email: 'ای میل کے ساتھ جاری رکھیں', guest: 'مہمان کے طور پر جاری رکھیں', later: '(آپ بعد میں ترتیبات سے رجسٹر ہو سکتے ہیں، اور آپ کی تلاوت اکاؤنٹ میں منتقل ہو جائے گی۔)',
          locT: 'نماز کے اوقات:', locH: '(ایپ میں نماز کے اوقات طے کرنے، اور آپ چاہیں تو ان کی یاد دہانی کے لیے آپ کا مقام درکار ہے۔ یہ کسی کو نہیں بھیجا جاتا۔)', locY: 'مقام کی اجازت دیں',
          ntT: 'یاد دہانیاں:', ntH: '(روزانہ کی تلاوت اور نماز کے اوقات یاد دلانے کے لیے۔)', ntY: 'اطلاعات کی اجازت دیں', no: 'بعد میں', back: '→ واپس' }
  };
  var LANGS = [['ar', 'العربية'], ['en', 'English'], ['fr', 'Français'], ['es', 'Español'], ['ru', 'Русский'], ['ur', 'اردو']];
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var get = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  var put = function (k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} };
  var signedIn = function () { return !!get('sb-nikwwjswwlwcqekbnpzq-auth-token'); };
  var plat = function () {
    var C = window.Capacitor;
    try { if (C && C.getPlatform) { var p = C.getPlatform(); if (p === 'ios' || p === 'android') return p; } } catch (e) {}
    if (/[?&]src=ios/.test(location.search)) return 'ios';
    return /android/i.test(navigator.userAgent) ? 'android' : /iphone|ipad/i.test(navigator.userAgent) ? 'ios' : 'web';
  };
  function nat(method, opts) {
    var C = window.Capacitor;
    if (!C) return Promise.reject(new Error('no-app'));
    if (C.Plugins && C.Plugins.PrayerAlarm && C.Plugins.PrayerAlarm[method]) return C.Plugins.PrayerAlarm[method](opts || {});
    if (C.nativePromise) return C.nativePromise('PrayerAlarm', method, opts || {});
    return Promise.reject(new Error('no-bridge'));
  }
  var load = function (src) { return new Promise(function (ok, bad) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = bad; document.head.appendChild(s); }); };
  // the phone's language, if it is one of the six
  var devLang = function () {
    var l = ((navigator.languages && navigator.languages[0]) || navigator.language || 'ar').slice(0, 2).toLowerCase();
    return LANGS.some(function (g) { return g[0] === l; }) ? l : 'en';
  };
  var hasPlace = function () { try { var c = JSON.parse(get('lt_palarm') || '{}'); return c.lat != null; } catch (e) { return false; } };

  function start(o) {
    o = o || {};
    if (get(DONE) && !o.force) { if (o.done) o.done(); return; }
    var lang = o.lang || 'ar', L = T[lang] || T.en, rtl = lang === 'ar' || lang === 'ur';
    var ov = document.createElement('div'); ov.className = 'wl'; ov.dir = rtl ? 'rtl' : 'ltr'; ov.lang = lang;
    ov.innerHTML = '<div class="wl-in"><div class="wl-dots"><i></i><i></i><i></i><i></i></div><div class="wl-body"></div></div>';
    document.body.appendChild(ov); document.documentElement.classList.add('wl-open');
    var body = ov.querySelector('.wl-body'), dots = ov.querySelectorAll('.wl-dots i');
    var finish = function () { put(DONE, '1'); put(STEP, null); ov.remove(); document.documentElement.classList.remove('wl-open'); if (o.done) o.done(); };
    var head = function (t, h) { return '<h2 class="wl-t">' + esc(t) + '</h2><p class="wl-h">' + esc(h) + '</p>'; };
    var show = function (n) {
      put(STEP, String(n));
      [].forEach.call(dots, function (d, i) { d.className = i < n ? 'on' : ''; });
      if (n === 1) return langStep();
      ov.dir = rtl ? 'rtl' : 'ltr';
      if (n === 2) return signedIn() ? show(3) : accStep();
      if (n === 3) return hasPlace() ? show(4) : locStep();
      if (n === 4) return ntStep();
      finish();
    };
    // 1 the language
    var langStep = function () {
      var pick = get('lt_book_lang') || devLang();
      var L1 = T[pick] || T.en;
      ov.dir = pick === 'ar' || pick === 'ur' ? 'rtl' : 'ltr';
      body.innerHTML = head(L1.lang, L1.langH) + '<div class="wl-langs">' + LANGS.map(function (g) {
        return '<button type="button" class="wl-lg' + (g[0] === pick ? ' on' : '') + '" data-l="' + g[0] + '" lang="' + g[0] + '">' + esc(g[1]) + '</button>'; }).join('') +
        '</div><button type="button" class="wl-go">' + esc(L.next) + '</button>';
      body.querySelectorAll('.wl-lg').forEach(function (b) { b.onclick = function () {
        pick = b.dataset.l; body.querySelectorAll('.wl-lg').forEach(function (x) { x.classList.toggle('on', x === b); });
        var L2 = T[pick]; body.querySelector('.wl-go').textContent = L2.next; body.querySelector('.wl-t').textContent = L2.lang; body.querySelector('.wl-h').textContent = L2.langH;
        ov.dir = pick === 'ar' || pick === 'ur' ? 'rtl' : 'ltr';
      }; });
      body.querySelector('.wl-go').onclick = function () {
        put('lt_book_lang', pick);
        if (pick !== lang) {          // the Mushaf in that language is its own page: open it, and go on there
          put(STEP, '2');
          location.href = (pick === 'ar' ? '/book/' : '/' + pick + '/book/') + location.search + location.hash; return;
        }
        show(2);
      };
    };
    // 2 the account
    var accStep = function () {
      var p = plat();
      body.innerHTML = head(L.accT, L.accH) + '<div class="wl-btns">' +
        (GOOGLE && p === 'android' ? '<button type="button" class="wl-b wl-google" data-a="google"><span class="wl-ic">G</span>' + esc(L.google) + '</button>' : '') +
        '<button type="button" class="wl-b wl-mail" data-a="email"><span class="wl-ic">@</span>' + esc(L.email) + '</button>' +
        '<button type="button" class="wl-b wl-guest" data-a="guest">' + esc(L.guest) + '</button></div><p class="wl-h wl-later">' + esc(L.later) + '</p>';
      body.querySelector('[data-a="guest"]').onclick = function () { show(3); };
      // Apple's sign-in: on the iPhone, in a build that has it (41 on)
      if (p === 'ios') nat('appleOK').then(function (r) {
        if (!r || !r.ok || !body.querySelector('[data-a="guest"]') || body.querySelector('[data-a="apple"]')) return;
        var b = document.createElement('button'); b.type = 'button'; b.className = 'wl-b wl-apple'; b.dataset.a = 'apple';
        b.innerHTML = '<svg class="wl-ic" viewBox="0 0 384 512" width="17" height="21" aria-hidden="true"><path fill="currentColor" d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z"/></svg>' + esc(L.apple);
        body.querySelector('.wl-btns').insertBefore(b, body.querySelector('.wl-btns').firstChild);
        b.onclick = function () { appleIn(b); };
      }, function () {});
      body.querySelector('[data-a="email"]').onclick = function () {
        body.innerHTML = '<button type="button" class="wl-back">' + esc(L.back) + '</button><div class="wl-acc"></div>';
        body.querySelector('.wl-back').onclick = accStep;
        var el = body.querySelector('.wl-acc');
        (window.LtAcc ? Promise.resolve() : load('/js/sync.js').then(function () { return load('/js/myaccount.js?v=2'); })).then(function () {
          window.LtAcc.ui(el, { lang: lang, done: function () { if (signedIn()) show(3); }, open: function () {} });
        });
      };
    };
    var appleIn = function (b) {
      var raw = Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(16)), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
      var err = function (e) { b.disabled = false; if (/cancel/.test(String(e && e.message || e))) return;
        var m = body.querySelector('.wl-err') || body.querySelector('.wl-btns').appendChild(Object.assign(document.createElement('p'), { className: 'wl-h wl-err' }));
        m.textContent = L.appleErr; };
      b.disabled = true;
      nat('appleSignIn', { nonce: raw }).then(function (r) {
        return (window.Fam ? Promise.resolve() : load('/js/family.js?v=4')).then(function () { return window.Fam.client(); }).then(function (c) {
          return c.auth.signInWithIdToken({ provider: 'apple', token: r.token, nonce: raw }).then(function (res) {
            if (res.error) throw res.error;
            var u = res.data.user || {}, meta = u.user_metadata || {};
            var name = meta.name || r.name || String(u.email || r.email || '').split('@')[0];
            if (!meta.name && r.name) c.auth.updateUser({ data: { name: r.name, lang: lang } });
            return window.Fam.ensureParent(name).then(function (list) {
              var me = list.filter(function (x) { return x.is_parent; })[0] || list[0];
              window.Fam.use(me); show(3);
            });
          });
        });
      }).catch(err);
    };
    // 3 the location: taken for the prayer times (kept where «تنبيه الصلاة» keeps its place, and set to follow the phone)
    var locStep = function () {
      body.innerHTML = head(L.locT, L.locH) + '<div class="wl-btns"><button type="button" class="wl-go">' + esc(L.locY) + '</button><button type="button" class="wl-b wl-guest wl-no">' + esc(L.no) + '</button></div>';
      body.querySelector('.wl-no').onclick = function () { show(4); };
      body.querySelector('.wl-go').onclick = function () {
        var b = this; b.disabled = true;
        var got = function (lat, lng) {
          try { var c = JSON.parse(get('lt_palarm') || '{}'); c.lat = lat; c.lng = lng; c.auto = 1; put('lt_palarm', JSON.stringify(c)); } catch (e) {}
          show(4);
        };
        var web = function () {
          if (!navigator.geolocation) return show(4);
          navigator.geolocation.getCurrentPosition(function (q) { got(q.coords.latitude, q.coords.longitude); }, function () { show(4); }, { timeout: 15000, maximumAge: 1800000 });
        };
        nat('locate').then(function (r) { if (r && r.lat != null) got(r.lat, r.lng); else web(); }, function (e) { if (/denied/.test(String(e && e.message || e))) return show(4); web(); });
      };
    };
    // 4 the notifications: the phone's own question comes only after «السماح», so the reason is read first
    var ntStep = function () {
      var ask = function () {
        body.innerHTML = head(L.ntT, L.ntH) + '<div class="wl-btns"><button type="button" class="wl-go">' + esc(L.ntY) + '</button><button type="button" class="wl-b wl-guest wl-no">' + esc(L.no) + '</button></div>';
        body.querySelector('.wl-no').onclick = function () { show(5); };
        body.querySelector('.wl-go').onclick = function () {
          this.disabled = true;
          nat('notesRequest').catch(function () { return window.Notification && Notification.requestPermission ? Notification.requestPermission() : null; })
            .then(function () { show(5); }, function () { show(5); });
        };
      };
      nat('notesStatus').then(function (n) { if (n && n.auth === 'authorized') show(5); else ask(); }, function () {
        if (window.Notification && Notification.permission === 'granted') show(5); else ask();
      });
    };
    var s = +get(STEP) || 1;
    show(s >= 1 && s <= 4 ? s : 1);
  }
  window.LtWelcome = { start: start };
})();
