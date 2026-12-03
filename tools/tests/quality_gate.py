"""Checks the recording-quality gate (asr-space/quality.py) on made sounds whose fault is known.
Run: python3 tools/tests/quality_gate.py"""
import os, sys
import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "asr-space"))
import quality

SR = 16000
rng = np.random.default_rng(7)


def voice(sec, amp=0.2, pauses=True):
    """a voice-like sound: a 140 Hz tone with overtones, swelling syllable by syllable, with pauses between phrases"""
    t = np.arange(int(sec * SR)) / SR
    x = sum(np.sin(2 * np.pi * 140 * k * t) / k for k in range(1, 9))
    x *= 0.6 + 0.4 * np.sin(2 * np.pi * 3 * t)
    if pauses:
        for a in np.arange(1.5, sec, 2.0): x[int(a * SR):int((a + 0.4) * SR)] = 0
    return (amp * x / np.abs(x).max()).astype(np.float32)


def room(x, db):
    return (x + rng.normal(0, 10 ** (db / 20), len(x))).astype(np.float32)


cases = []
good = room(voice(8), -60); cases.append(("clean", good, []))
cases.append(("low voice", room(voice(8, amp=0.004), -70), ["low"]))
cases.append(("clipped", np.clip(room(voice(8, amp=0.9), -60) * 3, -1, 1), ["clipped"]))
cases.append(("noisy room", room(voice(8), -24), ["noisy"]))
chop = good.copy()
for a in (1.0, 2.6, 4.3, 6.2): chop[int(a * SR):int((a + 0.06) * SR)] = 0
cases.append(("arrives in pieces", chop, ["choppy"]))
cases.append(("too short", good[: SR // 2], ["short"]))
cases.append(("no pause in it (noise not read)", room(voice(8, pauses=False), -60), []))

bad = 0
for name, wav, want in cases:
    q = quality.check(wav, SR)
    ok = q["flags"] == want and q["ok"] == (not want)
    bad += not ok
    print(("ok  " if ok else "FAIL"), name, "→", q["flags"], {k: q[k] for k in ("level_db", "floor_db", "snr_db", "clip", "drops")})
print("all passed" if not bad else f"{bad} failed")
sys.exit(1 if bad else 0)
