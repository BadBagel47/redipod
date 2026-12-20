import numpy as np, soundfile as sf, scipy.signal as s, sys, gc
for e in('e1','e2'):
    i=sf.info(e+'.wav'); sr=i.samplerate; n=2400
    sos=s.butter(2,80,'hp',fs=sr,output='sos'); zi=np.zeros((1,2,2)); D=[];pk=[0,0];lag=[];P=0;k=0
    for b in sf.blocks(e+'.wav',blocksize=n*200,dtype='float32'):
        pk=np.maximum(pk,abs(b).max(0)); y,zi=s.sosfilt(sos,b,axis=0,zi=zi)
        N=len(y)//n; D.append(10*np.log10((y[:N*n].reshape(N,n,2)**2).mean(1)+1e-14))
        f,p=s.welch(b,sr,nperseg=4096,axis=0); P=P+p; k+=1
        if len(y)==n*200:
            bb=s.sosfilt(s.butter(2,[300,6000],'bp',fs=sr,output='sos'),y,axis=0)
            for j in range(0,n*200-sr,sr):
                A,B=np.fft.rfft(bb[j:j+sr,0],2*sr),np.fft.rfft(bb[j:j+sr,1],2*sr); X=A*B.conj(); g=np.fft.irfft(X/(abs(X)+1e-9)); g=np.r_[g[-400:],g[:400]]; a=abs(g); m=int(a.argmax()); lag.append((m-400,round(float(g[m]),2)))
    d=np.concatenate(D); np.save(e+'_d.npy',d); P=P/k
    print('==',e,'peak dB',(20*np.log10(pk)).round(1))
    for c in(0,1): print(' ch',c,'pct 5/10/25/50/75/90/95/99',np.percentile(d[:,c],[5,10,25,50,75,90,95,99]).round(1))
    df=d[:,0]-d[:,1]; act=d.max(1)>-48; h,ed=np.histogram(df[act],bins=np.arange(-18,19,3)); print(' L-R hist',list(zip(ed[:-1].tolist(),h.tolist())))
    L=np.array([l for l,v in lag]); h,ed=np.histogram(L,bins=np.arange(-400,401,40)); print(' lag hist',[(int(a),int(b)) for a,b in zip(ed[:-1],h) if b>20])
    for lo,hi in((20,80),(80,250),(250,500),(500,1000),(1000,2000),(2000,4000),(4000,8000),(8000,12000),(12000,16000),(16000,20000)):
        q=(f>=lo)&(f<hi); print('  %5d-%5d'%(lo,hi),(10*np.log10(P[q].sum(0)*f[1])).round(1))
    print(' per min p90',[tuple(np.percentile(d[i:i+1200],90,axis=0).astype(int).tolist()) for i in range(0,len(d),1200)])
    sec=d[:len(d)//20*20].reshape(-1,20,2).max(1); top=np.sort(np.argsort(-sec.max(1))[:30]); print(' loudest s:',[f'{t//60}:{t%60:02d}({sec[t,0]:.0f},{sec[t,1]:.0f})' for t in top])
