import subprocess, os
S6=open('process_sibilants.py').read(); exec(S6[:S6.index("if __name__")])
e='e1'; o='e1n'; CH,PAD,XF=26,8,.5; T=sf.info(e+'.wav').frames
d0=np.load(e+'_d.npy'); P65=np.percentile(d0,65,axis=0)
def protect(w,ai):
    M=[]
    for c in(0,1):
        a,b=lev(w[:,c]),lev(ai[:,c]); M.append(np.clip((a-b-1.5)/2.5,0,1)*np.clip((a-P65[c])/4,0,1))
    m=gf(maximum_filter1d(np.maximum(*M),31),8); return np.interp(np.arange(len(w)),(np.arange(len(m))+.5)*H,m)
SH=biquad('shelf',6000,-3.5)
new=not os.path.exists(o+'_mix.f32'); out=np.memmap(o+'_mix.f32','f4','w+' if new else 'r+',shape=(T,)); wt=np.memmap(o+'_wt.f32','f4','w+' if new else 'r+',shape=(T,)); start=0 if new else int(open(o+'_next').read())
for k,s0 in enumerate(range(0,T,CH*SR)):
    if k<start: continue
    a=max(0,s0-PAD*SR); b=min(T,s0+(CH+PAD)*SR); x,_=sf.read(e+'.wav',start=a,stop=b,dtype='float64'); w=dereverb(x); n=len(w); sc=min(2.5,.95/abs(w).max()); ai=[]
    for c in(0,1):
        f=f'f{c}.wav'; sf.write(f,w[:,c]*sc,SR,subtype='PCM_16'); subprocess.run(['./deep-filter','-D','-a','24','-o','of',f],check=True,capture_output=True)
        y=sf.read('of/'+f)[0]/sc; ai.append(np.pad(y,(0,max(0,n-len(y))))[:n])
    y=s.lfilter(SH[:3],SH[3:],render(w,np.stack(ai,1),e,a/SR,True))
    t=np.arange(a,b); g=np.ones(n)
    if s0>0: g*=np.clip((t-(s0-XF*SR/2))/(XF*SR),0,1)
    if s0+CH*SR<T: g*=np.clip(((s0+CH*SR+XF*SR/2)-t)/(XF*SR),0,1)
    out[a:b]+=y*g; wt[a:b]+=g; out.flush(); wt.flush(); open(o+'_next','w').write(str(k+1)); print(k,end=' ',flush=True)
print('done')
