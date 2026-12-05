#!/usr/bin/env python3
"""تسميع الحدر, the service's own hearing replayed: a recording sent second by second through asr-space/app.py's
hadr_hear (the sound model run on what is kept, the words told, the sound before them let go) — as the page sends the
microphone, a second and a half of quiet ending the breath. What the whole-surah tables (hadr_sim.py) cannot show:
what each hearing loses by beginning where the last one cut.
For each HADR_CTXS (seconds of the sound let go heard again as context): words right / not clear / wrong / left out,
and the words not right. With HADR_SWAPS=n: n words of the first HADR_SWAP_SECS seconds changed in the TEXT for
another of the same length (as if he said a different word) — caught, or called right?
Numbers and text only, never the audio. Run by .github/workflows/hadr-probe.yml (what=stream); result:
tools/data/hadr/stream<tag>.json"""
import os, sys, json, random, time
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "asr-space")); sys.path.insert(0, HERE)
import hadr_probe as P
import app as A
import hadr

SR = 16000
SURAHS = [int(x) for x in os.environ.get("HADR_SURAHS", "78").split(",")]
TAG = os.environ.get("HADR_TAG", "")
CTXS = [float(x) for x in os.environ.get("HADR_CTXS", "0,0.5,1.0").split(",")]
SWAPS = int(os.environ.get("HADR_SWAPS", "12"))
SWAP_SECS = float(os.environ.get("HADR_SWAP_SECS", "100"))


def replay(x, surah, ph, ayah_of, ctx, upto=None):
    """{k: (status, fit)} of every word told"""
    f = hadr.Follow(ph, ayah_of, A._cx["id"], cfg=A.HADR_CFG)
    s_ = {"pcm": np.zeros(0, np.float32), "ctx": None}
    dur = len(x) / SR if upto is None else min(upto, len(x) / SR)
    blk = int(0.1 * SR); rms = np.array([float(np.sqrt(np.mean(x[i:i + blk] ** 2))) for i in range(0, len(x), blk)])
    thr = max(0.004, 0.12 * float(np.percentile(rms, 90)))
    told = {}; t = 0.0; idle = True; ms = []
    while t < dur:
        te = min(dur, t + 1.0); piece = x[int(t * SR):int(te * SR)]
        q = rms[int(t * 10):int(te * 10)]
        tail = rms[max(0, int(te * 10) - 15):int(te * 10)]
        quiet = len(tail) >= 15 and float(tail.max()) < thr
        t = te
        if idle and (not len(q) or float(q.max()) < thr): continue        # nothing said yet: nothing sent
        idle = False
        final = quiet or te >= dur
        t0 = time.time(); words, _ = A.hadr_hear(s_, f, piece, final, ctx); ms.append(int((time.time() - t0) * 1000))
        for w in words: told[w["k"]] = (w["status"], w.get("fit"))
        if final: idle = True
    return told, f, ms


def main():
    if A.ctc_model() is None: raise SystemExit("sound model not available: " + str(A._cx["err"]))
    res = {}
    for s in SURAHS:
        x = P.audio(s)
        if x is None: continue
        ayahs = A.QURAN[str(s)]
        where = [(a, k) for a in range(1, len(ayahs) + 1) for k in range(len(ayahs[a - 1].split()))]
        ph = A.ctc_phonemes(s, where, list(range(len(where))), waqf_last=False)
        ay = [a for a, _ in where]; N = len(ph)
        # the recordings open with the basmala (and some with the isti'adha): the laying begins anywhere in the sound,
        # the words before the first verse are simply not laid
        res[str(s)] = {"words": N, "seconds": round(len(x) / SR, 1), "ctx": {}}
        for c in CTXS:
            told, f, ms = replay(x, s, ph, ay, c)
            if os.environ.get("HADR_URL") and told: N = max(told) + 1      # a piece of a long file: the words it reaches
            st = [told.get(k, ("unreached",))[0] for k in range(N)]
            row = {v: st.count(v) for v in ("ok", "inferred", "unclear", "wrong", "missing", "unreached")}
            row["reached"] = N; row["first"] = min(told) if told else None
            row["level"] = round(f.level(), 2); row["ms"] = int(np.median(ms)) if ms else None
            row["not_right"] = [[k, ay[k], ph[k][1], st[k], told.get(k, (0, None))[1]] for k in range(N) if st[k] != "ok"]
            if SWAPS:
                rnd = random.Random(7)
                first = replay(x, s, ph, ay, c, upto=SWAP_SECS)[0]
                ks = [k for k in sorted(first) if first[k][0] == "ok" and 3 < k < max(first) - 3]
                ks = rnd.sample(ks, min(SWAPS, len(ks)))
                got = {"caught": 0, "called_right": 0, "not_clear": 0, "list": []}
                for k in ks:
                    n0 = len(hadr.ids_of([ph[k]], A._cx["id"])[0])
                    pool = [p for j, p in enumerate(ph) if j != k and p[1] != ph[k][1] and abs(len(hadr.ids_of([p], A._cx["id"])[0]) - n0) <= 1]
                    alt = rnd.choice(pool) if pool else ph[(k + 7) % N]
                    p2 = list(ph); p2[k] = (ph[k][0], alt[1])
                    v = replay(x, s, p2, ay, c, upto=SWAP_SECS)[0].get(k, ("unreached",))[0]
                    got["caught" if v in ("wrong", "missing") else "called_right" if v == "ok" else "not_clear"] += 1
                    got["list"].append([k, ph[k][1], alt[1], v])
                row["swaps"] = got
            res[str(s)]["ctx"][str(c)] = row
            print(s, "ctx", c, {k: v for k, v in row.items() if k not in ("not_right", "swaps")}, {k: v for k, v in row.get("swaps", {}).items() if k != "list"}, flush=True)
    json.dump(res, open(os.path.join(HERE, "data", "hadr", f"stream{TAG}.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print("RESULT " + json.dumps(res, ensure_ascii=False))


if __name__ == "__main__":
    main()
