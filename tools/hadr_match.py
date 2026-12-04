#!/usr/bin/env python3
"""Hadr recitation check — the matching tried without any model, on what tools/hadr_probe.py kept (tools/data/hadr/
probe.json): each second the last W seconds heard are laid on the passage's text from the reader's place on; a word is
written for good once two hearings in a row agree on it («التثبيت التدريجي»). Reports, for a recitation known to be
right: words written, words wrongly marked, how long after it was first heard each word is fixed — and, with a word of
the TEXT changed (as if the reader had said another word / left one out / passed a verse over), whether it is caught.
  python3 tools/hadr_match.py [W] [surah]"""
import sys, os, json, re, random, unicodedata
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
QURAN = json.load(open(os.path.join(HERE, "..", "asr-space", "quran-simple.json"), encoding="utf-8"))["s"]
_MARK = re.compile("^[ۖ-ۭ]+$")
QURAN = {k: [" ".join(w for w in ay.split() if not _MARK.match(w)) for ay in v] for k, v in QURAN.items()}
DIAC = set("ًٌٍَُِّْٰٕٓٔۡ۟ۥۦـ")
OK = 0.6


def skeleton(w):
    w = unicodedata.normalize("NFC", w)
    w = "".join(ch for ch in w if ch not in DIAC)
    for a, b in (("أ", "ا"), ("إ", "ا"), ("آ", "ا"), ("ٱ", "ا"), ("ى", "ي"), ("ة", "ه"), ("ؤ", "ء"), ("ئ", "ء")): w = w.replace(a, b)
    return w


def edit_ratio(a, b):
    if a == b: return 1.0
    la, lb = len(a), len(b)
    if not la or not lb: return 0.0
    prev = list(range(lb + 1))
    for i in range(1, la + 1):
        cur = [i] + [0] * lb
        for j in range(1, lb + 1): cur[j] = min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] != b[j - 1]))
        prev = cur
    return 1.0 - prev[lb] / max(la, lb)


def lay(es, hs):
    """the words heard laid on a run of the text: every word heard takes part, the text free before and after
    (the window begins and ends anywhere in it). Returns {text index: (heard index or None, likeness)} from the first
    text word matched to the last."""
    n, m = len(es), len(hs)
    if not n or not m: return {}
    sim = [[edit_ratio(es[i], hs[j]) for j in range(m)] for i in range(n)]
    G = -0.6
    S = np.zeros((n + 1, m + 1)); B = np.zeros((n + 1, m + 1), dtype=np.int8)
    S[0, :] = np.arange(m + 1) * G; B[0, 1:] = 2; B[1:, 0] = 3          # text before the first word heard: free
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            opts = (S[i - 1, j - 1] + (sim[i - 1][j - 1] * 2 - 1), S[i - 1, j] + G, S[i, j - 1] + G)
            k = int(np.argmax(opts)); S[i, j] = opts[k]; B[i, j] = k
    i = int(np.argmax(S[:, m])); j = m; out = {}
    while j > 0 and i >= 0:
        k = B[i, j]
        if i > 0 and k == 0: out[i - 1] = (j - 1, sim[i - 1][j - 1]); i -= 1; j -= 1
        elif i > 0 and k == 1: out[i - 1] = (None, 0.0); i -= 1
        elif k == 2: j -= 1
        else: break
    return out


def run(exp, passes, back=45, ahead=60, tail=1, agree=2, verbose=False):
    """passes: [{t, a, text}] in time order. Returns the words fixed: {k: (status, t_fixed)}, and first-heard times."""
    es = [skeleton(w) for w in exp]
    pos, fixed, first, hist = 0, {}, {}, []
    for p in passes:
        hyp = [skeleton(w) for w in p["text"].split()]
        if p["a"] > 0 and hyp: hyp = hyp[1:]                 # the window's first word may be cut in two
        lo, hi = max(0, pos - back), min(len(es), pos + ahead)
        got = lay(es[lo:hi], hyp)
        cur = {}
        last_h = len(hyp) - 1 - tail                         # the last word(s) heard may not be whole yet
        for i_, (j_, s_) in got.items():
            k = lo + i_
            if k < pos: continue
            if j_ is not None and j_ > last_h: continue
            cur[k] = "ok" if (j_ is not None and s_ >= OK) else ("wrong" if j_ is not None else "missing")
            if cur[k] == "ok" and k not in first: first[k] = p["t"]
        # a word not right is only told once a right word after it is heard (the reader has gone past it)
        oks = [k for k, v in cur.items() if v == "ok"]
        top = max(oks) if oks else -1
        cur = {k: v for k, v in cur.items() if v == "ok" or k < top}
        hist.append(cur); hist = hist[-agree:]
        while pos < len(es) and len(hist) == agree and all(pos in h for h in hist) and len({h[pos] for h in hist}) == 1:
            fixed[pos] = (cur[pos], p["t"]); pos += 1
        if verbose: print(p["t"], pos, p["text"][-60:])
    return fixed, first


def text_of(s):
    exp, where = [], []
    for a, ay in enumerate(QURAN[str(s)], 1):
        for k, w in enumerate(ay.split()): exp.append(w); where.append((a, k))
    return exp, where


def report(s, d, W):
    exp, where = text_of(s)
    bas = QURAN["1"][0].split()
    passes = d["win"][str(W)] if W else None
    # the basmala said before the surah: set aside as the service does (it is heard in the first window only)
    lead = bas if s not in (1, 9) else []
    full = lead + exp
    fixed, first = run(full, passes)
    n0 = len(lead)
    st = [fixed.get(k, ("unreached", None))[0] for k in range(n0, len(full))]
    lag = [fixed[k][1] - first[k] for k in range(n0, len(full)) if k in fixed and k in first]
    ms = [p["ms"] for p in passes]
    bad = [(where[k - n0], exp[k - n0], fixed[k][0]) for k in range(n0, len(full)) if k in fixed and fixed[k][0] != "ok"]
    print(f"surah {s}: {len(exp)} words in {d['seconds']} s ({len(exp)/d['seconds']:.1f} w/s) | window {W} s")
    print(f"  written right {st.count('ok')}, marked wrong {st.count('wrong')}, marked left out {st.count('missing')}, not reached {st.count('unreached')}")
    if lag: print(f"  fixed after first heard: median {np.median(lag):.1f} s, 90% within {np.percentile(lag, 90):.1f} s, worst {max(lag):.1f} s")
    print(f"  hearing one window: median {int(np.median(ms))} ms, worst {max(ms)} ms")
    if bad: print("  wrongly marked:", bad[:12])
    # the text changed, the recitation as it is: is the change caught?
    rnd = random.Random(7); vocab = sorted({w for ay in QURAN["2"] for w in ay.split() if len(skeleton(w)) >= 4})
    res = {"swap": [0, 0, 0], "left": [0, 0, 0], "ayah": [0, 0, 0]}        # caught, called right (the danger), other
    ks = rnd.sample(range(n0 + 3, len(full) - 6), min(40, len(full) - 12))
    base_bad = {k for k in range(len(full)) if k in fixed and fixed[k][0] != "ok"}
    extra = {"swap": 0, "left": 0, "ayah": 0}
    for k in ks:
        w = rnd.choice(vocab)
        while edit_ratio(skeleton(w), skeleton(full[k])) >= 0.5: w = rnd.choice(vocab)
        f2, _ = run(full[:k] + [w] + full[k + 1:], passes)                 # another word due here: the reader «said a different word»
        v = f2.get(k, ("unreached",))[0]; res["swap"][0 if v in ("wrong", "missing") else 1 if v == "ok" else 2] += 1
        extra["swap"] += sum(1 for q in f2 if q != k and f2[q][0] != "ok" and q not in base_bad)
        f2, _ = run(full[:k] + [w] + full[k:], passes)                     # one more word due: the reader «left a word out»
        v = f2.get(k, ("unreached",))[0]; res["left"][0 if v in ("wrong", "missing") else 1 if v == "ok" else 2] += 1
        extra["left"] += sum(1 for q in f2 if q != k and f2[q][0] != "ok" and (q - 1 if q > k else q) not in base_bad)
    ay = QURAN["2"]; tries = 0
    for k in ks[:15]:
        a_ = where[k - n0][0]; k0 = n0 + sum(1 for x in where if x[0] < a_)   # at a verse's start: a verse of al-Baqarah due, not said
        v_ = rnd.choice(ay).split()
        if len(v_) > 25: v_ = v_[:25]
        f2, _ = run(full[:k0] + v_ + full[k0:], passes)
        got = [f2.get(q, ("unreached",))[0] for q in range(k0, k0 + len(v_))]
        miss = sum(1 for g in got if g in ("wrong", "missing")); okc = got.count("ok")
        res["ayah"][0 if miss >= len(v_) * 0.8 else 1 if okc > len(v_) * 0.5 else 2] += 1
        after = [f2.get(q, ("unreached",))[0] for q in range(k0 + len(v_), len(full) + len(v_))]
        extra["ayah"] += sum(1 for g in after if g != "ok") - sum(1 for q in base_bad if q >= k0)
    for name, lab in (("swap", "a word said differently"), ("left", "a word left out"), ("ayah", "a verse passed over")):
        c, r, o = res[name]; print(f"  {lab}: caught {c}, called right {r}, other {o} | other words wrongly marked along the way: {extra[name]}")


if __name__ == "__main__":
    D = json.load(open(os.path.join(HERE, "data", "hadr", "probe.json"), encoding="utf-8"))
    Ws = [int(sys.argv[1])] if len(sys.argv) > 1 else D["windows"]
    for s, d in D["surahs"].items():
        if len(sys.argv) > 2 and s != sys.argv[2]: continue
        for W in Ws: report(int(s), d, W)
