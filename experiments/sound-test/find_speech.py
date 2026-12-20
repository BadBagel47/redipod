import numpy as np, subprocess
from pysilero_vad import SileroVoiceActivityDetector as V

for e in ('e1', 'e2'):
    out = []
    for c in (0, 1):
        # Fixed gain, so quiet speech is still detected
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', e + '.wav', '-af',
                              f'pan=mono|c0=c{c},highpass=80,volume=18dB', '-ar', '16000',
                              '-f', 's16le', '-'], capture_output=True).stdout
        v = V()
        n = v.chunk_bytes()
        out.append([v.process_chunk(raw[i:i + n]) for i in range(0, len(raw) - n, n)])
    p = np.array(out).T
    np.save(e + '_vad.npy', p)
    d = np.load(e + '_d.npy')
    t = np.arange(len(p)) * .032
    lv = d[np.minimum((t / .05).astype(int), len(d) - 1)]
    sp = p.max(1) > .6
    m = lv.max(1)
    df = lv[:, 0] - lv[:, 1]
    print(e, 'speech share', sp.mean().round(2), 'median', np.median(m[sp]).round(1),
          'p5/p10', np.percentile(m[sp], [5, 10]).round(1),
          'non-speech floor p20/50/80', np.percentile(m[p.max(1) < .1], [20, 50, 80]).round(1))
    print('  A share', (df[sp] > -1).mean().round(2), 'A on ch0', np.median(lv[sp & (df > 2), 0]).round(1),
          'B on ch1', np.median(lv[sp & (df < -4), 1]).round(1))
    w, q = 47, []
    for k in range(0, len(p) - w, 12):
        s = sp[k:k + w]
        if s.mean() > .7:
            q.append((np.percentile(m[k:k + w][s], 80), t[k], np.median(df[k:k + w][s])))
    q.sort()
    seen = []
    for a, b, g in q:
        if all(abs(b - x[1]) > 8 for x in seen):
            seen.append((a, b, g))
        if len(seen) >= 12:
            break
    print('  quiet speech', [f'{int(b)//60}:{b%60:04.1f}({a:.0f},{"A" if g > -1 else "B"})'
                             for a, b, g in sorted(seen, key=lambda z: z[1])])
