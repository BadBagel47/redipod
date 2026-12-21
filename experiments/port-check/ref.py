"""Python mirror of the browser chain (js/engine). Used only to check the JS port."""
import numpy as np, scipy.signal as s
from scipy.ndimage import gaussian_filter1d as gf, maximum_filter1d
from nara_wpe.wpe import wpe
from dfn_ref import enhance
SR=48000; N=2048; HOP=512; H=480
WIN=.5-.5*np.cos(2*np.pi*np.arange(N)/N)
F=np.fft.rfftfreq(N,1/SR)
def stft(x):  # x (n,) -> (F,T); frame t centred on sample t*HOP
    n=len(x); T=n//HOP+1; p=np.zeros((T-1)*HOP+N); p[N//2:N//2+n]=x
    fr=np.stack([p[t*HOP:t*HOP+N] for t in range(T)])*WIN
    return np.fft.rfft(fr,axis=1).T
def istft(X,n):
    T=X.shape[1]; y=np.fft.irfft(X.T,n=N,axis=1)*WIN; L=(T-1)*HOP+N; o=np.zeros(L); w=np.zeros(L)
    for t in range(T): o[t*HOP:t*HOP+N]+=y[t]; w[t*HOP:t*HOP+N]+=WIN**2
    return (o/np.maximum(w,1e-9))[N//2:N//2+n]
def lev(x):
    n=len(x)//H; return 10*np.log10(gf((x[:n*H].reshape(n,H)**2).mean(1),3)+1e-12)
def sosff(sos,x):
    y=s.sosfilt(sos,x); return s.sosfilt(sos,y[::-1])[::-1]
HP35=s.butter(4,3500,'hp',fs=SR,output='sos'); BP=s.butter(4,[150,1500],'bp',fs=SR,output='sos')
def fric(w):
    out=[]
    for c in (0,1):
        h=lev(sosff(HP35,w[:,c])); l=lev(sosff(BP,w[:,c])); nf=np.percentile(h,15)
        q=np.clip((h-l+3)/5,0,1)*np.clip((h-nf-8)/6,0,1); out.append(gf(maximum_filter1d(q,5),2))
    return np.stack(out,1)
def protect(w,ai,P65):
    M=[]
    for c in (0,1):
        a,b=lev(w[:,c]),lev(ai[:,c]); M.append(np.clip((a-b-1.5)/2.5,0,1)*np.clip((a-P65[c])/4,0,1))
    return gf(maximum_filter1d(np.maximum(*M),31),8)
def supgain(X,floor_db,t60,beta):
    hop=HOP/SR; P=np.abs(X)**2; S=gf(P,1.0,axis=1); k=max(1,round(.045/hop)); dec=np.exp(-13.8*hop/t60)
    R=np.zeros_like(S); acc=np.zeros(S.shape[0]); T=S.shape[1]
    for t in range(T):
        if t>=k: acc=dec*acc+(1-dec)*S[:,t-k]
        R[:,t]=acc*np.exp(-13.8*.045/t60)
    Nn=np.percentile(S,5,axis=1,keepdims=True)*1.8
    g=np.sqrt(np.maximum(1-beta*(R+Nn)/(S+1e-14),10**(floor_db/10)))
    return gf(gf(g,1.2,axis=0),.8,axis=1)
def softgain(X,phi,fl,t60,beta):
    G=gf(np.maximum(supgain(X,fl,t60,beta),10**(fl/20)),.7,axis=1)
    hf=np.interp(F,[2500,5000],[0,1])[:,None]; lim=10**(-2.5/20); G=np.maximum(G,G*(1-hf)+hf*np.maximum(G,lim))
    T=X.shape[1]; p=np.interp(np.arange(T)*HOP/SR,(np.arange(len(phi))+.5)*.01,phi)[None,:]*np.interp(F,[1500,3000],[0,1])[:,None]
    return G*(1-p)+p
def process_chunk(x,P65):
    n=len(x); X=[stft(x[:,c]) for c in (0,1)]
    Y=wpe(np.stack(X,1),taps=12,delay=3,iterations=3,psd_context=1)   # (F,D,T)
    Yw=[Y[:,0],Y[:,1]]; w=np.stack([istft(Yw[c],n) for c in (0,1)],1)
    sc=min(2.5,.95/abs(w).max()); ai=np.stack([enhance(w[:,c]*sc)[0][:n]/sc for c in (0,1)],1)
    m=protect(w,ai,P65); phi=fric(w); q=np.interp(np.arange(n),(np.arange(len(m))+.5)*H,m)
    zs=np.zeros((n,2)); z=np.zeros((n,2))
    for c in (0,1):
        zs[:,c]=istft(Yw[c]*softgain(Yw[c],phi[:,c],-5,.5,1.0),n)
        A=stft(ai[:,c]); za=istft(A*softgain(A,phi[:,c],-6,.5,1.3),n)
        z[:,c]=za*(1-q)+zs[:,c]*q
    return dict(w=w,ai=ai,z=z,zs=zs,m=m,phi=phi)
