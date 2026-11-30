#!/usr/bin/env python3
"""Standard from the master reciters, first look. For a few short surahs and a handful of reciters (everyayah.com,
one file per ayah): what the tajweed model hears (its phonetic script, each sound's time and sureness), the script
due from the text, and the notes its rule engine would give a master. Keeps numbers only, never the audio.
Run by .github/workflows/maqayis.yml; result: tools/data/maqayis/probe.json"""
import sys, os, json, subprocess, urllib.request, importlib, dataclasses, time, re
import numpy as np

BASE = "https://everyayah.com/data/"
RECITERS = {  # our name -> folder names to try, in order
    "husary":            ["Husary_128kbps", "Husary_64kbps"],
    "husary_muallim":    ["Husary_Muallim_128kbps"],
    "minshawi":          ["Minshawy_Murattal_128kbps"],
    "minshawi_muallim":  ["Minshawy_Teacher_128kbps"],
    "abdulbasit":        ["Abdul_Basit_Murattal_192kbps", "Abdul_Basit_Murattal_64kbps"],
    "hudhaify":          ["Hudhaify_128kbps", "Hudhaify_64kbps", "Hudhaify_32kbps"],
    "akhdar":            ["Ibrahim_Akhdar_64kbps", "Ibrahim_Akhdar_32kbps"],
}
# careful reciters kept OUT of the standard, to try it on: a master should pass a standard built from other masters
HELDOUT = {
    "sowaid":   ["Ayman_Sowaid_64kbps"],
    "ayyoub":   ["Muhammad_Ayyoub_128kbps", "Muhammad_Ayyoub_64kbps", "Muhammad_Ayyoub_32kbps"],
    "alijaber": ["Ali_Jaber_64kbps"],
    "banna":    ["Mahmoud_Ali_Al_Banna_32kbps"],
    "tablawi":  ["Mohammad_al_Tablaway_128kbps", "Mohammad_al_Tablaway_64kbps"],
    "jibreel":  ["Muhammad_Jibreel_128kbps", "Muhammad_Jibreel_64kbps"],
    "basfar":   ["Abdullah_Basfar_192kbps", "Abdullah_Basfar_64kbps", "Abdullah_Basfar_32kbps"],
    "shatri":   ["Abu_Bakr_Ash-Shaatree_128kbps", "Abu_Bakr_Ash-Shaatree_64kbps"],
    "afasy":    ["Alafasy_128kbps", "Alafasy_64kbps"],
    "shuraym":  ["Saood_ash-Shuraym_128kbps", "Saood_ash-Shuraym_64kbps"],
    "sudais":   ["Abdurrahmaan_As-Sudais_192kbps", "Abdurrahmaan_As-Sudais_64kbps"],
    "muaiqly":  ["MaherAlMuaiqly128kbps", "Maher_AlMuaiqly_64kbps"],
}
SET = os.environ.get("MQ_SET", "masters"); TAG = "" if SET == "masters" else "_" + SET
if SET == "heldout": RECITERS = HELDOUT
_J30 = [40, 46, 42, 29, 19, 36, 25, 22, 17, 19, 26, 30, 20, 15, 21, 11, 8, 8, 19, 5, 8, 8, 11, 11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6]
SURAHS = {1: 7, **{78 + i: n for i, n in enumerate(_J30)}}      # al-Fatiha and juz 'Amma
SR = 16000


def get(url, tries=3):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (ltestament maqayis)"})
            with urllib.request.urlopen(req, timeout=60) as r: return r.read()
        except Exception as e:
            err = e; time.sleep(2 * (i + 1))
    raise err


def decode(raw):
    p = subprocess.run(["ffmpeg", "-v", "error", "-i", "pipe:0", "-ac", "1", "-ar", str(SR), "-f", "f32le", "pipe:1"], input=raw, capture_output=True)
    return np.frombuffer(p.stdout, dtype=np.float32)


FEAT = {}
_S = {}


def frames(inf, wav):
    """per model frame (about 20 ms): the likeliest sound leaving the blank aside, how sure, and the blank's share"""
    import onnxruntime as ort
    from faster_whisper.feature_extractor import FeatureExtractor
    if not _S:
        _S["meta"] = json.load(open(os.path.join(inf.HERE, "config.json")))
        _S["sess"] = ort.InferenceSession(os.path.join(inf.HERE, "onnx/model-int8.onnx"), providers=["CPUExecutionProvider"])
    au = np.concatenate([np.zeros(inf.LEAD, np.float32), wav.astype(np.float32), np.zeros(inf.LEAD, np.float32)])
    m = FeatureExtractor(feature_size=80)(au, padding=0); m = m[:, : min(3000, m.shape[1] // 2 * 2)]
    lp = _S["sess"].run(None, {"mel": m[None].astype(np.float32), "riwaya": np.array([_S["meta"]["riwayat"].index("hafs")], np.int64)})[0][0]
    pr = np.exp(lp); nb = pr[:, 1:]; top = nb.argmax(1)
    share = nb[np.arange(len(top)), top] / np.maximum(nb.sum(1), 1e-9)
    return np.stack([top + 1, np.round(share * 255), np.round(pr[:, 0] * 255)], 1).astype(np.uint8), len(au) / SR / lp.shape[0]
_MEL = None


def mel(wav, nb=24, win=400, hop=160, nfft=512):
    """the sound's outline, not the sound: 24 mel bands every 10 ms, in dB as one byte each (cannot be played back)"""
    global _MEL
    if _MEL is None:
        hz = lambda m: 700 * (10 ** (m / 2595) - 1); m = np.linspace(2595 * np.log10(1 + 100 / 700), 2595 * np.log10(1 + 7000 / 700), nb + 2)
        b = np.floor((nfft + 1) * hz(m) / SR).astype(int); _MEL = np.zeros((nb, nfft // 2 + 1), np.float32)
        for k in range(nb):
            for f in range(b[k], b[k + 1]): _MEL[k, f] = (f - b[k]) / max(1, b[k + 1] - b[k])
            for f in range(b[k + 1], b[k + 2]): _MEL[k, f] = (b[k + 2] - f) / max(1, b[k + 2] - b[k + 1])
    n = 1 + max(0, (len(wav) - win) // hop)
    idx = np.arange(win)[None, :] + hop * np.arange(n)[:, None]
    sp = np.abs(np.fft.rfft(wav[idx] * np.hanning(win), nfft)) ** 2
    db = 10 * np.log10(sp @ _MEL.T + 1e-10)
    return np.clip((db + 80) * 2.5, 0, 255).astype(np.uint8)


def plain(x):
    if dataclasses.is_dataclass(x): x = dataclasses.asdict(x)
    if hasattr(x, "model_dump"): x = x.model_dump()
    if isinstance(x, dict): return {str(k): plain(v) for k, v in x.items()}
    if isinstance(x, np.ndarray): x = x.tolist()
    if isinstance(x, (list, tuple)): return [plain(v) for v in x]
    if isinstance(x, (np.floating, float)): return round(float(x), 3)
    if isinstance(x, np.integer): return int(x)
    if isinstance(x, (str, int, bool)) or x is None: return x
    return str(x)


def main():
    from huggingface_hub import snapshot_download
    from quran_transcript import Aya
    d = snapshot_download("HisnLabs/tajweed-v2", allow_patterns=["*.py", "config.json", "onnx/model-int8.onnx"])
    sys.path.insert(0, d); cwd = os.getcwd(); os.chdir(d)
    inf = importlib.import_module("inference"); im = importlib.import_module("imam"); os.chdir(cwd)
    print(open(os.path.join(d, "inference.py")).read()[:9000])
    out = {"made": time.strftime("%Y-%m-%d %H:%M UTC", time.gmtime()), "folders": {}, "reciters": {}, "errors": []}
    try:
        html = get(BASE).decode("utf-8", "replace")
        names = sorted(set(re.findall(r'href="([A-Za-z0-9_.\-]+)/"', html)))
        out["folders"]["all"] = [n for n in names if re.search(r"husar|minsh|basit|hudh|akhdar|teacher|muall|sowaid|suwaid|ayman", n, re.I)] if SET == "masters" else names
        out["folders"]["count"] = len(names)
    except Exception as e:
        out["errors"].append("listing: " + str(e)[:200])
    for name, cands in RECITERS.items():
        folder = None
        for c in cands:
            try: get(BASE + c + "/001001.mp3", tries=1); folder = c; break
            except Exception: pass
        if not folder: out["errors"].append(name + ": no folder of " + ",".join(cands)); continue
        rec = out["reciters"][name] = {"folder": folder, "ayahs": {}}
        from concurrent.futures import ThreadPoolExecutor
        keys = [(s, a) for s, n in SURAHS.items() for a in range(1, n + 1)]
        def fetch(k):
            try: return get(f"{BASE}{folder}/{k[0]:03d}{k[1]:03d}.mp3")
            except Exception as ex: return ex
        with ThreadPoolExecutor(4) as ex_: raws = list(ex_.map(fetch, keys))
        for (s, a), raw in zip(keys, raws):
            key = f"{s}:{a}"
            try:
                if isinstance(raw, Exception): raise raw
                wav = decode(raw)
                e = {"sec": round(len(wav) / SR, 2)}
                cut = wav[: 30 * SR]; e["cut"] = len(wav) > len(cut)
                fr, step = frames(inf, cut); FEAT[f"fr_{name}_{s:03d}{a:03d}"] = fr; out["step"] = round(step, 5); out["lead"] = inf.LEAD / SR; out["phonemes"] = _S["meta"]["phonemes"]
                words = Aya(s, a).get().uthmani.split()
                o = inf.hear(cut.astype(np.float32), riwaya="hafs")
                heard, prob, times = (list(o) + [None, None])[:3] if isinstance(o, (tuple, list)) else (o, None, None)
                ref = im.recited(words, heard, riwaya="hafs")
                e["heard"] = plain(heard); e["times"] = plain(times)
                r = plain(ref); e["ref"] = {k: r.get(k) for k in ("words", "phonemes", "spans", "units")}
                notes = im.listen(ref, heard, heard_probs=prob, heard_times=times, min_prob=0.3, min_prob_jali=0.7, langs=("ar",))
                nn = plain(notes); e["nwords"] = len(nn); e["notes"] = [w for w in nn if not w.get("ok")]
                rec["ayahs"][key] = e
            except Exception as ex:
                out["errors"].append(f"{name} {key}: {type(ex).__name__}: {str(ex)[:200]}")
        print(name, folder, len(rec["ayahs"]), flush=True)
    os.makedirs("tools/data/maqayis", exist_ok=True)
    import gzip
    np.savez_compressed(f"tools/data/maqayis/feat{TAG}.npz", **FEAT)
    json.dump(out, gzip.open(f"tools/data/maqayis/probe{TAG}.json.gz", "wt", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print("errors:", len(out["errors"]), out["errors"][:10])


main()
