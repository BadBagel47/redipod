import pickle, subprocess, os, shutil
from process import *
old=pickle.load(open('res1.pkl','rb'))
res={'original':old['original'],'naturlig':old['naturlig'],'ai12':[],'ai24':[]}
cur={e:curves(e) for e in('e1','e2')}
def dfn(w,lim,tag):
    out=[]
    for c in(0,1):
        os.makedirs(f'o{lim}',exist_ok=True); f=f'{tag}_{c}.wav'
        sf.write(f,w[:,c]*2.5,SR,subtype='PCM_16'); subprocess.run(['./deep-filter','-D','-a',str(lim),'-o',f'o{lim}',f],check=True,capture_output=True)
        y=sf.read(f'o{lim}/{f}')[0]/2.5; y=np.pad(y,(0,max(0,len(w)-len(y))))[:len(w)]
        z=s.correlate(y[SR*5:SR*15],w[SR*5:SR*15,c],mode='full',method='fft'); lag=int(abs(z).argmax()-(SR*10-1)); print(tag,c,lim,'lag',lag,end=' | ')
        out.append(np.roll(y,-lag) if abs(lag)<4800 else y)
    return np.stack(out,1)
for i,(e,a,b,name) in enumerate(CLIPS):
    x,_=sf.read(e+'.wav',start=(a-CTX)*SR,stop=(b+CTX)*SR,dtype='float64'); w=dereverb(x); assert abs(w).max()*2.5<1, abs(w).max()
    for k,l in(('ai12',12),('ai24',24)): res[k].append(master(dfn(w,l,f't{i}'),a-CTX,*cur[e])[CTX*SR:-CTX*SR])
m=pyloudnorm.Meter(SR)
for k in('ai12','ai24'):
    g=10**((-19-m.integrated_loudness(np.concatenate(res[k])))/20); res[k]=[limit(p*g) for p in res[k]]
    print('\n',k,[round(float(m.integrated_loudness(p)),1) for p in res[k]])
pickle.dump(res,open('res.pkl','wb'))
