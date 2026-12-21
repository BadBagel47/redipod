import sys,os; sys.path.insert(0,'/home/claude/port'); sys.path.insert(0,'/home/claude/work'); os.chdir('/home/claude/work')
import numpy as np, soundfile as sf, time
import ref
src=open('/home/claude/work/proc6.py').read(); ns={}
exec(src[:src.index("if __name__")],ns)
d0=np.load('e1_d.npy'); P65=np.percentile(d0,65,axis=0)
a=340*48000; x,_=sf.read('e1.wav',start=a,stop=a+42*48000,dtype='float64')
t=time.time(); r=ref.process_chunk(x,P65); print('ref',round(time.time()-t,1),'s')
np.savez('/home/claude/port/ref_chunk.npz',x=x,P65=P65,**r)
w,ai=r['w'],r['ai']
# prototype path on the same w/ai
phi=ns['fric'](w,'e1',0); m=None
H=480; lev=ns['lev']
M=[]
for c in (0,1):
    A,B=lev(w[:,c]),lev(ai[:,c]); M.append(np.clip((A-B-1.5)/2.5,0,1)*np.clip((A-P65[c])/4,0,1))
mp=ns['gf'](ns['maximum_filter1d'](np.maximum(*M),31),8); q=np.interp(np.arange(len(w)),(np.arange(len(mp))+.5)*H,mp)[:,None]
zp=ns['suppress_soft'](ai,phi)*(1-q)+ns['suppress_soft'](w,phi,-5,.5,1.0)*q
sl=slice(5*48000,-5*48000)
rel=lambda a,b: np.linalg.norm(a[sl]-b[sl])/np.linalg.norm(b[sl])
print('phi diff',abs(phi-r['phi']).max().round(3),'m diff',abs(mp-r['m']).max().round(3),'z rel',rel(r['z'],zp).round(3))
