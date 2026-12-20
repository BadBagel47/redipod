S4=open('process_laugh.py').read(); exec(S4[:S4.index('\nfor i,(e,a,b,n)')])
import subprocess
F=np.fft.rfftfreq(2048,1/SR); bands=[(2000,4000),(4000,7000),(7000,10000),(10000,14000)]
def B(x): X=abs(stft(x[:,None])[0])**2; return np.stack([10*np.log10(X[(F>=a)&(F<b)].sum(0)+1e-13) for a,b in bands]),10*np.log10(X[(F>=150)&(F<1500)].sum(0)+1e-13)
acc={}; hiss=[]
for i,(e,a,b,n) in enumerate(CLIPS):
    w=np.stack([sf.read(f't{i}_{c}.wav')[0]/2.5 for c in(0,1)],1); raw,_=sf.read(e+'.wav',start=(a-CTX)*SR,stop=(b+CTX)*SR,dtype='float64')
    ai=np.stack([sf.read(f'o24/t{i}_{c}.wav')[0]/2.5 for c in(0,1)],1); ai=np.pad(ai,((0,len(w)-len(ai)),(0,0))); su=suppress(ai,-6,.5,1.3)
    for c in(0,1):
        hb,lb=B(raw[:,c]); hf=10*np.log10((10**(hb[1:3]/10)).sum(0)); nf=np.percentile(hf,15); own=gf(cur[e][2],1)[np.clip(((a-CTX)/.05+np.arange(len(hf))*512/SR/.05).astype(int),0,len(cur[e][2])-1)]; own=(own>3) if c==0 else (own<-3)
        fr=own&(hf>lb+3)&(hf>nf+12); vo=own&(lb>np.percentile(lb,60))&(lb>hf+15)
        hiss.append((i,c,int(fr.sum()),round(float(np.median(hf[fr])-nf),1) if fr.sum() else None))
        for k,x in(('wpe',w),('ai',ai),('ai+echo',su)):
            hx,_=B(x[:,c]); acc.setdefault(k,[]).append((hx-hb)[:,fr]); acc.setdefault(k+' vowels',[]).append((hx-hb)[:,vo])
print('fricative frames and height over HF noise',hiss)
for k,v in acc.items():
    v=np.concatenate(v,1); print(f'{k:16s}','median',np.median(v,1).round(1),'worst 10%',np.percentile(v,10,axis=1).round(1))
# mp3 step on the final episode
o,_=sf.read('e1_out.wav',start=600*SR,stop=720*SR); sf.write('m.wav',o,SR)
for br in(96,128,192):
    subprocess.run(['ffmpeg','-v','error','-y','-i','m.wav','-b:a',f'{br}k','m.mp3']); subprocess.run(['ffmpeg','-v','error','-y','-i','m.mp3','m2.wav']); y=sf.read('m2.wav')[0][:len(o)]; y=np.pad(y,(0,len(o)-len(y)))
    h0,l0=B(o); h1,_=B(y); t=10*np.log10((10**(h0[1:3]/10)).sum(0)); fr=(t>l0+3)&(t>np.percentile(t,70))
    er,_=B(y-o); print('mp3',br,'median change',np.median((h1-h0)[:,fr],1).round(1),'error vs signal',np.median((er-h0)[:,fr],1).round(1))
# source bandwidth in fricatives: share of energy by band
