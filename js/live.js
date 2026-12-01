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
     rawMic() -> bool, fullRate() -> bool          // optional: the microphone uncleaned; the measured verses sent at its own rate
     autoGain() -> bool                           // optional: a gain of our own, set between stretches (the raw microphone has none)
     measure() -> bool, onMeasure(p, s, d, coming)  // optional: whole verses measured for the masters' standard (POST /measure); coming: one was just sent
     onState(s, detail)                           // 'mic' | 'listening' | 'stopped' | 'paused' (the page left) | 'denied' | 'lost' | 'error' | 'waking'
     say(p, w) -> Promise                         // optional: the reciter says the word (the engine stops listening meanwhile)
   });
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
  function sessInfo() { var S = navigator.audioSession; return S ? { type: S.type, state: S.state } : null; }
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
    loadParts(o.parts || []);

    function cursor() {
      var pt = parts[P]; if (!pt || !R) return;
      var k = pt.pos; while (k < pt.words.length && pt.words[k].ti) k++;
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
    function commit(res) {
      var pt = parts[res.part]; if (!pt || res.part !== P) return;
      if ((res.epoch || 0) !== (pt.epoch || 0)) return;   // sent before the reader chose to say a verse again (restartAt)
      if ((res.unclear || !res.words.length) && rehome(res)) return;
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
          // the words heard before that stop are kept (judged as usual); he says it again from the stop
          res.words = res.words.filter(function (x) { return x.k < askAt.from; }); res.next = askAt.from;
          if (askAt.from < pt.pos) pt.pos = askAt.from;   // the stop is further back than where he had reached: back to it
        }
      }
      res.words.forEach(function (x) {
        var w = pt.words[x.k]; if (!w) return;
        var was = w.done === 'wrong' || w.done === 'missing';
        // said again (the reader went back over what he had recited): a mistake then put right counts as corrected;
        // a word already right stays as it was (not marked again, nor turned into a mistake)
        if (x.k < pos0 && w.done && !(was && (x.status === 'ok' || x.status === 'unclear'))) return;
        if (x.status === 'ok') { w.done = was ? 'fixed' : 'ok'; o.onWord(P, w, w.done); }
        else if (x.status === 'unclear') { w.done = was ? 'fixed' : 'unclear'; o.onWord(P, w, w.done); }   // not clearly heard: shown, not a mistake
        else { w.done = x.status; w.heard = x.heard; w.skip = !!x.skip; o.onWord(P, w, x.status); if (!x.skip || !errs.length) errs.push(w); }
      });
      pt.pos = Math.max(pt.pos, res.next);
      cursor();
      if (again && o.onOther) { o.onOther(P, pt.words[oth.k], oth.text); errs = []; }
      if (askAt && o.onAgain) { o.onAgain(P, pt.words[askAt.from], pt.words[askAt.k]); errs = []; }
      if (o.tajweed && o.tajweed()) tjCollect(pt, res, pos0, again || !!askAt);
      if (errs.length && o.say && R) {                     // the reciter says the first word that went wrong
        R.mute = true;
        Promise.resolve(o.say(P, errs[0])).catch(noop).then(function () { setTimeout(function () { if (R) R.mute = false; }, 250); });
      }
      if (pt.pos >= pt.words.length) {
        o.onPartDone(P);
        if (P + 1 < parts.length) { P++; cursor(); } else { o.onDone(); }
      }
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
    function pump() {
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
    function fail(e) { var m = String(e && e.message || e); o.onState(/^503/.test(m) ? 'waking' : 'error', m); }

    function start() {
      if (R) return;
      if (o.input) { begin(o.input.rate); return; }        // a recording fed by the page (L.feed), not the microphone
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { o.onState('error', 'no microphone'); return; }
      warm(API);
      var AC = window.AudioContext || window.webkitAudioContext;
      // a fresh audio context for every session, made inside the tap. The iPhone: a context kept from the session before,
      // joined to a microphone opened anew, can hear nothing at all — the second session ran its clock and marked not a
      // word, the first had worked (the owner, Dec 1 2026)
      // and the phone told it will record BEFORE the context is made: when the microphone is let go the page sets
      // «playback» (so sound plays on silent), and a context made while that holds is an output-only route — the
      // second session heard nothing even with a fresh context (Dec 1 2026)
      try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch (e) {}
      if (actx) { try { actx.close(); } catch (e) {} }
      actx = new AC();
      if (actx.state !== 'running') actx.resume();
      // the trial's own report of the microphone, step by step (optional o.onDebug: the page keeps it for the admin) —
      // the iPhone's second session heard nothing and the cause could not be seen from here (Dec 1 2026)
      var dbg = o.onDebug || function () {}, t0 = Date.now(), ax = actx;
      dbg('start', { ctx: ax.state, rate: ax.sampleRate, session: navigator.audioSession ? navigator.audioSession.type : null, ss: sessInfo(), mic: !!MIC, raw: !!(o.rawMic && o.rawMic()) });
      ax.onstatechange = function () { dbg('ctx', { state: ax.state, ms: Date.now() - t0 }); };
      o.onState('mic');
      getMic(o.rawMic && o.rawMic()).then(function (stream) {
        var tr = stream.getAudioTracks()[0], st = {};
        try { st = tr.getSettings ? tr.getSettings() : {}; } catch (e) {}
        dbg('gum', { ms: Date.now() - t0, ready: tr && tr.readyState, muted: tr && tr.muted, enabled: tr && tr.enabled, settings: st, ctx: ax.state });
        if (tr) { tr.onmute = function () { dbg('trk', { e: 'mute', ms: Date.now() - t0 }); }; tr.onunmute = function () { dbg('trk', { e: 'unmute', ms: Date.now() - t0 }); }; tr.onended = function () { dbg('trk', { e: 'ended', ms: Date.now() - t0 }); }; }
        var src = actx.createMediaStreamSource(stream), node = actx.createScriptProcessor(4096, 1, 1);
        begin(actx.sampleRate, src, node);
        R.dbg = { t0: t0, n: 0, mx: 0, tr: tr, ax: ax, last: 0 };
        R.ct0 = actx.currentTime; R.ax0 = actx; revive(R, 0);
      }).catch(function (e) { dbg('gumErr', { name: e && e.name, msg: String(e && e.message || e) }); o.onState('denied'); });
    }
    // the iPhone, the second session after a long one: context running, microphone live and not muted — and not one
    // block of sound ever reached the page (the log, Dec 1 2026: blocks 0). If none has come 1.5 s after the
    // microphone opened, the listening is joined again: first the same microphone to a new node, then a new context
    // and a new microphone. Each step is written to the log, so what worked is known
    function revive(r0, k) {
      setTimeout(function () {
        if (R !== r0 || r0.input || (r0.dbg && r0.dbg.n > 0) || k > 2) return;
        if (k === 0) { r0.ax0 = actx; }
        var dbg = o.onDebug || function () {};
        try { r0.node.onaudioprocess = null; r0.node.disconnect(); r0.src.disconnect(); } catch (e) {}
        var join = function (stream) {
          if (R !== r0) return;
          var src = actx.createMediaStreamSource(stream), node = actx.createScriptProcessor(4096, 1, 1);
          node.onaudioprocess = r0.proc; r0.src = src; r0.node = node;
          src.connect(node); node.connect(actx.destination);
          if (r0.dbg) { r0.dbg.ax = actx; r0.dbg.tr = stream.getAudioTracks()[0]; }
          dbg('revive', { k: k, ctx: actx.state, rate: actx.sampleRate, ss: sessInfo(), ct: Math.round(actx.currentTime * 100) / 100, oldCt: r0.ct0 != null ? Math.round((r0.ax0.currentTime - r0.ct0) * 100) / 100 : null });
          revive(r0, k + 1);
        };
        if (k === 0 && MIC) { join(MIC); return; }
        var AC = window.AudioContext || window.webkitAudioContext, old = actx;
        // the context's clock stood at 0 though «running» (Dec 1 2026): the phone's sound session itself was stuck. The
        // second try leaves the session's kind to the phone («auto»), the third asks again for recording
        try { if (navigator.audioSession) navigator.audioSession.type = k === 1 ? 'auto' : 'play-and-record'; } catch (e) {}
        try { old.close(); } catch (e) {}
        actx = new AC(); if (actx.state !== 'running') actx.resume();
        if (actx.sampleRate !== r0.rate) r0.rate = actx.sampleRate;
        MIC && MIC.getTracks().forEach(function (t) { t.stop(); }); MIC = null;
        getMic(o.rawMic && o.rawMic()).then(join).catch(function (e) { dbg('reviveErr', { k: k, msg: String(e && e.message || e) }); });
      }, 1500);
    }
    function begin(rate, src, node) {
      R = { node: node, src: src, rate: rate, seg: [], pre: [], speaking: false, quiet: 0, segLen: 0, input: !src,
            noise: 0.004, lvl: 0, busy: false, queue: [], fresh: false, mute: false, tick: 0,
            // the raw microphone has no automatic level: a voice far or soft comes in faint (5% was seen, Dec 1 2026) and
            // the following lost it. A gain of our own: one number for the whole sound, changed only between stretches
            // (never inside one), so every length and every shape the standard measures stays as it was said
            gain: 1, auto: !!(o.autoGain && o.autoGain()), pk: 0, t0: Date.now() };
      LiveRecite.active = true;
      R.proc = function (ev) {
        if (!R) return;
        R.lastT = Date.now();
        var x = new Float32Array(ev.inputBuffer.getChannelData(0)), blk = x.length / R.rate;
        if (R.mute) x.fill(0);
        else { for (var iz = 0; iz < x.length; iz += 64) if (x[iz] !== 0) { R.lastLive = Date.now(); break; } }
        if (R.dbg) {
          var D = R.dbg; D.n++; for (var id = 0; id < x.length; id += 16) { var av = Math.abs(x[id]); if (av > D.mx) D.mx = av; }
          var el = Date.now() - D.t0;
          if (D.n === 1) (o.onDebug || function () {})('proc1', { ms: el, ctx: D.ax.state, len: x.length });
          if (el < 15000 && el - D.last >= 2000) { D.last = el; (o.onDebug || function () {})('tick', { ms: el, blocks: D.n, max: Math.round(D.mx * 1e5) / 1e5, ctx: D.ax.state, muted: D.tr && D.tr.muted, ready: D.tr && D.tr.readyState, gain: Math.round((R.gain || 1) * 10) / 10 }); D.mx = 0; }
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
      if (R && !R.input && !R.mute && !document.hidden && !R.toldSilent && Date.now() - (R.lastLive || R.t0) > 5000) { R.toldSilent = true; o.onState('silent'); if (o.onDebug) o.onDebug('silent', { ss: sessInfo(), ct: actx && Math.round(actx.currentTime * 100) / 100, blocks: R.dbg && R.dbg.n, ctx: actx && actx.state, muted: R.dbg && R.dbg.tr && R.dbg.tr.muted, ready: R.dbg && R.dbg.tr && R.dbg.tr.readyState }); }
      if (R && !R.input && !R.mute && !document.hidden && R.lastT && Date.now() - R.lastT > 3000) { R.lastT = Date.now(); if (actx.state !== 'running') actx.resume(); rehook(true); }
    }, 1500);
    function stop(release, st) {
      if (!R) { if (release) dropMic(); return; }
      // stopped already, its last stretches still being sent: nothing more. The cause of the iPhone's dead second
      // session (Dec 1 2026): after a long session the sending takes a while, the record stayed, and the watch that
      // re-opens a microphone gone quiet found it quiet — it re-opened the microphone every three seconds after the
      // stop, outside any tap, and stopped it again, until the phone's sound stood still for the whole page
      if (R.stopped) { if (release) dropMic(); return; }
      R.stopped = true;
      if (o.onDebug && !R.input) o.onDebug('stop', { ss0: sessInfo(), sec: Math.round((Date.now() - R.t0) / 1000), ct: actx ? Math.round(actx.currentTime) : null, ctx: actx && actx.state });
      var r0 = R;
      if (r0.seg.length && r0.segLen > 0.4) r0.queue.push(r0.seg);
      r0.seg = []; r0.speaking = false;
      try { r0.node.disconnect(); r0.src.disconnect(); } catch (e) {}
      if (release) dropMic(); else releaseMic();
      o.onLevel(0);
      var drain = function () {
        if (r0.busy || r0.queue.length) { pump(); return (o.tick || setTimeout)(drain, 300); }   // o.tick: the measure's own timer (a hidden tab slows setTimeout)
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
      restartAt: function (s, a) {
        for (var i = 0; i < parts.length; i++) {
          var pt = parts[i];
          if (pt.s !== s || a < pt.a || a > pt.b || !pt.words.length) continue;
          var k0 = null;
          pt.words.forEach(function (w) { if (w.ayah >= a) { if (k0 === null) k0 = w.k; w.done = null; w.ti = false; w.heard = null; w.skip = false; } });
          if (k0 === null) return false;
          pt.epoch = (pt.epoch || 0) + 1;
          pt.pos = k0; pt.tiTo = -1; pt.started = true; pt.uncAt = {}; pt.otherAt = {}; pt.tj = null;
          P = i;
          if (R) { R.seg = []; R.speaking = false; R.queue = []; }
          cursor();
          return true;
        }
        return false;
      },
      setParts: function (list) {
        loadParts(list); if (R) cursor();
        // a passage gone back to: its words recited so far are shown again as they were (the page drew them anew)
        parts.forEach(function (pt, i) {
          pt.ready.then(function () { pt.words.forEach(function (w) { if (w.done) o.onWord(i, w, w.done, true); }); });
        });
      },
      // stop listening while something plays (a word said on request), so the microphone does not take it for the reader
      hold: function (pr) { if (!R) return; R.mute = true; Promise.resolve(pr).catch(noop).then(function () { setTimeout(function () { if (R) R.mute = false; }, 250); }); },
      get running() { return !!R; }
    };
  }
  LiveRecite.active = false;
  window.LiveRecite = LiveRecite;
})();
