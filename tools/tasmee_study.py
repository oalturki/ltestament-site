#!/usr/bin/env python3
"""The words not heard on the owner's own tasmee pages (the development set, Dec 6 2026): each page's sound, kept
privately (tasmee_clips), replayed through the service's own hearing (asr-space/app.py hadr_hear, second by second
as the page sends it) under the scoring trials, and the same page with words changed in the TEXT (as if he said
another word) to see that no trial lets a wrong word pass.

Trials (hadr.py lkw):
  base   the service as it is
  gain   the sound brought to one loudness before it is heard
  share2 / share3   a sound's best frame looked for 2 / 3 frames (40 / 60 ms) into its neighbours
  gop    each sound weighed against the other sounds, not the quiet
  floor8 a single sound never pulls its word below -8
  share2+gop

Input: HADR_CLIPS (the edge function's answer, saved) and the pages' sound in HADR_WAVS (left on the machine, never
kept). Output: tools/data/hadr/study_<tag>.json — numbers and the Qur'an's words only."""
import os, sys, json, random, hashlib, io, wave
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "asr-space"))
import app as A
import hadr

SR = 16000
TAG = os.environ.get("HADR_TAG", "study")
SWAPS = int(os.environ.get("HADR_SWAPS", "12"))
ALL_TRIALS = {
    "base": {},
    "gain": {"_gain": 1},
    "share2": {"share": 2},
    "share3": {"share": 3},
    "gop": {"gop": 1},
    "floor8": {"floor": -8.0},
    "share2+gop": {"share": 2, "gop": 1},
    "gop_short": {"gop": 2},                        # the sounds weighed against each other in short words only
    "gop_short+share_short": {"gop": 2, "share": -2},
    "sure03": {"short_sure": -0.3},
    "sure07": {"short_sure": -0.7},
    "sure10": {"short_sure": -1.0},
    "gop+sure07": {"gop": 1, "short_sure": -0.7},
    "ctx05": {"_ctx": 0.5}, "ctx10": {"_ctx": 1.0},          # the sound before the cut given again as context
    "live": {"_ctx": 0.5, "back_near": 40, "short_sure": -0.3},          # the service as it is
    "free_miss": {"_ctx": 0.5, "back_near": 40, "short_sure": -0.3, "free": 1, "free_miss": 1},   # following, words left out shown
    "back40": {"back_near": 40}, "ctx10+back40": {"_ctx": 1.0, "back_near": 40}, "ctx05+back40": {"_ctx": 0.5, "back_near": 40},
}
TRIALS = {k: ALL_TRIALS[k] for k in os.environ.get("HADR_TRIALS", ",".join(ALL_TRIALS)).split(",")}
PAGES = [int(x) for x in os.environ.get("HADR_PAGES", "").split(",") if x]
SESSIONS = [x for x in os.environ.get("HADR_SESSIONS", "").split(",") if x]

# the sound model is run once for each piece of sound: the trials differ only in how its table is read
_cache, _real = {}, A.ctc_lp
def ctc_lp_once(wav):
    h = hashlib.sha1(wav.astype(np.float32).tobytes()).hexdigest()
    if h not in _cache: _cache[h] = _real(wav)
    return _cache[h]
A.ctc_lp = ctc_lp_once


def read_wav(path):
    with wave.open(path, "rb") as w:
        x = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768
        if w.getnchannels() > 1: x = x.reshape(-1, w.getnchannels()).mean(1)
        rate = w.getframerate()
    if rate != SR:
        n = int(len(x) * SR / rate); x = np.interp(np.linspace(0, len(x) - 1, n), np.arange(len(x)), x).astype(np.float32)
    return x


def replay(x, ph, ay, cfg, ctx=0):
    """{k: (status, fit, n_sounds)} of every word told — as the page sends it: a second at a time, a breath ends
    after a second and a half of quiet"""
    f = hadr.Follow(ph, ay, A._cx["id"], cfg=cfg, alts=A.hadr_alts())
    s_ = {"pcm": np.zeros(0, np.float32), "ctx": None}
    dur = len(x) / SR
    blk = int(0.1 * SR); rms = np.array([float(np.sqrt(np.mean(x[i:i + blk] ** 2))) for i in range(0, len(x), blk)])
    thr = max(0.004, 0.12 * float(np.percentile(rms, 90)))
    told = {}; t = 0.0; idle = True
    while t < dur:
        te = min(dur, t + 1.0); piece = x[int(t * SR):int(te * SR)]
        q = rms[int(t * 10):int(te * 10)]
        tail = rms[max(0, int(te * 10) - 15):int(te * 10)]
        quiet = len(tail) >= 15 and float(tail.max()) < thr
        t = te
        if idle and (not len(q) or float(q.max()) < thr): continue
        idle = False
        final = quiet or te >= dur
        words, _ = A.hadr_hear(s_, f, piece, final, ctx)
        for w in words: told[w["k"]] = (w["status"], w.get("fit"))
        if final: idle = True
    replay.jumps = list(getattr(f, "jumps", []))
    return told


def main():
    if A.ctc_model() is None: raise SystemExit("sound model not available: " + str(A._cx["err"]))
    clips = json.load(open(os.environ["HADR_CLIPS"]))["clips"]
    wavs = os.environ["HADR_WAVS"]
    nsnd = lambda p: len(hadr.ids_of([p], A._cx["id"])[0])
    res = {"pages": [], "trials": {}}
    pages = []
    for c in clips:
        if SESSIONS and c["session"] not in SESSIONS: continue
        if PAGES and c["page"] not in PAGES: continue
        fn = os.path.join(wavs, c["id"] + ".wav")
        if not os.path.exists(fn) or float(c["seconds"]) < 15: continue
        x = read_wav(fn)
        s, a, b = c["surah"], c["ayah"], c["ayah_to"]
        ayahs = A.QURAN[str(s)]
        where = [(aa, k) for aa in range(a, b + 1) for k in range(len(ayahs[aa - 1].split()))]
        ph = A.ctc_phonemes(s, where, list(range(len(where))), waqf_last=False)
        ay = [aa for aa, _ in where]
        live = {(w[0], w[1]): w[2] for w in (c.get("words") or [])}
        pages.append((c, x, ph, ay))
        res["pages"].append({"page": c["page"], "s": s, "a": a, "b": b, "seconds": c["seconds"], "words": len(ph),
                             "raw_mic": c["raw_mic"], "deliberate": c["deliberate"],
                             "live": {v: list(live.values()).count(v) for v in set(live.values())}})
    base_told = {}
    ref = next(iter(TRIALS))                           # the trial the others are set against: «base», or the first given
    for name, tv in TRIALS.items():
        cfg = dict(A.HADR_CFG, **{k: v for k, v in tv.items() if not k.startswith("_")})
        tot = {v: 0 for v in ("ok", "inferred", "unclear", "wrong", "missing", "unreached")}
        short = {v: 0 for v in tot}
        sw = {"caught": 0, "called_right": 0, "not_clear": 0, "list": []}
        sws = {"caught": 0, "called_right": 0, "not_clear": 0, "list": []}      # a short word said in a short word's place
        changed = []
        for pi, (c, x, ph, ay) in enumerate(pages):
            xx = x
            if tv.get("_gain"):
                r = float(np.sqrt(np.mean(x[np.abs(x) > 0.01] ** 2))) if np.any(np.abs(x) > 0.01) else 0
                if r: xx = np.clip(x * (0.1 / r), -1, 1).astype(np.float32)
            told = replay(xx, ph, ay, cfg, tv.get('_ctx', 0))
            if name == ref: base_told[pi] = told
            if getattr(replay, "jumps", None): res.setdefault("jumps", {}).setdefault(name, []).append([c["page"], pi] + [list(j) for j in replay.jumps])
            for k in range(len(ph)):
                st = told.get(k, ("unreached",))[0]
                tot[st] += 1
                if nsnd(ph[k]) <= 3: short[st] += 1
                b0 = base_told[pi].get(k, ("unreached",))[0]
                if name != ref and b0 != st:
                    changed.append([c["page"], ay[k], ph[k][1], b0, st])
            if SWAPS:
                rnd = random.Random(7 + pi)
                ks = [k for k in sorted(base_told[pi]) if base_told[pi][k][0] == "ok" and 3 < k < len(ph) - 3]
                ks = rnd.sample(ks, min(SWAPS, len(ks)))
                for k in ks:
                    n0 = nsnd(ph[k])
                    pool = [p for j, p in enumerate(ph) if j != k and p[1] != ph[k][1] and abs(nsnd(p) - n0) <= 1]
                    alt = rnd.choice(pool) if pool else ph[(k + 7) % len(ph)]
                    p2 = list(ph); p2[k] = (ph[k][0], alt[1])
                    v = replay(xx, p2, ay, cfg, tv.get('_ctx', 0)).get(k, ("unreached",))[0]
                    sw["caught" if v in ("wrong", "missing") else "called_right" if v == "ok" else "not_clear"] += 1
                    sw["list"].append([c["page"], ph[k][1], alt[1], v])
                rnd2 = random.Random(70 + pi)
                ks2 = [k for k in sorted(base_told[pi]) if base_told[pi][k][0] == "ok" and 3 < k < len(ph) - 3 and nsnd(ph[k]) <= 3]
                for k in rnd2.sample(ks2, min(SWAPS, len(ks2))):
                    n0 = nsnd(ph[k])
                    pool = sorted({p[1] for p in ph if p[1] != ph[k][1] and nsnd(p) == n0})
                    if not pool: continue
                    alt = rnd2.choice(pool)
                    p2 = list(ph); p2[k] = (ph[k][0], alt)
                    v = replay(xx, p2, ay, cfg, tv.get('_ctx', 0)).get(k, ("unreached",))[0]
                    sws["caught" if v in ("wrong", "missing") else "called_right" if v == "ok" else "not_clear"] += 1
                    sws["list"].append([c["page"], ph[k][1], alt, v])
        res["trials"][name] = {"all": tot, "short": short, "swaps": sw, "short_swaps": sws, "changed": changed}
        print(name, "all", tot, "| short", short, "| swaps", {k: v for k, v in sw.items() if k != "list"},
              "| short swaps", {k: v for k, v in sws.items() if k != "list"}, flush=True)
    os.makedirs(os.path.join(HERE, "data", "hadr"), exist_ok=True)
    json.dump(res, open(os.path.join(HERE, "data", "hadr", f"study_{TAG}.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)


if __name__ == "__main__":
    main()
