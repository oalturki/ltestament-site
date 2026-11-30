#!/usr/bin/env python3
"""Reference recitations from outside (careful young readers): fetch each, measure its madd and ghunna as the masters
were measured (asr-space/maqayis.py), keep the numbers only -> tools/data/maqayis/refs.json. Run by maqayis-refs.yml."""
import sys, os, json, subprocess, urllib.request, importlib, time
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'asr-space'))
import maqayis as MQ

SR = 16000
T = "https://download.tvquran.com/download/"
REFS = [  # tvquran.com, «تلاوات الأطفال»; parts: (surah, first ayah, last ayah) in the order recited
    {"id": "tv-a001", "label": "قارئ صغير 1 (الفاتحة)", "url": T + "TvQuran.com__Ashbal/TvQuran.com__a001.mp3", "parts": [(1, 1, 7)]},
    {"id": "tv-a003", "label": "قارئ صغير 2 (التين والعلق)", "url": T + "TvQuran.com__Ashbal/TvQuran.com__a003.mp3", "parts": [(95, 1, 8), (96, 1, 19)]},
    {"id": "tv-a009", "label": "قارئ صغير 1 (الانشقاق)", "url": T + "TvQuran.com__Ashbal/TvQuran.com__a009.mp3", "parts": [(84, 1, 25)]},
    {"id": "tv-a008", "label": "قارئ صغير 3 (الحاقة)", "url": T + "TvQuran.com__Ashbal/TvQuran.com__a008.mp3", "parts": [(69, 1, 52)]},
]
_S = {}


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (ltestament maqayis)"})
    with urllib.request.urlopen(req, timeout=120) as r: return r.read()


def decode(raw):
    p = subprocess.run(["ffmpeg", "-v", "error", "-i", "pipe:0", "-ac", "1", "-ar", str(SR), "-f", "f32le", "pipe:1"], input=raw, capture_output=True)
    return np.frombuffer(p.stdout, dtype=np.float32)


def frames(inf, wav):
    import onnxruntime as ort
    from faster_whisper.feature_extractor import FeatureExtractor
    if not _S:
        _S["meta"] = json.load(open(os.path.join(inf.HERE, "config.json")))
        _S["sess"] = ort.InferenceSession(os.path.join(inf.HERE, "onnx/model-int8.onnx"), providers=["CPUExecutionProvider"])
    ph = _S["meta"]["phonemes"]
    au = np.concatenate([np.zeros(inf.LEAD, np.float32), wav.astype(np.float32), np.zeros(inf.LEAD, np.float32)])
    m = FeatureExtractor(feature_size=80)(au, padding=0); m = m[:, : min(3000, m.shape[1] // 2 * 2)]
    lp = _S["sess"].run(None, {"mel": m[None].astype(np.float32), "riwaya": np.array([_S["meta"]["riwayat"].index("hafs")], np.int64)})[0][0]
    ids = lp.argmax(-1); step = len(au) / SR / lp.shape[0]; lead = inf.LEAD / SR
    heard, times, prev = [], [], 0
    for t, i in enumerate(ids):
        if i != prev and i != 0: heard.append(ph[i - 1]); times.append((t + 0.5) * step - lead)
        prev = i
    pr = np.exp(lp); nb = pr[:, 1:]; top = nb.argmax(1)
    # how sure the frame is of that sound, the blank counted: in the middle of a long held sound the model is all
    # blank, and what is left of it is noise — its share among the sounds alone made such frames look like another sound
    share = np.round(255 * nb[np.arange(len(top)), top]).astype(int)
    return "".join(heard), times, [ph[i] for i in top], share.tolist(), step, lead


def cuts(wav, most=28.0, least=10.0):
    out, a, n = [], 0, len(wav)
    while n - a > most * SR:
        lo, hi = a + int(least * SR), a + int(most * SR); w = int(0.2 * SR)
        e = np.convolve(wav[lo:hi] ** 2, np.ones(w, np.float32) / w, mode="valid")[:: SR // 100]
        cut = lo + int(e.argmin()) * (SR // 100) + w // 2
        out.append((a, cut)); a = cut
    out.append((a, n)); return out


def main():
    from huggingface_hub import snapshot_download
    from quran_transcript import Aya
    d = snapshot_download("HisnLabs/tajweed-v2", allow_patterns=["*.py", "config.json", "onnx/model-int8.onnx"])
    sys.path.insert(0, d); cwd = os.getcwd(); os.chdir(d)
    inf = importlib.import_module("inference"); im = importlib.import_module("imam"); os.chdir(cwd)
    out = {"made": time.strftime("%Y-%m-%d %H:%M UTC", time.gmtime()), "refs": [], "errors": []}
    for r in REFS:
        try:
            wav = decode(get(r["url"]))
            words, where = [], []
            for s, a, b in r["parts"]:
                if a == 1 and s not in (1, 9):          # a surah from its start: the reader says the basmala before it
                    ws = Aya(1, 1).get().uthmani.split(); words += ws; where += [f"{s}:0:{j + 1}" for j in range(len(ws))]
                for y in range(a, b + 1):
                    ws = Aya(s, y).get().uthmani.split(); words += ws; where += [f"{s}:{y}:{j + 1}" for j in range(len(ws))]
            heard, times, labels, share, step, lead = "", [], [], [], 0.02, 0.4
            for (a, b) in cuts(wav):
                h, tm, lab, sh, st, lead = frames(inf, wav[a:b])
                # one time line in frames of 20 ms: a part's own step differs a hair (rounding, more in a short last part),
                # and over minutes that hair put the later places several frames off their sounds
                n0 = len(labels); heard += h; times += [(n0 + (t + lead) / st) * 0.02 - lead for t in tm]; labels += lab; share += sh
            step = 0.02
            ref = im.recited(words, heard, riwaya="hafs")
            import dataclasses
            ref = dataclasses.asdict(ref) if dataclasses.is_dataclass(ref) else (ref.model_dump() if hasattr(ref, "model_dump") else dict(ref))
            units = MQ.measure(labels, share, times, ref["phonemes"], heard, ref["spans"], ref.get("units"), ref["words"], step, lead)
            for u in units or []: u["loc"] = where[u["word"]] if 0 <= u["word"] < len(where) else None
            # a look inside the places measured oddly short: the frames around each (sound and how sure), to check the measuring
            look = []; ks = MQ.kinds(ref["phonemes"], heard, ref["spans"], ref.get("units"), ref["words"]) or []
            for k, rpos, hpos, ok, w in ks:
                if k in ("tabii", "muttasil", "lazim", "ghunnah") and hpos < len(times):
                    f = int(round((times[hpos] + lead) / step - 0.5)); a0, b0 = max(0, f - 20), min(len(labels), f + 90)
                    v = MQ.span(labels, share, times[hpos], ok, step, lead, gap=MQ.setting(k, "gap"), strays=MQ.setting(k, "strays"))
                    if v < 0.25 or k == "ghunnah": look.append({"kind": k, "pos": rpos, "sec": round(v, 3), "at": f - a0, "labels": "".join(labels[a0:b0]), "share": [int(x) for x in share[a0:b0]]})
            out["refs"].append({"id": r["id"], "label": r["label"], "parts": r["parts"], "sec": round(len(wav) / SR, 1), "measured": units is not None,
                                "units": units or [], "beat": MQ.beat(heard, times), "heard": heard, "due": ref["phonemes"], "times": [round(t, 2) for t in times], "spans": ref["spans"], "where": where, "look": look, "heard_len": len(heard), "due_len": len(ref["phonemes"])})
            print(r["id"], round(len(wav) / SR), "s", len(units or []), "units", flush=True)
        except Exception as ex:
            import traceback; out["errors"].append(f"{r['id']}: {type(ex).__name__}: {str(ex)[:300]} | {traceback.format_exc()[-400:]}")
    os.makedirs("tools/data/maqayis", exist_ok=True)
    json.dump(out, open("tools/data/maqayis/refs.json", "w"), ensure_ascii=False, separators=(",", ":"))
    slim = {"made": out["made"], "refs": [{"id": r["id"], "label": r["label"], "parts": r["parts"], "sec": r["sec"], "beat": r["beat"],
                                             "units": [{"kind": u["kind"], "sec": u["sec"], "loc": u.get("loc")} for u in r["units"]]} for r in out["refs"]]}
    os.makedirs("data/maqayis", exist_ok=True); json.dump(slim, open("data/maqayis/refs.json", "w"), ensure_ascii=False, separators=(",", ":"))   # the admin page's copy: numbers only
    print("errors:", out["errors"])


main()
