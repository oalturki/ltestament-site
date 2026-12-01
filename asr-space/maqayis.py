"""The reciters' standard (maqayis): how long a held sound lasts, like places measured against like places.
Pure functions, shared by the service (app.py /measure) and the build tool (tools/maqayis_measure.py).
A sound's span = the run of model frames (20 ms) whose likeliest sound, the blank aside, is that sound; a held sound
has a long stretch of unsure frames in its middle, so it lasts till its last sure frame."""
import itertools, json, os

MAD = {'ا': 'َ', 'ۦ': 'ِ', 'ۥ': 'ُ'}
NASAL = {'ن', 'م', 'ں', '۾'}
_SET = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'maqayis_settings.json'), encoding='utf-8'))


def setting(kind, name):
    return _SET.get(kind, {}).get(name, _SET['default'].get(name))


def span(labels, share, t, ok, step, lead, gap=60, strays=0):
    """seconds of the sound in ok around time t. labels: the frame's likeliest sound; share: how sure (0..255)"""
    n = len(labels); f = max(0, min(n - 1, int(round((t + lead) / step - 0.5))))
    if labels[f] not in ok:
        near = [g for g in range(max(0, f - 3), min(n, f + 4)) if labels[g] in ok]
        if not near: return 0.0
        f = min(near, key=lambda g: abs(g - f))

    def walk(p, dv):
        miss = 0; stray = 0; last = p
        while 0 <= p + dv < n:
            p += dv
            if labels[p] in ok: last = p; miss = 0; stray = 0
            elif share[p] < 150 and miss < gap: miss += 1
            elif stray < strays: stray += 1; miss += 1
            else: break
        return last
    return (walk(f, 1) - walk(f, -1) + 1) * step


def kinds(ref_phonemes, heard, spans, units, words, missed=None):
    """each madd and nasal unit due from the text: (kind, place in the script due, place in what was heard, sounds, word index);
    None when what was heard is not the text's sounds (lengths aside). missed (a list, optional) is given the units due
    that could not be placed in what was heard: (kind, place due, word index, gone) — gone: the sounds on both sides
    were heard next to each other with the madd letter not between them, i.e. the madd was not said long at all"""
    rp, h = ref_phonemes, heard
    a = [(c, len(list(g))) for c, g in itertools.groupby(rp)]; b = [(c, len(list(g))) for c, g in itertools.groupby(h)]
    ra = list(itertools.accumulate([0] + [n for _, n in a])); hb = list(itertools.accumulate([0] + [n for _, n in b]))
    # which sound heard answers each sound due: where the two run alike (a reader strays here and there; the rest still counts)
    ca, cb = [c for c, _ in a], [c for c, _ in b]; to = {}
    to0 = None
    if ca == cb: to = {i: i for i in range(len(a))}
    else:
        import difflib
        for x, y, n in difflib.SequenceMatcher(None, ca, cb, autojunk=False).get_matching_blocks():
            for k in range(n): to[x + k] = y + k
        if len(to) < 0.5 * len(a): return None
        # a held sound counts only between two sounds that also answer (its edges are then the text's own)
        to0 = dict(to)
        to = {i: j for i, j in to.items() if (i == 0 or to.get(i - 1) == j - 1) and (i == len(a) - 1 or to.get(i + 1) == j + 1)}
    word = lambda p: next((wi for wi, (x, y) in enumerate(spans) if x <= p < y), -1)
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
        if i in to: out.append((k, ra[i], hb[to[i]], {c, MAD[c]}, word(ra[i])))
        elif missed is not None:
            gone = bool(to0) and i not in to0 and 0 < i < len(a) - 1 and i - 1 in to0 and i + 1 in to0 and to0[i + 1] == to0[i - 1] + 1
            missed.append((k, ra[i], word(ra[i]), gone))
    for u in units or []:
        if u.get('kind') in ('ghunnah', 'ikhfa', 'idgham'):
            gi = max(i for i in range(len(a)) if ra[i] <= u['s'])
            ok = set(rp[u['s']:u['e']]) | (NASAL if u['kind'] != 'idgham' else set())
            w = u.get('word')
            if gi in to: out.append((u['kind'], u['s'], hb[to[gi]], ok, w if isinstance(w, int) else word(u['s'])))
            elif missed is not None: missed.append((u['kind'], u['s'], w if isinstance(w, int) else word(u['s']), False))
    return out


def measure(labels, share, times, ref_phonemes, heard, spans, units, words, step, lead, missed=None):
    """the lengths, in seconds, of every madd and nasal unit of a passage: [{kind, word, pos, sec}]. With missed (a
    list): a madd not said long at all (its neighbours heard side by side) is given as sec 0 with gone: True — among
    the careful reciters that happens to 0–3 natural madds in a thousand and to no long madd — and the other units
    due that could not be placed in what was heard are put in missed: [{kind, word, pos}]"""
    mm = [] if missed is not None else None
    ks = kinds(ref_phonemes, heard, spans, units, words, mm)
    if ks is None: return None
    out = []
    for k, rpos, w, gone in mm or []:
        if gone: out.append({'kind': k, 'word': w, 'pos': rpos, 'sec': 0.0, 'gone': True})
        else: missed.append({'kind': k, 'word': w, 'pos': rpos})
    for k, rpos, hpos, ok, w in ks:
        if hpos >= len(times): continue
        v = span(labels, share, times[hpos], ok, step, lead, gap=setting(k, 'gap'), strays=setting(k, 'strays'))
        if v > 0: out.append({'kind': k, 'word': w, 'pos': rpos, 'sec': round(v, 3)})
    return out


def plain(heard, times):
    """seconds from each plain sound (not held, not a madd letter) to the next: what the pace is worked out from"""
    b = [(c, len(list(g))) for c, g in itertools.groupby(heard)]; hb = list(itertools.accumulate([0] + [n for _, n in b]))
    return [round(times[hb[j + 1]] - times[hb[j]], 3) for j in range(len(b) - 1) if b[j][1] == 1 and b[j][0] not in MAD and hb[j + 1] < len(times)]


def beat_of(iv, least=20):
    """the pace from those intervals: the mean of the quicker four fifths (so stops and breaths do not count); None
    when there are too few to tell. Intervals of several verses heard apart can be put together"""
    v = sorted(x for x in iv if x > 0)
    if len(v) < least: return None
    v = v[:max(1, int(len(v) * 0.8))]
    return round(sum(v) / len(v), 4)


def beat(heard, times, least=20):
    """the reader's pace: seconds from one plain sound to the next (plain, beat_of)"""
    return beat_of(plain(heard, times), least)


def allowed(kind, pace, std, margin=0.0):
    """the range, in seconds, a place of this kind may last for a reader of this pace: the masters' range, weighed by
    pace as the kind's setting says. pace 'always': the kind follows the pace (measured in the reader's own beats);
    'outside': the masters keep it in seconds whatever their pace, so it is weighed only for a reader quicker or
    slower than every master measured"""
    K = std['kinds'][kind]; hab = K['habits']; B = std.get('beat') or {}; mode = setting(kind, 'pace')
    lo, hi = K['lo'], K['hi']
    if pace and B and mode == 'always':
        lo = min(h['lo'] / B[n] for n, h in hab.items() if n in B) * pace; hi = max(h['hi'] / B[n] for n, h in hab.items() if n in B) * pace
    elif pace and B and mode == 'outside':
        bl, bh = min(B.values()), max(B.values())
        if pace < bl: lo *= pace / bl
        elif pace > bh: hi *= pace / bh
    return lo * (1 - margin), hi * (1 + margin)


def level_settings(level, over=None):
    """a level's settings, with the admin's own numbers over the file's (margin 0..1, pass 0..1, even yes/no)"""
    L = dict(_SET['levels'][level]); o = (over or {}).get(level) or {}
    for k in ('margin', 'pass'):
        if isinstance(o.get(k), (int, float)) and not isinstance(o.get(k), bool): L[k] = min(1.0, max(0.0, float(o[k])))
    if isinstance(o.get('even'), bool): L['even'] = o['even']
    return L


def evaluate(units, pace, std, level, over=None):
    """the closing evaluation of a passage at one level of strictness: every judged place against the masters' range
    for the reader's pace -> {tajweed, pace, kinds: {kind: {n, ok, short, long, lo, hi, median, uneven, even}}, places,
    judged, score (the places within range, each kind weighed by its places up to a cap, out of 100), pass}"""
    L = level_settings(level, over)
    if not L.get('tajweed'): return {'level': level, 'tajweed': False}
    B = std.get('beat') or {}; where = None
    if pace and B: where = 'faster' if pace < min(B.values()) else 'slower' if pace > max(B.values()) else 'within'
    out = {'level': level, 'tajweed': True, 'margin': L['margin'], 'need': round(100 * L['pass']), 'beat': pace, 'pace': where, 'kinds': {}, 'places': []}; tot = ok = 0; wsum = 0
    for k, K in std['kinds'].items():
        if not K.get('judge'): continue
        v = [u for u in units if u['kind'] == k]
        if not v: continue
        lo, hi = allowed(k, pace, std, L['margin']); secs = sorted(u['sec'] for u in v); r = {'n': len(v), 'ok': 0, 'short': 0, 'long': 0, 'lo': round(lo, 3), 'hi': round(hi, 3), 'median': secs[len(secs) // 2]}
        for u in v:
            verdict = 'short' if u['sec'] < lo else 'long' if u['sec'] > hi else 'ok'; r[verdict] += 1
            out['places'].append(dict(u, verdict=verdict, lo=r['lo'], hi=r['hi']))
        if len(v) >= setting(k, 'min_places'):
            a, b = secs[int(0.1 * (len(secs) - 1))], secs[int(round(0.9 * (len(secs) - 1)))]
            r['uneven'] = round((b - a) / 2 / r['median'], 3) if r['median'] else None
            if L.get('even') and r['uneven'] is not None: r['even'] = r['uneven'] <= setting(k, 'even') * K['uneven']
        out['kinds'][k] = r; tot += r['n']
        # a kind weighs by its places up to a cap: the many natural madds do not drown the few long ones and the ghunnas
        wt = min(r['n'], _SET['default'].get('weight_cap', 10)); wsum += wt; ok += wt * r['ok'] / r['n']
    out['judged'] = tot
    if tot >= _SET['default'].get('min_judged', 5):
        out['score'] = round(100 * ok / wsum); out['pass'] = ok / wsum >= L['pass'] and all(r.get('even', True) for r in out['kinds'].values())
    else: out['score'] = None; out['pass'] = None
    return out
