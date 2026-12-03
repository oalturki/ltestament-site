"""The recording-quality gate: is this sound fit to be judged at all?

It answers before any model hears the sound, from the samples alone, so that a fault of the recording is never
reported as a fault of the reader: a voice too low, a microphone driven past its top (clipping), a noisy room,
or sound that arrives in pieces (dropouts). Every limit lives in quality_settings.json and is a first estimate
until measured on the test-set recordings; while "gate" is false there the verdict is reported and blocks nothing."""
import json, os
import numpy as np

_HERE = os.path.dirname(os.path.abspath(__file__))
_settings = None


def settings():
    global _settings
    if _settings is None:
        with open(os.path.join(_HERE, "quality_settings.json"), encoding="utf-8") as f: _settings = json.load(f)
    return _settings


def _db(x):
    return round(float(20 * np.log10(max(float(x), 1e-7))), 1)


def _frames(wav, n):
    if len(wav) < n: return np.zeros(0, dtype=np.float32)
    fr = wav[: len(wav) // n * n].reshape(-1, n)
    return np.sqrt((fr.astype(np.float64) ** 2).mean(1))


def _drops(rms, loud, dead, most):
    """stretches of dead sound (digital silence) no longer than `most` frames with the voice on both sides of them:
    a breath or a pause in a room is never that silent, and a real stop is longer"""
    n, i, found = len(rms), 0, 0
    while i < n:
        if rms[i] > dead: i += 1; continue
        j = i
        while j < n and rms[j] <= dead: j += 1
        before = i >= 2 and rms[i - 2:i].max() >= loud
        after = j + 2 <= n and rms[j:j + 2].max() >= loud
        if before and after and j - i <= most: found += 1
        i = j
    return found


def _voiced(wav, sr, n, idx):
    """how much the given 20 ms frames sound like a voice (0..1): the height of their strongest repeat within the
    range of a speaking pitch (60–400 Hz). A room's noise does not repeat; a held vowel does"""
    lo, hi, got = sr // 400, min(sr // 60, n - 1), []
    for i in idx[:40]:
        f = wav[i * n:(i + 1) * n].astype(np.float64); f = f - f.mean()
        e = float((f * f).sum())
        if e <= 0: got.append(0.0); continue
        ac = np.correlate(f, f, "full")[n - 1:]
        got.append(float(ac[lo:hi].max() / e))
    return float(np.mean(got)) if got else 0.0


def check(wav, sr=16000, over=None):
    """{ok, gate, flags: [short | low | clipped | noisy | choppy], sec, peak, clip, level_db, floor_db, snr_db, drops}
    wav: mono float samples in -1..1. Nothing here raises on odd input: a sound that cannot be measured is 'short'."""
    s = dict(settings()); s.update(over or {})
    wav = np.asarray(wav, dtype=np.float32).ravel()
    sec = round(len(wav) / sr, 2)
    out = {"ok": False, "gate": bool(s.get("gate")), "flags": [], "sec": sec, "peak": 0.0, "clip": 0.0,
           "level_db": None, "floor_db": None, "snr_db": None, "drops": 0}
    if sec < s["min_sec"] or not np.isfinite(wav).all():
        out["flags"].append("short"); return out
    a = np.abs(wav)
    out["peak"] = round(float(a.max()), 3)
    out["clip"] = round(float((a >= s["clip_at"]).mean()), 5)
    rms20 = _frames(wav, sr // 50)
    level = float(np.percentile(rms20, 90)); floor = float(np.percentile(rms20, 10))
    out["level_db"] = _db(level); out["floor_db"] = _db(floor)
    # the noise is read from the reader's own pauses: the quietest tenth of the frames, when they do not sound like
    # a voice. A stretch with no pause in it (the quiet tenth is still voice) gives no reading, and no verdict on noise
    quiet = np.argsort(rms20)[: max(1, len(rms20) // 10)]
    if _voiced(wav, sr, sr // 50, quiet) < s["voiced"]:
        out["snr_db"] = round(out["level_db"] - out["floor_db"], 1)
    rms10 = _frames(wav, sr // 100)
    out["drops"] = _drops(rms10, level * 10 ** (-s["voice_db"] / 20), 10 ** (s["dead_db"] / 20), int(s["drop_ms"] // 10))
    if out["level_db"] < s["low_db"]: out["flags"].append("low")
    if out["clip"] > s["clip_share"]: out["flags"].append("clipped")
    if out["snr_db"] is not None and out["snr_db"] < s["snr_db"]: out["flags"].append("noisy")
    if out["drops"] >= s["drops"]: out["flags"].append("choppy")
    out["ok"] = not out["flags"]
    return out
