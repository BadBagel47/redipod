import pickle
from process import *

r2=pickle.load(open('res.pkl','rb')); res={'original':r2['original'],'naturlig':r2['naturlig'],'ai':r2['ai24'],'torr':[]}
cur={e:curves(e) for e in('e1','e2')}
src=open('process.py').read()
# Same mastering, but the mic that is not in use is lowered further
ns={}; exec(compile(src.split("if __name__")[0].replace("np.sqrt(a), .25","np.sqrt(a), .12"),'p','exec'),ns)
def dry(y,e,t0):
    """Broadband dip after and between words. Detected speech is always protected."""
    v=np.load(e+'_vad.npy').max(1); v=maximum_filter1d(v,5)         # keep 60 ms around speech
    v=np.interp(t0+np.arange(len(y))/SR,(np.arange(len(v))+.5)*.032,v)
    r=10*np.log10(gf(y**2,.012*SR,truncate=3)+1e-9)
    ref=gf(maximum_filter1d(r[::480],81),20); ref=np.interp(np.arange(len(y)),np.arange(len(ref))*480,ref)
    under=np.clip(ref-r-14,0,None)
    depth=np.where(v>.6,4,11)                                       # dB, at most
    g=-np.minimum(under*.7,depth)
    g=gf(g[::48],18); return y*10**(np.interp(np.arange(len(y)),np.arange(len(g))*48,g)/20)
for i,(e,a,b,n) in enumerate(CLIPS):
    w=np.stack([sf.read(f'o24/t{i}_{c}.wav')[0]/2.5 for c in(0,1)],1)
    y=ns['master'](w,a-CTX,*cur[e]); res['torr'].append(dry(y,e,a-CTX)[CTX*SR:(CTX+b-a)*SR])
m=pyloudnorm.Meter(SR); k='torr'; g=10**((-19-m.integrated_loudness(np.concatenate(res[k])))/20); res[k]=[limit(p*g) for p in res[k]]
print([round(float(m.integrated_loudness(p)),1) for p in res[k]]); pickle.dump(res,open('res.pkl','wb'))
