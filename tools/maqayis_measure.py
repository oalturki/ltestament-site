#!/usr/bin/env python3
"""Madd length in harakat from the reciters probe (tools/data/maqayis): each madd's span is the run of model frames
(20 ms) whose likeliest sound, the blank aside, is that vowel (its short vowel before it included); the haraka is the
reciter's own median short vowel measured the same way. Prints the table of reciters; python3 tools/maqayis_measure.py"""
import json, itertools, collections, statistics as st, sys
import numpy as np
d = json.load(open('tools/data/maqayis/probe.json')); R = d['reciters']; F = np.load('tools/data/maqayis/feat.npz')
PH, STEP, LEAD = d['phonemes'], d['step'], d['lead']
MAD = {'ا': 'َ', 'ۦ': 'ِ', 'ۥ': 'ُ'}; SHORT = 'َُِ'


def span(fr, t, ok, gap=3):
    """frames around time t whose sound is in ok; a few unsure frames in between do not break it"""
    lab = [PH[i - 1] for i in fr[:, 0]]; f = int(round((t + LEAD) / STEP - 0.5)); f = max(0, min(len(lab) - 1, f))
    if lab[f] not in ok:
        near = [g for g in range(max(0, f - 3), min(len(lab), f + 4)) if lab[g] in ok]
        if not near: return 0
        f = min(near, key=lambda g: abs(g - f))
    a = b = f
    def walk(p, dv):
        miss = 0; last = p
        while 0 <= p + dv < len(lab):
            p += dv
            if lab[p] in ok: last = p; miss = 0
            elif fr[p, 1] < 150 and miss < gap: miss += 1          # an unsure frame
            else: break
        return last
    return (walk(b, 1) - walk(a, -1) + 1) * STEP


def measure(name, key, e):
    s, a = key.split(':'); fr = F[f"fr_{name}_{int(s):03d}{int(a):03d}"]; h, t = e['heard'], e['times']; res = []; i = 0
    while i < len(h):
        j = i
        while j < len(h) and h[j] == h[i]: j += 1
        if h[i] in MAD: res.append((i, j, 'm', span(fr, t[i], {h[i], MAD[h[i]]})))
        elif h[i] in SHORT and not (j < len(h) and MAD.get(h[j]) == h[i]): res.append((i, j, 's', span(fr, t[i], {h[i]})))
        i = j
    return res


def table(names):
    rows = collections.OrderedDict(); unit = {}
    for n in names:
        sh = []; al = []
        for key, e in R[n]['ayahs'].items():
            for i, j, k, dur in measure(n, key, e):
                (sh.append(dur) if k == 's' and dur > 0 else al.append((key, i, j, dur, e)) if k == 'm' else None)
        unit[n] = st.median(sh)
        for key, i, j, dur, e in al:
            a = [(c, len(list(g))) for c, g in itertools.groupby(e['ref']['phonemes'])]; b = [(c, len(list(g))) for c, g in itertools.groupby(e['heard'])]
            if [c for c, _ in a] != [c for c, _ in b]: continue
            p = 0
            for ci, (c, hb) in enumerate(b):
                if p == i: break
                p += hb
            refpos = sum(x for _, x in a[:ci]); w = next(wi for wi, (x, y) in enumerate(e['ref']['spans']) if x <= refpos < y)
            rows.setdefault((key, refpos, e['ref']['words'][w], a[ci][1]), {})[n] = (dur / unit[n], j - i)
    return rows, unit


if __name__ == '__main__':
    names = [n for n in R if n != 'minshawi_muallim']; rows, unit = table(names)
    print('haraka ms', {n: int(u * 1000) for n, u in unit.items()})
    print('ayah word'.ljust(24), 'txt', ' '.join(x[:6].rjust(7) for x in names))
    by = collections.defaultdict(list)
    for (k, pos, w, ra), v in rows.items():
        for n, (x, c) in v.items(): by[ra].append(x)
        if k.startswith('1:') or '-v' in sys.argv: print((k + ' ' + w).ljust(24), str(ra).rjust(3), ' '.join((f"{v[x][0]:.1f}" if x in v else '-').rjust(7) for x in names))
    for c in sorted(by): print('text', c, 'n', len(by[c]), 'median', round(st.median(by[c]), 2), 'p10-p90', np.round(np.percentile(by[c], [10, 90]), 2))
