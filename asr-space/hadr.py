"""تسميع الحدر — the check for a fast recitation that does not pause (most who review read so).

The page sends the microphone's sound about every second, without waiting for a pause. Here the sounds of the words DUE
from the reader's place on are looked for in what was just heard (the sound model's table, frame by frame): «are this
word's sounds there?» — never «what was said?» (the word model, taught on tartil, hears about half the words of a hadr
at 3 words a second, and writes a third of a long stretch; measured Dec 4 2026, tools/hadr_probe.py). Words found are
told at once and the sound before them let go, so each hearing is of a few seconds however long he reads on.

No tajweed: a sound held long or short is one sound (madd, ghunna, shadda are not judged), and the verdict is of the
memorising alone — right / wrong (its sounds are clearly not there) / not clear (neither: shown, never counted).
Pure functions over the table; the service (app.py, POST /hadr) keeps the session and hears the sound."""
import numpy as np

NEG = -1e9
FRAME = 0.02            # seconds a frame of the table covers
LEAD = 0.4              # silence the service puts before and after the sound it hears (ctc_lp)

DEFAULTS = {
    "bonus": 6.0,       # what a due sound laid on the audio earns, against the best sound of its frame (0 when it is the best)
    # The lines are set from the reader's own level, not fixed: a clear reader's right words score about 0 and a word
    # changed for one like it about -10 (Minshawi, murattal); at 3 words a second right words score about -3.5 and
    # the two meet (Diban). One fixed line fit for the fast one let changed words pass at an ordinary pace: five words
    # changed on purpose, one caught (the owner's own trial, Dec 4 2026). level = the median score of his last words
    "level0": -1.0,     # his level taken before enough of his words are known
    "level_n": 8,       # words needed before his own level counts; and it is the median of his last 40
    "level_floor": -4.0,  # never taken lower than this (a sound too poor to judge must not make every word pass)
    "ok": 1.5,          # a word scoring within this of his level: said
    "bad": 3.5,         # further below his level than this: its sounds are not there — wrong (between: not clear)
    "hold": 2,          # the last words laid are not told yet: their end may not have been said
    "ahead": 40,        # words due looked for in one hearing
    "keep": 9.0,        # seconds of sound kept at most
    "stall": 3.5,       # seconds of speech with nothing found before he is looked for elsewhere
    "look": 30,         # words ahead he is looked for when two words in a row are not found (he left words or verses out)
    "seek_n": 3,        # words in a row that must be found there (each of them said, by his own level)
    "seek_ok": 2.0,     # and their mean score within this of his level
    "hole": 4.0,        # a sound scoring further below his level than this, in a word otherwise found: a hole in it
    "hole_rest": 2,     # sounds of the word that must be found beside the hole (and no fewer than the hole's own)
    "hole_fr": 1,       # frames another sound must lead in the hole to count as said there
    "alts": 0,          # (see Alts) 1: the word due is weighed against the Qur'an's words one sound from it; 2: weighed and logged only
    "alt_lv": -1.5,     # only for a reader heard this clearly (his level): a fast reader's sounds are too blurred to weigh words one sound apart
    # (the owner's voice, Dec 5 2026, 250 words weighed without changing the verdict: «هم» with a faint هاء fit «أمّ»
    # at -0.8 against -1.9 — a word truly said in another's place fits at about 0: the other word must fit that well)
    "alt_ok": 0.3,      # the other word must fit the sound within this of his level (all its sounds there) — a word truly said fits at 0 (the owner's five swaps, Dec 5 2026, all at -0.0); «أن» heard «عن» at -0.5 was a hamza misheard. Minshawi, 30 near words said: the same 26 caught at 0.3 as at 0.75
    "alt_gap": 1.5,
    "short": 1,         # with «other»: a word of three sounds or fewer never told wrong by its sounds alone
    "other": 0,         # (see the end of _tell) frames of another letter needed to tell a word wrong by its own sounds
    "demote": 0,        # 1: (see the end of _tell) a word wrong by its own sounds, half of them found, no near word said: not heard     # and better than the word due by this much
    "short_sure": None,
    "back_near": 0,      # (_near_back) words behind him looked at when a phrase found ahead also lies there  # (see _tell) a short word scoring below this is told «found, not sure», not right
    # following (the owner, Dec 7 2026): nothing is judged, only where he is shown — he may go back a verse or two, or
    # on, anywhere in the passage: looked for in all of it, sooner, near and far alike, and nothing marked left out
    "free": 0,
    "free_stall": 2.0,  # seconds with nothing found before he is looked for elsewhere, when following
    "free_top": 6,      # places weighed in full, of those the quick look found most like what was heard
    # following, the words he passed over shown (the owner, Dec 7 2026: reviewing without looking at the screen — in
    # the car — a glance at the end of the page shows a word or a verse left out): a jump ahead from a word heard to a
    # word heard marks the words between left out; sound let go unheard between them marks nothing
    "free_miss": 0,
    # (his recordings, Dec 7 2026: words he said but the service did not hear came out red — found ahead after 2 s
    # of sound, the words between were taken as passed over) a jump marks them left out only when what was found
    # begins at once in the sound kept: no more than this many seconds said before it. And never before his first
    # words found: he may begin anywhere
    "free_gap": 1.0,
    "hole_lv": None,    # (see hole_of) a hole where another sound is clearly heard makes the word wrong, for a reader at this level or better
}

# A word «not clear» is nearly always a word whose sounds are ALL found but one: the owner's own page (al-Baqarah
# 25-29, Dec 5 2026, his level 0.0): 19 words not clear, their other sounds at 0 and one sound (a هاء and its vowel,
# a hamza after فَ / وَ, a last ميم) at -6 to -17 — the mean of the word's sounds then falls out of «said». The word
# is known (the text), so the question left is narrow: in the frames of that one sound, was ANOTHER sound said
# (لهم / لكم — a mistake) or none that is clear (the sound faint, or run into its neighbours)? None: the word is
# «inferred» — written, told apart from a word matched, counted neither right nor wrong (the owner's idea, Dec 5).
CONS = "ءبتثجحخدذرزسشصضطظعغفقكلمنهوي"
SAME = [set("َاٲ"), set("ُۥو"), set("ِۦي")]


class Alts:
    """The Qur'an's own words that differ from a word by ONE sound said in another's place, or by their last two
    sounds (the pronoun at a word's end: «به / بها», «إليه / إليها» — the commonest slips of memorising): what a
    reader may truly have said in a word's place. A sound heard alone in a word's hole is often misheard (the owner's
    voice, Dec 5 2026: a stray sound of one frame in 9 right words of 264) — a stray sound seldom makes a WORD.
    entries: (sounds as written for the model, the word's text)."""

    def __init__(self, entries, idmap):
        self.idmap = idmap; self.words = {}; cnt = {}; self.texts = {}
        for ph, text in entries:
            t = tuple(ids_of([(0, ph)], idmap)[0])
            if len(t) < 2: continue
            cnt[t] = cnt.get(t, 0) + 1
            self.texts.setdefault(t, set()).add(self.bare(text))
            if t not in self.words: self.words[t] = (ph, text)
        self.cnt = cnt; self.sub = {}; self.tail = {}
        for t in self.words:
            for j in range(len(t)): self.sub.setdefault((len(t), j, t[:j] + t[j + 1:]), []).append(t)
            if len(t) >= 4:
                for cut in (1, 2): self.tail.setdefault(t[:-cut], []).append(t)
        self.memo = {}

    @staticmethod
    def bare(text):
        """a word's letters without its marks: the same written word, however its place in the verse sounds it
        («مثلًا» before a ي is said «مثلَيْ», at a stop «مثلا» — the owner's reading, Dec 5 2026: taken for another word)"""
        return "".join(ch for ch in text if not ("\u064b" <= ch <= "\u065f" or ch in "\u0670\u0640\u06d6\u06d7\u06d8\u06d9\u06da\u06db\u06dc\u06df\u06e0\u06e2\u06e5\u06e6\u06ed"))

    def same(self, t, u):
        """one word as its place in the verse sounds it (a vowel long or short, a tanween, a vowel added at the end):
        «قالوا / قالُ», «الذي / الذِ», «لكم / لكمُ» — never «said in its place». The last vowel's own kind is kept: it is
        the pronoun («به / بها», «أنه / أنها», «فيها / فيه» — the owner's reading, Dec 5 2026 evening: taking it away
        made these one word, and none of them was ever weighed)"""
        a, b = self.norm(t), self.norm(u)
        if a == b: return True
        if len(a) == len(b) + 1: a, b = b, a
        return len(b) == len(a) + 1 and b[:-1] == a and b[-1] in self._hv

    def norm(self, t):
        if not hasattr(self, "_nm"):
            g = self.idmap.get
            self._nm = {g("ا"): g("َ"), g("ٲ"): g("َ"), g("ۥ"): g("ُ"), g("ۦ"): g("ِ")}
            self._dr = {g(x) for x in "ں۾ڇ۪ـؙۜ"}; self._hv = {g(x) for x in "َُِ"}
        o = []
        for i in t:
            i = self._nm.get(i, i)
            if i in self._dr or (o and o[-1] == i): continue
            o.append(i)
        return tuple(o)

    def of(self, ph, most=8):
        """[(sounds as written, text)] of the words one sound (or one ending) from this one, the commonest first"""
        if ph in self.memo: return self.memo[ph]
        t = tuple(ids_of([(0, ph)], self.idmap)[0]); out = set()
        for j in range(len(t)): out.update(self.sub.get((len(t), j, t[:j] + t[j + 1:]), ()))
        if len(t) >= 4:                                 # the same word with another ending, a sound longer or shorter at most
            for cut in (1, 2): out.update(x for x in self.tail.get(t[:-cut], ()) if abs(len(x) - len(t)) <= 1 and x[:len(t) - 2] == t[:-2])
        out.discard(t)
        # (the owner's page 6, Dec 5 2026: «في» (فِ, two sounds) taken for «إن», «على» for «ألّا», and on page 5 «أن» for
        # «عن»: a word of two sounds has near words the sound fits by chance, and the sound model hears ء for ع —
        # neither is weighed)
        if len(self.norm(t)) < 4: out = set()
        # (the owner's wird: «أو» taken for «لو» and «من», «بني» for «ابني», «على» for «ولا», «أن» for «لن» — a word's
        # first sound is the one his voice let fall most: a near word differing only there is not weighed)
        nt = self.norm(t)
        out = {x for x in out if self.norm(x)[1:] != nt[1:] and self.norm(x)[-len(nt) + 1:] != nt[1:]}
        g = self.idmap.get; AE = {g("ء"), g("ع")}
        out = {x for x in out if not (len(x) == len(t) and all(p == q or {p, q} <= AE for p, q in zip(x, t)))}
        mine = self.texts.get(t, set())
        out = {x for x in out if not self.same(x, t) and not (self.texts.get(x, set()) & mine)}
        r = [self.words[x] for x in sorted(out, key=lambda x: -self.cnt[x])[:most]]
        self.memo[ph] = r
        return r


def said_instead(lp, a, b, ph, sc, lv, cfg, alts, idmap):
    """the word of the Qur'an, one sound from the word due, that the sound between two frames fits better: (its
    text, its score) or None"""
    if alts is None or b - a < 3: return None
    seg = lp[max(0, a):b]
    n0, s0, _ = lay(seg, [(0, ph)], idmap, cfg["bonus"], **lkw(cfg))
    mine = s0[0] if n0 and s0[0] is not None else -20.0
    best = None
    for aph, text in alts.of(ph):
        n1, s1, _ = lay(seg, [(0, aph)], idmap, cfg["bonus"], **lkw(cfg))
        if not n1 or s1[0] is None: continue
        if s1[0] >= lv - cfg["alt_ok"] and s1[0] >= mine + cfg["alt_gap"] and (best is None or s1[0] > best[1]): best = (text, s1[0])
    return best


def other_heard(lp, a, b, due, idmap):
    """frames between a and b led clearly (more likely than not) by a letter the word due does not have"""
    inv = {v: k for k, v in idmap.items()}
    mine = set(due) | {"ا", "و", "ي", "ٲ", "ۥ", "ۦ"}
    n = 0
    for t in range(max(0, a), min(len(lp), b)):
        i = int(lp[t].argmax())
        ch = inv.get(i, "")
        if i and ch in CONS and ch not in mine and lp[t, i] > -0.7: n += 1
    return n


def hole_of(lp, S, lv, cfg, idmap, a_edge, b_edge):
    """S: a word's sounds [(id, score, first frame, last frame)]. Returns None (no single hole in a word otherwise
    found) or (True | False, what was heard there): True = nothing else said in the hole's place"""
    low = [j for j, x in enumerate(S) if x[1] < lv - cfg["hole"]]
    if not low or len(low) > 2 or low[-1] - low[0] != len(low) - 1: return None
    rest = [x[1] for j, x in enumerate(S) if j not in low]
    # (a short word — «هو», «مِن» — has two sounds left beside its hole: enough when they are at least half of it)
    if len(rest) < cfg["hole_rest"] or len(rest) < len(low) or float(np.mean(rest)) < lv - cfg["ok"]: return None
    a = (S[low[0] - 1][3] + 1) if low[0] and S[low[0] - 1][3] is not None else a_edge
    b = S[low[-1] + 1][2] if low[-1] + 1 < len(S) and S[low[-1] + 1][2] is not None else b_edge
    if a is None or b is None: return None
    b = min(b, a + 30)
    inv = {v: k for k, v in idmap.items()}
    due = {inv.get(S[j][0], "") for j in low}
    near = {inv.get(S[j][0], "") for j in (low[0] - 1, low[-1] + 1) if 0 <= j < len(S)}
    ok_ = set(due) | near
    for g in SAME:                                      # a vowel run on from the sound beside the hole («تِها» heard «تِي») is that sound
        if g & (due | near): ok_ |= g
    heard, det = [], {}
    for t in range(max(0, a), min(len(lp), b)):
        i = int(lp[t].argmax())
        ch = inv.get(i, "")
        if not i or not ch or lp[t, i] < -0.7: continue
        if (ch in CONS or any(ch in g for g in SAME)) and ch not in ok_:
            if not heard or heard[-1] != ch: heard.append(ch)
            d = det.setdefault(ch, [0, -99.0]); d[0] += 1; d[1] = max(d[1], float(lp[t, i]))
    # for the log: each other sound heard, the frames it leads and its best score there («ف2:-0.1»), and the hole's
    # frames — to learn on real voices how a sound truly said in another's place differs from one misheard
    heard = [h for h in heard if det[h][0] >= cfg["hole_fr"]]
    hole_of.last = " ".join(f"{_READ.get(h, h)}{det[h][0]}:{det[h][1]:.1f}" for h in det) + f" /{max(0, min(len(lp), b) - max(0, a))}"
    return (not heard, "".join(_READ.get(h, h) for h in heard))




def ids_of(words, idmap):
    ids, owner, wend = [], [], []
    for n_, (key, ph) in enumerate(words):
        prev = None
        for ch in ph:
            i = idmap.get(ch)
            if i is None or i == prev: continue        # a sound held (madd, shadda, ghunna) is one sound
            ids.append(i); owner.append(n_); prev = i
        wend.append(len(ids))
    return ids, owner, wend


def lkw(c):
    """the scoring trials (the owner's study of the words not heard, Dec 6 2026) — all off by default"""
    return {"share": c.get("share", 0), "gop": c.get("gop", 0), "floor": c.get("floor")}


def lay(lp, words, idmap, bonus, sounds=None, starts=None, share=0, gop=0, floor=None):
    """The words due (in order, from the first) laid along the sounds heard; the laying may begin anywhere in the sound
    and stops after the last word worth taking. Returns (n, scores, ends): how many words it holds, each one's score
    (mean over its sounds of the best frame's log-likelihood) and the frame its last sound ends at."""
    ids, owner, wend = ids_of(words, idmap)
    U = len(ids)
    if not U or not len(lp): return 0, [], []
    lpn = lp - lp.max(1, keepdims=True)
    T = lpn.shape[0]
    ext = np.zeros(2 * U + 1, np.int64); ext[1::2] = ids
    S = len(ext)
    skip_ok = np.zeros(S, bool)
    skip_ok[2:] = (ext[2:] != 0) & (ext[2:] != ext[:-2])
    is_lab = ext != 0
    end_ok = np.zeros(S, bool)
    for e_ in wend:
        if e_ > 0: end_ok[2 * e_ - 1] = True; end_ok[2 * e_] = True
    step1 = np.where(is_lab, bonus, 0.0)
    dp = np.full(S, NEG); bp = np.zeros((T, S), np.int8)
    best_end, best_t, best_s = NEG, -1, -1
    idx = np.arange(S)
    for t in range(T):
        e = lpn[t, ext]
        one = np.empty(S); one[0] = NEG; one[1:] = dp[:-1]; one += step1
        two = np.empty(S); two[:2] = NEG; two[2:] = dp[:-2]; two += bonus; two[~skip_ok] = NEG
        enter = np.full(S, NEG); enter[0] = 0.0; enter[1] = bonus
        # a sound held long is heard as several beats with quiet between them (a madd of two counts: «ا . ا»): from
        # the quiet after a sound, back to that same sound — else the second beat stood in the way of the next word,
        # and the laying stopped there for good (Minshawi, «وجعلنا | سراجا», Dec 4 2026)
        again = np.empty(S); again[:-1] = dp[1:]; again[-1] = NEG; again[~is_lab] = NEG
        cand = np.stack([dp, one, two, enter, again])
        k = cand.argmax(0); dp = cand[k, idx] + e; bp[t] = k
        m = np.where(end_ok, dp, NEG); s_ = int(m.argmax())
        if m[s_] > best_end: best_end, best_t, best_s = m[s_], t, s_
    if best_t < 0 or best_end <= 0: return 0, [], []
    n = owner[(best_s - 1) // 2] + 1 if best_s % 2 else owner[best_s // 2 - 1] + 1
    best, last, first, f0, f1 = {}, {}, {}, {}, {}
    s_, t = best_s, best_t
    while t >= 0:
        if ext[s_] != 0:
            u = (s_ - 1) // 2
            v = float(lp[t, ext[s_]])
            if v > best.get(u, NEG): best[u] = v
            if u not in f1: f1[u] = t
            f0[u] = t
            if owner[u] not in last: last[owner[u]] = t
            first[owner[u]] = t
        k = bp[t, s_]
        if k == 3: break
        s_ += 1 if k == 4 else -int(k); t -= 1
    if share or gop:
        # share: a sound's best frame looked for this many frames past either edge of its own stretch — the end of a
        # word said into the next one («هم فيها»: the م closed quickly into the ف) is heard on its neighbour's frames.
        # gop: each frame's score for a sound taken against the other sounds alone, not the quiet ("blank") — in a
        # sound a tenth of a second long the quiet takes most frames and drags it down
        src = lp
        if gop:
            pb = np.clip(np.exp(lp[:, 0]), 0.0, 1.0 - 1e-6)
            src = lp - np.log1p(-pb)[:, None]
        wlen = [wend[i] - (wend[i - 1] if i else 0) for i in range(len(wend))]
        for u in list(best):
            sh = share if share > 0 or wlen[owner[u]] <= 3 else 0          # share < 0: short words only
            g = src if (gop == 1 or (gop == 2 and wlen[owner[u]] <= 3)) else lp   # gop 2: short words only
            a_, b_ = max(0, f0[u] - abs(sh)), min(T, f1[u] + abs(sh) + 1)
            best[u] = float(g[a_:b_, ids[u]].max())
    if floor is not None:
        for u in list(best): best[u] = max(best[u], floor)
    sc = [[] for _ in range(n)]
    for u in range(U):
        if owner[u] < n: sc[owner[u]].append(best.get(u, -20.0))
    if sounds is not None:        # each word's sounds one by one: [(sound id, its best frame's score, first frame, last frame)]
        sounds[:] = [[] for _ in range(n)]
        for u in range(U):
            if owner[u] < n: sounds[owner[u]].append((ids[u], best.get(u, -20.0), f0.get(u), f1.get(u)))
    scores = [round(float(np.mean(v)), 2) if v else None for v in sc]
    if starts is not None: starts[:] = [first.get(i) for i in range(n)]
    ends = [last.get(i) for i in range(n)]
    for i in range(n):                                  # a word with no sound of its own on the path: its neighbour's end
        if ends[i] is None: ends[i] = ends[i - 1] if i else 0
    return n, scores, ends


# the sound model's own script, made readable: long vowels and the marks of ghunna / qalqala / ikhfa as plain letters
_READ = {"ۥ": "و", "ۦ": "ي", "ٲ": "ا", "ں": "ن", "۾": "م"}
_DROP = set("ڇ۪ـؙۜ")


def heard_as(lp, a, b, idmap):
    """what was said between two frames, as the sound model hears it by itself (the likeliest sound of each frame,
    no text laid on it): shown beside a word judged wrong, so the reader sees what was taken in its place"""
    if b <= a: return ""
    inv = {v: k for k, v in idmap.items()}
    out, prev = [], 0
    for i in lp[max(0, a):b].argmax(1):
        i = int(i)
        if i != prev and i != 0:
            ch = inv.get(i, "")
            ch = _READ.get(ch, ch)
            if ch and ch not in _DROP and (not out or out[-1] != ch): out.append(ch)
        prev = i
    return "".join(out)


def verdict(score, level, cfg):
    if score is None: return "unclear"
    return "ok" if score >= level - cfg["ok"] else "wrong" if score <= level - cfg["bad"] else "unclear"


class Follow:
    """One reader's place in one passage. phon: [(k, sounds)] for every word of the passage, in order; ayah_of[k].
    step(lp, seconds, final) is given the table of the sound kept so far (self.buf seconds of it) and answers the
    words now told: [{k, status, fit}], and how many seconds of sound may be let go (self.cut)."""

    def __init__(self, phon, ayah_of, idmap, pos=0, cfg=None, alts=None):
        self.phon, self.ayah_of, self.idmap = phon, ayah_of, idmap
        self.alts = alts
        self.cfg = dict(DEFAULTS, **(cfg or {}))
        self.pos = pos
        self.idle = 0.0                                 # seconds of sound heard since a word was last told
        self.paused = False                             # he stopped (a pause): he may begin again from the verse's start
        self.dropped = False                            # sound let go with nothing found in it, since the last word told
        self.fits = []                                  # the scores of his last words told (his level)
        self.jumps = []                                 # following: each move to another place (from, to, seconds said before, words heard, sound let go)
        self.starts = [k for k in range(len(phon)) if k == 0 or ayah_of[k] != ayah_of[k - 1]]

    def level(self):
        c = self.cfg
        if len(self.fits) < c["level_n"]: return c["level0"]
        return max(c["level_floor"], float(np.median(self.fits[-40:])))

    def _tell(self, base, n, scores, ends, hold, snd=None, starts=None, lp=None, final=False, upto=None):
        c = self.cfg
        m = n - hold
        if upto is not None: m = min(m, upto)
        lv = self.level()
        out = []
        for i in range(max(0, m)):
            sc = scores[i]
            # where he pauses (a quiet after the word, a verse's end, the end of what he said) the word is said as at
            # a stop: its last vowel dropped, a tanween become an alif («أفواجا», «سرابا» — the script here is of
            # reading on). Its ending is then not weighed: the word is judged by its sounds before it. The owner's
            # trial, Dec 4 2026: the words marked wrong were the tanween words at the verses' ends
            if snd and sc is not None and len(snd[i]) >= 4:
                k = base + i
                gap = (starts[i + 1] - ends[i]) if (starts and i + 1 < n and starts[i + 1] is not None) else 99
                at_end = k + 1 >= len(self.phon) or self.ayah_of[k + 1] != self.ayah_of[k]
                if gap >= 12 or at_end or (final and i == n - 1):
                    sc = max(sc, round(float(np.mean([x[1] for x in snd[i][:-2]])), 2))
            w = {"k": base + i, "status": verdict(sc, lv, c), "fit": sc}
            # how the verdict was reached, for the service's log of words not heard (numbers only): his level, each
            # sound's best frame, the frames the word took
            if snd: w["how"] = {"lv": round(lv, 2), "raw": scores[i], "snd": [(int(x[0]), round(float(x[1]), 1)) for x in snd[i]],
                                "a": starts[i] if starts else None, "b": ends[i]}
            # the هاء is the faintest of the sounds and a fast reader all but drops it («بِهِ» in «لنخرج به حبا» was
            # marked wrong for three readers who said it, Dec 4-5 2026 — its other sounds all there). A word whose
            # only sounds not found are a هاء and the vowel after it is not called wrong: «not clear»
            if w["status"] == "wrong" and snd and snd[i]:
                hid = self.idmap.get("ه"); har = {self.idmap.get(x) for x in "\u064e\u064f\u0650"}
                rest = [x[1] for j, x in enumerate(snd[i]) if x[0] != hid and not (x[0] in har and j and snd[i][j - 1][0] == hid)]
                if rest and len(rest) < len(snd[i]) and float(np.mean(rest)) >= lv - c["ok"]: w["status"] = "unclear"
            alt = None
            if c["alts"] and self.alts is not None and w["status"] in ("unclear", "ok") and lp is not None and starts and scores[i] is not None and starts[i] is not None:
                # only a word with a sound not found is weighed against others (a word all there is itself)
                if snd and snd[i] and lv >= c["alt_lv"] and min(x[1] for x in snd[i]) < lv - c["hole"]:
                    a_ = (ends[i - 1] + 1) if i else max(0, starts[i] - 2)
                    b_ = starts[i + 1] if (i + 1 < n and starts[i + 1] is not None) else ends[i] + 3
                    alt = said_instead(lp, a_, b_, self.phon[base + i][1], scores[i], lv, c, self.alts, self.idmap)
                    if alt and "how" in w: w["how"]["alt"] = f"{alt[0]} {alt[1]:.1f}"
                    if alt and c["alts"] == 1: w["status"] = "wrong"; w["said"] = alt[0]
                    else: alt = None                      # (alts = 2: weighed and logged only, the verdict as it was)
            if w["status"] in ("unclear", "ok") and lp is not None and snd and snd[i] and starts and sc is not None:
                h = hole_of(lp, snd[i], lv, c, self.idmap, (ends[i - 1] + 1) if i else starts[i],
                            starts[i + 1] if (i + 1 < n and starts[i + 1] is not None) else ends[i] + 1)
                if h is not None:
                    if "how" in w: w["how"]["hole"] = "-" + hole_of.last if h[0] else hole_of.last
                    # (with the words one sound away weighed: none of them was said — a stray sound in the hole is no word)
                    if (h[0] or c["alts"] == 1 and self.alts is not None) and w["status"] == "unclear": w["status"] = "inferred"
                    # another sound clearly said in the hole's place: a word one letter off. Told wrong only for a
                    # reader heard clearly (hole_lv: his level at least this) — off until seen on real voices
                    elif not h[0] and c["hole_lv"] is not None and lv >= c["hole_lv"]: w["status"] = "wrong"
            # a short word not heard clearly is not told right (the owner, Dec 6 2026, lying down: «من» passed where
            # «أم» was due — a word of three sounds or fewer, heard faintly, fits other short words as well as its own).
            # Told as found but not sure (pale), never as said
            if c.get("short_sure") is not None and w["status"] == "ok" and snd and snd[i] and len(snd[i]) <= 3 \
                    and (sc is None or sc < c["short_sure"]):
                w["status"] = "inferred"
            if w["status"] == "wrong" and lp is not None and starts:
                a = (ends[i - 1] + 1) if i else max(0, (starts[i] or 0) - 10)
                b = starts[i + 1] if (i + 1 < n and starts[i + 1] is not None) else ends[i] + 1
                # a word wrong by its own sounds: if one of the Qur'an's near words is what was said, it is named
                if alt is None and c["alts"] and self.alts is not None and scores[i] is not None and lv >= c["alt_lv"]:
                    nm = said_instead(lp, a, b + 2, self.phon[base + i][1], scores[i], lv, c, self.alts, self.idmap)
                    if nm and "how" in w: w["how"]["alt"] = f"{nm[0]} {nm[1]:.1f}"
                    if nm and c["alts"] == 1: w["said"] = nm[0]; alt = nm
                w["heard"] = w.pop("said", None) or heard_as(lp, a, b, self.idmap)
                # nothing said in its place (no room between the word before and the word after, or no sound there): the
                # word was left out, not said wrongly — told apart, each has its colour on the page (the owner, Dec 5 2026)
                if alt is None and (b - a < 8 or len(w["heard"]) < 2): w["status"] = "missing"; w.pop("heard", None)
                # a reader heard clearly, the word's sounds half there or more, and none of the Qur'an's near words said
                # in its place: a word misheard more likely than said wrong (the owner's reading of page 5, Dec 5 2026:
                # «فيها», «من», «فوقها», «وهو» read right and told wrong by their own sounds) — not heard, not wrong
                elif alt is None and c["demote"] and self.alts is not None and lv >= c["alt_lv"] and snd and snd[i] \
                        and 2 * sum(1 for x in snd[i] if x[1] >= lv - c["hole"]) >= len(snd[i]):
                    w["status"] = "unclear"; w.pop("heard", None)
                # (the owner's wird, Dec 5 2026, lying down and tired — 2,620 words, no slip of his, 46 told wrong or left
                # out: short words, most of their sounds faint, nothing else in their place). A word is told wrong only if
                # another letter is clearly heard where it lay, and a word of three sounds or fewer is never told wrong
                # or left out by its sounds alone (no near word said): faint is not wrong — not heard
                if alt is None and (c["other"] or c["short"] > 1) and w["status"] in ("wrong", "missing") and lv >= c["alt_lv"]:
                    due = self.phon[base + i][1]
                    short = self.alts is not None and len(self.alts.norm(tuple(ids_of([(0, due)], self.idmap)[0]))) <= 3
                    o_ = other_heard(lp, starts[i] if starts[i] is not None else a, ends[i] + 1, due, self.idmap)
                    if "how" in w: w["how"]["other"] = o_
                    if (short and c["short"]) or o_ < c["other"]: w["status"] = "unclear"; w.pop("heard", None)
            out.append(w)
        # never end what is told on a word not right: whether it was said is only known once a right word follows it
        # (when he has stopped, nothing follows: it is told as it is)
        # (when he has stopped nothing follows — but words laid on what he did not say must not be told then either:
        # he stopped near a page's end to go back to a verse, and words of the verse below were written that he never
        # said, the owner Dec 5 2026. Only the passage's own last two words are told as they are when he stops)
        while out and out[-1]["status"] != "ok" and upto is None and not (final and out[-1]["k"] >= len(self.phon) - 2): out.pop()
        return out, (ends[len(out) - 1] if out else None)

    def _free_cands(self, lp):
        """following: the places in the whole passage most like what was heard. A quick look first — the sounds most
        likely at each moment, read as a string, and each place's next words matched against it anywhere in it (a
        local alignment) — and only the best few are then laid in full"""
        c = self.cfg
        best = lp.argmax(1); seq = []
        for i in best:
            i = int(i)
            if i != 0 and (not seq or seq[-1] != i): seq.append(i)
            elif i == 0 and seq and seq[-1] != 0: seq.append(0)
        seq = [i for i in seq if i != 0][-160:]
        if len(seq) < 6: return []
        D = np.array(seq)
        out = []
        for k0 in range(len(self.phon)):
            if k0 == self.pos: continue
            P = ids_of(self.phon[k0:k0 + 4], self.idmap)[0]
            if len(P) < 4: continue
            H = np.zeros(len(D) + 1); top = 0.0
            for pi in P:                                  # Smith-Waterman, one row at a time: match +1, else -1, gaps -1
                Hn = np.zeros(len(D) + 1)
                diag = H[:-1] + np.where(D == pi, 1.0, -1.0)
                up = H[1:] - 1.0
                Hn[1:] = np.maximum(0.0, np.maximum(diag, up))
                ar = np.arange(len(D) + 1)                  # gaps along what was heard (-1 each)
                Hn = np.maximum.accumulate(Hn + ar) - ar
                top = max(top, float(Hn.max())); H = Hn
            out.append((top / len(P), k0))
        out.sort(reverse=True)
        return [k for sc, k in out[:c["free_top"]] if sc >= 0.5]

    def _near_back(self, ahead):
        """places just behind where he is that begin with a word found again ahead (a phrase said twice in the passage):
        he may have gone back to say it again, not passed over to its second place (the owner, Dec 7 2026: «وما تنفقوا
        من خير» said again in 2:272 was taken for the same words in 2:273, and the verse between marked left out)"""
        nb = self.cfg.get("back_near", 0)
        if not nb: return []
        heads = {self.phon[j][1] for j in ahead}
        return [k for k in range(max(0, self.pos - nb), self.pos) if self.phon[k][1] in heads]

    def _left_out(self, lp, n, scores, ends, snd, sts, final):
        """Two words in a row not found among the words laid: he may have left words out — a word, a verse («وجعلنا
        الليل لباسا» passed over, the next verse beginning with the same word: the owner's trial, Dec 4 2026, where
        the verse after was marked wrong word by word). He is looked for at each of the next words; found where the
        words from there lie well on the sound that follows the last word found. Returns (j, k0, laid) or None."""
        c = self.cfg; lv = self.level()
        st = [w["status"] for w in self._tell(self.pos, n, scores, ends, 0, snd, sts, None, final, upto=n)[0]]
        j = next((i for i in range(len(st) - 1) if st[i] == "wrong" and st[i + 1] == "wrong"), None)
        if j is None: return None
        a0 = (ends[j - 1] + 1) if j else 0
        sub = lp[a0:]
        if len(sub) < 60: return None
        g = self.pos + j
        need = c["seek_n"] + (1 if lv < -2 else 0)      # one more where his sound is less clear (a fast hadr)
        stay = float(np.sum([x - (lv - c["bad"]) for x in scores[j:n] if x is not None]))
        best = None
        fwd = list(range(g + 1, min(len(self.phon), g + 1 + c["look"])))
        for k0 in fwd + [k for k in self._near_back(fwd) if k < g]:
            snd2, sts2 = [], []
            n2, s2, e2 = lay(sub, self.phon[k0:k0 + c["ahead"]], self.idmap, c["bonus"], sounds=snd2, starts=sts2, **lkw(c))
            if n2 < need or sts2[0] is None or sts2[0] > 100: continue
            head = [x for x in s2[:need] if x is not None]
            if len(head) < need or min(head) < lv - c["ok"]: continue             # each of them said, by his own level
            gain = float(np.sum([x - (lv - c["bad"]) for x in s2 if x is not None])) - 0.5 * abs(k0 - g)
            if best is None or gain > best[0]: best = (gain, k0, n2, s2, e2, snd2, sts2)
        if best is None or best[0] <= stay + 6: return None
        return j, a0, sub, best

    def step(self, lp, final=False):
        r = self._step(lp, final)
        if final: self.paused = True
        return r

    def _step(self, lp, final=False):
        c = self.cfg
        T = lp.shape[0]
        lead = int(LEAD / FRAME)
        secs = max(0.0, (T - 2 * lead) * FRAME)
        res = {"words": [], "cut": 0.0, "moved": None, "level": round(self.level(), 2)}
        if self.pos >= len(self.phon): return res
        hold = 0 if final else c["hold"]
        due = self.phon[self.pos:self.pos + c["ahead"]]
        snd, sts = [], []
        n, scores, ends = lay(lp, due, self.idmap, c["bonus"], sounds=snd, starts=sts, **lkw(c))
        # the passage's last words have no word after them to wait for: told once their sound has ended
        if n and self.pos + n >= len(self.phon) and T - lead - 1 - ends[n - 1] >= 8: hold = 0
        # after a pause many begin the verse again from its start (or the verse before): looked for there first — the
        # words then told lie before his place, and the page counts a mistake put right as corrected (the owner, Dec 4
        # 2026: «قد يتوقف في نصف الآية ثم يعيد من البداية»). Only where the sound begins with that verse's first words
        # and does not begin with the words due
        if self.paused and secs >= 2.0:
            lv = self.level(); need = c["seek_n"] + (1 if lv < -2 else 0)
            due_now = n >= need and sts and sts[0] is not None and sts[0] <= lead + 50 and min([x for x in scores[:need] if x is not None] or [-99]) >= lv - c["ok"]
            if not due_now:
                here = self.ayah_of[min(self.pos, len(self.phon) - 1)]
                back = [k for k in self.starts if k < self.pos and self.ayah_of[k] >= here - 3]
                best = None
                for k0 in back:
                    snd2, sts2 = [], []
                    n2, s2, e2 = lay(lp, self.phon[k0:k0 + c["ahead"]], self.idmap, c["bonus"], sounds=snd2, starts=sts2, **lkw(c))
                    if n2 < need or sts2[0] is None or sts2[0] > lead + 50: continue
                    head = [x for x in s2[:need] if x is not None]
                    if len(head) < need or min(head) < lv - c["ok"]: continue
                    gain = float(np.sum([x - (lv - c["bad"]) for x in s2 if x is not None]))
                    if best is None or gain > best[0]: best = (gain, k0, n2, s2, e2, snd2, sts2)
                if best:
                    _, k0, n, scores, ends, snd, sts = best
                    res["moved"] = {"from": self.pos, "to": k0}
                    self.pos = k0
            if due_now or secs >= 5 or res["moved"]: self.paused = False
        lo = self._left_out(lp, n, scores, ends, snd, sts, final) if n >= 2 and not c.get("free") else None
        if lo:
            j, a0, sub, (_, k0, n2, s2, e2, snd2, sts2) = lo
            g = self.pos + j
            before, _e = self._tell(self.pos, n, scores, ends, 0, snd, sts, lp, final, upto=j)
            # the words just before the gap, if they are the very words that end what was left out («وجعلنا» of the
            # verse passed over and of the next), were said once: the ones before k0 are his, not left out
            m = 0
            while m < 3 and g - 1 - m >= 0 and k0 - 1 - m >= g and self.phon[k0 - 1 - m][1] == self.phon[g - 1 - m][1]: m += 1
            res["words"] += before
            if k0 > g:                                    # passed over (a place found behind: said again, nothing left out)
                res["words"] += [{"k": k, "status": "missing", "skip": True, "fit": None} for k in range(g, k0 - m)]
                res["words"] += [{"k": k, "status": "ok", "fit": None} for k in range(k0 - m, k0)]
            res["moved"] = {"from": g, "to": k0}
            self.pos = k0
            told, end = self._tell(k0, n2, s2, e2, hold, snd2, sts2, sub, final)
            self.fits += [w["fit"] for w in before + told if w["fit"] is not None]; self.fits = self.fits[-60:]
            res["words"] += told
            if told: self.pos = told[-1]["k"] + 1
            endf = a0 + (end if told else -1)
            self.idle = 0.0; self.dropped = False
            res["cut"] = max(0.0, (endf + 1 - lead) * FRAME)
            return res
        told, end = self._tell(self.pos, n, scores, ends, hold, snd, sts, lp, final)
        # he is not where he was due (nothing found for a while, or what was found is poor): look for him at the start
        # of the verses after (verses passed over) and of this one and the ones before (gone back to say again)
        # (not while the words due are being found here, only few yet — a slow reader says two or three in that time)
        got = [x for x in scores[:n] if x is not None]
        here_ok = bool(got) and float(np.mean(got)) >= self.level() - c["ok"]
        # nothing told for a while though the words laid here are good: they are whole by now (the hold was for a word
        # whose end might not have been said) — told, so that what stops him after them is met from its own place
        if not told and here_ok and n and secs >= c["stall"] and not final:
            told, end = self._tell(self.pos, n, scores, ends, 0, snd, sts, lp, True)
        free = bool(c.get("free"))
        stall = c["free_stall"] if free else c["stall"]
        if not told and not here_ok and (secs >= stall or final) and secs >= 1.5:
            here = self.ayah_of[self.pos]; lv = self.level()
            if free:
                cands = self._free_cands(lp)
            else:
                # at each of the next words (words or verses left out, or other words said in their place), and at the
                # start of this verse and the ones before (gone back to say again)
                cands = list(range(self.pos + 1, min(len(self.phon), self.pos + 1 + c["look"])))
                cands += [k for k in self.starts if k < self.pos and self.ayah_of[k] >= here - 3]
                cands += [k for k in self._near_back(cands[:c["look"]]) if k not in cands]
            best = None
            for k0 in cands:
                d2 = self.phon[k0:k0 + c["ahead"]]
                snd2, sts2 = [], []
                n2, s2, e2 = lay(lp, d2, self.idmap, c["bonus"], sounds=snd2, starts=sts2, **lkw(c))
                need = c["seek_n"] + (1 if lv < -2 else 0)
                if n2 < need: continue
                head = [x for x in s2[:need] if x is not None]
                if len(head) < need or min(head) < lv - c["ok"]: continue
                gain = float(np.sum([x - (lv - c["bad"]) for x in s2 if x is not None])) - (0 if free else 0.5) * abs(k0 - self.pos)
                if best is None or gain > best[0]: best = (gain, k0, n2, s2, e2, snd2, sts2)
            # only when far better than staying: the words due here, laid as far as they go, weigh against it
            stay = float(np.sum([x - (lv - c["bad"]) for x in scores if x is not None])) if n else 0.0
            if best and best[0] > stay + 6:
                _, k0, n2, s2, e2, snd2, sts2 = best
                gap = ((sts2[0] if sts2 and sts2[0] is not None else 10 ** 6) - lead) * FRAME
                # (and only once he is surely found: three words heard — one alone may be a word that opens many
                # verses, «وإذ», heard at the first of them while he began at another: his recordings, Dec 7 2026)
                if free: self.jumps.append((self.pos, k0, round(gap, 2), len(self.fits), self.dropped))
                if free and (k0 < self.pos or self.dropped or not c.get("free_miss") or len(self.fits) < 3 or gap > c["free_gap"]): pass   # following: nothing marked
                elif k0 > self.pos and self.dropped:
                    # sound was let go unheard before he was found again: the words between are «not heard» — neither
                    # right nor wrong, nothing is known of them (the owner, Dec 2 2026)
                    res["words"] += [{"k": k, "status": "unclear", "fit": None} for k in range(self.pos, k0)]
                elif k0 > self.pos:                       # passed over
                    # (the words just before where he is found, if they are the very words said last before the gap —
                    # «وجعلنا» of the verse passed over and of the next — were said once: his, not passed over)
                    g = self.pos; m = 0
                    while m < 3 and g - 1 - m >= 0 and k0 - 1 - m >= g and self.phon[k0 - 1 - m][1] == self.phon[g - 1 - m][1]: m += 1
                    res["words"] += [{"k": k, "status": "missing", "skip": True, "fit": None} for k in range(g, k0 - m)]
                    res["words"] += [{"k": k, "status": "ok", "fit": None} for k in range(k0 - m, k0)]
                res["moved"] = {"from": self.pos, "to": k0}
                self.pos = k0
                told, end = self._tell(k0, n2, s2, e2, hold, snd2, sts2, lp, final)
        if told:
            self.fits += [w["fit"] for w in told if w["fit"] is not None]; self.fits = self.fits[-60:]
            res["words"] += told
            self.pos = told[-1]["k"] + 1
            self.idle = 0.0; self.dropped = False
            res["cut"] = max(0.0, (end + 1 - lead) * FRAME)   # the sound up to the last word told is let go
        else:
            self.idle = secs
            if secs > c["keep"]: res["cut"] = secs - c["keep"] * 0.6; self.dropped = True
        return res
