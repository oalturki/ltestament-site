"""DRAFT, not yet reliable (30 Nov 2026): madd length from the sound outline (feat.npz) by spectral-change boundaries.
Natural madd comes out near 2 harakat, but a madd at the end of an ayah runs into the tail and reads far too long.
Next: boundaries from the model frame posteriors, and trimming the tail by energy."""
import json, numpy as np, itertools, collections, statistics as st
d=json.load(open('tools/data/maqayis/probe.json')); R=d['reciters']; F=np.load('tools/data/maqayis/feat.npz')
MAD='اۦۥ'; SHORT='َُِ'
def flux(m):
    x=m.astype(np.float32)/2.5; f=np.zeros(len(x))
    f[2:-2]=np.abs(x[4:]-x[:-4]).mean(1); return f
def bound(f,lo,hi):
    lo=max(0,int(round(lo*100))); hi=min(len(f)-1,int(round(hi*100)))
    if hi<=lo: return lo/100
    return (lo+int(np.argmax(f[lo:hi+1])))/100
def vowel_runs(h):
    out=[];i=0
    while i<len(h):
        j=i
        while j<len(h) and h[j]==h[i]: j+=1
        if h[i] in MAD: out.append((i,j,'m'))
        elif h[i] in SHORT and not (j<len(h) and h[j] in MAD): out.append((i,j,'s'))
        i=j
    return out
def measure(name,key,e):
    s,a=key.split(':'); m=F[f"{name}_{int(s):03d}{int(a):03d}"]; f=flux(m); h,t=e['heard'],e['times']
    res=[]
    for i,j,k in vowel_runs(h):
        # a long vowel is written after its short vowel: start at the short vowel before it
        i0=i-1 if (k=='m' and i>0 and h[i-1] in SHORT) else i
        if i0==0 or j>=len(h): continue
        b0=bound(f,t[i0-1]-0.02,t[i0]+0.03); b1=bound(f,t[j-1]+0.04,t[j]+0.06)
        res.append((i,j,k,b1-b0))
    return res
if __name__=='__main__':
    names=[n for n in R if n!='minshawi_muallim']; rows=collections.OrderedDict(); unit={}
    for n in names:
        sh=[];al=[]
        for key,e in R[n]['ayahs'].items():
            for i,j,k,dur in measure(n,key,e):
                if k=='s': sh.append(dur)
                else: al.append((key,i,j,dur,e))
        unit[n]=st.median(sh)
        for key,i,j,dur,e in al:
            a=[(c,len(list(g))) for c,g in itertools.groupby(e['ref']['phonemes'])]; b=[(c,len(list(g))) for c,g in itertools.groupby(e['heard'])]
            if [c for c,_ in a]!=[c for c,_ in b]: continue
            pos=0
            for (c,ra),(_,hb) in zip(a,b):
                hp=sum(x for _,x in b[:a.index((c,ra))]) if False else None
                pos+=0
            # position in ref by collapsed index
            ci=0;p=0
            for idx,(c,hb) in enumerate(b):
                if p==i: ci=idx;break
                p+=hb
            refpos=sum(x for _,x in a[:ci]); ra=a[ci][1]
            w=next(wi for wi,(x,y) in enumerate(e['ref']['spans']) if x<=refpos<y)
            rows.setdefault((key,refpos,e['ref']['words'][w],ra),{})[n]=(dur/unit[n], j-i)
    print('unit ms',{n:int(u*1000) for n,u in unit.items()})
    print('ayah word'.ljust(24),'txt',' '.join(x[:6].rjust(9) for x in names))
    by=collections.defaultdict(list)
    for (k,pos,w,ra),v in rows.items():
        for n,(x,c) in v.items(): by[c].append(x)
        if k.startswith('1:'): print((k+' '+w).ljust(24),str(ra).rjust(3),' '.join((f"{v[x][0]:.1f}({v[x][1]})" if x in v else '-').rjust(9) for x in names))
    for c in sorted(by): print('model count',c,'n',len(by[c]),'median',round(st.median(by[c]),2),'p10-p90',np.round(np.percentile(by[c],[10,90]),2))
