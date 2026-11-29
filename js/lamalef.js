/* Lam-alef with its marks (لَا ، لَّا ، لِإ …) in the site's letters (Tajawal, Cairo …): those fonts do not join lam and
   alef when a mark sits between them in the text, so «لَا» shows as a lam and a separate alef (the owner, Nov 29 2026:
   «ملاحظة إملائية (اللام والألف) يجب معالجتها في كل الموقع ومواده»).
   The mark is moved after the alef as the text is shown — «لاَ» — and the font then draws the joined lam-alef with
   its mark over it. Only what is shown changes: the data stay as they are, and the Quran's own text (in its Mushaf
   fonts, which join them rightly) is never touched. */
(function () {
  if (window.__ltLamAlef) return; window.__ltLamAlef = 1;
  var PAT = /ل([ً-ْٰ]+)([اأإآ])/g, TEST = /ل[ً-ْٰ]+[اأإآ]/;
  var QURAN = /hafs|qpc|uthman|quran|kfgq/i;
  var fontOk = function (el) {
    for (var e = el; e && e.nodeType === 1; e = e.parentElement) {
      var t = e.tagName; if (t === 'SCRIPT' || t === 'STYLE' || t === 'TEXTAREA' || t === 'INPUT') return false;
      if (e.isContentEditable) return false;
    }
    try { return !QURAN.test(getComputedStyle(el).fontFamily.split(',')[0]); } catch (x) { return false; }
  };
  var fixNode = function (n) {
    var v = n.nodeValue; if (!v || !TEST.test(v)) return;
    var p = n.parentElement; if (!p || !fontOk(p)) return;
    var w = v.replace(PAT, 'ل$2$1'); if (w !== v) n.nodeValue = w;
  };
  var walk = function (root) {
    if (!root) return;
    if (root.nodeType === 3) return fixNode(root);
    if (root.nodeType !== 1 || !TEST.test(root.textContent || '')) return;
    var it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null), n, list = [];
    while ((n = it.nextNode())) if (TEST.test(n.nodeValue)) list.push(n);
    list.forEach(fixNode);
  };
  var queue = [], sched = false;
  var flush = function () { sched = false; var q = queue; queue = []; q.forEach(walk); };
  var start = function () {
    walk(document.body);
    new MutationObserver(function (ms) {
      ms.forEach(function (m) {
        if (m.type === 'characterData') queue.push(m.target);
        else for (var i = 0; i < m.addedNodes.length; i++) queue.push(m.addedNodes[i]);
      });
      if (!sched && queue.length) { sched = true; (window.requestAnimationFrame || setTimeout)(flush); }
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
