#!/usr/bin/env python3
"""Hadr recitation check — the matching by SOUNDS tried without any model, on the sound model's own table kept by
tools/hadr_probe2.py (tools/data/hadr/lp_<surah>.npz): the text's words laid in order on the sounds heard; then a word of
the text changed for another (as if the reader had said a different word) — is its score low? Reports the line that
best parts right words from wrong ones, with and without the short vowels, raw and against each frame's best sound.
  python3 tools/hadr_sounds.py"""
import sys,json,random,numpy as np
sys.path.insert(0,__import__("os").path.join(__import__("os").path.dirname(__import__("os").path.abspath(__file__)),"..","asr-space")); import app as A
import os
HD=os.path.join(os.path.dirname(os.path.abspath(__file__)),'data','hadr')
info=json.load(open(HD+'/lp_info.json')); A._cx["id"]={ph:i+1 for i,ph in enumerate(info["phonemes"])}
print(info["phonemes"])
def run(strip, norm):
  for s in ('78','67'):
    z=np.load(HD+f'/lp_{s}.npz'); n=len(info['surahs'][s]['frames_whole'])
    lp=np.concatenate([z[f'whole_{i}'].astype(np.float32) for i in range(n)])
    if norm: lp=lp-lp.max(1,keepdims=True)
    where=[(a,k) for a,ay in enumerate(A.QURAN[s],1) for k,w in enumerate(ay.split())]
    f=(lambda p: ''.join(c for c in p if c not in A.HARAKA)) if strip else (lambda p:p)
    words=[(k,f(p)) for k,p in A.ctc_phonemes(int(s),where,list(range(len(where)))) if f(p)]
    sc=A.ctc_words(lp,words); keys=[k for k,_ in words if k in sc]; v=np.array([sc[k] for k in keys])
    rnd=random.Random(3); pool=[f((p or '').replace(' ','')) for ay in A.PHON['2'] for p in ay if p and len(p)>=6]
    idx=rnd.sample(range(6,len(words)-3),60); r=[]
    for i in idx:
        w2=list(words); w2[i]=(words[i][0],rnd.choice(pool)); r.append(A.ctc_words(lp,w2).get(words[i][0],-20))
    r=np.array(r)
    best=None
    for th in np.arange(-12,-1,0.25):
        fa=(v<th).mean(); ms=(r>=th).mean()
        if best is None or fa+ms<best[1]+best[2]: best=(th,fa,ms)
    print(f"  strip={strip} norm={norm} surah {s}: right median {np.median(v):.2f}, wrong median {np.median(r):.2f} | best line {best[0]:.2f}: right words below it {best[1]*100:.0f}%, wrong words above it {best[2]*100:.0f}%")
for strip in (False,True):
  for norm in (False,True): run(strip,norm)
