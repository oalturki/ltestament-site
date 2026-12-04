#!/usr/bin/env python3
"""Hadr recitation check, second look: the SOUNDS of a fast recitation as the sound model (HisnLabs/tajweed-v2) hears
them — its table of likelihoods, frame by frame — over the whole surah in stretches, and (one surah) over the last 6
seconds at every second, as it would arrive from the microphone. The laying of the text's words on these sounds (the
matching: «are the due word's sounds there?», no guessing of words) is then tried without any model.
Keeps numbers only, never the audio. Run by .github/workflows/hadr-probe.yml (what=sounds); result: tools/data/hadr/lp_<surah>.npz"""
import os, sys, json, time
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "asr-space")); sys.path.insert(0, HERE)
import hadr_probe as P
import app as A

SR = 16000
SURAHS = [int(x) for x in os.environ.get("HADR_SURAHS", "78,67").split(",")]
TAG = os.environ.get("HADR_TAG", "")


def main():
    if A.ctc_model() is None: raise SystemExit("sound model not available: " + str(A._cx["err"]))
    info = {"phonemes": A._cx["meta"]["phonemes"], "surahs": {}}
    for n, s in enumerate(SURAHS):
        x = P.audio(s)
        if x is None: continue
        dur = len(x) / SR
        out, ms = {}, {"whole": [], "win6": []}
        t = 0.0; k = 0
        while t < dur:                                         # the whole surah, in stretches of 25 s
            t0 = time.time(); lp = A.ctc_lp(x[int(t * SR):int(min(dur, t + 25) * SR)]); ms["whole"].append(int((time.time() - t0) * 1000))
            out[f"whole_{k}"] = lp.astype(np.float16); k += 1; t += 25
        if n == 0 and not TAG:                                             # as it arrives: the last 6 s, every second
            t = 1.0
            while True:
                te = min(t, dur); a = max(0.0, te - 6)
                t0 = time.time(); lp = A.ctc_lp(x[int(a * SR):int(te * SR)]); ms["win6"].append(int((time.time() - t0) * 1000))
                out[f"win6_{int(round(te * 100))}"] = lp.astype(np.float16)
                if te >= dur: break
                t += 1.0
        np.savez_compressed(os.path.join(HERE, "data", "hadr", f"lp_{s}{TAG}.npz"), **out)
        info["surahs"][str(s)] = {"seconds": round(dur, 2), "ms": ms, "frames_whole": [int(out[f"whole_{i}"].shape[0]) for i in range(k)]}
        print(s, round(dur, 1), "s; sounds heard in", ms["whole"], "ms per 25 s;", "6 s window: median", int(np.median(ms["win6"])) if ms["win6"] else None, "ms")
    json.dump(info, open(os.path.join(HERE, "data", "hadr", f"lp_info{TAG}.json"), "w", encoding="utf-8"), ensure_ascii=False)


if __name__ == "__main__":
    main()
