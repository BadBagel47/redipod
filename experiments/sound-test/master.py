import sys, re, subprocess, numpy as np, soundfile as sf
from process import limit, SR
e=sys.argv[1]; END=float(sys.argv[2]) if len(sys.argv)>2 else 2.0
x=np.memmap(e+'_mix.f32','f4','r'); T=len(x)
if len(sys.argv)<4: w=np.memmap(e+'_wt.f32','f4','r'); assert abs(w-1).max()<1e-3
p=np.load(e+'_vad.npy').max(1); last=np.flatnonzero(np.convolve(p>.6,np.ones(6),'same')>=5)[-1]*.032+.35
n=int(last*SR); stop=min(T,n+int(.6*SR)); L=stop-n
r=subprocess.run(['ffmpeg','-hide_banner','-nostats','-f','f32le','-ar',str(SR),'-ac','1','-i',e+'_mix.f32','-af','ebur128=framelog=quiet','-f','null','-'],capture_output=True,text=True).stderr
I=float(re.findall(r'I:\s+(-?[\d.]+) LUFS',r)[-1]); g=10**((-18.9-I)/20); print('in LUFS',I)
B=20*SR; P=SR
with sf.SoundFile(e+'_out.wav','w',SR,1,subtype='PCM_16') as f:
    for a in range(0,stop,B):
        lo=max(0,a-P); hi=min(stop,a+B+P); y=np.array(x[lo:hi],float)*g; t=np.arange(lo,hi)
        y*=.5+.5*np.cos(np.pi*np.clip((t-n)/L,0,1)); y=limit(y); f.write(y[a-lo:a-lo+min(B,stop-a)])
    f.write(np.zeros(int(END*SR)))
print('speech end',round(last,2),'length',round(stop/SR+END,1))
