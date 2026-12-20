import numpy as np, soundfile as sf, scipy.signal as s, sys
from pysilero_vad import SileroVoiceActivityDetector as V
e=sys.argv[1]; v0=np.load(e+'_vad.npy').max(1); v=V(); n=v.chunk_bytes(); raw=b''
import subprocess; raw=subprocess.run(['ffmpeg','-v','error','-i',e+'_out.wav','-ar','16000','-f','s16le','-'],capture_output=True).stdout
q=np.array([v.process_chunk(raw[i:i+n]) for i in range(0,len(raw)-n,n)]); m=min(len(q),len(v0)); sp=v0[:m]>.6; bad=sp&(q[:m]<.3)
print('speech lost %',round(100*bad.sum()/sp.sum(),2)); r=np.convolve(bad,np.ones(16),'same')
w=[]; 
for k in np.argsort(-r):
    if r[k]<8 or len(w)>=12: break
    if all(abs(k-j)>60 for j in w): w.append(k)
print('longest gaps (s lost within 0.5 s):',[(f'{int(k*.032)//60}:{k*.032%60:04.1f}',round(r[k]*.032,2)) for k in sorted(w)])
o,sr=sf.read(e+'_out.wav',dtype='float32'); L=sr*3; N=len(o)//L; l=10*np.log10((o[:N*L].reshape(N,L)**2).mean(1)+1e-12); print('3 s level p5/50/95',np.percentile(l,[5,50,95]).round(1))
d=np.load(e+'_d.npy').max(1); N2=len(d)//60; l0=np.array([10*np.log10((10**(d[i*60:i*60+60]/10)).mean()) for i in range(N2)]); print('original',np.percentile(l0,[5,50,95]).round(1)); print('tail peak last 2 s',abs(o[-2*sr:]).max())
