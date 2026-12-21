// Mixed-radix complex FFT (radix 4, 2, 3, 5), Stockham layout with precomputed twiddles.
// Used for n = 2048 (dereverb and echo steps) and n = 960 (DeepFilterNet).

export function makeFft(n) {
  const radices = [];
  let m = n;
  for (const r of [4, 2, 3, 5]) while (m % r === 0) { radices.push(r); m /= r; }
  if (m !== 1) throw new Error('FFT size ' + n + ' not supported');
  // Per stage: twiddles for each (r, j % Ns)
  const stages = [];
  let Ns = 1;
  for (const R of radices) {
    const tw = new Float64Array(2 * R * Ns);
    for (let jm = 0; jm < Ns; jm++) for (let r = 0; r < R; r++) {
      const a = -2 * Math.PI * r * jm / (Ns * R);
      tw[2 * (jm * R + r)] = Math.cos(a); tw[2 * (jm * R + r) + 1] = Math.sin(a);
    }
    const dc = new Float64Array(2 * R * R);
    for (let q = 0; q < R; q++) for (let r = 0; r < R; r++) {
      const a = -2 * Math.PI * q * r / R; dc[2 * (q * R + r)] = Math.cos(a); dc[2 * (q * R + r) + 1] = Math.sin(a);
    }
    stages.push({ R, Ns, tw, dc });
    Ns *= R;
  }
  const ar = new Float64Array(n), ai = new Float64Array(n), br = new Float64Array(n), bi = new Float64Array(n);
  const vr = new Float64Array(5), vi = new Float64Array(5);

  /** In place on (re, im). Forward uses exp(-2πi kn/N); inverse is unscaled. */
  return function fft(re, im, inverse = false) {
    let xr = ar, xi = ai, yr = br, yi = bi;
    if (inverse) for (let i = 0; i < n; i++) { xr[i] = re[i]; xi[i] = -im[i]; }
    else for (let i = 0; i < n; i++) { xr[i] = re[i]; xi[i] = im[i]; }
    for (const { R, Ns, tw, dc } of stages) {
      const stride = n / R;
      for (let j = 0; j < stride; j++) {
        const jm = j % Ns, t0 = 2 * jm * R, d = (j - jm) * R + jm;
        for (let r = 0; r < R; r++) {
          const a = xr[j + r * stride], b = xi[j + r * stride], c = tw[t0 + 2 * r], s = tw[t0 + 2 * r + 1];
          vr[r] = a * c - b * s; vi[r] = a * s + b * c;
        }
        if (R === 4) {
          const s0r = vr[0] + vr[2], s0i = vi[0] + vi[2], d0r = vr[0] - vr[2], d0i = vi[0] - vi[2];
          const s1r = vr[1] + vr[3], s1i = vi[1] + vi[3], d1r = vr[1] - vr[3], d1i = vi[1] - vi[3];
          yr[d] = s0r + s1r; yi[d] = s0i + s1i;
          yr[d + Ns] = d0r + d1i; yi[d + Ns] = d0i - d1r;
          yr[d + 2 * Ns] = s0r - s1r; yi[d + 2 * Ns] = s0i - s1i;
          yr[d + 3 * Ns] = d0r - d1i; yi[d + 3 * Ns] = d0i + d1r;
        } else if (R === 2) {
          yr[d] = vr[0] + vr[1]; yi[d] = vi[0] + vi[1];
          yr[d + Ns] = vr[0] - vr[1]; yi[d + Ns] = vi[0] - vi[1];
        } else {
          for (let q = 0; q < R; q++) {
            let sr = 0, si = 0;
            for (let r = 0; r < R; r++) {
              const c = dc[2 * (q * R + r)], s = dc[2 * (q * R + r) + 1];
              sr += vr[r] * c - vi[r] * s; si += vr[r] * s + vi[r] * c;
            }
            yr[d + q * Ns] = sr; yi[d + q * Ns] = si;
          }
        }
      }
      let t = xr; xr = yr; yr = t; t = xi; xi = yi; yi = t;
    }
    if (inverse) for (let i = 0; i < n; i++) { re[i] = xr[i]; im[i] = -xi[i]; }
    else for (let i = 0; i < n; i++) { re[i] = xr[i]; im[i] = xi[i]; }
  };
}
