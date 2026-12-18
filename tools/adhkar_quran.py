"""The Quran's duas for «الأدعية» (js/adhkar.js): each one by its verses and the words it starts and ends with, its text
taken word for word from the Mushaf's own pages (data/mushaf/p*.json), never typed. Writes data/adhkar/quran.json.
Run from the repo root: python3 tools/adhkar_quran.py"""
import json, glob, re, sys

W = {}
for f in glob.glob('data/mushaf/p*.json'):
    for ln in json.load(open(f))['l']:
        if ln[0] != 'a': continue
        for w in ln[2]:
            s, a, i = map(int, w[1].split(':'))
            W.setdefault((s, a), {})[i] = w[2]
V = {k: [v[i] for i in sorted(v) if not re.fullmatch(r'[٠-٩]+', v[i])] for k, v in W.items()}

def norm(t):
    t = re.sub(r'[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]', '', t)
    t = re.sub('[ٱأإآ]', 'ا', t).replace('ى', 'ي').replace('ة', 'ه').replace('ۥ', '').replace('ۦ', '')
    return t.replace('ءا', 'ا')

def take(s, a1, a2, frm, to):
    words = [(a, w) for a in range(a1, a2 + 1) for w in V[(s, a)]]
    n = [norm(w) for _, w in words]
    f = norm(frm).split() if frm else None
    t = norm(to).split() if to else None
    i = 0
    if f:
        i = next((k for k in range(len(n)) if n[k:k + len(f)] == f), None)
        if i is None: sys.exit('start not found %s:%s %s\n%s' % (s, a1, frm, ' '.join(n)))
    j = len(n)
    if t:
        j = next((k + len(t) for k in range(len(n) - len(t), -1, -1) if n[k:k + len(t)] == t), None)
        if j is None: sys.exit('end not found %s:%s %s\n%s' % (s, a1, to, ' '.join(n)))
    out, cur = [], None
    for a, w in words[i:j]:
        out.append(w)
    return re.sub(r'\s+', ' ', ' '.join(out).replace('۞', '')).strip()

# (id, section, who, surah, ayah from, ayah to, starts with, ends with)
P = 'نب'  # the prophets' duas
O = 'قر'  # others in the Quran
L = [
 ('adam1', P, 'آدم وحواء عليهما السلام', 7, 23, 23, 'ربنا ظلمنا', None),
 ('nuh1', P, 'نوح عليه السلام', 11, 47, 47, 'رب اني اعوذ بك', None),
 ('nuh2', P, 'نوح عليه السلام', 23, 29, 29, 'رب انزلني', None),
 ('nuh3', P, 'نوح عليه السلام', 54, 10, 10, 'اني مغلوب', None),
 ('nuh4', P, 'نوح عليه السلام', 71, 28, 28, 'رب اغفر لي', None),
 ('ibr1', P, 'إبراهيم وإسماعيل عليهما السلام', 2, 127, 128, 'ربنا تقبل منا', None),
 ('ibr2', P, 'إبراهيم وإسماعيل عليهما السلام', 2, 129, 129, 'ربنا وابعث', None),
 ('ibr3', P, 'إبراهيم عليه السلام', 14, 35, 35, 'رب اجعل', None),
 ('ibr4', P, 'إبراهيم عليه السلام', 14, 40, 41, None, None),
 ('ibr5', P, 'إبراهيم عليه السلام', 26, 83, 85, None, None),
 ('ibr6', P, 'إبراهيم عليه السلام', 26, 87, 89, None, None),
 ('ibr7', P, 'إبراهيم عليه السلام', 37, 100, 100, None, None),
 ('ibr8', P, 'إبراهيم والذين معه', 60, 4, 5, 'ربنا عليك', None),
 ('lut1', P, 'لوط عليه السلام', 26, 169, 169, None, None),
 ('lut2', P, 'لوط عليه السلام', 29, 30, 30, 'رب انصرني', None),
 ('yusuf1', P, 'يوسف عليه السلام', 12, 101, 101, None, None),
 ('shuayb1', P, 'شعيب عليه السلام', 7, 89, 89, 'ربنا افتح', None),
 ('musa1', P, 'موسى عليه السلام', 28, 16, 16, 'رب اني ظلمت', 'فاغفر لي'),
 ('musa2', P, 'موسى عليه السلام', 28, 21, 21, 'رب نجني', None),
 ('musa3', P, 'موسى عليه السلام', 28, 24, 24, 'رب اني لما', None),
 ('musa4', P, 'موسى عليه السلام', 20, 25, 28, 'رب اشرح', None),
 ('musa5', P, 'موسى عليه السلام', 7, 151, 151, 'رب اغفر', None),
 ('musa6', P, 'موسى عليه السلام', 7, 155, 156, 'انت ولينا', 'انا هدنا اليك'),
 ('musa7', P, 'قوم موسى عليه السلام', 10, 85, 86, 'علي الله توكلنا', None),
 ('ayyub1', P, 'أيوب عليه السلام', 21, 83, 83, 'اني مسني', None),
 ('yunus1', P, 'يونس عليه السلام', 21, 87, 87, 'لا اله الا انت', None),
 ('zak1', P, 'زكريا عليه السلام', 3, 38, 38, 'رب هب لي', None),
 ('zak2', P, 'زكريا عليه السلام', 21, 89, 89, 'رب لا تذرني', None),
 ('sul1', P, 'سليمان عليه السلام', 27, 19, 19, 'رب اوزعني', None),
 ('sul2', P, 'سليمان عليه السلام', 38, 35, 35, 'رب اغفر لي', None),
 ('isa1', P, 'عيسى عليه السلام', 5, 114, 114, 'اللهم ربنا', None),
 ('nabi1', P, 'محمد ﷺ', 20, 114, 114, 'رب زدني', None),
 ('nabi2', P, 'محمد ﷺ', 17, 80, 80, 'رب ادخلني', None),
 ('nabi3', P, 'محمد ﷺ', 23, 93, 94, 'رب اما', None),
 ('nabi4', P, 'محمد ﷺ', 23, 97, 98, 'رب اعوذ', None),
 ('nabi5', P, 'محمد ﷺ', 23, 118, 118, 'رب اغفر', None),
 ('q1', O, 'سورة الفاتحة', 1, 6, 7, None, None),
 ('q2', O, 'من يقول: ربنا آتنا في الدنيا حسنة', 2, 201, 201, 'ربنا اتنا', None),
 ('q3', O, 'طالوت والذين معه', 2, 250, 250, 'ربنا افرغ', None),
 ('q4', O, 'الرسول ﷺ والمؤمنون', 2, 286, 286, 'ربنا لا تؤاخذنا', None),
 ('q5', O, 'الراسخون في العلم', 3, 8, 9, None, None),
 ('q6', O, 'المتقون', 3, 16, 16, 'ربنا اننا', None),
 ('q7', O, 'الحواريون', 3, 53, 53, None, None),
 ('q8', O, 'الربيون مع الأنبياء', 3, 147, 147, 'ربنا اغفر', None),
 ('q9', O, 'أولو الألباب', 3, 191, 194, 'ربنا ما خلقت', None),
 ('q10', O, 'أصحاب الأعراف', 7, 47, 47, 'ربنا لا تجعلنا', None),
 ('q11', O, 'السحرة لما آمنوا', 7, 126, 126, 'ربنا افرغ', None),
 ('q12', O, 'الدعاء للوالدين', 17, 24, 24, 'رب ارحمهما', None),
 ('q13', O, 'أصحاب الكهف', 18, 10, 10, 'ربنا اتنا', None),
 ('q14', O, 'عباد الرحمن', 25, 65, 66, 'ربنا اصرف', None),
 ('q15', O, 'عباد الرحمن', 25, 74, 74, 'ربنا هب', None),
 ('q16', O, 'حملة العرش ومن حوله', 40, 7, 9, 'ربنا وسعت', None),
 ('q17', O, 'المؤمن إذا بلغ أشده', 46, 15, 15, 'رب اوزعني', None),
 ('q18', O, 'الذين جاؤوا من بعد المهاجرين والأنصار', 59, 10, 10, 'ربنا اغفر', None),
 ('q19', O, 'المؤمنون يوم القيامة', 66, 8, 8, 'ربنا اتمم', None),
 ('q20', O, 'امرأة فرعون', 66, 11, 11, 'رب ابن لي', None),
]
import ast
NAMES = ast.literal_eval(re.search(r"var NAMES = (\[.*?\]);", open('js/quiz.js').read(), re.S).group(1))
out = []
for i, sec, who, s, a1, a2, f, t in L:
    tx = take(s, a1, a2, f, t)
    out.append({'id': i, 'sec': sec, 'who': who, 's': s, 'sn': NAMES[s - 1], 'a': [a1, a2], 'tx': tx})
json.dump(out, open('data/adhkar/quran.json', 'w'), ensure_ascii=False, separators=(',', ':'))
for o in out: print(o['id'], '|', o['who'], '|', o['s'], o['a'], '|', o['tx'])
