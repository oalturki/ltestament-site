/* Live recitation check (التسميع الحي) — the engine, shared by the Mushaf page and the tasmee page.
   The microphone is read here; each stretch of recitation (from a pause to the next) is sent in pieces about every
   second to the recitation service (asr-space/, POST /live), which lines what it heard up with the words expected
   from the reader's place on. The page is told, word by word, what was heard: tentatively while the stretch goes on,
   for good when it ends. A passage may run over several surahs ("parts"); the engine goes from one to the next.

   var L = LiveRecite({
     api, parts: [{s, a, b}],                     // surah, first and last ayah of each part, in order
     onWord(p, w, cls)                            // w = {k, ayah, i, text, skip}; cls: 'ti' (heard, not final) | 'ok' | 'fixed' | 'wrong' | 'missing' (skip: passed over)
     onClear(p)                                   // drop the tentative marks of part p
     onCursor(p, k, begun)                        // the next word expected; begun: false until the reader's place on the page is known
     onPartDone(p), onDone()                      // a part / the whole passage recited
     onLevel(x)                                   // 0..1, the voice level (to show that it hears)
     onOther(p, w, text)                          // optional: words not from the Quran were heard; say it again from w
     onUnclear(p)                                 // optional: a stretch was said but nothing of the passage could be made out
     hadr() -> bool                               // optional: «تسميع الحدر» — a fast recitation without pauses: the sound sent every second, the words told as found (POST /hadr)
     rawMic() -> bool, fullRate() -> bool          // optional: the microphone uncleaned; the measured verses sent at its own rate
     autoGain() -> bool                           // optional: a gain of our own, set between stretches (the raw microphone has none)
     measure() -> bool, onMeasure(p, s, d, coming)  // optional: whole verses measured for the masters' standard (POST /measure); coming: one was just sent
     onState(s, detail)                           // 'mic' | 'listening' | 'stopped' | 'paused' (the page left) | 'denied' | 'lost' | 'error' | 'waking'
     say(p, w) -> Promise                         // optional: the reciter says the word (the engine stops listening meanwhile)
     correct() -> bool, onFix(p, from, w, n)      // optional: «تصحيح التلاوة» — a word read wrong: he reads again from the reciter's
                                                  // stop before it (from); n: the times this word went wrong (1, 2, 3)
   });
   L.pass()                                       // «تصحيح التلاوة»: the reader goes on past the word he was asked to read again
   L.start(); L.stop(); L.setParts(parts) (a new passage, keeps the microphone)
   With o.input = {rate} it hears a recording instead: L.feed(float32 block) (the test-set measure, /record/eval/) */
(function () {
  var MARK = /^[ۖ-ۭ]+$/;
  var texts = {};
  function surahText(s) {
    if (!texts[s]) texts[s] = fetch('/data/text-simple/' + s + '.json').then(function (r) { return r.json(); });
    return texts[s];
  }
  // «يا» stands apart in this text and is joined to the next word in the Mushaf: the word's number in the Mushaf
  var YA = /^(و?يا|ها)$/;
  function sk(w) { return w.replace(/[ً-ٰٟۖ-ۭـ]/g, '').replace(/[أإآٱ]/g, 'ا'); }
  function mushafNo(ayahWords, i) { var n = 1; for (var j = 0; j < i; j++) if (!YA.test(sk(ayahWords[j]))) n++; return n; }

  // a 16-bit mono WAV at 16 kHz (what the recognisers take), or at the microphone's own rate (out = rate: nothing
  // above 8 kHz is lost — the masters' standard measures the sound itself, and the hiss of س ص ز lies up there)
  function wav16(chunks, rate, out) {
    out = out || 16000;
    var len = 0; chunks.forEach(function (c) { len += c.length; });
    var all = new Float32Array(len), o = 0; chunks.forEach(function (c) { all.set(c, o); o += c.length; });
    var ratio = rate / out, n = Math.floor(len / ratio), pcm = new Int16Array(n);
    for (var i = 0; i < n; i++) {
      var a = Math.floor(i * ratio), b = Math.min(len, Math.floor((i + 1) * ratio)), s = 0;
      for (var j = a; j < b; j++) s += all[j];
      pcm[i] = Math.max(-32768, Math.min(32767, s / Math.max(1, b - a) * 32767));
    }
    var buf = new ArrayBuffer(44 + n * 2), d = new DataView(buf);
    var w = function (o2, s2) { for (var k = 0; k < s2.length; k++) d.setUint8(o2 + k, s2.charCodeAt(k)); };
    w(0, 'RIFF'); d.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); d.setUint32(16, 16, true);
    d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, out, true); d.setUint32(28, out * 2, true);
    d.setUint16(32, 2, true); d.setUint16(34, 16, true); w(36, 'data'); d.setUint32(40, n * 2, true);
    new Int16Array(buf, 44).set(pcm);
    return new Blob([buf], { type: 'audio/wav' });
  }

  // the microphone is let go as soon as listening stops, as in other apps (the owner, Nov 29 2026: the permission is
  // given once in the settings, so a new start does not ask again)
  // raw: the sound as the microphone gives it — no noise suppression, no automatic level, no echo cancelling. The
  // phone's cleaning can cut the faint tail of a ghunna and flatten the burst of a qalqala; for measuring tajweed the
  // sound itself is wanted (the owner, Dec 1 2026: the inputs are ours to choose, from the start)
  var MIC = null, micT = 0;
  function getMic(raw) {
    clearTimeout(micT);
    raw = !!raw;
    if (MIC && MIC.__raw === raw && MIC.getAudioTracks().some(function (t) { return t.readyState === 'live'; })) return Promise.resolve(MIC);
    if (MIC) { MIC.getTracks().forEach(function (t) { t.stop(); }); MIC = null; }
    return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: !raw, noiseSuppression: !raw, autoGainControl: !raw } })
      .then(function (m) { m.__raw = raw; MIC = m; return m; });
  }
  function dropMic() {
    clearTimeout(micT); if (MIC) { MIC.getTracks().forEach(function (t) { t.stop(); }); MIC = null; }
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
  }
  function releaseMic() { dropMic(); }
  // the microphone serves only the page while it is in front: hidden (another app or tab, the screen locked), it is
  // let go at once — the recitation waits and goes on when the page is back; the page closed, it is let go for good
  document.addEventListener('visibilitychange', function () { if (document.hidden) dropMic(); });
  window.addEventListener('pagehide', dropMic);

  var warmT = 0;
  function warm(api) { if (Date.now() - warmT < 20000) return; warmT = Date.now(); fetch(api + '/live', { cache: 'no-store' }).catch(function () {}); }

  function LiveRecite(o) {
    var API = o.api || 'https://ltestament-tasmee.hf.space';
    var noop = function () {};
    ['onWord', 'onClear', 'onCursor', 'onPartDone', 'onDone', 'onLevel', 'onState'].forEach(function (k) { if (!o[k]) o[k] = noop; });
    var parts = [], P = 0, R = null, actx = null;

    // a passage already begun in this session (the reader turned to another page and came back) goes on where it was
    var seen = {};
    function loadParts(list) {
      parts = list.map(function (x) {
        var key = x.s + ':' + x.a + ':' + x.b;
        return seen[key] || (seen[key] = { s: x.s, a: x.a, b: x.b, words: [], pos: 0, ready: null });
      });
      P = 0;
      while (P + 1 < parts.length && parts[P].ready && parts[P].pos >= parts[P].words.length) P++;
      parts.forEach(function (pt) {
        if (pt.ready) return;
        pt.ready = surahText(pt.s).then(function (t) {
          var k = 0;
          for (var a = pt.a; a <= pt.b; a++) {
            var ws = (t[a - 1] || '').split(' ').filter(function (w) { return w && !MARK.test(w); });
            ws.forEach(function (w, i) { pt.words.push({ k: k++, ayah: a, i: i, n: mushafNo(ws, i), text: w }); });
          }
        });
      });
    }
    // a session going on after a pause (the page left and come back to, or the Mushaf restarted for the microphone):
    // each passage it had begun is given back — his place in it, and every word recited with its mark — so he goes on
    // from where he was and the verses before it are not taken for verses passed over (the owner, Dec 6 2026)
    (o.resume || []).forEach(function (r) {
      var key = r.s + ':' + r.a + ':' + r.b;
      if (!seen[key]) seen[key] = { s: r.s, a: r.a, b: r.b, words: [], pos: 0, ready: null };
      seen[key].__resume = r;
    });
    loadParts(o.parts || []);
    Object.keys(seen).forEach(function (key) {
      var pt = seen[key], r = pt.__resume; if (!r) return;
      delete pt.__resume;
      if (!pt.ready) pt.ready = surahText(pt.s).then(function (t) {
        var k = 0;
        for (var a = pt.a; a <= pt.b; a++) {
          var ws = (t[a - 1] || '').split(' ').filter(function (w) { return w && !MARK.test(w); });
          ws.forEach(function (w, i) { pt.words.push({ k: k++, ayah: a, i: i, n: mushafNo(ws, i), text: w }); });
        }
      });
      pt.ready = pt.ready.then(function () {
        pt.pos = Math.min(r.pos || 0, pt.words.length); pt.started = !!r.started || pt.pos > 0;
        Object.keys(r.done || {}).forEach(function (k) {
          var w = pt.words[+k], d = r.done[k]; if (!w) return;
          w.done = d[0]; if (d[1]) w.was = true; if (d[2]) w.skip = true; if (d[3]) w.heard = d[3];
        });
        var i = parts.indexOf(pt);
        if (i >= 0) pt.words.forEach(function (w) { if (w.done) o.onWord(i, w, w.done, true); });
        if (i === P) cursor();
      });
    });

    function cursor() {
      var pt = parts[P]; if (!pt || !R) return;
      var k = pt.pos; if (!(o.free && o.free())) while (k < pt.words.length && pt.words[k].ti) k++;
      o.onCursor(P, k < pt.words.length ? pt.words[k] : null, parts.some(function (x) { return x.started || x.pos > 0; }));
    }
    function send(seg, final, again) {
      var pt = parts[P], fd = new FormData(), from = seg.sent || 0;
      fd.append('audio', wav16(seg.slice(from), R.rate), 'a.wav');
      fd.append('sid', seg.sid); fd.append('append', from > 0 ? 'true' : 'false');
      seg.sent = seg.length;
      fd.append('surah', pt.s); fd.append('start', pt.a); fd.append('end', pt.b);
      fd.append('pos', pt.pos); fd.append('final', final ? 'true' : 'false');
      if (!pt.started && pt.pos === 0) fd.append('seek', 'true');   // nothing recited yet: he may begin anywhere
      var lv = 'normal'; try { lv = localStorage.getItem('lt_live_level') || 'normal'; } catch (e) {}
      fd.append('level', lv);                                      // how strict the check is (easy / normal / strict)
      R.busy = true;
      var myP = P, myE = pt.epoch || 0;
      return fetch(API + '/live', { method: 'POST', body: fd }).then(function (x) {
        // the service does not have this stretch's beginning (restarted, or a piece was lost): send it whole, once
        if (x.status === 409 && !again) { seg.sent = 0; return send(seg, final, true).then(function (r) { r.__again = 1; return r; }); }
        if (!x.ok) return x.text().then(function (t) { throw new Error(x.status + ' ' + t); });
        return x.json();
      }).then(function (res) { if (res.__again) return res; R && (R.busy = false); res.part = myP; res.epoch = myE; return res; },
        function (e) { R && (R.busy = false); seg.sent = 0; throw e; });
    }
    function interim(res) {
      // while a stretch goes on: show the words already heard right, never fewer than already shown (no flicker)
      var pt = parts[res.part]; if (!pt || res.part !== P) return;
      if ((res.epoch || 0) !== (pt.epoch || 0)) return;
      sought(pt, res);
      if (res.pos !== pt.pos) return;
      // only the words heard right one after another from the reader's place: a word is never shown before it was
      // said (other words heard, or a word not yet clear, stop it — the end of the stretch judges them)
      var far = pt.tiTo || -1, st = {};
      res.words.forEach(function (x) { st[x.k] = x.status; });
      for (var k0 = Math.max(pt.pos, far + 1); st[k0] === 'ok'; k0++) far = k0;
      pt.tiTo = far;
      for (var k = pt.pos; k <= far && k < pt.words.length; k++) {
        var w = pt.words[k];
        if (!w.done && !w.ti) { w.ti = true; o.onWord(P, w, 'ti'); }
      }
      cursor();
    }
    // the reader began further on: the passage goes on from where he began
    function sought(pt, res) {
      if (res.sought && !pt.started && pt.pos === 0) { pt.pos = res.sought; pt.started = true; if (o.onSought) o.onSought(P, pt.words[res.sought]); }
    }
    // the reader began in another surah of the page (the page opens on the end of one surah and he begins the next):
    // nothing recited yet anywhere, and what was heard is not the passage's first surah — look for it in the other
    // surahs of the page; found, the passage starts there (the surahs before it set aside) and the stretch is heard
    // again against it. Before this the whole page was «not clear» to him (the owner, Dec 1 2026)
    function rehome(res) {
      if (!R || R.rehomed === res.chunks || !res.chunks || !res.heard) return false;
      if (parts.some(function (x) { return x.started || x.pos > 0; })) return false;
      var hs = res.heard.split(/\s+/).filter(Boolean).map(sk).filter(function (w) { return w !== sk('بسم') && w; });
      var bas = ['بسم', 'الله', 'الرحمن', 'الرحيم'].map(sk);
      while (hs.length && bas.indexOf(hs[0]) >= 0) hs.shift();
      if (!hs.length) return false;
      var want = Math.min(3, hs.length), hits = [];
      parts.forEach(function (x, q) {
        var ws = x.words.map(function (w) { return sk(w.text); });
        for (var k = 0; k + want <= ws.length; k++) {
          var ok = true; for (var j = 0; j < want; j++) if (ws[k + j] !== hs[j]) { ok = false; break; }
          if (ok) hits.push({ q: q, k: k });
        }
      });
      if (hits.length !== 1 || (want === 1 && hs[0].length < 4)) return false;
      var h = hits[0];
      if (h.q === 0 && h.k === 0) return false;
      for (var q = 0; q < h.q; q++) { parts[q].pos = parts[q].words.length; parts[q].started = true; }
      P = h.q; parts[P].pos = h.k; parts[P].started = true;
      R.rehomed = res.chunks;
      var c = res.chunks; c.sent = 0; c.sid = Math.random().toString(36).slice(2) + Date.now().toString(36);
      R.queue.unshift(c);
      if (o.onSought) o.onSought(P, parts[P].words[h.k]);
      cursor();
      return true;
    }
    // the reader went on past what was heard (a word missed while the page sounded a tone, or a stretch not caught):
    // what he says now is clearly further on — later in this surah, or in a surah after it. The following goes there;
    // the words between are «not heard» — neither right nor wrong, we know nothing of them — shown so and in the
    // summary (the owner, Dec 2 2026). The stretch is heard again from there
    function ahead(res) {
      if (!R || R.rehomed === res.chunks || !res.chunks || !res.heard) return false;
      // the first hearing only (after «‖» comes a second one, prompted with the words expected here — it leans to them)
      var hs = res.heard.split('‖')[0].split(/\s+/).filter(Boolean).map(sk).filter(function (w) { return w; });
      var bas = ['بسم', 'الله', 'الرحمن', 'الرحيم'].map(sk);
      while (hs.length && bas.indexOf(hs[0]) >= 0) hs.shift();
      if (hs.length < 3) return false;
      // any three words in a row heard rightly, found at one place only further on; the stretch began that many words
      // before them (a word or two at its start may have been misheard)
      var h = null;
      for (var i = 0; i + 3 <= hs.length && !h; i++) {
        var hits = [];
        for (var q = P; q < parts.length; q++) {
          var x = parts[q], ws = x.words.map(function (w) { return sk(w.text); });
          for (var k = q === P ? x.pos + 1 : 0; k + 3 <= ws.length; k++) {
            if (ws[k] === hs[i] && ws[k + 1] === hs[i + 1] && ws[k + 2] === hs[i + 2]) hits.push({ q: q, k: k });
          }
        }
        if (hits.length === 1) {
          h = hits[0];
          var lo = h.q === P ? parts[P].pos : 0;
          h.k = Math.max(lo, h.k - i);
        }
      }
      if (!h || (h.q === P && h.k <= parts[P].pos)) return false;
      for (var q2 = P; q2 <= h.q; q2++) {
        var pt = parts[q2], to = q2 === h.q ? h.k : pt.words.length;
        for (var j = pt.pos; j < to; j++) { var w = pt.words[j]; if (!w.done) { w.done = 'unclear'; o.onWord(q2, w, 'unclear'); } }
        pt.pos = to; pt.started = true; pt.pend = null;
        if (q2 < h.q) o.onPartDone(q2);
      }
      P = h.q;
      R.rehomed = res.chunks;
      var c = res.chunks; c.sent = 0; c.sid = Math.random().toString(36).slice(2) + Date.now().toString(36);
      R.queue.unshift(c);
      cursor();
      return true;
    }
    function commit(res) {
      var pt = parts[res.part]; if (!pt || res.part !== P) return;
      if ((res.epoch || 0) !== (pt.epoch || 0)) return;   // sent before the reader chose to say a verse again (restartAt)
      // asked to say a word again, what he said was kept aside (the owner, Dec 2 2026: «يسجل في الخلفية؛ فإن أعاد ولو
      // بعد ثوانٍ يمسح ويعتمد الجديد، وإن استمر اعتمد ما سجل»). The next stretch tells which: said again from the
      // word (or before it) -> the new one counts, as usual; carried on past it -> what was kept counts, and this
      // stretch is heard again from where that leaves him
      if (pt.pend) {
        var pd = pt.pend; pt.pend = null;
        // said again = a word from there on clearly said (right or wrong). «Not made out» there proves nothing: the
        // service, told to listen from that word, calls what it cannot match «unclear» — taken for a repeat, it asked
        // again and again while he went on (Dec 2 2026, five times in one passage)
        var first = res.words.filter(function (x) { return x.k >= pd.from && (x.status === 'ok' || x.status === 'wrong'); })[0];
        if (!first || first.k > pd.k) {
          o.onClear(P);
          var errs0 = mark(pt, pd.words, pd.from);
          pt.pos = Math.max(pt.pos, pd.next);
          cursor();
          if (errs0.length && o.say && R && !pd.fix) { R.mute = true; Promise.resolve(o.say(P, errs0[0])).catch(noop).then(function () { setTimeout(function () { if (R) R.mute = false; }, 250); }); }
          partDone(pt);
          if (res.chunks && R) { res.chunks.sent = 0; R.queue.unshift(res.chunks); }
          return;
        }
      }
      if ((res.unclear || !res.words.length) && rehome(res)) return;
      // nothing here heard rightly (only «not made out», wrong or missing) while the words heard stand further on
      if (!res.words.some(function (x) { return x.k >= pt.pos && x.status === 'ok'; }) && ahead(res)) return;
      if (o.onResult) o.onResult(res);                    // optional: each stretch as the service judged it (the measure keeps it)
      if (res.unclear && o.onUnclear) o.onUnclear(res.part);  // a whole stretch said, nothing of the passage made out: «say it again, clearer»
      sought(pt, res);
      if (res.words.length) pt.started = true;
      pt.words.forEach(function (w) { w.ti = false; });
      pt.tiTo = -1;
      o.onClear(P);
      var errs = [];
      // words said that are not the Quran at all (someone else talking, or the reader saying something else): not a
      // mistake yet — the page asks him to say it again from that word. The second time at the same word, it counts.
      var oth = res.other, again = oth && !(pt.otherAt = pt.otherAt || {})[oth.k];
      if (again) { pt.otherAt[oth.k] = 1; res.words = res.words.filter(function (x) { return x.k < oth.k; }); res.next = oth.k; }
      var pos0 = pt.pos;
      // a word not clearly heard: as in a halaqa, neither let pass nor called wrong — he says it again, from where he
      // paused before it (the stretch's first word: stretches are cut at his pauses), or from the recorded reciter's
      // stop before it when the page knows it. Only where the page asks for it (o.againUnclear):
      // the measure on the test set judges the recording as it is
      var askAt = null, unc = !again && o.againUnclear && res.words.filter(function (x) { return x.status === 'unclear' && x.k >= pos0; })[0];
      if (unc) {
        // asked again up to twice: a word is shown only once it was heard clearly (shown, the words after it could
        // tell him what he did not remember — the owner, Nov 2026). The third time it is shown, «not made out»
        pt.uncAt = pt.uncAt || {};
        if ((pt.uncAt[unc.k] || 0) < 2) {
          pt.uncAt[unc.k] = (pt.uncAt[unc.k] || 0) + 1;
          var ks = res.words.map(function (x) { return x.k; }).filter(function (k) { return k >= pos0; });
          // from the recorded reciter's stop before the word (the page knows his phrases: o.againFrom -> a word's k);
          // else from the reader's own pause (the stretch's first word)
          var fk = o.againFrom ? o.againFrom(P, pt.words[unc.k], { s: pt.s, words: pt.words }) : null;
          askAt = { from: fk != null && fk <= unc.k ? fk : Math.min.apply(null, ks), k: unc.k };
          pt.pend = { from: askAt.from, k: unc.k, next: res.next, words: res.words.filter(function (x) { return x.k >= askAt.from; }) };
          // the words heard before that stop are kept (judged as usual); he says it again from the stop
          res.words = res.words.filter(function (x) { return x.k < askAt.from; }); res.next = askAt.from;
          if (askAt.from < pt.pos) pt.pos = askAt.from;   // the stop is further back than where he had reached: back to it
        }
      }
      // «تصحيح التلاوة» (the owner, Dec 19 2026): a word read wrong is not let pass at once — as a teacher does, the first
      // time an alert and he reads it again (from the recorded reciter's stop before it, the words after it held back);
      // the second time the reciter's phrase is heard (the page plays it, the microphone muted); the third time he may
      // go on (L.pass). The fourth, it stands as a mistake and the reading goes on. The word keeps its first mistake
      // (w.was): read right later, it is «corrected by reading it again»
      var fixAt = null;
      if (!askAt && !again && o.correct && o.correct()) {
        var bad = res.words.filter(function (x) { return (x.status === 'wrong' || x.status === 'missing') && x.k >= pos0 && !x.skip; })[0];
        pt.fixN = pt.fixN || {}; pt.passAt = pt.passAt || {};
        if (bad && !pt.passAt[bad.k] && (pt.fixN[bad.k] || 0) < 3) {
          var nf = pt.fixN[bad.k] = (pt.fixN[bad.k] || 0) + 1;
          var ks2 = res.words.map(function (x) { return x.k; }).filter(function (k) { return k >= pos0; });
          var fk2 = o.againFrom ? o.againFrom(P, pt.words[bad.k], { s: pt.s, words: pt.words }) : null;
          var from2 = fk2 != null && fk2 <= bad.k ? fk2 : Math.min.apply(null, ks2);
          pt.words[bad.k].was = true;
          pt.words[bad.k].heard = bad.heard;
          pt.pend = { from: from2, k: bad.k, next: res.next, words: res.words.filter(function (x) { return x.k >= from2; }), fix: true };
          res.words = res.words.filter(function (x) { return x.k < from2; }); res.next = from2;
          if (from2 < pt.pos) pt.pos = from2;
          fixAt = { from: from2, k: bad.k, n: nf };
        }
      }
      errs = mark(pt, res.words, pos0);
      pt.pos = Math.max(pt.pos, res.next);
      cursor();
      if (fixAt && o.onFix) { o.onFix(P, pt.words[fixAt.from], pt.words[fixAt.k], fixAt.n); errs = []; }
      if (again && o.onOther) { o.onOther(P, pt.words[oth.k], oth.text); errs = []; }
      if (askAt && o.onAgain) { o.onAgain(P, pt.words[askAt.from], pt.words[askAt.k]); errs = []; }
      if (o.tajweed && o.tajweed()) tjCollect(pt, res, pos0, again || !!askAt);
      if (errs.length && o.say && R) {                     // the reciter says the first word that went wrong
        R.mute = true;
        Promise.resolve(o.say(P, errs[0])).catch(noop).then(function () { setTimeout(function () { if (R) R.mute = false; }, 250); });
      }
      partDone(pt);
    }
    // the words of a stretch, marked on the page (errs: the mistakes, for the reciter to say the first)
    function mark(pt, words, pos0) {
      var errs = [];
      words.forEach(function (x) {
        var w = pt.words[x.k]; if (!w) return;
        var was = w.done === 'wrong' || w.done === 'missing' || (!w.done && w.was);
        // said again (the reader went back over what he had recited): a mistake then put right counts as corrected;
        // a word already right stays as it was (not marked again, nor turned into a mistake)
        // (a word not clearly heard the first time and said again: now heard — it takes its true mark, right or wrong;
        // it was never judged, so nothing is «corrected». The owner, Dec 5 2026: the reader says such words again as he
        // does the ones he got wrong)
        // (a word «inferred» — all its sounds found but one, nothing else said in that one's place — is written, told
        // apart from a word matched, and like the word not heard takes its true mark when said again and heard)
        var unheard = (w.done === 'unclear' || w.done === 'inferred') && x.status !== 'unclear' && x.status !== w.done;
        if (x.k < pos0 && w.done && !unheard && !(was && (x.status === 'ok' || x.status === 'unclear' || x.status === 'inferred'))) return;
        if (x.status === 'ok') { w.done = was ? 'fixed' : 'ok'; o.onWord(P, w, w.done); }
        else if (x.status === 'unclear' || x.status === 'inferred') { w.done = was ? 'fixed' : x.status; o.onWord(P, w, w.done); }   // not clearly heard / inferred: not a mistake
        else { w.done = x.status; w.heard = x.heard; w.skip = !!x.skip; o.onWord(P, w, x.status); if (!x.skip || !errs.length) errs.push(w); }
      });
      return errs;
    }
    function partDone(pt) {
      if (pt.pos < pt.words.length) return null;
      o.onPartDone(P);
      if (P + 1 < parts.length) { P++; cursor(); return 'next'; }
      o.onDone(); return 'done';
    }
    // the tajweed Mushaf: the recitation of whole verses (from a verse's first word to its last, in one go or over a
    // few stretches) is sent on to be heard for its tajweed; what comes back is given to the page (o.onTajweed)
    function tjCollect(pt, res, pos0, again) {
      var ws = res.words.filter(function (x) { return x.k >= pos0; }).sort(function (a, b) { return a.k - b.k; });
      if (!ws.length || res.back || again || ws.some(function (x) { return x.skip; }) || !res.chunks) { pt.tj = null; return; }
      var first = pt.words[ws[0].k], last = pt.words[ws[ws.length - 1].k];
      if (!first || !last) { pt.tj = null; return; }
      if (pt.tj && first.k !== pt.tj.next) pt.tj = null;
      if (!pt.tj) { if (first.i !== 0) return; pt.tj = { a: first.ayah, chunks: [], secs: 0 }; }
      pt.tj.chunks = pt.tj.chunks.concat(res.chunks);
      pt.tj.secs += res.chunks.reduce(function (n, c) { return n + c.length; }, 0) / res.rate;
      pt.tj.next = last.k + 1; pt.tj.rate = res.rate;
      // a recitation without pauses at the verses' ends (a reciter played aloud, a reader who joins verses) gives
      // stretches that cross them: the verses gather until a stretch ends where a verse ends. The tajweed notes take
      // 28 seconds at most; the masters' standard cuts longer sound itself (/measure, up to 100 seconds here: the file stays under the service's 12 MB at 48 kHz) — before,
      // past 28 seconds all was dropped, and of the Duha played aloud 3 verses of 11 were measured (Dec 1 2026)
      var mqOn = o.measure && o.measure();
      if (pt.tj.secs > (mqOn ? 100 : 28)) { pt.tj = null; return; }
      var nx = pt.words[last.k + 1];
      if (nx && nx.ayah === last.ayah) return;              // the verse goes on in the next stretch
      var job = pt.tj, s = pt.s, p0 = parts.indexOf(pt); pt.tj = null;
      var wav = wav16(job.chunks, job.rate);
      if (job.secs <= 28) {
        var fd = new FormData();
        fd.append('audio', wav, 'a.wav');
        fd.append('surah', s); fd.append('ayah', job.a); fd.append('to', last.ayah); fd.append('lang', o.lang || 'ar');
        fetch(API + '/tajweed', { method: 'POST', body: fd }).then(function (x) { return x.ok ? x.json() : null; })
          .then(function (d) { if (d && o.onTajweed) o.onTajweed(p0, s, d); }).catch(noop);
      }
      // the masters' standard (the closing evaluation): the same verses measured — how long each madd and ghunna was
      // held. The page gathers the numbers verse by verse and asks for the evaluation when the reader stops
      if (mqOn) {
        var fd2 = new FormData();
        fd2.append('audio', o.fullRate && o.fullRate() && job.rate > 16000 ? wav16(job.chunks, job.rate, job.rate) : wav, 'a.wav'); fd2.append('surah', s); fd2.append('ayah', job.a); fd2.append('to', last.ayah);
        if (o.onMeasure) o.onMeasure(p0, s, { ayah: job.a, to: last.ayah }, true);   // one more on its way
        fetch(API + '/measure', { method: 'POST', body: fd2 }).then(function (x) { return x.ok ? x.json() : null; })
          .then(function (d) { if (o.onMeasure) o.onMeasure(p0, s, d || {}); }).catch(function () { if (o.onMeasure) o.onMeasure(p0, s, {}); });
      }
    }
    /* ---- «تسميع الحدر»: the reader does not pause, so nothing waits for a pause. The sound goes to the service about
       every second (only what is new); it looks for the sounds of the words due in the last few seconds and tells the
       words it found, which are marked at once. He stops (a second and a half of quiet, or the stop button): the last
       words, held until then in case their end was not yet said, are told. No tajweed, no «say it again» card, no
       reciter cutting in: the memorising alone, at his pace ---- */
    function hsend(final) {
      var h = R && R.h; if (!h) return;
      if (R.busy) { if (final) h.wantFinal = true; return; }
      var chunks = h.buf; h.buf = []; h.len = 0;
      if (!chunks.length && !final) return;
      if (final) h.wantFinal = false;
      var pt = parts[P]; if (!pt) return;
      var myP = P, myE = pt.epoch || 0, r0 = R;
      R.busy = true;
      pt.ready.then(function () {
        var fd = new FormData();
        fd.append('audio', wav16(chunks, r0.rate), 'a.wav');
        fd.append('sid', h.sid); fd.append('part', myP + '.' + myE); fd.append('inf', 'true');
        fd.append('surah', pt.s); fd.append('start', pt.a); fd.append('end', pt.b);
        fd.append('pos', pt.pos); fd.append('final', final ? 'true' : 'false');
        if (o.free && o.free()) fd.append('free', 'true');        // following: he is looked for anywhere on the page
        // a verse he chose to say again: the sound the service kept (his first saying of it) must not be heard as the new one
        if (h.fresh) { fd.append('fresh', 'true'); h.fresh = false; }
        return fetch(API + '/hadr', { method: 'POST', body: fd });
      }).then(function (x) {
        if (!x.ok) return x.text().then(function (t) { throw new Error(x.status + ' ' + t); });
        return x.json();
      }).then(function (res) {
        r0.busy = false;
        if (R !== r0) return;
        res.part = myP; res.epoch = myE; res.hadr = true;
        hcommit(res);
      }, function (e) { r0.busy = false; if (R === r0 && !r0.stopped) fail(e); })
        .then(function () { if (R === r0) hkick(); });
    }
    // what waits is sent: the last words when he has stopped, or the sound gathered while the service was answering
    function hkick() {
      var h = R && R.h; if (!h || R.busy) return;
      if (h.wantFinal) hsend(true);
      else if (h.len >= 1) hsend(false);
    }
    function hcommit(res) {
      var pt = parts[res.part]; if (!pt || res.part !== P) return;
      if ((res.epoch || 0) !== (pt.epoch || 0)) return;
      if (o.onResult) o.onResult(res);
      if (!res.words || !res.words.length) return;
      pt.started = true;
      // gone back to say again: the words told lie before his place and are judged as said again (mark); his place stays
      var errs = mark(pt, res.words, pt.pos);
      // following: his place is where he was last heard, behind or ahead (the owner, Dec 7 2026: «سواء كان سابق أو لاحق»)
      pt.pos = (o.free && o.free() && res.next != null) ? res.next : Math.max(pt.pos, res.next);
      cursor();
      // the alert on a mistake, as the reader chose — but his reading goes on: the microphone is not closed for it,
      // and the page gives a tone only, never the reciter's voice over his own (o.say's third argument)
      if (errs.length && o.say && R) Promise.resolve(o.say(P, errs[0], true)).catch(noop);
      partDone(pt);
    }
    function hblock(x, blk, rms, thr) {
      var h = R.h, loud = rms > thr && !R.mute;
      if (h.idle) {
        R.noise = R.noise * 0.95 + Math.min(rms, 0.05) * 0.05;
        h.pre.push(x); if (h.pre.length > 4) h.pre.shift();
        if (!loud) return;
        h.idle = false; h.quiet = 0; h.buf = h.buf.concat(h.pre); h.len += h.pre.length * blk; h.pre = [];
        return;
      }
      h.buf.push(x); h.len += blk;
      h.quiet = loud ? 0 : h.quiet + blk;
      if (h.quiet >= 1.5) { h.idle = true; h.quiet = 0; hsend(true); return; }
      if (h.len >= 1) hsend(false);
    }
    function pump() {
      if (R && R.h) { hkick(); return; }
      if (!R || R.busy) return;
      if (R.queue.length) {
        var c = R.queue.shift();
        var rate = R.rate;
        parts[P].ready.then(function () { return send(c, true); }).then(function (res) { res.chunks = c; res.rate = rate; return res; }).then(commit).catch(fail).then(pump);
        return;
      }
      if (R.speaking && R.seg.length && R.fresh) {
        R.fresh = false;
        parts[P].ready.then(function () { return send(R.seg, false); }).then(interim).catch(noop).then(pump);
      }
    }
    function clipOut() {
      var c = R && R.clip; if (!c) return;
      R.clip = null;
      var pt = parts[c.P];
      if (c.len < 1.5 || !pt) return;
      try { o.onClip({ s: pt.s, a: pt.a, b: pt.b, seconds: Math.round(c.len * 10) / 10, wav: wav16(c.chunks, R.rate), at: c.t0 }); } catch (e) {}
    }
    function fail(e) { var m = String(e && e.message || e); o.onState(/^503/.test(m) ? 'waking' : 'error', m); }

    function start() {
      if (R) return;
      if (o.input) { begin(o.input.rate); return; }        // a recording fed by the page (L.feed), not the microphone
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { o.onState('error', 'no microphone'); return; }
      warm(API);
      var AC = window.AudioContext || window.webkitAudioContext;
      // each session: the phone told it will record, then its own sound context and microphone, made inside the tap;
      // the stop closes both (see stop). The iPhone's dead second session (Dec 1 2026) came from the watch below
      // re-opening the microphone after a stop — not from the context — so nothing else is worked around here
      try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch (e) {}
      if (actx) { try { actx.close(); } catch (e) {} }      // (none left by a stopped session)
      actx = new AC();
      if (actx.state !== 'running') actx.resume();
      o.onState('mic');
      getMic(o.rawMic && o.rawMic()).then(function (stream) {
        var src = actx.createMediaStreamSource(stream), node = actx.createScriptProcessor(4096, 1, 1);
        begin(actx.sampleRate, src, node);
      }).catch(function () { o.onState('denied'); });
    }
    function begin(rate, src, node) {
      R = { node: node, src: src, rate: rate, seg: [], pre: [], speaking: false, quiet: 0, segLen: 0, input: !src,
            noise: 0.004, lvl: 0, busy: false, queue: [], fresh: false, mute: false, tick: 0,
            // the raw microphone has no automatic level: a voice far or soft comes in faint (5% was seen, Dec 1 2026) and
            // the following lost it. A gain of our own: one number for the whole sound, changed only between stretches
            // (never inside one), so every length and every shape the standard measures stays as it was said
            gain: 1, auto: !!(o.autoGain && o.autoGain()), pk: 0, t0: Date.now() };
      if (o.hadr && o.hadr()) R.h = { buf: [], len: 0, pre: [], idle: true, quiet: 0, wantFinal: false, sid: Math.random().toString(36).slice(2) + Date.now().toString(36) };
      LiveRecite.active = true;
      R.proc = function (ev) {
        if (!R) return;
        R.lastT = Date.now();
        var x = new Float32Array(ev.inputBuffer.getChannelData(0)), blk = x.length / R.rate;
        if (R.mute) x.fill(0);
        else { for (var iz = 0; iz < x.length; iz += 64) if (x[iz] !== 0) { R.lastLive = Date.now(); break; } }
        // a count before the reader begins (o.countdown seconds), from the moment the microphone truly gives sound: what
        // he says before it is not heard. The first words of a session came out wrong, said as the microphone was still
        // opening (the owner, Dec 6 2026)
        if (o.countdown && !R.input) {
          if (!R.goT) {
            if (!R.lastLive) return;
            R.goT = Date.now() + o.countdown * 1000; if (o.onCountdown) o.onCountdown(o.countdown);
          }
          if (Date.now() < R.goT) { R.lvl = 0; return; }
        }
        // the page's sound kept for the development set (o.onClip, the admin's own sessions, Dec 6 2026): as the
        // microphone gave it, before any gain of ours; given out per passage, and before 9 minutes (the store takes 10)
        if (o.onClip && !R.input && !R.mute && (!o.keepAudio || o.keepAudio())) {
          if (!R.clip || R.clip.P !== P) { clipOut(); R.clip = { P: P, chunks: [], len: 0, t0: Date.now() }; }
          R.clip.chunks.push(x); R.clip.len += blk;
          if (R.clip.len >= 540) clipOut();
        }
        if (R.auto) {
          var e0 = 0; for (var i0 = 0; i0 < x.length; i0++) e0 += x[i0] * x[i0];
          var r0 = Math.sqrt(e0 / x.length);
          R.pk = Math.max(r0, R.pk * Math.pow(0.5, blk / 3));        // the loudest of the last few seconds, as heard
          if (!R.speaking && R.pk > 0.0005) {                          // between stretches only: set the gain for what comes
            var want = Math.max(1, Math.min(24, 0.08 / R.pk));
            R.gain += (want - R.gain) * Math.min(1, blk / 1.5);
          }
          if (R.gain !== 1) for (var i1 = 0; i1 < x.length; i1++) x[i1] = Math.max(-1, Math.min(1, x[i1] * R.gain));
        }
        var e = 0; for (var i = 0; i < x.length; i++) e += x[i] * x[i];
        var rms = Math.sqrt(e / x.length), thr = Math.max(0.01, R.noise * 3.2);
        R.lvl = R.lvl * 0.6 + Math.min(1, rms / 0.12) * 0.4; o.onLevel(R.lvl);
        if (R.h) { hblock(x, blk, rms, thr); return; }
        if (!R.speaking) {
          R.noise = R.noise * 0.95 + Math.min(rms, 0.05) * 0.05;
          R.pre.push(x); if (R.pre.length > 4) R.pre.shift();
          if (rms > thr && !R.mute) {
            R.speaking = true; R.seg = R.pre.slice(); R.pre = []; R.quiet = 0; R.segLen = R.seg.length * blk;
            R.seg.sid = Math.random().toString(36).slice(2) + Date.now().toString(36); R.seg.sent = 0;
          }
          return;
        }
        R.seg.push(x); R.segLen += blk;
        R.quiet = rms > thr ? 0 : R.quiet + blk;
        // a stretch ends at a pause; a long one (read on without pausing) at the first short dip after 20 s — not cut
        // mid-word at a fixed length (that made a word into two wrong halves) — and at 28 s at most (the service takes 30)
        if (R.quiet >= 0.75 || (R.segLen >= 20 && R.quiet >= 0.2) || R.segLen >= 28) {
          R.queue.push(R.seg); R.seg = []; R.speaking = false; R.quiet = 0; R.segLen = 0; R.fresh = false;
          pump(); return;
        }
        R.tick += blk;
        if (R.tick >= 0.9) { R.tick = 0; R.fresh = true; pump(); }
      };
      if (node) { node.onaudioprocess = R.proc; src.connect(node); node.connect(actx.destination); }
      o.onState('listening'); cursor();
    }
    // back on the page after another app or tab: the phone may have cut the microphone off meanwhile (the session goes
    // on, nothing heard) — open it again and join it to the same listening
    function rehook(force) {
      if (!R || R.input || R.stopped) return;      // stopped: only its last stretches are being sent
      var r0 = R;
      // the page left (another app or tab, the screen locked): the recitation pauses and the microphone is let go at
      // once — for privacy, and because a phone will not open it again without a tap. Back on the page, the reader taps
      // «سمِّع» to go on from where he was (the passage and its place are kept)
      if (document.hidden) { r0.seg = []; r0.speaking = false; stop(true, 'paused'); return; }
      if (actx && actx.state !== 'running') actx.resume();
      var live_ = MIC && MIC.getAudioTracks().some(function (t) { return t.readyState === 'live' && !t.muted; });
      if (live_ && force !== true) return;
      MIC = null;
      getMic(o.rawMic && o.rawMic()).then(function (stream) {
        if (R !== r0) return;
        try { r0.node.disconnect(); r0.src.disconnect(); } catch (e) {}
        var src = actx.createMediaStreamSource(stream), node = actx.createScriptProcessor(4096, 1, 1);
        node.onaudioprocess = r0.proc; r0.src = src; r0.node = node;
        src.connect(node); node.connect(actx.destination);
      }).catch(function () {
        // the microphone was allowed when the session began: opened again without a tap (the phone allows it only
        // from one), it can be refused. That is not «not allowed» — the session stops, once, and the page says so
        // (the refusal dialog came back every three seconds, Nov 2026)
        if (R !== r0) return;
        stop(true);
        o.onState('lost');
      });
    }
    document.addEventListener('visibilitychange', function () { rehook(); });
    window.addEventListener('pageshow', function () { rehook(); });
    // and if no sound at all reaches the page for three seconds while it is shown, the same
    setInterval(function () {
      // (not while the page plays a sound — the alert tone, a word recited: on a phone it may hold the input a moment)
      // the microphone gives blocks, but every one of them silent (not a faint voice: nothing at all) — the page says so,
      // once, rather than run its clock over nothing
      if (R && R.stopped) return;
      if (R && !R.input && !R.mute && !document.hidden && !R.toldSilent && Date.now() - (R.lastLive || R.t0) > 2500) { R.toldSilent = true; o.onState('silent'); }
      if (R && !R.input && !R.mute && !document.hidden && R.lastT && Date.now() - R.lastT > 3000) { R.lastT = Date.now(); if (actx.state !== 'running') actx.resume(); rehook(true); }
    }, 1500);
    function stop(release, st) {
      if (!R) { if (release) dropMic(); return; }
      // stopped already, its last stretches still being sent: nothing more. The cause of the iPhone's dead second
      // session (Dec 1 2026): after a long session the sending takes a while, the record stayed, and the watch that
      // re-opens a microphone gone quiet found it quiet — it re-opened the microphone every three seconds after the
      // stop, outside any tap, and stopped it again, until the phone's sound stood still for the whole page
      if (R.stopped) { if (release) dropMic(); return; }
      clipOut();
      R.stopped = true;
      var r0 = R;
      if (r0.seg.length && r0.segLen > 0.4) r0.queue.push(r0.seg);
      r0.seg = []; r0.speaking = false;
      if (r0.h) { r0.h.idle = true; r0.h.wantFinal = true; hkick(); }   // hadr: the words held back are told
      try { r0.node.disconnect(); r0.src.disconnect(); } catch (e) {}
      // the session's sound context ends with it: each session opens its own in the tap and closes it at the stop —
      // nothing of one is left for the next (what is still to be sent needs no sound)
      if (actx && !r0.input) { try { actx.close(); } catch (e) {} actx = null; }
      if (release) dropMic(); else releaseMic();
      o.onLevel(0);
      // the last stretches are sent, but a wait has its bound: past 30 s (the service not answering, a stretch heard
      // again and again) what is left is let go and the session ends — its summary is not held back for ever
      var tEnd = Date.now() + 30000;
      var drain = function () {
        if ((r0.busy || r0.queue.length || (r0.h && r0.h.wantFinal)) && Date.now() < tEnd) { pump(); return (o.tick || setTimeout)(drain, 300); }
        r0.queue.length = 0;   // o.tick: the measure's own timer (a hidden tab slows setTimeout)
        if (R === r0) R = null;
        LiveRecite.active = false;
        o.onState(st || 'stopped');
      };
      drain();
    }
    return {
      start: start, stop: stop, warm: function () { warm(API); },
      // a recording instead of the microphone (o.input = {rate}): the page gives it block by block, at its own pace
      feed: function (x) { if (R && R.input) R.proc({ inputBuffer: { getChannelData: function () { return x; } } }); },
      // the reader wants to say a verse again (he tapped its number): its words and those after it in the passage are
      // as if not yet recited (the page hides them), and the listening goes on from its first word. -> true if found
      // «إعادة الآية»: the verse he is in (or, between two verses, the one he has just ended) -> { s, a } or null
      ayahNow: function () {
        var pt = parts[P]; if (!pt || !pt.words.length) return null;
        var w = pt.words[Math.min(pt.pos, pt.words.length - 1)];
        if (pt.pos > 0 && (pt.pos >= pt.words.length || w.i === 0)) w = pt.words[pt.pos - 1];
        return w ? { s: pt.s, a: w.ayah } : null;
      },
      restartAt: function (s, a) {
        for (var i = 0; i < parts.length; i++) {
          var pt = parts[i];
          if (pt.s !== s || a < pt.a || a > pt.b || !pt.words.length) continue;
          var k0 = null;
          // a word he got wrong the first time keeps that (w.was): said right now, it is «corrected by saying it again»,
          // and the first mistake stays on the record — it is not wiped as if it had never been (the owner, Dec 4 2026)
          pt.words.forEach(function (w) { if (w.ayah >= a) { if (k0 === null) k0 = w.k; if (w.done === 'wrong' || w.done === 'missing' || w.done === 'fixed') w.was = true; w.done = null; w.ti = false; w.heard = null; w.skip = false; } });
          if (k0 === null) return false;
          pt.epoch = (pt.epoch || 0) + 1; pt.pend = null;
          pt.pos = k0; pt.tiTo = -1; pt.started = true; pt.uncAt = {}; pt.otherAt = {}; pt.tj = null;
          P = i;
          if (R) { R.seg = []; R.speaking = false; R.queue = []; if (R.h) { R.h.buf = []; R.h.len = 0; R.h.wantFinal = false; R.h.fresh = true; } }
          cursor();
          return true;
        }
        return false;
      },
      // the session as it stands, to go on with after a pause: [{s, a, b, pos, started, done: {k: [mark, was, skip, heard]}}]
      snapshot: function () {
        return Object.keys(seen).map(function (key) {
          var pt = seen[key], done = {};
          pt.words.forEach(function (w) { if (w.done && w.done !== 'ti') done[w.k] = [w.done, w.was ? 1 : 0, w.skip ? 1 : 0, w.heard || '']; });
          return { s: pt.s, a: pt.a, b: pt.b, pos: pt.pos, started: !!pt.started, done: done };
        }).filter(function (r) { return r.pos > 0 || Object.keys(r.done).length; });
      },
      setParts: function (list) {
        clipOut();
        loadParts(list); if (R) cursor();
        // a passage gone back to: its words recited so far are shown again as they were (the page drew them anew)
        parts.forEach(function (pt, i) {
          pt.ready.then(function () { pt.words.forEach(function (w) { if (w.done) o.onWord(i, w, w.done, true); }); });
        });
      },
      // the words of part p (for the page to show where to read again from — a phrase, not a lone short word)
      words: function (p) { var pt = parts[p]; return pt ? pt.words : []; },
      // «تصحيح التلاوة»: he goes on past the word he was asked to read again (the third time): it stands as a mistake
      pass: function () {
        var pt = parts[P]; if (!pt || !pt.pend) return;
        var pd = pt.pend; pt.pend = null;
        (pt.passAt = pt.passAt || {})[pd.k] = 1;
        o.onClear(P);
        mark(pt, pd.words, pd.from);
        pt.pos = Math.max(pt.pos, pd.next);
        cursor(); partDone(pt);
      },
      // stop listening while something plays (a word said on request), so the microphone does not take it for the reader
      hold: function (pr) { if (!R) return; R.mute = true; Promise.resolve(pr).catch(noop).then(function () { setTimeout(function () { if (R) R.mute = false; }, 250); }); },
      get running() { return !!R; },
      get hadr() { return !!(R && R.h); },
      // stopped, its last stretches still being sent (its summary still to come)
      get finishing() { return !!R && !!R.stopped; }
    };
  }
  LiveRecite.active = false;
  // everything of the phone's sound let go before a microphone that gave nothing is opened again (the iPhone, back from
  // another app, Dec 6 2026): the microphone itself, and the phone's sound mode left to the phone ('auto', where the
  // stop sets 'playback'). Called inside the reader's tap, just before a new session
  LiveRecite.reset = function () {
    dropMic();
    try { if (navigator.audioSession) navigator.audioSession.type = 'auto'; } catch (e) {}
  };
  window.LiveRecite = LiveRecite;
})();
