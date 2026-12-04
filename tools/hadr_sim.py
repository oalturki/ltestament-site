#!/usr/bin/env python3
"""تسميع الحدر tried without any model: asr-space/hadr.py run over the sound model's table of a fast recitation
(tools/data/hadr/lp_<surah>.npz, kept by tools/hadr_probe2.py), second by second as the page would send it.
Reports: words told right / wrong / not clear, how far behind the reader the telling runs — and, with the TEXT changed
(another word due, one more word due, a verse more due = passed over, a verse back = said again), whether it is caught.
  python3 tools/hadr_sim.py [surah] [key=value ...]"""
import sys, os, json, random
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "asr-space"))
import hadr

HD = os.path.join(HERE, "data", "hadr")
INFO = json.load(open(os.path.join(HD, "lp_info.json"), encoding="utf-8"))
IDMAP = {ph: i + 1 for i, ph in enumerate(INFO["phonemes"])}
PHON = json.load(open(os.path.join(HERE, "..", "asr-space", "phon-simple.json"), encoding="utf-8"))
HARAKA = set("َُِ")
LEADF = int(hadr.LEAD / hadr.FRAME)


def passage(s, with_basmala=True):
    ph, ay = [], []
    if with_basmala and s not in (1, 9):
        for p in PHON["1"][0]: ph.append((p or "").replace(" ", "")); ay.append(0)
    for a, row in enumerate(PHON[str(s)], 1):
        for p in row: ph.append((p or "").replace(" ", "")); ay.append(a)
    return ph, ay


def table(s):
    z = np.load(os.path.join(HD, f"lp_{s}.npz")); n = len(INFO["surahs"][str(s)]["frames_whole"])
    parts = []
    for i in range(n):                                   # each stretch was heard with silence put before and after it
        x = z[f"whole_{i}"].astype(np.float32); parts.append(x[LEADF:len(x) - LEADF])
    return np.concatenate(parts)


def windows(s):
    """the last 6 s as heard at every second (a true window, with only its own sound as context): {centiseconds: table}"""
    z = np.load(os.path.join(HD, f"lp_{s}.npz"))
    return {int(k[5:]): z[k].astype(np.float32) for k in z.files if k.startswith("win6_")}


def run(lpall, ph, ay, cfg=None, hop=1.0, proc=0.15, log=None, win=None):
    """the page sends every hop seconds; each answer comes proc seconds later. Returns {k: (status, t told, fit)}"""
    f = hadr.Follow([(k, p) for k, p in enumerate(ph)], ay, IDMAP, cfg=cfg)
    T = len(lpall); dur = T * hadr.FRAME
    b = 0.0; told = {}; t = hop; pad = np.full((LEADF, lpall.shape[1]), -12.0, np.float32); pad[:, 0] = 0.0
    while True:
        te = min(t, dur); final = te >= dur
        if win:                                          # the true 6 s window ending now, from where the kept sound begins
            w = win[min(win, key=lambda q: abs(q - te * 100))]; a = max(0.0, te - 6.0); b = max(b, a)
            body = w[LEADF:len(w) - LEADF]; seg = body[int(round((b - a) / hadr.FRAME)):]
            r = f.step(np.concatenate([pad, seg, w[len(w) - LEADF:]]), final=final)
        else:
            seg = lpall[int(b / hadr.FRAME):int(te / hadr.FRAME)]
            r = f.step(np.concatenate([pad, seg, pad]), final=final)
        for w in r["words"]: told[w["k"]] = (w["status"], round(te + proc, 2), w.get("fit"))
        if log is not None: log.append((te, f.pos, r["moved"]))
        b += r["cut"]
        if final: break
        t += hop
    return told, f


def spoken_at(lpall, ph):
    """when each word was said (the whole text laid on the whole table): the time its last sound ends"""
    n, sc, ends = hadr.lay(lpall, [(k, p) for k, p in enumerate(ph)], IDMAP, 6.0)
    return {k: ends[k] * hadr.FRAME for k in range(n)}, n


def main():
    cfg = {}
    surahs = [a for a in sys.argv[1:] if "=" not in a] or list(INFO["surahs"])
    for a in sys.argv[1:]:
        if "=" in a: k, v = a.split("="); cfg[k] = float(v) if "." in v or k not in ("hold", "ahead", "seek_n") else int(v)
    for s in surahs:
        lpall = table(s); ph, ay = passage(int(s)); N = len(ph)
        win = windows(s) or None                         # true windows where they were kept (one surah)
        told, f = run(lpall, ph, ay, cfg, win=win)
        st = [told.get(k, ("unreached",))[0] for k in range(N)]
        at, nn = spoken_at(lpall, ph)
        lag = [told[k][1] - at[k] for k in range(N) if k in told and k in at and told[k][0] != "missing"]
        print(f"surah {s} ({'true 6 s windows' if win else 'whole table'}): {N} words, {len(lpall)*hadr.FRAME:.0f} s | right {st.count('ok')}, not clear {st.count('unclear')}, wrong {st.count('wrong')}, passed over {st.count('missing')}, not reached {st.count('unreached')}")
        if lag: print(f"  told after it was said: median {np.median(lag):.1f} s, 90% within {np.percentile(lag, 90):.1f} s, worst {max(lag):.1f} s")
        base_bad = {k for k in range(N) if st[k] in ("wrong", "missing", "unreached")}
        rnd = random.Random(11); pool = [(p or "").replace(" ", "") for row in PHON["2"] for p in row if p and len(p) >= 6]
        ks = rnd.sample(range(8, N - 8), min(40, N - 16))
        # another word due in a word's place (as if he said a different word)
        c = [0, 0, 0]; side = 0
        for k in ks:
            p2 = list(ph); p2[k] = rnd.choice(pool); t2, _ = run(lpall, p2, ay, cfg, win=win)
            v = t2.get(k, ("unreached",))[0]; c[0 if v in ("wrong", "missing") else 1 if v == "ok" else 2] += 1
            side += sum(1 for q in range(N) if q != k and q not in base_bad and t2.get(q, ("unreached",))[0] in ("wrong", "missing", "unreached"))
        print(f"  a different word said (40): caught {c[0]}, called right {c[1]}, not clear {c[2]} | other words lost along the way {side}")
        # one more word due (as if he left a word out)
        c = [0, 0, 0]; side = 0
        for k in ks:
            p2 = ph[:k] + [rnd.choice(pool)] + ph[k:]; a2 = ay[:k] + [ay[k]] + ay[k:]; t2, _ = run(lpall, p2, a2, cfg, win=win)
            v = t2.get(k, ("unreached",))[0]; c[0 if v in ("wrong", "missing") else 1 if v == "ok" else 2] += 1
            side += sum(1 for q in range(N) if (q if q < k else q + 1) != k and q not in base_bad and t2.get(q if q < k else q + 1, ("unreached",))[0] in ("wrong", "missing", "unreached"))
        print(f"  a word left out (40): caught {c[0]}, called right {c[1]}, not clear {c[2]} | other words lost along the way {side}")
        # a verse more due before a verse (as if he passed a verse over)
        starts = [k for k in range(1, N) if ay[k] != ay[k - 1] and ay[k] > 1]
        c = [0, 0, 0]; side = 0; tries = rnd.sample(starts, min(15, len(starts)))
        for k0 in tries:
            v_ = [(p or "").replace(" ", "") for p in rnd.choice([r for r in PHON["2"] if 5 <= len(r) <= 22])]
            p2 = ph[:k0] + v_ + ph[k0:]; a2 = ay[:k0] + [ay[k0] - 0.5] * len(v_) + ay[k0:]; t2, _ = run(lpall, p2, a2, cfg, win=win)
            got = [t2.get(q, ("unreached",))[0] for q in range(k0, k0 + len(v_))]
            c[0 if sum(g in ("missing", "wrong") for g in got) >= 0.8 * len(v_) else 1 if got.count("ok") > 0.5 * len(v_) else 2] += 1
            side += sum(1 for q in range(N) if q not in base_bad and t2.get(q if q < k0 else q + len(v_), ("unreached",))[0] in ("wrong", "missing", "unreached"))
        print(f"  a verse passed over ({len(tries)}): caught {c[0]}, called right {c[1]}, other {c[2]} | other words lost along the way {side}")


if __name__ == "__main__":
    main()
