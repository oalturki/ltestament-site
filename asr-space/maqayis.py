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


def kinds(ref_phonemes, heard, spans, units, words):
    """each madd and nasal unit due from the text: (kind, place in the script due, place in what was heard, sounds, word index);
    None when what was heard is not the text's sounds (lengths aside)"""
    rp, h = ref_phonemes, heard
    a = [(c, len(list(g))) for c, g in itertools.groupby(rp)]; b = [(c, len(list(g))) for c, g in itertools.groupby(h)]
    ra = list(itertools.accumulate([0] + [n for _, n in a])); hb = list(itertools.accumulate([0] + [n for _, n in b]))
    # which sound heard answers each sound due: where the two run alike (a reader strays here and there; the rest still counts)
    ca, cb = [c for c, _ in a], [c for c, _ in b]; to = {}
    if ca == cb: to = {i: i for i in range(len(a))}
    else:
        import difflib
        for x, y, n in difflib.SequenceMatcher(None, ca, cb, autojunk=False).get_matching_blocks():
            for k in range(n): to[x + k] = y + k
        if len(to) < 0.5 * len(a): return None
        # a held sound counts only between two sounds that also answer (its edges are then the text's own)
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
    for u in units or []:
        if u.get('kind') in ('ghunnah', 'ikhfa', 'idgham'):
            gi = max(i for i in range(len(a)) if ra[i] <= u['s'])
            ok = set(rp[u['s']:u['e']]) | (NASAL if u['kind'] != 'idgham' else set())
            w = u.get('word')
            if gi in to: out.append((u['kind'], u['s'], hb[to[gi]], ok, w if isinstance(w, int) else word(u['s'])))
    return out


def measure(labels, share, times, ref_phonemes, heard, spans, units, words, step, lead):
    """the lengths, in seconds, of every madd and nasal unit of a passage: [{kind, word, pos, sec}]"""
    ks = kinds(ref_phonemes, heard, spans, units, words)
    if ks is None: return None
    out = []
    for k, rpos, hpos, ok, w in ks:
        if hpos >= len(times): continue
        v = span(labels, share, times[hpos], ok, step, lead, gap=setting(k, 'gap'), strays=setting(k, 'strays'))
        if v > 0: out.append({'kind': k, 'word': w, 'pos': rpos, 'sec': round(v, 3)})
    return out
