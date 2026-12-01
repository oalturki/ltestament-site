/* قياس نظام التسميع — /record/eval/ (admin): runs the live recitation check (js/live.js, unchanged) over each recording
   of the test set, fed block by block as if it came from the microphone, and compares what it found with what the reader
   was asked to do (data/testset/tasks.json). Each run is kept in rec_evals (supabase/migrations/recitation_evals.sql)
   under ENGINE, the name of the check measured — bump it whenever the check changes, so versions compare.
   Measures: detected (the planned mistake found), false alarms (words said right marked wrong), unreached (words the
   check never got to), and on the tajweed tasks the tajweed notes on the target word and elsewhere. */
(function () {
  var ENGINE = 'live-2026-11-27p';   // p measured with the new kinds too (swap, harf, short) once recorded;   // p: the other-speech-by-sound checks (l–o) off — they found nothing more and raised false alarms; o: words said again must fill most of the stretch no word covers; n: a stretch of other speech alone (nothing of the passage) found by its sounds; words said again found by their sounds; m: l without going back, a verse said again, a short or thin stretch; l: other speech the transcription left out found by its sounds between the words due; k: the words before where the transcription placed the start (a basmala said low) looked for by their sounds; b: alignment prefers the nearest match (basmala); c: long stretches end at a dip, a wrong word heard again; d: constrained check (word sounds laid on the audio); e: a word whose sounds are absent is left out, or other speech; f: other speech judged over the whole run, by word pairs; g: a word heard as no Quran word, its sounds unsure, is «not understood»; h: the first words found by their sounds when the transcription cannot place them, else «not clear»
  var app = document.getElementById('evApp');
  var AR = '٠١٢٣٤٥٦٧٨٩', num = function (n) { return String(n).replace(/[0-9]/g, function (d) { return AR[d]; }); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var KIND = { clean: 'صحيحة', word: 'ترك كلمة', ayah: 'تجاوز آية', repeat: 'تكرار آية', restart: 'رجوع لأول الآية',
               other: 'كلام من غير الآية', madd: 'قصر مد', ghunna: 'ترك غنة', qalqala: 'ترك قلقلة',
               swap: 'إبدال كلمة', harf: 'تغيير حرف أو حركة', short: 'ترك كلمة قصيرة' };
  var FIND = { word: 1, ayah: 1, other: 1, madd: 1, ghunna: 1, qalqala: 1, swap: 1, harf: 1, short: 1 };
  var TJ = { madd: 1, ghunna: 1, qalqala: 1 };
  var S = { c: null, clips: [], evals: {}, data: null, lex: {}, running: false, speed: 1 };

  function lex(s) {
    if (!S.lex[s]) S.lex[s] = fetch('/data/lexicon/' + s + '.json').then(function (r) { return r.json(); });
    return S.lex[s];
  }

  function start() {
    app.innerHTML = '<p class="rc-muted">جارٍ التحميل…</p>';
    Promise.all([Fam.ready(), fetch('/data/testset/tasks.json').then(function (r) { return r.json(); })]).then(function (r) {
      S.c = r[0]; S.data = r[1];
      if (!S.c) { app.innerHTML = '<div class="rc-card"><p>ادخل إلى <a href="/account/">حسابك</a> أولًا.</p></div>'; return; }
      return S.c.rpc('is_admin').then(function (a) {
        if (!a.data) { app.innerHTML = '<div class="rc-card"><p>هذه الصفحة للمشرف.</p></div>'; return; }
        return load();
      });
    }).catch(function (e) { app.innerHTML = '<p class="rc-muted">تعذّر التحميل: ' + esc(e.message || e) + '</p>'; });
  }
  function load() {
    return Promise.all([
      S.c.from('rec_clips').select('*, rec_consents(age_band, sex, level)').order('created_at'),
      S.c.from('rec_evals').select('id, clip_id, engine, detected, false_alarms, unreached, result, created_at').order('created_at'),
      S.c.rpc('rec_reader_names'),  // who recorded each clip: the profile's name, or «دعوة: …» for an invite
      S.c.from('rec_refs').select('*').order('created_at'),
      fetch('/data/maqayis/standard.json').then(function (x) { return x.ok ? x.json() : null; }).catch(function () { return null; }),
      S.c.from('mq_settings').select('levels').eq('id', 1).maybeSingle(),
      fetch('/data/maqayis/refs.json').then(function (x) { return x.ok ? x.json() : null; }).catch(function () { return null; })
    ]).then(function (r) {
      S.over = (r[5] && r[5].data && r[5].data.levels) || {}; S.outside = (r[6] && r[6].refs) || [];
      if (r[0].error) throw r[0].error; if (r[1].error) throw r[1].error;
      S.clips = r[0].data; S.evals = {}; S.names = {};
      S.refs = (r[3] && r[3].data) || []; S.std = r[4] || null;
      (r[2].data || []).forEach(function (n) { S.names[n.clip_id] = n.reader; });
      r[1].data.forEach(function (e) { (S.evals[e.clip_id] = S.evals[e.clip_id] || []).push(e); });
      draw();
    });
  }
  // the recording's day and time, Riyadh time, Latin digits: «2026-11-21 19:11»
  function when(t) {
    var d = new Date(new Date(t).getTime() + 3 * 3600e3).toISOString();
    return d.slice(0, 10) + ' ' + d.slice(11, 16);
  }
  function last(clip) { var l = (S.evals[clip.id] || []).filter(function (e) { return e.engine === ENGINE; }); return l[l.length - 1]; }

  function draw() {
    var rows = S.clips, done = rows.filter(last);
    var finds = done.filter(function (c) { return FIND[c.kind] && c.done_as_asked !== false; });
    var found = finds.filter(function (c) { return last(c).detected; }).length;
    var fa = done.reduce(function (n, c) { return n + last(c).false_alarms; }, 0);
    var un = done.reduce(function (n, c) { return n + last(c).unreached; }, 0);
    app.innerHTML = '<div class="rc-card"><h2 class="rc-h">الإصدار: ' + ENGINE + '</h2>' +
      '<div class="ev-sum"><div><b>' + num(done.length) + '/' + num(rows.length) + '</b><span>تسجيلات مقيسة</span></div>' +
      '<div><b>' + (finds.length ? num(Math.round(100 * found / finds.length)) + '٪' : '—') + '</b><span>اكتشاف الأخطاء المقصودة (' + num(found) + ' من ' + num(finds.length) + ')</span></div>' +
      '<div><b>' + num(fa) + '</b><span>إنذارات خاطئة (كلمات صحيحة عُدّت خطأ)</span></div>' +
      '<div><b>' + num(un) + '</b><span>كلمات لم يصلها النظام</span></div></div>' +
      '<div class="rc-actions" style="justify-content:flex-start"><button class="fb-submit" id="evRun"' + (S.running ? ' disabled' : '') + '>قِس ما لم يُقس</button>' +
      '<button class="rc-link" id="evAll">أعد قياس الكل</button>' +
      '<button class="rc-link" id="evMq">قِس بمعيار المشايخ</button>' +
      '<label class="rc-muted">السرعة <select id="evSpeed"><option value="1">عادية</option><option value="2">ضعفان</option></select></label></div>' +
      '<p class="rc-muted" id="evNow"></p>' +
      '<table class="ev-t"><thead><tr><th>المهمة</th><th>القارئ</th><th>المطلوب</th><th>اكتُشف؟</th><th>إنذار خاطئ</th><th>لم يصلها</th><th>ما قاله النظام</th><th></th></tr></thead><tbody>' +
      rows.map(function (c) {
        var e = last(c), k = c.rec_consents || {};
        var det = !e ? '' : e.detected === true ? '<span class="ev-y">✓</span>' : e.detected === false ? '<span class="ev-n">✗</span>' : '—';
        return '<tr data-id="' + c.id + '"><td>' + esc(c.task) + '</td><td>' + esc(S.names[c.id] || '') + '<br><small>' + esc(when(c.created_at)) + '</small></td>' +
          '<td>' + KIND[c.kind] + (c.done_as_asked === false ? ' <small>(لم يُنفَّذ)</small>' : '') + '</td><td>' + det + '</td>' +
          '<td>' + (e ? num(e.false_alarms) : '') + '</td><td>' + (e ? num(e.unreached) : '') + '</td>' +
          '<td class="ev-said">' + (e ? said(e.result) : '') + '</td><td><button class="rc-link ev-play">▶</button> <button class="rc-link ev-one">قِس</button></td></tr>';
      }).join('') + '</tbody></table></div>';
    drawRef();
    drawSet();
    document.getElementById('evSpeed').value = String(S.speed);
    document.getElementById('evSpeed').onchange = function () { S.speed = +this.value; };
    document.getElementById('evRun').onclick = function () { run(S.clips.filter(function (c) { return !last(c); })); };
    document.getElementById('evMq').onclick = function () { runMq(); };
    document.getElementById('evAll').onclick = function () { run(S.clips.slice()); };
    app.querySelectorAll('.ev-one').forEach(function (b) {
      b.onclick = function () { run(S.clips.filter(function (c) { return c.id === b.closest('tr').dataset.id; })); };
    });
    app.querySelectorAll('.ev-play').forEach(function (b) {
      // ▶ plays the clip; pressed again while it plays (■), it stops. Another clip's ▶ stops the one playing
      b.onclick = function () {
        var stop = function () { if (S.audio) { S.audio.pause(); S.audio = null; } if (S.playBtn) S.playBtn.textContent = '▶'; S.playBtn = null; };
        if (S.playBtn === b) return stop();
        stop();
        var c = S.clips.filter(function (x) { return x.id === b.closest('tr').dataset.id; })[0];
        S.playBtn = b; b.textContent = '■';
        S.c.storage.from('recitations').download(c.path).then(function (r) {
          if (r.error) throw r.error;
          if (S.playBtn !== b) return;
          var a = S.audio = new Audio(URL.createObjectURL(r.data));
          a.onended = function () { if (S.audio === a) stop(); };
          a.play();
        }).catch(function () { if (S.playBtn === b) stop(); });
      };
    });
  }
  // The reciters' standard (maqayis): the lengths of each clip's madd and ghunna, measured by the service as the master
  // reciters were measured, kept in rec_evals under MQ_ENGINE (numbers only). Whole recitations only: the right ones
  // and those with a planned tajweed slip.
  var MQ_ENGINE = 'maqayis-2026-11-30b', MQ_KINDS = { clean: 1, madd: 1, ghunna: 1, qalqala: 1 };
  function runMq() {
    if (S.running) return;
    var todo = S.clips.filter(function (c) { return MQ_KINDS[c.kind] && !(S.evals[c.id] || []).some(function (e) { return e.engine === MQ_ENGINE; }); });
    var now = document.getElementById('evNow'), i = 0, okN = 0;
    if (!todo.length) { now.textContent = 'معيار المشايخ: كل التسجيلات مقيسة.'; return; }
    S.running = true;
    (function next() {
      if (i >= todo.length) { S.running = false; now.textContent = 'معيار المشايخ: قيس ' + num(okN) + ' من ' + num(todo.length) + '.'; return; }
      var c = todo[i++]; now.textContent = 'معيار المشايخ: ' + num(i) + ' / ' + num(todo.length) + '…';
      S.c.storage.from('recitations').download(c.path).then(function (r) {
        if (r.error) throw r.error;
        var fd = new FormData(); fd.append('audio', r.data, 'clip.wav'); fd.append('surah', c.surah); fd.append('ayah', c.ayah); fd.append('to', c.ayah_to); fd.append('levels', JSON.stringify(S.over || {}));
        return fetch('https://ltestament-tasmee.hf.space/measure', { method: 'POST', body: fd });
      }).then(function (x) {
        if (!x.ok) return x.text().then(function (t) { throw new Error(x.status + ' ' + t.slice(0, 200)); });
        return x.json();
      }).then(function (res) {
        return S.c.from('rec_evals').insert({ clip_id: c.id, engine: MQ_ENGINE, level: '-', detected: null, false_alarms: 0, unreached: 0, result: res }).select('id, clip_id, engine').single();
      }).then(function (r) {
        if (r.error) throw r.error;
        (S.evals[c.id] = S.evals[c.id] || []).push(r.data); okN++; next();
      }).catch(function (e) { console.log('[maqayis]', c.id, e && e.message || e); next(); });
    })();
  }
  // Reference recitations (rec_refs): a careful reader from outside the family (a contest child…), measured against
  // the masters' standard. The file goes to the service to be measured and is not kept; only the numbers are.
  var MQ_NAMES = { tabii: 'المد الطبيعي', muttasil: 'المد المتصل', lazim: 'المد اللازم', ghunnah: 'الغنة المشددة' };
  function median(v) { v = v.slice().sort(function (a, b) { return a - b; }); var n = v.length; return n ? (n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2) : 0; }
  function refSummary(res) {
    var std = (S.std || {}).kinds || {}, out = [];
    Object.keys(MQ_NAMES).forEach(function (k) {
      var u = (res.units || []).filter(function (x) { return x.kind === k; }).map(function (x) { return x.sec; }), sd = std[k];
      if (!u.length || !sd) return;
      var inn = u.filter(function (x) { return x >= sd.lo && x <= sd.hi; }).length;
      out.push('<span class="ev-e' + (inn === u.length ? '' : ' tj') + '">' + MQ_NAMES[k] + ': ' + num(u.length) + ' مواضع، الوسيط ' + num(median(u).toFixed(2)) + ' ث، داخل مدى المشايخ ' + num(inn) + ' <small>(المدى ' + num(sd.lo.toFixed(2)) + '–' + num(sd.hi.toFixed(2)) + ')</small></span>');
    });
    // the closing evaluation: the places within the masters' range for this reader's pace, out of 100, at each level
    var ev = res.eval, LV = { lenient: 'متساهل', middle: 'متوسط', strict: 'متشدد' }, fin = '';
    if (ev) {
      fin = Object.keys(LV).map(function (l) {
        var e = ev[l]; if (!e || e.score == null) return '';
        return '<span class="ev-e' + (e.pass ? '' : ' tj') + '">' + LV[l] + ': ' + num(e.score) + ' من ١٠٠ ' + (e.pass ? '✓' : '✗') + '</span>';
      }).join(' ');
      if (fin) fin = '<div><b>التقويم الختامي:</b> ' + fin + ' <small class="rc-muted">' + ({ within: 'سرعته ضمن سرعات المشايخ', faster: 'أسرع من المشايخ المقيسين: وُزن المدى بسرعته', slower: 'أبطأ من المشايخ المقيسين: وُزن المدى بسرعته' }[ev.middle.pace] || '') + '</small></div>';
      else fin = '<div class="rc-muted">التقويم الختامي: المواضع المحكوم فيها أقل من أن تُقوَّم.</div>';
    }
    return (out.join(' ') || '<span class="rc-muted">لم يُقَس فيها مد ولا غنة</span>') + fin;
  }
  function drawRef() {
    var d = document.createElement('div'); d.className = 'rc-card'; d.id = 'evRef';
    d.innerHTML = '<h2 class="rc-h">تلاوات مرجعية (معيار المشايخ)</h2>' +
      '<p class="rc-muted">تلاوة قارئ متقن من خارج الأسرة، كطفل في مسابقة قرآنية: تُقاس مدودها وغننها بمعيار المشايخ. يُرسل الملف إلى خادم التعرّف ليُقاس ولا يُحفظ؛ تُحفظ الأرقام فقط. المدى هنا بالثواني، قبل الموازنة بسرعة القارئ.</p>' +
      '<div class="rc-actions" style="justify-content:flex-start;flex-wrap:wrap;gap:8px">' +
      '<input type="file" id="rfFile" accept="audio/*,video/mp4,.mp3,.m4a,.wav,.ogg,.aac">' +
      '<input type="text" id="rfLabel" placeholder="وصف القارئ (مثلاً: طفل مسابقة ١)" maxlength="80" style="min-width:220px">' +
      '<select id="rfAge"><option value="child">طفل</option><option value="teen">فتى</option><option value="adult">بالغ</option></select>' +
      '<select id="rfSex"><option value="m">ذكر</option><option value="f">أنثى</option></select>' +
      '<label class="rc-muted">السورة <input type="number" id="rfS" min="1" max="114" style="width:70px"></label>' +
      '<label class="rc-muted">من آية <input type="number" id="rfA" min="1" value="1" style="width:70px"></label>' +
      '<label class="rc-muted">إلى آية <input type="number" id="rfB" min="1" style="width:70px"></label>' +
      '<button class="fb-submit" id="rfGo">قِس واحفظ الأرقام</button></div>' +
      '<p class="rc-muted" id="rfNow"></p>' +
      '<table class="ev-t"><thead><tr><th>القارئ</th><th>المقطع</th><th>القياس</th></tr></thead><tbody>' +
      (S.refs || []).map(function (r) {
        return '<tr><td>' + esc(r.label) + '<br><small>' + ({ child: 'طفل', teen: 'فتى', adult: 'بالغ' }[r.age_band] || '') + (r.sex === 'f' ? '، أنثى' : r.sex === 'm' ? '، ذكر' : '') + '</small></td>' +
          '<td>' + num(r.surah) + ':' + num(r.ayah) + '–' + num(r.ayah_to) + '<br><small>' + num((r.result.sec || 0).toFixed(0)) + ' ث</small></td><td class="ev-said">' + refSummary(r.result) + '</td></tr>';
      }).join('') + '</tbody></table>';
    app.appendChild(d);
    document.getElementById('rfGo').onclick = function () {
      var now = document.getElementById('rfNow'), f = document.getElementById('rfFile').files[0], label = document.getElementById('rfLabel').value.trim();
      var s = +document.getElementById('rfS').value, a = +document.getElementById('rfA').value, b = +document.getElementById('rfB').value || a;
      if (!f) { now.textContent = 'اختر الملف الصوتي.'; return; }
      if (!label) { now.textContent = 'اكتب وصفاً للقارئ.'; return; }
      if (!(s >= 1 && s <= 114 && a >= 1 && b >= a)) { now.textContent = 'حدّد السورة والآيات.'; return; }
      if (f.size > 12e6) { now.textContent = 'الملف أكبر من ١٢ ميغابايت؛ اقتطع منه السورة المطلوبة.'; return; }
      var btn = this; btn.disabled = true; now.textContent = 'جارٍ القياس…';
      var fd = new FormData(); fd.append('audio', f, f.name || 'ref'); fd.append('surah', s); fd.append('ayah', a); fd.append('to', b); fd.append('levels', JSON.stringify(S.over || {}));
      fetch('https://ltestament-tasmee.hf.space/measure', { method: 'POST', body: fd }).then(function (x) {
        if (!x.ok) return x.text().then(function (t) { throw new Error(x.status + ' ' + t.slice(0, 160)); });
        return x.json();
      }).then(function (res) {
        return S.c.from('rec_refs').insert({ label: label, age_band: document.getElementById('rfAge').value, sex: document.getElementById('rfSex').value,
          surah: s, ayah: a, ayah_to: b, engine: MQ_ENGINE, result: res }).select('*').single();
      }).then(function (r) {
        if (r.error) throw r.error;
        S.refs = (S.refs || []).concat([r.data]); draw(); document.getElementById('rfNow').textContent = 'قيست وحُفظت أرقامها.';
      }).catch(function (e) { btn.disabled = false; now.textContent = 'تعذّر القياس: ' + (e && e.message || e); });
    };
  }
  // The standard's settings (mq_settings): the admin's own numbers for each level of strictness, over the defaults
  // in asr-space/maqayis_settings.json — the margin beyond the masters' lowest and highest, the share of places that
  // must be within range, and whether like places must be as even as a master's. The evaluation itself stays in the
  // service (/evaluate works it out again from the numbers measured; no audio is sent).
  var SV = 'https://ltestament-tasmee.hf.space', LVS = ['lenient', 'middle', 'strict'], LVN = { lenient: 'متساهل', middle: 'متوسط', strict: 'متشدد' };
  function evalAgain(units, beat) {
    return fetch(SV + '/evaluate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ units: units, beat: beat, levels: S.over || {} }) })
      .then(function (x) { if (!x.ok) throw new Error(x.status); return x.json(); });
  }
  function drawSet() {
    var d = document.createElement('div'); d.className = 'rc-card'; d.id = 'evSet';
    d.innerHTML = '<h2 class="rc-h">إعدادات معيار المشايخ</h2>' +
      '<p class="rc-muted">الهامش: كم يُقبل دون أدنى المشايخ أو فوق أعلاهم. حد النجاح: نسبة المواضع التي يجب أن تكون داخل المدى ليُعدّ القارئ ملتزماً. التساوي: أن تتقارب مواضع القارئ المتشابهة فيما بينها كما عند المشايخ.</p>' +
      '<table class="ev-t"><thead><tr><th>المستوى</th><th>الهامش ٪</th><th>حد النجاح من ١٠٠</th><th>شرط التساوي</th></tr></thead><tbody id="stRows"><tr><td colspan="4" class="rc-muted">جارٍ التحميل…</td></tr></tbody></table>' +
      '<div class="rc-actions" style="justify-content:flex-start;gap:8px"><button class="fb-submit" id="stSave">احفظ وأعد التقويم</button><button class="rc-link" id="stReset">القيم الأصلية</button></div>' +
      '<label style="display:flex;gap:8px;align-items:center;margin:8px 0"><input type="checkbox" id="stRaw"> التقاط خام في مصحف التجويد (بلا تنقية ولا ضبط آلي للمستوى، وبدقة الجهاز الكاملة). على هذا الجهاز.</label>' +
      '<p class="rc-muted" id="stNow"></p>' +
      '<table class="ev-t"><thead><tr><th>القارئ</th><th>متساهل</th><th>متوسط</th><th>متشدد</th></tr></thead><tbody id="stRes"></tbody></table>';
    app.appendChild(d);
    var now = document.getElementById('stNow'), defs = null, rw = document.getElementById('stRaw');
    try { rw.checked = localStorage.getItem('lt_mq_raw') !== '0'; } catch (e) {}
    rw.onchange = function () { try { localStorage.setItem('lt_mq_raw', rw.checked ? '1' : '0'); } catch (e) {} now.textContent = rw.checked ? 'الالتقاط الخام مفعّل على هذا الجهاز.' : 'الالتقاط المنقّى (السابق) على هذا الجهاز.'; };
    var list = (S.outside || []).map(function (r) { return { label: r.label, units: r.units, beat: r.beat }; })
      .concat((S.refs || []).map(function (r) { return { label: r.label, units: (r.result || {}).units || [], beat: (r.result || {}).beat }; }));
    var rows = function () {
      document.getElementById('stRows').innerHTML = LVS.map(function (l) {
        var o = (S.over || {})[l] || {}, df = defs[l];
        var m = o.margin != null ? o.margin : df.margin, p = o.pass != null ? o.pass : df.pass, ev = o.even != null ? o.even : !!df.even;
        return '<tr data-l="' + l + '"><td>' + LVN[l] + '</td><td><input type="number" class="st-m" min="0" max="100" step="1" value="' + Math.round(m * 100) + '" style="width:80px"></td>' +
          '<td><input type="number" class="st-p" min="0" max="100" step="1" value="' + Math.round(p * 100) + '" style="width:80px"></td>' +
          '<td><input type="checkbox" class="st-e"' + (ev ? ' checked' : '') + '></td></tr>';
      }).join('');
    };
    var results = function () {
      var body = document.getElementById('stRes'); if (!list.length) { body.innerHTML = ''; return Promise.resolve(); }
      now.textContent = 'جارٍ التقويم…';
      return Promise.all(list.map(function (r) { return evalAgain(r.units, r.beat); })).then(function (all) {
        body.innerHTML = all.map(function (a, i) {
          return '<tr><td>' + esc(list[i].label) + '</td>' + LVS.map(function (l) {
            var e = a.eval[l]; return '<td>' + (e.score == null ? '—' : '<span class="' + (e.pass ? 'ev-y' : 'ev-n') + '">' + num(e.score) + ' ' + (e.pass ? '✓' : '✗') + '</span>') + '</td>';
          }).join('') + '</tr>';
        }).join(''); now.textContent = '';
      });
    };
    evalAgain([], null).then(function (a) { defs = a.defaults; rows(); return results(); })
      .catch(function (e) { now.textContent = 'تعذّر الاتصال بخادم التقويم: ' + (e && e.message || e); });
    document.getElementById('stSave').onclick = function () {
      if (!defs) return;
      var o = {};
      d.querySelectorAll('#stRows tr').forEach(function (tr) {
        var m = Math.min(100, Math.max(0, +tr.querySelector('.st-m').value || 0)), p = Math.min(100, Math.max(0, +tr.querySelector('.st-p').value || 0));
        o[tr.dataset.l] = { margin: m / 100, pass: p / 100, even: tr.querySelector('.st-e').checked };
      });
      now.textContent = 'جارٍ الحفظ…';
      S.c.from('mq_settings').upsert({ id: 1, levels: o, updated_at: new Date().toISOString() }).then(function (r) {
        if (r.error) throw r.error;
        S.over = o; rows(); return results();
      }).then(function () { now.textContent = 'حُفظت الإعدادات وأُعيد التقويم.'; })
        .catch(function (e) { now.textContent = 'تعذّر الحفظ: ' + (e && e.message || e); });
    };
    document.getElementById('stReset').onclick = function () {
      if (!defs) return;
      now.textContent = 'جارٍ الحفظ…';
      S.c.from('mq_settings').upsert({ id: 1, levels: {}, updated_at: new Date().toISOString() }).then(function (r) {
        if (r.error) throw r.error;
        S.over = {}; rows(); return results();
      }).then(function () { now.textContent = 'أُعيدت القيم الأصلية.'; })
        .catch(function (e) { now.textContent = 'تعذّر الحفظ: ' + (e && e.message || e); });
    };
  }
  function said(r) {
    var out = (r.errors || []).map(function (x) {
      return '<span class="ev-e' + (x.target ? ' tgt' : '') + '">' + esc(x.text) + ' <small>' + (x.skip ? 'تجاوز' : x.cls === 'missing' ? 'ناقصة' : 'خطأ' + (x.heard ? ': ' + esc(x.heard) : '')) + '</small></span>';
    });
    if (r.other) out.push('<span class="ev-e tgt">بطاقة «أعد التلاوة» عند ' + esc(r.other) + '</span>');
    (r.tj || []).forEach(function (x) { out.push('<span class="ev-e tj' + (x.target ? ' tgt' : '') + '">' + esc(x.loc) + ': ' + esc(x.notes.join('، ')) + '</span>'); });
    return out.join(' ') || '<span class="ev-y">لا أخطاء</span>';
  }

  /* ---------- one measure ---------- */
  function run(list) {
    if (S.running || !list.length) return;
    S.running = true; draw();
    var i = 0;
    var next = function () {
      if (i >= list.length) { S.running = false; return load(); }
      var c = list[i++];
      document.getElementById('evNow').textContent = 'أقيس ' + c.task + ' (' + num(i) + ' من ' + num(list.length) + ')…';
      return measure(c).then(function (res) {
        return S.c.from('rec_evals').insert(res).then(function (r) { if (r.error) throw r.error; });
      }).catch(function (e) { console.error(e); document.getElementById('evNow').textContent = 'تعذّر قياس ' + c.task + ': ' + (e.message || e); })
        .then(function () { return load(); }).then(next);
    };
    next();
  }

  function pcm(buf) {
    var d = new DataView(buf), o = 12, rate = 16000, data = null;
    while (o + 8 <= d.byteLength) {
      var id = String.fromCharCode(d.getUint8(o), d.getUint8(o + 1), d.getUint8(o + 2), d.getUint8(o + 3)), n = d.getUint32(o + 4, true);
      if (id === 'fmt ') rate = d.getUint32(o + 12, true);
      if (id === 'data') { data = new Int16Array(buf.slice(o + 8, o + 8 + n)); break; }
      o += 8 + n + (n & 1);
    }
    var x = new Float32Array(data.length);
    for (var i = 0; i < data.length; i++) x[i] = data[i] / 32768;
    return { rate: rate, x: x };
  }

  // the pace of the blocks: a timer in a worker — a page whose tab is hidden has its own timers slowed to one a second
  // and then one a minute, which stalls the measure (a clip took twenty minutes)
  var tick = (function () {
    var w = null, fn = null;
    try {
      w = new Worker(URL.createObjectURL(new Blob(['onmessage=function(e){setTimeout(function(){postMessage(0)},e.data)}'], { type: 'text/javascript' })));
      w.onmessage = function () { var f = fn; fn = null; if (f) f(); };
    } catch (e) { w = null; }
    return function (f, ms) { if (!w) return setTimeout(f, ms); fn = f; w.postMessage(ms); };
  })();
  var tick2 = (function () {
    var w = null, fn = null;
    try {
      w = new Worker(URL.createObjectURL(new Blob(['onmessage=function(e){setTimeout(function(){postMessage(0)},e.data)}'], { type: 'text/javascript' })));
      w.onmessage = function () { var f = fn; fn = null; if (f) f(); };
    } catch (e) { w = null; }
    return function (f, ms) { if (!w) return setTimeout(f, ms); fn = f; w.postMessage(ms); };
  })();
  function measure(c) {
    var P = S.data.passages[(S.data.tasks.filter(function (t) { return t.id === c.task; })[0] || {}).p] || {};
    var t0 = Date.now();
    return Promise.all([S.c.storage.from('recitations').download(c.path), lex(c.surah)]).then(function (r) {
      if (r[0].error) throw r[0].error;
      var L0 = r[1];
      return r[0].data.arrayBuffer().then(function (buf) {
        var a = pcm(buf), final = {}, allW = {}, other = null, tj = [], stretches = [];
        return new Promise(function (ok) {
          var L = LiveRecite({
            parts: [{ s: c.surah, a: c.ayah, b: c.ayah_to }], input: { rate: a.rate },
            tajweed: function () { return !!TJ[c.kind]; }, lang: 'ar',
            onWord: function (p, w, cls) {
              var loc = c.surah + ':' + w.ayah + ':' + w.n;
              allW[loc] = w.text;
              if (cls !== 'ti') final[loc] = { cls: cls, skip: !!w.skip, heard: w.heard || '', text: w.text };
            },
            onResult: function (res) {
              stretches.push({ pos: res.pos, next: res.next, heard: res.heard, sec: res.seconds, back: res.back || null, skipped: res.skipped || 0,
                sought: res.sought || null, relistened: res.relistened || 0, verified: res.verified || 0, fit: res.fit || null, level: res.level, led: res.led || 0, unclear: !!res.unclear, other: res.other ? res.other.text : null,
                bad: (res.words || []).filter(function (x) { return x.status !== 'ok' || x.verified; }).map(function (x) { return x.k + ':' + x.status + (x.heard ? '«' + x.heard + '»' : '') + (x.fit != null ? '~' + x.fit : '') + (x.verified ? '✓' : ''); }) });
            },
            onOther: function (p, w) { other = w ? c.surah + ':' + w.ayah + ':' + w.n : '?'; },
            onTajweed: function (p, s, d) {
              var idx = 0;
              (d.counts || []).forEach(function (cnt, ai) {
                var av = d.ayah + ai, rs = (d.words || []).slice(idx, idx + cnt); idx += cnt;
                rs.forEach(function (x, j) {
                  if (!x || x.ok !== false) return;
                  var loc = s + ':' + av + ':' + (j + 1), row = L0[loc] || {};
                  var ns = (x.notes || []).filter(function (n) { return !(row.stop && /idgham|ikhfa|iqlab|ghunn/i.test(n.rule || '')); });
                  if (ns.length) tj.push({ loc: loc, rules: ns.map(function (n) { return n.rule; }),
                    notes: ns.map(function (n) { return (n.msg && n.msg.ar) || n.rule; }), target: loc === c.target });
                });
              });
            },
            tick: function (f, ms) { tick2(f, ms); },
            onState: function (st) { if (st === 'stopped') ok(); }
          });
          L.start();
          // the recording, in blocks about as long as the microphone's (4096 at 48 kHz), then a second of silence
          var B = Math.round(a.rate * 4096 / 48000), k = 0, sil = new Float32Array(B), tail = Math.ceil(a.rate * 1.5 / B);
          var step = function () {
            if (k < a.x.length) { L.feed(a.x.slice(k, k + B)); k += B; }
            else if (tail-- > 0) L.feed(sil);
            else return L.stop(true);
            tick(step, 1000 * B / a.rate / S.speed);
          };
          step();
        }).then(function () { return new Promise(function (ok) { tick(ok, TJ[c.kind] ? 6000 : 300); }); }).then(function () {
          // every word of the passage, from the lexicon (the engine numbers words like the Mushaf)
          var words = Object.keys(L0).filter(function (loc) { var q = loc.split(':'); return +q[1] >= c.ayah && +q[1] <= c.ayah_to; });
          var inTarget = function (loc) {
            if (!c.target) return false;
            return c.kind === 'ayah' ? loc.indexOf(c.target + ':') === 0 : loc === c.target;
          };
          var errors = [], fa = 0, unreached = 0, tHit = 0, tAll = 0, slips = c.slips || [], slipHit = 0;
          words.forEach(function (loc) {
            var f = final[loc], tg = inTarget(loc);
            if (tg) tAll++;
            if (!f) { unreached++; return; }
            if (f.cls === 'wrong' || f.cls === 'missing') {
              errors.push({ loc: loc, text: L0[loc].u, cls: f.cls, skip: f.skip, heard: f.heard, target: tg });
              // the reader's own real slip (confirmed, beyond the task): found rightly, not a false alarm
              if (tg) tHit++; else if (slips.indexOf(loc) >= 0) { slipHit++; errors[errors.length - 1].slip = true; } else fa++;
            }
          });
          var det = null;
          // a word said wrong on purpose (left out, another said, a letter or vowel changed): caught when it is called
          // wrong or missing. «Not clear» is not caught — it is not counted against the reader (the owner's rule: a
          // mistake let pass is worse than a right word called wrong), so the measure shows it apart (target_cls)
          if (c.kind === 'word' || c.kind === 'swap' || c.kind === 'harf' || c.kind === 'short') det = tHit > 0;
          else if (c.kind === 'ayah') det = tAll > 0 && tHit * 2 >= tAll;
          else if (c.kind === 'other') det = !!other;
          else if (TJ[c.kind]) det = tj.some(function (x) { return x.target; });
          return {
            clip_id: c.id, engine: ENGINE, level: (function () { try { return localStorage.getItem('lt_live_level') || 'normal'; } catch (e) { return 'normal'; } })(),
            detected: det, false_alarms: fa, unreached: unreached,
            // words left «not clear»: in the Mushaf each asks the reader to say it again (the measure, unasked, counts them)
            result: { unclear: Object.keys(final).filter(function (l) { return final[l].cls === 'unclear'; }).length, target_cls: c.target && final[c.target] ? final[c.target].cls : (c.target && c.kind !== 'ayah' ? 'none' : undefined), slips: slips.length ? [slipHit, slips.length] : undefined, errors: errors, other: other, tj: tj, stretches: stretches, tj_false: tj.filter(function (x) { return !x.target; }).length,
                      words: words.length, ms: Date.now() - t0, speed: S.speed, title: P.title }
          };
        });
      });
    });
  }
  start();
})();
