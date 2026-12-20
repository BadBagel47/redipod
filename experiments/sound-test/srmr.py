import numpy as np, scipy.signal as s
def srmr(x,sr=48000):
    y=s.resample_poly(x,1,3); sr=16000; fs=400; num=den=0
    for f in np.geomspace(150,6000,18):
        b=s.butter(2,[f/1.13,min(f*1.13,7900)],'bp',fs=sr,output='sos'); e=abs(s.hilbert(s.sosfilt(b,y))); e=s.resample_poly(e,1,40)
        F,P=s.welch(e-e.mean(),fs,nperseg=256); num+=P[(F>=3)&(F<18)].sum(); den+=P[(F>=18)&(F<128)].sum()
    return 10*np.log10(num/den)
