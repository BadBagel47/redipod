import sys, subprocess, os, json
S4=open('process_laugh.py').read(); exec(S4[:S4.index('\nfor i,(e,a,b,n)')].replace('np.maximum(g,.6)','np.maximum(g,.35)'))
e=sys.argv[1]; END=2.0; CH,PAD,XF=26,8,.5
info=sf.info(e+'.wav'); T=info.frames; d=np.load(e+'_d.npy'); P65=np.percentile(d,65,axis=0)
def protect(w,ai):
    M=[]
    for c in(0,1):
        a,b=lev(w[:,c]),lev(ai[:,c]); M.append(np.clip((a-b-1.5)/2.5,0,1)*np.clip((a-P65[c])/4,0,1))
    m=gf(maximum_filter1d(np.maximum(*M),31),8); return np.interp(np.arange(len(w)),(np.arange(len(m))+.5)*H,m)
new=not os.path.exists(e+'_mix.f32'); out=np.memmap(e+'_mix.f32','f4','w+' if new else 'r+',shape=(T,)); wt=np.memmap(e+'_wt.f32','f4','w+' if new else 'r+',shape=(T,)); start=0 if new else int(open(e+'_next').read()); prot=[]; os.makedirs('of',exist_ok=True)
for k,s0 in enumerate(range(0,T,CH*SR)):
    if k<start: continue
    a=max(0,s0-PAD*SR); b=min(T,s0+(CH+PAD)*SR); x,_=sf.read(e+'.wav',start=a,stop=b,dtype='float64'); w=dereverb(x); n=len(w); sc=min(2.5,.95/abs(w).max())
    ai=[]
    for c in(0,1):
        f=f'f{c}.wav'; sf.write(f,w[:,c]*sc,SR,subtype='PCM_16'); subprocess.run(['./deep-filter','-D','-a','24','-o','of',f],check=True,capture_output=True)
        y=sf.read('of/'+f)[0]/sc; ai.append(np.pad(y,(0,max(0,n-len(y))))[:n])
    ai=np.stack(ai,1); m=protect(w,ai); q=m[:,None]; t0=a/SR
    z=suppress(ai,-6,.5,1.3)*(1-q)+suppress(w,-5,.5,1.0)*q
    y=mix(z,e,t0,m); y=dry(y,e,t0)*(1-m)+y*m
    t=np.arange(a,b); g=np.ones(n)
    if s0>0: g*=np.clip((t-(s0-XF*SR/2))/(XF*SR),0,1)
    if s0+CH*SR<T: g*=np.clip(((s0+CH*SR+XF*SR/2)-t)/(XF*SR),0,1)
    out[a:b]+=y*g; wt[a:b]+=g; prot+= [round((a+j*SR)/SR) for j in range(n//SR) if g[j*SR]>.5 and m[j*SR:(j+1)*SR].mean()>.4]
    out.flush(); wt.flush(); open(e+'_next','w').write(str(k+1)); print(k,end=' ',flush=True)
print('done protected',[f'{t//60}:{t%60:02d}' for t in prot])
