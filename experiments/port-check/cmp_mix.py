import sys,os; sys.path.insert(0,'/home/claude/port'); sys.path.insert(0,'/home/claude/work'); os.chdir('/home/claude/work')
import numpy as np, scipy.signal as s
src=open('proc6.py').read(); ns={}; exec(src[:src.index("if __name__")],ns)
d=np.load('/home/claude/port/ref_chunk.npz')
w,ai=d['w'],d['ai']; t0=340.0
y=ns['render'](w,ai,'e1',t0,True)
SH=ns['biquad']('shelf',6000,-3.5); y=s.lfilter(SH[:3],SH[3:],y)
y.astype(np.float32).tofile('/home/claude/port/proto_y.f32')
dd,G,diff=ns['cur']['e1']
P='/home/claude/port/'
np.load('e1_d.npy').astype(np.float32).T.copy().tofile(P+'e1_d.f32')
np.load('e1_vad.npy').max(1).astype(np.float32).tofile(P+'e1_vad.f32')
G.astype(np.float32).T.copy().tofile(P+'proto_G.f32'); diff.astype(np.float32).tofile(P+'proto_diff.f32')
print('done', len(y), G.shape)
