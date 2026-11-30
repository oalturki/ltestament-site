#!/usr/bin/env python3
"""The reciters' standard, by kind of place (tools/data/maqayis): how long each master holds each kind of madd and
each ghunna, like places measured against like places. A sound's span = the run of model frames (20 ms) whose likeliest
sound, the blank aside, is that sound. Prints one table per kind; python3 tools/maqayis_measure.py [-j out.json]"""
import json, gzip, itertools, collections, statistics as st, sys
import numpy as np
d = json.load(gzip.open('tools/data/maqayis/probe.json.gz', 'rt', encoding='utf-8')); R = d['reciters']; F = np.load('tools/data/maqayis/feat.npz')
PH, STEP, LEAD = d['phonemes'], d['step'], d['lead']
MAD = {'ا': 'َ', 'ۦ': 'ِ', 'ۥ': 'ُ'}; NASAL = {'ن', 'م', 'ں', '۾'}


def span(fr, t, ok, gap=60, strays=0):   # a held sound has a long stretch of unsure frames in its middle: it lasts till its last sure frame
    lab = [PH[i - 1] for i in fr[:, 0]]; f = max(0, min(len(lab) - 1, int(round((t + LEAD) / STEP - 0.5))))
    if lab[f] not in ok:
        near = [g for g in range(max(0, f - 3), min(len(lab), f + 4)) if lab[g] in ok]
        if not near: return 0.0
        f = min(near, key=lambda g: abs(g - f))
    def walk(p, dv):
        miss = 0; stray = 0; last = p
        while 0 <= p + dv < len(lab):
            p += dv
            if lab[p] in ok: last = p; miss = 0; stray = 0
            elif fr[p, 1] < 150 and miss < gap: miss += 1
            elif stray < strays: stray += 1; miss += 1                  # a stray frame or two of another sound inside a held one
            else: break
        return last
    return (walk(f, 1) - walk(f, -1) + 1) * STEP


def kinds(e):
    """each madd and nasal unit of the ayah as due from the text: (kind, place in the script due, place in what was heard, sounds)"""
    rp, h = e['ref']['phonemes'], e['heard']
    a = [(c, len(list(g))) for c, g in itertools.groupby(rp)]; b = [(c, len(list(g))) for c, g in itertools.groupby(h)]
    if [c for c, _ in a] != [c for c, _ in b]: return None
    ra = list(itertools.accumulate([0] + [n for _, n in a])); hb = list(itertools.accumulate([0] + [n for _, n in b]))
    word = lambda p: next((wi for wi, (x, y) in enumerate(e['ref']['spans']) if x <= p < y), -1)
    out = []; lastm = max((i for i, (c, n) in enumerate(a) if c in MAD), default=-1)
    for i, (c, n) in enumerate(a):
        if c not in MAD: continue
        after = rp[ra[i + 1]:]; nxt = after[:1]
        if n >= 6: k = 'lazim'
        elif i == lastm and len(set(after)) <= 2 and len(after) <= 3 and n >= 4: k = 'aarid'
        elif n == 4 and nxt == 'ء': k = 'muttasil' if word(ra[i]) == word(ra[i + 1]) else 'munfasil'
        elif n == 4: k = 'other4'
        elif i == lastm and len(after) <= 1: k = 'end2'
        else: k = 'tabii'
        out.append((k, ra[i], hb[i], {c, MAD[c]}, e['ref']['words'][word(ra[i])]))
    for u in e['ref']['units']:
        if u['kind'] in ('ghunnah', 'ikhfa', 'idgham'):
            gi = max(i for i in range(len(a)) if ra[i] <= u['s'])
            out.append((u['kind'], u['s'], hb[gi], set(rp[u['s']:u['e']]) | (NASAL if u['kind'] != 'idgham' else set()), e['ref']['words'][u['word']] if isinstance(u.get('word'), int) and u['word'] < len(e['ref']['words']) else ''))
    return out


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
                    v = span(fr, e['times'][hpos], ok, strays=2 if k in ('ghunnah', 'ikhfa') else 0)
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
    if '-j' in sys.argv: json.dump(summ, open(sys.argv[sys.argv.index('-j') + 1], 'w'), ensure_ascii=False, indent=1)
