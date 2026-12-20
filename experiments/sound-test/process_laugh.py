import pickle
from process import *
from srmr import srmr
r3=pickle.load(open('res3.pkl','rb')); res={'original':r3['original'],'torr':r3['torr'],'mindre':[],'minst':[]}
src=open('process_dry.py').read(); ns={}
exec("import numpy as np, soundfile as sf\nfrom process import *\n"+src[src.index('def dry'):src.index('for i,(e,a,b,n)')],ns); dry=ns['dry']
cur={e:curves(e) for e in('e1','e2')}; H=480
def lev(x): N=len(x)//H; return 10*np.log10(gf((x[:N*H].reshape(N,H)**2).mean(1),3)+1e-12)
def protect(w,ai):
    """1 where the AI removed much of a loud sound, i.e. took laughter for noise."""
    M=[]
    for c in(0,1):
        a,b=lev(w[:,c]),lev(ai[:,c]); loud=np.clip((a-np.percentile(a,65))/4,0,1); m=np.clip((a-b-1.5)/2.5,0,1)*loud
        M.append(m)
    m=np.maximum(*M); m=gf(maximum_filter1d(m,31),8)
    return np.interp(np.arange(len(w)),(np.arange(len(m))+.5)*H,m)
def mix(x,e,t0,m):
    d,G,diff=cur[e]; n=len(x); hp=s.butter(2,75,'hp',fs=SR,output='sos')
    share=1/(1+10**(-2*up(diff,t0,n)/10)); out=np.zeros(n)
    for c,a in((0,share),(1,1-share)):
        y=s.sosfilt(np.array(EQ[c]),s.sosfilt(hp,x[:,c])); g=np.maximum(np.sqrt(a),.12); g=g*(1-m)+np.maximum(g,.6)*m
        out+=y*10**(up(G[:,c],t0,n)/20)*g
    r=10*np.log10(gf(out**2,.02*SR,truncate=3)+1e-12); k=-np.clip(r-2,0,None)*(.5-.2*m)   # laughter may be louder
    return out*10**(gf(k,.04*SR,truncate=3)/20)
for i,(e,a,b,n) in enumerate(CLIPS):
    w=np.stack([sf.read(f't{i}_{c}.wav')[0]/2.5 for c in(0,1)],1); ai=np.stack([sf.read(f'o24/t{i}_{c}.wav')[0]/2.5 for c in(0,1)],1)[:len(w)]
    ai=np.pad(ai,((0,len(w)-len(ai)),(0,0)))
    m=protect(w,ai); q=m[CTX*SR:(CTX+b-a)*SR:H]; print(n,'protected %',round(100*(q>.5).mean(),1),'at s',sorted({round(k*.01) for k in np.flatnonzero(q>.5)}))
    for k,(fl,be) in {'mindre':(-6,1.3),'minst':(-10,2.0)}.items():
        z=suppress(ai,fl,.5,be); z=z*(1-m[:,None])+w*m[:,None]
        y=mix(z,e,a-CTX,m); yd=dry(y,e,a-CTX); res[k].append((yd*(1-m)+y*m)[CTX*SR:(CTX+b-a)*SR])
M=pyloudnorm.Meter(SR)
for k in('mindre','minst'):
    g=10**((-19-M.integrated_loudness(np.concatenate(res[k])))/20); res[k]=[limit(p*g) for p in res[k]]
for k in list(res)+['naturlig','ai']: print(k,'less echo = higher:',[round(float(srmr(p)),1) for p in (res.get(k) or r3[k])])
st=pickle.load(open('res1.pkl','rb'))['stark']; print('stark (rejected)',[round(float(srmr(p)),1) for p in st])
print('laugh 9.4-11.0 s level',{k:[int(round(10*np.log10((res[k][0][int(t*SR):int((t+.1)*SR)]**2).mean()+1e-12))) for t in np.arange(9.4,11,.1)] for k in res})
pickle.dump(res,open('res.pkl','wb'))
