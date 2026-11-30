#!/usr/bin/env python3
"""Trying the standard on careful reciters kept out of it (tools/data/maqayis/probe_heldout.json.gz, made by
tools/maqayis_probe.py with MQ_SET=heldout): each one's pace, how many ayahs were heard as written, his score at each
level over all he read and surah by surah, and his median per kind beside the masters' range.
python3 tools/maqayis_tryout.py [-j out.json]"""
import json, gzip, itertools, collections, statistics as st, sys, os
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'asr-space'))
import maqayis as MQ
d = json.load(gzip.open('tools/data/maqayis/probe_heldout.json.gz', 'rt', encoding='utf-8')); R = d['reciters']; F = np.load('tools/data/maqayis/feat_heldout.npz')
PH, STEP, LEAD = d['phonemes'], d['step'], d['lead']
std = json.load(open('asr-space/maqayis_standard.json', encoding='utf-8'))
LV = ('lenient', 'middle', 'strict')


def plain(e):
    b = [(c, len(list(g))) for c, g in itertools.groupby(e['heard'])]; hb = list(itertools.accumulate([0] + [x for _, x in b])); t = e['times']
    return [t[hb[j + 1]] - t[hb[j]] for j in range(len(b) - 1) if b[j][1] == 1 and b[j][0] not in MQ.MAD and hb[j + 1] < len(t)]


def beat(iv):
    v = sorted(x for x in iv if x > 0)
    if len(v) < 20: return None
    v = v[:int(len(v) * 0.8)]; return round(sum(v) / len(v), 4)


out = {'made': d['made'], 'errors': len(d['errors']), 'reciters': {}}
print('errors', len(d['errors']), d['errors'][:6]); print('masters pace', std['beat'])
for n, rec in R.items():
    per = collections.defaultdict(lambda: {'units': [], 'iv': []}); heard = asw = extra = 0
    for key, e in rec['ayahs'].items():
        if e.get('cut'): continue
        heard += 1; s, a = key.split(':'); per[s]['iv'] += plain(e); r = e['ref']
        if len(e['heard']) > 1.25 * len(r['phonemes']) + 8: extra += 1          # much more heard than the ayah holds: other speech or sound
        ks = MQ.kinds(r['phonemes'], e['heard'], r['spans'], r['units'], r['words'])
        if ks is None: continue
        asw += 1; fr = F[f"fr_{n}_{int(s):03d}{int(a):03d}"]; lab = [PH[i - 1] for i in fr[:, 0]]; sh = fr[:, 1].astype(int) * (255 - fr[:, 2].astype(int)) // 255
        for k, rpos, hpos, ok, w in ks:
            if hpos < len(e['times']):
                v = MQ.span(lab, sh, e['times'][hpos], ok, STEP, LEAD, gap=MQ.setting(k, 'gap'), strays=MQ.setting(k, 'strays'))
                if v > 0: per[s]['units'].append({'kind': k, 'sec': v, 'loc': key})
    allu = sum((p['units'] for p in per.values()), []); B = beat(sum((p['iv'] for p in per.values()), []))
    bs = [x for x in (beat(p['iv']) for p in per.values()) if x]
    row = {'folder': rec['folder'], 'ayahs': heard, 'as_written': asw, 'extra': extra, 'beat': B, 'beat_surah': [min(bs), max(bs)] if bs else None, 'levels': {}, 'kinds': {}}
    for lv in LV:
        e = MQ.evaluate(allu, B, std, lv); sc = []; ps = 0
        for p in per.values():
            x = MQ.evaluate(p['units'], beat(p['iv']), std, lv)
            if x.get('score') is not None: sc.append(x['score']); ps += bool(x['pass'])
        row['levels'][lv] = {'score': e['score'], 'pass': e['pass'], 'pace': e['pace'], 'surahs': len(sc), 'surahs_pass': ps, 'surah_min': min(sc) if sc else None, 'surah_median': st.median(sc) if sc else None}
        if lv == 'middle': row['kinds'] = {k: {x: v[x] for x in ('n', 'short', 'long', 'lo', 'hi', 'median')} for k, v in e['kinds'].items()}
    for k in ('munfasil', 'aarid', 'idgham'):
        v = sorted(u['sec'] for u in allu if u['kind'] == k)
        if v: row['kinds'][k] = {'n': len(v), 'median': v[len(v) // 2], 'p10': v[int(.1 * (len(v) - 1))], 'p90': v[int(round(.9 * (len(v) - 1)))], 'judged': False}
    out['reciters'][n] = row
    print(f"\n{n} ({rec['folder']})  ayahs {heard}  as written {asw}  extra-sound {extra}  pace {B}  by surah {row['beat_surah']}")
    print('   ', ' | '.join(f"{lv}: {row['levels'][lv]['score']} {'pass' if row['levels'][lv]['pass'] else 'FAIL'} ({row['levels'][lv]['pace']}; surahs {row['levels'][lv]['surahs_pass']}/{row['levels'][lv]['surahs']}, min {row['levels'][lv]['surah_min']})" for lv in LV))
    for k, v in row['kinds'].items(): print('      ', k.ljust(9), v)
if '-j' in sys.argv: json.dump(out, open(sys.argv[sys.argv.index('-j') + 1], 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
