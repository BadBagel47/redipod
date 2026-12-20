S4=open('process_laugh.py').read(); exec(S4[:S4.index('\nfor i,(e,a,b,n)')].replace('np.maximum(g,.6)','np.maximum(g,.35)'))
import inspect
F=np.fft.rfftfreq(2048,1/SR)
def fric(w,e,t0):
    """Per mic, 10 ms grid: 1 in s and f sounds (strong treble, weak low end)."""
    hp=s.butter(4,3500,'hp',fs=SR,output='sos'); lp=s.butter(4,[150,1500],'bp',fs=SR,output='sos'); out=[]
    for c in(0,1):
        h,l=lev(s.sosfiltfilt(hp,w[:,c])),lev(s.sosfiltfilt(lp,w[:,c])); nf=np.percentile(h,15)
        out.append(np.clip((h-l+3)/5,0,1)*np.clip((h-nf-8)/6,0,1))
    return np.stack([gf(maximum_filter1d(q,5),2) for q in out],1)
def suppress_soft(x,phi,fl=-6,t60=.5,beta=1.3):
    """As suppress, but treble is limited to a few dB and s sounds are left alone."""
    X=stft(x); y=stft(suppress(x,fl,t60,beta)); n=X.shape[2]; G=np.clip(abs(y)/(abs(X)+1e-9),0,1)
    G=gf(np.maximum(G,10**(fl/20)),.7,axis=2)
    hf=np.interp(F,[2500,5000],[0,1])[None,:,None]; lim=10**(-2.5/20); G=np.maximum(G,G*(1-hf)+hf*np.maximum(G,lim))
    p=np.stack([np.interp(np.arange(n)*512/SR,(np.arange(len(phi))+.5)*.01,phi[:,c]) for c in(0,1)])[:,None,:]*np.interp(F,[1500,3000],[0,1])[None,:,None]
    G=G*(1-p)+p; return istft(X*G,len(x))
EQN=[[biquad('peak',250,-1.5),biquad('peak',3000,2.5),biquad('shelf',5500,4)],EQ[1]]
def render(w,ai,e,t0,new):
    n=len(w); m=protect(w,ai); q=m[:,None]; safe=suppress(w,-5,.5,1.0)
    if not new: z=suppress(ai,-6,.5,1.3)*(1-q)+safe*q; y=mix(z,e,t0,m); return dry(y,e,t0)*(1-m)+y*m
    phi=fric(w,e,t0); z=suppress_soft(ai,phi)*(1-q)+suppress_soft(w,phi,-5,.5,1.0)*q
    d,G,diff=cur[e]; k0=int(t0/.05); g5=np.arange(len(diff))*.05-t0; P=np.interp(g5,(np.arange(len(phi))+.5)*.01,phi.max(1),left=0,right=0)
    raw=d[:,0]-d[:,1]+BIAS; W=1-.95*np.clip(P,0,1); hold=gf(raw*W,2.5)/(gf(W,2.5)+1e-6); dn=diff*(1-P)+hold*P      # the same mic stays open through s sounds
    old=cur[e]; cur[e]=(d,G,dn); o0=EQ[0]; EQ[0]=EQN[0]; y=mix(z,e,t0,m); EQ[0]=o0; cur[e]=old
    keep=np.maximum(m,np.interp(np.arange(n),(np.arange(len(phi))+.5)*H,np.clip(phi.max(1)*1.3,0,1))); return dry(y,e,t0)*(1-keep)+y*keep
if __name__=='__main__':
    PICK=[(1,'e1',712,727),(3,'e1',1118,1132),(4,'e2',780,796),(0,'e1',358,378)]
    res={'original':[],'nu':[],'ny':[]}; st={k:{0:[],1:[]} for k in('nu','ny')}
    for i,e,a,b in PICK:
        w=np.stack([sf.read(f't{i}_{c}.wav')[0]/2.5 for c in(0,1)],1); ai=np.stack([sf.read(f'o24/t{i}_{c}.wav')[0]/2.5 for c in(0,1)],1); ai=np.pad(ai,((0,len(w)-len(ai)),(0,0))); t0=a-CTX; cut=slice(CTX*SR,(CTX+b-a)*SR)
        x,_=sf.read(e+'.wav',start=a*SR,stop=b*SR,dtype='float64'); res['original'].append(x.mean(1)*30)
        phi=fric(w,e,t0); dd=np.interp(t0+np.arange(len(phi))*.01,np.arange(len(cur[e][2]))*.05,gf(cur[e][2],4))
        sosh=s.butter(4,3500,'hp',fs=SR,output='sos'); sosl=s.butter(4,[150,1500],'bp',fs=SR,output='sos')
        for k in('nu','ny'):
            y=render(w,ai,e,t0,k=='ny'); res[k].append(y[cut]); h=lev(s.sosfiltfilt(sosh,y)); l=lev(s.sosfiltfilt(sosl,y))
            for c in(0,1):
                own=(dd>2) if c==0 else (dd<-2); r=lev(s.sosfiltfilt(sosh,w[:,c])); rl=lev(s.sosfiltfilt(sosl,w[:,c])); f=own&(phi[:,c]>.7); v=own&(rl>np.percentile(rl,65))&(phi[:,c]<.1)
                st[k][c].append(((h-r)[f],(l-rl)[v]))
    for k in st:
        for c in(0,1):
            f=np.concatenate([q[0] for q in st[k][c]]); v=np.concatenate([q[1] for q in st[k][c]]); z=f-np.median(v); print(k,'mic',c+1,'s-sound gain relative to voice: median',round(float(np.median(z)),1),'worst 10/25%',np.percentile(z,[10,25]).round(1),'n',len(z))
    M=pyloudnorm.Meter(SR)
    for k in res:
        g=10**((-19-M.integrated_loudness(np.concatenate(res[k])))/20); res[k]=[limit(p*g) for p in res[k]]
        print(k,'harshness 5-9k max-band rel',round(float(10*np.log10((s.sosfilt(s.butter(4,[5000,9000],'bp',fs=SR,output='sos'),np.concatenate(res[k]))**2).mean()/(np.concatenate(res[k])**2).mean())),1),'srmr',[round(float(srmr(p)),1) for p in res[k]])
    pickle.dump(res,open('res6.pkl','wb'))
