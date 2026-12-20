import numpy as np, soundfile as sf, scipy.signal as s, pyloudnorm, pickle
from scipy.ndimage import gaussian_filter1d as _gf, minimum_filter1d, maximum_filter1d
from nara_wpe.wpe import wpe

SR = 48000


def gf(x, sigma, axis=-1, truncate=4.0):
    """Gaussian smoothing, through FFT when the kernel is long."""
    x = np.asarray(x, dtype=float)
    if x.ndim > 1 or sigma < 60:
        return _gf(x, sigma, axis=axis, truncate=truncate)
    r = int(truncate * sigma + .5)
    k = np.exp(-.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    return s.oaconvolve(np.pad(x, r, mode='symmetric'), k / k.sum(), mode='valid')

BIAS = 1.5   # mic 1 is about this much hotter than mic 0
CTX = 12     # seconds of context around each excerpt
CLIPS = [('e1', 358, 378, 'Skrattet'), ('e1', 712, 727, 'Svagt och starkt'),
         ('e1', 930, 948, 'Båda starka'), ('e1', 1118, 1132, 'Svagt tal'),
         ('e2', 780, 796, 'Svagt tal, andra personen'), ('e2', 1505, 1520, 'Starkt parti')]


def curves(e):
    """Slow per-speaker gain in dB on a 50 ms grid, from the whole episode."""
    d = np.load(e + '_d.npy').astype(float)
    p = np.load(e + '_vad.npy').max(1)
    v = p[np.minimum((np.arange(len(d)) * .05 / .032).astype(int), len(p) - 1)] > .6
    diff = gf(d[:, 0] - d[:, 1], 1.5) + BIAS
    G = np.zeros_like(d)
    for c in (0, 1):
        own = v & ((diff > 1.5) if c == 0 else (diff < -1.5)) & (d[:, c] > -56)
        med = np.median(d[own, c])
        x = np.clip(d[:, c] - med, -16, 10)

        def avg(sig, prior):
            w = gf(own.astype(float), sig)
            return gf(np.where(own, x, 0.), sig) / (w + prior)
        slow = avg(6 / .05, .03)
        fast = avg(.5 / .05, .1) - slow
        # Lift quiet phrases, ease off loud ones, half way only
        lift = np.clip(-(fast + 3) * .6, 0, 6)
        ease = -np.clip((fast - 4) * .5, 0, 5)
        G[:, c] = np.clip(-slow * .85, -6, 8) + gf(lift + ease, 4) - med
    return d, G, diff


def up(c, t0, n):
    """Interpolate a 50 ms curve to samples."""
    return np.interp(t0 + np.arange(n) / SR, (np.arange(len(c)) + .5) * .05, c)


def stft(x):
    return s.stft(x.T, SR, nperseg=2048, noverlap=1536, window='hann')[2]


def istft(X, n):
    return s.istft(X, SR, nperseg=2048, noverlap=1536, window='hann')[1].T[:n]


def dereverb(x):
    X = stft(x)
    Y = wpe(X.transpose(1, 0, 2), taps=12, delay=3, iterations=3, psd_context=1)
    return istft(Y.transpose(1, 0, 2), len(x))


def suppress(x, floor_db=-10, t60=.45, beta=.8):
    """Gentle spectral suppression of late echo and noise, never below a floor."""
    X = stft(x)
    hop = 512 / SR
    P = np.abs(X) ** 2
    S = gf(P, 1.0, axis=2)
    k = max(1, round(.045 / hop))
    dec = np.exp(-13.8 * hop / t60)
    R = np.zeros_like(S)
    acc = np.zeros(S.shape[:2])
    for t in range(S.shape[2]):
        if t >= k:
            acc = dec * acc + (1 - dec) * S[:, :, t - k]
        R[:, :, t] = acc * np.exp(-13.8 * .045 / t60)
    N = np.percentile(S, 5, axis=2, keepdims=True) * 1.8
    g = np.sqrt(np.maximum(1 - beta * (R + N) / (S + 1e-14), 10 ** (floor_db / 10)))
    g = gf(gf(g, 1.2, axis=1), .8, axis=2)
    return istft(X * g, len(x))


def biquad(kind, f, db, q=.8):
    A = 10 ** (db / 40)
    w = 2 * np.pi * f / SR
    a, c = np.sin(w) / (2 * q), np.cos(w)
    if kind == 'peak':
        b = [1 + a * A, -2 * c, 1 - a * A]
        d = [1 + a / A, -2 * c, 1 - a / A]
    else:
        r = 2 * np.sqrt(A) * a
        b = [A * (A + 1 + (A - 1) * c + r), -2 * A * (A - 1 + (A + 1) * c), A * (A + 1 + (A - 1) * c - r)]
        d = [A + 1 - (A - 1) * c + r, 2 * (A - 1 - (A + 1) * c), A + 1 - (A - 1) * c - r]
    return np.r_[b, d] / d[0]


EQ = [[biquad('peak', 250, -1.5), biquad('peak', 3000, 2.5), biquad('shelf', 6000, 2)],
      [biquad('peak', 300, -2), biquad('peak', 3000, 3.5), biquad('shelf', 5000, 5)]]


def master(x, t0, d, G, diff):
    n = len(x)
    hp = s.butter(2, 75, 'hp', fs=SR, output='sos')
    share = 1 / (1 + 10 ** (-2 * up(diff, t0, n) / 10))
    out = np.zeros(n)
    for c, a in ((0, share), (1, 1 - share)):
        y = s.sosfilt(np.array(EQ[c]), s.sosfilt(hp, x[:, c]))
        out += y * 10 ** (up(G[:, c], t0, n) / 20) * np.maximum(np.sqrt(a), .25)
    # Level is now near 0 dB for normal speech. Light 2:1 with look-ahead.
    r = 10 * np.log10(gf(out ** 2, .02 * SR, truncate=3) + 1e-12)
    g = -.5 * np.clip(r - 2, 0, None)
    return out * 10 ** (gf(g, .02 * SR, truncate=3) / 20)


def limit(x, ceil=.82):
    need = np.minimum(1, ceil / (maximum_filter1d(abs(x), 481) + 1e-9))
    g = gf(minimum_filter1d(need, 961), 160, truncate=3)
    return x * g


if __name__ == '__main__':
    res = {k: [] for k in ('original', 'niva', 'naturlig', 'stark')}
    cur = {e: curves(e) for e in ('e1', 'e2')}
    for e, a, b, name in CLIPS:
        x, _ = sf.read(e + '.wav', start=(a - CTX) * SR, stop=(b + CTX) * SR, dtype='float64')
        t0 = a - CTX
        w = dereverb(x)
        v = {'original': x.mean(1) * 30, 'niva': master(x, t0, *cur[e]),
             'naturlig': master(suppress(w, -7, .5, 1.2), t0, *cur[e]), 'stark': master(suppress(w, -16, .5, 2.5), t0, *cur[e])}
        for k in res:
            res[k].append(v[k][CTX * SR:-CTX * SR])
        print(name, 'done', flush=True)
    m = pyloudnorm.Meter(SR)
    for k, parts in res.items():
        g = 10 ** ((-19 - m.integrated_loudness(np.concatenate(parts))) / 20)
        parts = [limit(p * g) for p in parts]
        res[k] = parts
        print(k, 'LUFS', round(m.integrated_loudness(np.concatenate(parts)), 1),
              'per clip', [round(m.integrated_loudness(p), 1) for p in parts],
              'peak', round(max(abs(p).max() for p in parts), 2))
    pickle.dump(res, open('res.pkl', 'wb'))
