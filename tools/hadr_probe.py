#!/usr/bin/env python3
"""Hadr recitation check, first look: what the live model hears of a fast, unpausing recitation, piece by piece as it
would arrive from the microphone. For each second of the recording it transcribes (a) the stretch from its start, cut
as the page cuts it today, and (b) only the last W seconds, for several W — and keeps what was heard and how long the
hearing took. The matching itself is tried afterwards on these numbers (tools/hadr_match.py), with no model.
Keeps text and numbers only, never the audio. Run by .github/workflows/hadr-probe.yml; result: tools/data/hadr/probe.json"""
import os, json, subprocess, time, urllib.request
import numpy as np

SR = 16000
ITEM = os.environ.get("HADR_ITEM", "Z02_20190528")          # Ahmed Diban, «مصحف الحدر السريع» (archive.org), Hafs
SURAHS = [int(x) for x in os.environ.get("HADR_SURAHS", "78,67").split(",")]
WINDOWS = [4, 6, 8, 10, 15]
HOP = 1.0
THREADS = int(os.environ.get("TORCH_THREADS", "2"))         # the Space has 2 vCPUs
OUT = os.path.join(os.path.dirname(__file__), "data", "hadr", "probe.json")
CT2 = "/tmp/ct2-whisper"


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (ltestament hadr probe)"})
    with urllib.request.urlopen(req, timeout=120) as r: return r.read()


def audio(s):
    # HADR_EVERYAYAH=<folder>: a reciter of everyayah.com instead (one file per ayah, joined with their own silences
    # trimmed to a breath) — a murattal at an ordinary pace, to set the limits beside the fast one
    # HADR_URL=<an mp3 of many surahs in one file>: HADR_T seconds of it from HADR_SS on (read from the file where it
    # lies, not the whole of it) — the surah asked for is then looked for in that sound from its first verse
    url = os.environ.get("HADR_URL")
    if url:
        p = subprocess.run(["ffmpeg", "-v", "error", "-ss", os.environ.get("HADR_SS", "0"), "-t", os.environ.get("HADR_T", "360"), "-i", url,
                            "-ac", "1", "-ar", str(SR), "-f", "f32le", "pipe:1"], capture_output=True, timeout=900)
        if not p.stdout: print("no sound from the url:", p.stderr.decode("utf-8", "ignore")[-300:]); return None
        return np.frombuffer(p.stdout, dtype=np.float32)
    ea = os.environ.get("HADR_EVERYAYAH")
    if ea:
        n = len(json.load(open(os.path.join(os.path.dirname(__file__), "..", "asr-space", "quran-simple.json"), encoding="utf-8"))["s"][str(s)])
        out = []
        for a in range(1, n + 1):
            raw = get(f"https://everyayah.com/data/{ea}/{s:03d}{a:03d}.mp3")
            p = subprocess.run(["ffmpeg", "-v", "error", "-i", "pipe:0", "-af", "silenceremove=start_periods=1:start_threshold=-45dB:stop_periods=-1:stop_duration=0.25:stop_threshold=-45dB", "-ac", "1", "-ar", str(SR), "-f", "f32le", "pipe:1"], input=raw, capture_output=True)
            out.append(np.frombuffer(p.stdout, dtype=np.float32))
        return np.concatenate(out)
    raw = None
    for u in (f"https://archive.org/download/{ITEM}/{s:03d}.mp3", f"https://ia803000.us.archive.org/20/items/{ITEM}/{s:03d}.mp3"):
        try: raw = get(u); break
        except Exception as e: print("no", u, e)
    if raw is None: return None
    p = subprocess.run(["ffmpeg", "-v", "error", "-i", "pipe:0", "-ac", "1", "-ar", str(SR), "-f", "f32le", "pipe:1"], input=raw, capture_output=True)
    return np.frombuffer(p.stdout, dtype=np.float32)


def model():
    if not os.path.isdir(CT2):
        from ctranslate2.converters import TransformersConverter as T
        T("tarteel-ai/whisper-base-ar-quran").convert(CT2, quantization="int8", force=True)
        from huggingface_hub import hf_hub_download as h
        import shutil
        for f in ("tokenizer.json", "preprocessor_config.json"): shutil.copy(h("openai/whisper-base", f), os.path.join(CT2, f))
    from faster_whisper import WhisperModel
    return WhisperModel(CT2, device="cpu", compute_type="int8", cpu_threads=THREADS)


def hear(m, wav, stamps=False):
    t0 = time.time()
    segs, _ = m.transcribe(wav.astype(np.float32), language="ar", task="transcribe", beam_size=1, without_timestamps=not stamps,
                           condition_on_previous_text=False, vad_filter=False, word_timestamps=stamps)
    segs = list(segs)
    text = " ".join(sg.text.strip() for sg in segs).strip()
    out = {"text": text, "ms": int((time.time() - t0) * 1000)}
    if stamps: out["words"] = [[w.word.strip(), round(w.start, 2), round(w.end, 2)] for sg in segs for w in (sg.words or [])]
    return out


def page_cuts(x):
    """the stretches as js/live.js cuts them today (a pause of 0.75 s; after 20 s the first dip of 0.2 s; 28 s at most)"""
    B = 1365; blk = B / SR                                    # 4096 samples at 48 kHz
    noise, speaking, quiet, seglen, start, cuts = 0.0, False, 0.0, 0.0, 0.0, []
    for i in range(0, len(x) - B, B):
        f = x[i:i + B]; rms = float(np.sqrt((f * f).mean())); thr = max(0.01, noise * 3.2); t = i / SR
        if not speaking:
            noise = noise * 0.95 + min(rms, 0.05) * 0.05
            if rms > thr: speaking, quiet, seglen, start = True, 0.0, 0.0, t
            continue
        seglen += blk; quiet = 0.0 if rms > thr else quiet + blk
        if quiet >= 0.75 or (seglen >= 20 and quiet >= 0.2) or seglen >= 28:
            cuts.append([round(start, 2), round(t + blk, 2)]); speaking = False
    if speaking: cuts.append([round(start, 2), round(len(x) / SR, 2)])
    return cuts


def main():
    m = model()
    res = {"item": ITEM, "threads": THREADS, "hop": HOP, "windows": WINDOWS, "surahs": {}}
    for s in SURAHS:
        x = audio(s)
        if x is None or len(x) < SR: print("no audio", s); continue
        dur = len(x) / SR
        cuts = page_cuts(x)
        d = {"seconds": round(dur, 2), "cuts": cuts, "now": [], "win": {str(w): [] for w in WINDOWS}, "stamps8": []}
        # (a) as today: the stretch from its start, heard again at every hop, and for good at its end
        for a, b in cuts:
            t = a + HOP
            while t < b:
                d["now"].append(dict(hear(m, x[int(a * SR):int(t * SR)]), a=a, t=round(t, 2), final=False)); t += HOP
            d["now"].append(dict(hear(m, x[int(a * SR):int(b * SR)]), a=a, t=b, final=True))
        # (b) only the last W seconds, at every hop
        t = HOP
        while t <= dur + HOP:
            te = min(t, dur)
            for w in WINDOWS:
                a = max(0.0, te - w)
                d["win"][str(w)].append(dict(hear(m, x[int(a * SR):int(te * SR)]), a=round(a, 2), t=round(te, 2)))
            a = max(0.0, te - 8)
            d["stamps8"].append(dict(hear(m, x[int(a * SR):int(te * SR)], stamps=True), a=round(a, 2), t=round(te, 2)))
            if te >= dur: break
            t += HOP
        res["surahs"][str(s)] = d
        print(s, round(dur, 1), "s", len(cuts), "stretches today;", "final heard:", " | ".join(r["text"][:80] for r in d["now"] if r["final"]))
        for w in WINDOWS:
            ms = [r["ms"] for r in d["win"][str(w)]]
            print("  window", w, "s: median", int(np.median(ms)), "ms, worst", max(ms), "ms")
        ms = [r["ms"] for r in d["now"]]; print("  today: median", int(np.median(ms)), "ms, worst", max(ms), "ms")
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump(res, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main()
