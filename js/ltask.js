/* In-page questions and notices, in the site's own look (the owner, Nov 29 2026: «اجعله داخل الشاشة بحسب تصميم
   الموقع») — in place of the browser's confirm(), prompt() and alert(), which the browser draws in its own grey box, in
   the phone's language, and which Safari lets a visitor block for good.

   LtAsk.confirm(text, {ok, danger}) -> Promise<true|false>   (danger: the red button, for deleting)
   LtAsk.code(text)                  -> Promise<string|null>  (a code: digits, hidden as typed; null if he closed it)
   LtAsk.text(text, {ok, danger})    -> Promise<string|null>  (a word he types, e.g. a name to confirm a deletion)
   LtAsk.alert(text)                 -> Promise               (a notice with one button)
   LtAsk.choose(text, {ok, no})      -> Promise<'ok'|'no'|null> (two answers of its own; null if he closed it)
   LtAsk.copy(text, value)           -> Promise               (a link or text he can select and copy)
   The buttons are in the page's language (the <html lang>). A close (×) at the top, and Escape, cancel. */
(function () {
  if (window.LtAsk) return;
  var T = {
    ar: { ok: 'متابعة', yes: 'نعم، احذف', no: 'إلغاء', done: 'حسنًا', copy: 'نسخ', copied: 'نُسخ ✓', close: 'إغلاق' },
    ur: { ok: 'جاری رکھیں', yes: 'ہاں، حذف کریں', no: 'منسوخ', done: 'ٹھیک ہے', copy: 'کاپی', copied: 'کاپی ہو گیا ✓', close: 'بند کریں' },
    en: { ok: 'Continue', yes: 'Yes, delete', no: 'Cancel', done: 'OK', copy: 'Copy', copied: 'Copied ✓', close: 'Close' },
    fr: { ok: 'Continuer', yes: 'Oui, supprimer', no: 'Annuler', done: 'D’accord', copy: 'Copier', copied: 'Copié ✓', close: 'Fermer' },
    es: { ok: 'Continuar', yes: 'Sí, borrar', no: 'Cancelar', done: 'De acuerdo', copy: 'Copiar', copied: 'Copiado ✓', close: 'Cerrar' },
    ru: { ok: 'Продолжить', yes: 'Да, удалить', no: 'Отмена', done: 'Хорошо', copy: 'Копировать', copied: 'Скопировано ✓', close: 'Закрыть' }
  };
  var lang = function () { var l = (document.documentElement.getAttribute('lang') || 'ar').slice(0, 2); return T[l] ? l : 'ar'; };
  var L = function () { return T[lang()]; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

  var CSS = '.lta{position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;padding:16px 12px;background:rgba(27,42,58,.45);}' +
    '.lta-box{position:relative;width:100%;max-width:400px;max-height:88vh;overflow-y:auto;box-sizing:border-box;background:#FFFDF7;border:1px solid #e2d3a4;border-radius:16px;padding:22px 16px 14px;color:#1b2a3a;font-family:inherit;box-shadow:0 12px 40px rgba(0,0,0,.25);}' +
    '.lta-box.danger{border-color:#e8b9ae;background:#fbebeb;}' +
    '.lta-x{position:absolute;top:6px;inset-inline-end:6px;width:34px;height:34px;border:0;border-radius:10px;background:none;color:#6b6250;font-size:1.3rem;line-height:1;cursor:pointer;}' +
    '.lta-t{margin:0 0 12px;padding-inline-end:24px;font-size:.98rem;line-height:1.9;white-space:pre-line;}' +
    '.lta-in{display:block;width:100%;box-sizing:border-box;min-height:46px;border-radius:14px;border:1px solid #d9c88f;background:#fff;padding:0 12px;font:inherit;font-size:16px;color:#1b2a3a;margin-bottom:12px;text-align:center;letter-spacing:.2em;}' +
    '.lta-in.url{letter-spacing:0;text-align:start;direction:ltr;}' +
    '.lta-b{display:flex;gap:8px;}' +
    '.lta-ok{flex:1;min-height:46px;border-radius:14px;border:0;background:#2f6b45;color:#fff;font:inherit;font-weight:700;font-size:1rem;cursor:pointer;}' +
    '.lta-ok.red{background:#b3412f;}' +
    '.lta-no{min-height:46px;border-radius:14px;border:1px solid #d9c88f;background:#fff;color:#1b2a3a;font:inherit;padding:0 16px;cursor:pointer;}';
  var styled = false;
  function style() { if (styled) return; styled = true; var s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); }

  // one box: text, an optional field, the buttons; resolves with what he chose
  function open(o) {
    style();
    return new Promise(function (resolve) {
      var l = L(), wrap = document.createElement('div');
      wrap.className = 'lta'; wrap.setAttribute('dir', lang() === 'ar' || lang() === 'ur' ? 'rtl' : 'ltr');
      wrap.innerHTML = '<div class="lta-box' + (o.danger ? ' danger' : '') + '" role="dialog" aria-modal="true">' +
        '<button type="button" class="lta-x" aria-label="' + esc(l.close) + '">×</button>' +
        '<p class="lta-t">' + esc(o.text) + '</p>' +
        (o.field ? '<input class="lta-in' + (o.field === 'url' ? ' url' : '') + '" ' + (o.field === 'code' ? 'type="password" inputmode="numeric" autocomplete="off" maxlength="12"' : o.field === 'text' ? 'type="text" autocomplete="off" style="letter-spacing:0"' : 'type="text" readonly') + '>' : '') +
        '<div class="lta-b"><button type="button" class="lta-ok' + (o.danger ? ' red' : '') + '">' + esc(o.ok) + '</button>' +
        (o.no ? '<button type="button" class="lta-no">' + esc(o.no) + '</button>' : '') + '</div></div>';
      document.body.appendChild(wrap);
      var inp = wrap.querySelector('.lta-in'), okB = wrap.querySelector('.lta-ok');
      if (inp && o.value != null) inp.value = o.value;
      var end = function (v) { document.removeEventListener('keydown', key, true); wrap.remove(); resolve(v); };
      var key = function (e) { if (e.key === 'Escape') { e.preventDefault(); end(o.cancel); } else if (e.key === 'Enter' && (o.field === 'code' || o.field === 'text')) { e.preventDefault(); okB.click(); } };
      document.addEventListener('keydown', key, true);
      wrap.querySelector('.lta-x').onclick = function () { end(o.cancel); };
      if (wrap.querySelector('.lta-no')) wrap.querySelector('.lta-no').onclick = function () { end(o.noVal !== undefined ? o.noVal : o.cancel); };
      wrap.onclick = function (e) { if (e.target === wrap) end(o.cancel); };
      okB.onclick = function () { end(o.pick ? o.pick(inp, okB) : true); };
      setTimeout(function () { if (inp) { inp.focus(); if (o.field === 'url') inp.select(); } else okB.focus(); }, 30);
    });
  }

  window.LtAsk = {
    confirm: function (text, o) {
      o = o || {}; var l = L();
      return open({ text: text, ok: o.ok || (o.danger ? l.yes : l.ok), no: l.no, danger: !!o.danger, cancel: false });
    },
    code: function (text) {
      var l = L();
      return open({ text: text, field: 'code', ok: l.ok, no: l.no, cancel: null, pick: function (inp) { return inp.value; } });
    },
    text: function (text, o) {
      o = o || {}; var l = L();
      return open({ text: text, field: 'text', ok: o.ok || (o.danger ? l.yes : l.ok), no: l.no, danger: !!o.danger, cancel: null, pick: function (inp) { return inp.value; } });
    },
    // two answers of its own, and the close: 'ok' | 'no' | null
    choose: function (text, o) {
      o = o || {};
      return open({ text: text, ok: o.ok, no: o.no, danger: !!o.danger, cancel: null, pick: function () { return 'ok'; }, noVal: 'no' });
    },
    alert: function (text) { return open({ text: text, ok: L().done, cancel: undefined }); },
    copy: function (text, value) {
      var l = L();
      return open({ text: text, field: 'url', value: value, ok: l.copy, no: l.close, cancel: undefined, pick: function (inp) {
        inp.select(); try { document.execCommand('copy'); } catch (e) {}
        return undefined;
      } });
    }
  };
})();
