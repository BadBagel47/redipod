import numpy as np, onnxruntime as ort
D='/home/claude/webtest/tmp/export/'
sess={k:ort.InferenceSession(D+k+'.onnx') for k in('enc','erb_dec','df_dec')}
SR,N,H=48000,960,480; NE,NDF,ORD=32,96,5
def f2e(f): return 9.265*np.log1p(f/(24.7*9.265))
def e2f(e): return 24.7*9.265*(np.exp(e/9.265)-1)
def erb_fb():
    lo,hi=f2e(0),f2e(SR/2); step=(hi-lo)/NE; fw=SR/N; erb=[];prev=0;over=0
    for i in range(1,NE+1):
        fb=int(round(e2f(lo+i*step)/fw)); nb=fb-prev-over
        if nb<2: over=2-nb; nb=2
        else: over=0
        erb.append(nb); prev=fb
    erb[-1]+=1; tl=sum(erb)-(N//2+1)
    if tl>0: erb[-1]-=tl
    return np.array(erb)
ERB=erb_fb(); idx=np.repeat(np.arange(NE),ERB)
i=np.arange(N); WIN=np.sin(.5*np.pi*np.sin(.5*np.pi*(i+.5)/(N//2))**2).astype(np.float32); WNORM=1/(N*N/(2*H))
ALPHA=0.99
def enhance(x, lim_db=24, mn=-15, mx=35):
    x=np.asarray(x,np.float32); T=len(x)//H
    pad=np.r_[np.zeros(H,np.float32),x[:T*H]]
    fr=np.stack([pad[t*H:t*H+N] for t in range(T)])*WIN
    X=np.fft.rfft(fr,axis=1)*WNORM
    # features
    P=(X.real**2+X.imag**2)
    E=np.zeros((T,NE)); 
    for b in range(NE): E[:,b]=P[:,idx==b].mean(1)
    E=10*np.log10(E+1e-10)
    st=np.linspace(-60,-90,NE); fe=np.zeros_like(E)
    for t in range(T): st=E[t]*(1-ALPHA)+st*ALPHA; fe[t]=(E[t]-st)/40
    us=np.linspace(.001,.0001,NDF); fc=np.zeros((T,NDF),complex)
    for t in range(T): us=np.abs(X[t,:NDF])*(1-ALPHA)+us*ALPHA; fc[t]=X[t,:NDF]/np.sqrt(us)
    feat_erb=fe[None,None].astype(np.float32); feat_spec=np.stack([fc.real,fc.imag])[None].astype(np.float32)
    e=sess['enc'].run(None,{'feat_erb':feat_erb,'feat_spec':feat_spec}); names=[o.name for o in sess['enc'].get_outputs()]; e=dict(zip(names,e))
    m=sess['erb_dec'].run(None,{k:e[k] for k in('emb','e3','e2','e1','e0')})[0][0,0]  # T,32
    c=sess['df_dec'].run(None,{'emb':e['emb'],'c0':e['c0']})[0][0]   # T,96,10
    lsnr=e['lsnr'][0,:,0]
    c=c.reshape(T,NDF,ORD,2); c=c[...,0]+1j*c[...,1]
    Y=X.copy(); lim=10**(-lim_db/20)
    for o in range(T):
        Tt=o+2
        if Tt>=T: Yo=X[o].copy()  # no model output (end); keep noisy
        else:
            l=lsnr[Tt]
            if l<mn: Yo=np.zeros(N//2+1,complex)
            elif l>mx: Yo=X[o].copy()
            else:
                Yo=X[o]*m[Tt][idx]
                acc=np.zeros(NDF,complex)
                for k in range(ORD):
                    s=o-2+k
                    if 0<=s<T: acc+=X[s,:NDF]*c[Tt,:,k]
                Yo[:NDF]=acc
        Y[o]=Yo*(1-lim)+X[o]*lim
    y=np.fft.irfft(Y,n=N,axis=1)*N*WIN   # numpy irfft normalised by 1/N; realfft is not
    out=np.zeros((T+1)*H,np.float32)
    for t in range(T): out[t*H:t*H+N]+=y[t]
    return out[H:H+len(x)] if True else out, lsnr
