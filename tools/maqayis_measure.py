#!/usr/bin/env python3
"""The reciters' standard, by kind of place (tools/data/maqayis): how long each master holds each kind of madd and
each ghunna, like places measured against like places. A sound's span = the run of model frames (20 ms) whose likeliest
sound, the blank aside, is that sound. Prints one table per kind; python3 tools/maqayis_measure.py [-j out.json]"""
import json, gzip, itertools, collections, statistics as st, sys
import numpy as np
import os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'asr-space'))
import maqayis as MQ
d = json.load(gzip.open('tools/data/maqayis/probe.json.gz', 'rt', encoding='utf-8')); R = d['reciters']; F = np.load('tools/data/maqayis/feat.npz')
PH, STEP, LEAD = d['phonemes'], d['step'], d['lead']


def span(fr, t, ok, gap=60, strays=0):
    # how sure, the blank counted (as the service measures): the share among the sounds times what the blank leaves
    return MQ.span([PH[i - 1] for i in fr[:, 0]], fr[:, 1].astype(int) * (255 - fr[:, 2].astype(int)) // 255, t, ok, STEP, LEAD, gap=gap, strays=strays)


def kinds(e):
    r = e['ref']; ks = MQ.kinds(r['phonemes'], e['heard'], r['spans'], r['units'], r['words'])
    return None if ks is None else [(k, rpos, hpos, ok, r['words'][w] if 0 <= w < len(r['words']) else '') for k, rpos, hpos, ok, w in ks]


def collect(names):
    data = collections.defaultdict(lambda: collections.defaultdict(dict)); used = collections.Counter()
    for n in names:
        for key, e in R[n]['ayahs'].items():
            if e.get('cut'): continue
            ks = kinds(e)
            if ks is None: continue
            used[n] += 1; s, a = key.split(':'); fr = F[f"fr_{n}_{int(s):03d}{int(a):03d}"]
            for k, rpos, hpos, ok, w in ks:
                if hpos < len(e['times']):
                    v = span(fr, e['times'][hpos], ok, gap=MQ.setting(k, 'gap'), strays=MQ.setting(k, 'strays'))
                    if v > 0: data[k][(key, rpos, w)][n] = v
    return data, used


if __name__ == '__main__':
    names = [n for n in R if n != 'minshawi_muallim']; data, used = collect(names)
    print('ayahs heard as written (lengths aside), of', len(R[names[0]]['ayahs']), ':', dict(used))
    summ = {}
    for k in ('tabii', 'end2', 'munfasil', 'muttasil', 'aarid', 'lazim', 'other4', 'ghunnah', 'ikhfa', 'idgham'):
        if k not in data: continue
        print(f"\n== {k}: places {len(data[k])} ==\n" + 'reciter'.ljust(16) + '    n  median s   p10   p90   spread%')
        summ[k] = {}
        for n in names:
            v = [x[n] for x in data[k].values() if n in x]
            if len(v) < 3: print(n.ljust(16), str(len(v)).rjust(4), ' '.join(f"{x:.2f}" for x in v)); summ[k][n] = {'n': len(v), 'all': [round(x, 2) for x in v]}; continue
            m = st.median(v); p = np.percentile(v, [10, 90])
            print(n.ljust(16), str(len(v)).rjust(4), f"{m:8.2f} {p[0]:6.2f} {p[1]:5.2f} {100 * (p[1] - p[0]) / 2 / m:8.0f}")
            summ[k][n] = {'n': len(v), 'median': round(m, 3), 'p10': round(float(p[0]), 3), 'p90': round(float(p[1]), 3)}
    std = {'made': d['made'], 'reciters': names, 'beat': {}, 'kinds': {}}
    for n in names:                                    # each master's pace: one plain sound to the next (MQ.beat), over all he read
        iv = []
        for e in R[n]['ayahs'].values():
            if e.get('cut'): continue
            b = [(c, len(list(g))) for c, g in itertools.groupby(e['heard'])]; hb = list(itertools.accumulate([0] + [x for _, x in b])); t = e['times']
            iv += [t[hb[j + 1]] - t[hb[j]] for j in range(len(b) - 1) if b[j][1] == 1 and b[j][0] not in MQ.MAD and hb[j + 1] < len(t)]
        iv = sorted(x for x in iv if x > 0); iv = iv[:int(len(iv) * 0.8)]; std['beat'][n] = round(sum(iv) / len(iv), 4)
    print('\npace (seconds from one plain sound to the next):', std['beat'])
    for k in data:
        sh = MQ.setting(k, 'share'); lo, hi = 50 * (1 - sh), 100 - 50 * (1 - sh); hab = {}
        for n in names:
            v = [x[n] for x in data[k].values() if n in x]
            if len(v) >= MQ.setting(k, 'min_places'):
                m = st.median(v); p = np.percentile(v, [lo, hi]); hab[n] = {'n': len(v), 'median': round(m, 3), 'lo': round(float(p[0]), 3), 'hi': round(float(p[1]), 3), 'uneven': round(float((p[1] - p[0]) / 2 / m), 3)}
        if hab: std['kinds'][k] = {'judge': MQ.setting(k, 'judge') is not False, 'share': sh, 'habits': hab,
                                   'lo': min(h['lo'] for h in hab.values()), 'hi': max(h['hi'] for h in hab.values()),
                                   'median_lo': min(h['median'] for h in hab.values()), 'median_hi': max(h['median'] for h in hab.values()),
                                   'uneven': max(h['uneven'] for h in hab.values())}
    json.dump(std, open('asr-space/maqayis_standard.json', 'w'), ensure_ascii=False, indent=1)
    os.makedirs('data/maqayis', exist_ok=True); json.dump(std, open('data/maqayis/standard.json', 'w'), ensure_ascii=False, separators=(',', ':'))   # the page's copy
    if '-j' in sys.argv: json.dump(summ, open(sys.argv[sys.argv.index('-j') + 1], 'w'), ensure_ascii=False, indent=1)
