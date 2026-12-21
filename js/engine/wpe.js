// Dereverberation by weighted prediction error (WPE), as in nara_wpe:
// taps 12, delay 3, 3 iterations, psd_context 1, two channels. Works in place on stft2 spectra.

// Complex Gaussian elimination with partial pivoting: solves A X = B (A n x n, B n x m), in place.
function solve(Ar, Ai, Br, Bi, n, m) {
  for (let c = 0; c < n; c++) {
    let p = c, best = 0;
    for (let r = c; r < n; r++) { const v = Ar[r * n + c] ** 2 + Ai[r * n + c] ** 2; if (v > best) { best = v; p = r; } }
    if (p !== c) {
      for (let k = 0; k < n; k++) { let t = Ar[c * n + k]; Ar[c * n + k] = Ar[p * n + k]; Ar[p * n + k] = t; t = Ai[c * n + k]; Ai[c * n + k] = Ai[p * n + k]; Ai[p * n + k] = t; }
      for (let k = 0; k < m; k++) { let t = Br[c * m + k]; Br[c * m + k] = Br[p * m + k]; Br[p * m + k] = t; t = Bi[c * m + k]; Bi[c * m + k] = Bi[p * m + k]; Bi[p * m + k] = t; }
    }
    const dr = Ar[c * n + c], di = Ai[c * n + c], dd = dr * dr + di * di;
    const ir = dr / dd, ii = -di / dd;
    for (let r = c + 1; r < n; r++) {
      const fr = Ar[r * n + c] * ir - Ai[r * n + c] * ii, fi = Ar[r * n + c] * ii + Ai[r * n + c] * ir;
      for (let k = c; k < n; k++) { Ar[r * n + k] -= fr * Ar[c * n + k] - fi * Ai[c * n + k]; Ai[r * n + k] -= fr * Ai[c * n + k] + fi * Ar[c * n + k]; }
      for (let k = 0; k < m; k++) { Br[r * m + k] -= fr * Br[c * m + k] - fi * Bi[c * m + k]; Bi[r * m + k] -= fr * Bi[c * m + k] + fi * Br[c * m + k]; }
    }
  }
  for (let c = n - 1; c >= 0; c--) {
    const dr = Ar[c * n + c], di = Ai[c * n + c], dd = dr * dr + di * di;
    for (let k = 0; k < m; k++) {
      let sr = Br[c * m + k], si = Bi[c * m + k];
      for (let j = c + 1; j < n; j++) { sr -= Ar[c * n + j] * Br[j * m + k] - Ai[c * n + j] * Bi[j * m + k]; si -= Ar[c * n + j] * Bi[j * m + k] + Ai[c * n + j] * Br[j * m + k]; }
      Br[c * m + k] = (sr * dr + si * di) / dd; Bi[c * m + k] = (si * dr - sr * di) / dd;
    }
  }
}

// WPE as in nara_wpe: taps 12, delay 3, 3 iterations, psd_context 1, two channels.
export function wpe(S, K = 12, DL = 3, IT = 3) {
  const F = S[0].R.length / S[0].T;
  const D = 2, T = S[0].T, DK = D * K;
  const Ar = new Float64Array(DK * DK), Ai = new Float64Array(DK * DK), Pr = new Float64Array(DK * D), Pi = new Float64Array(DK * D);
  const yr = new Float64Array(DK), yi = new Float64Array(DK), p = new Float64Array(T), ip = new Float64Array(T);
  const Zr = [new Float64Array(T), new Float64Array(T)], Zi = [new Float64Array(T), new Float64Array(T)];
  for (let f = 0; f < F; f++) {
    const o = f * T;
    for (let d = 0; d < D; d++) { Zr[d].set(S[d].R.subarray(o, o + T)); Zi[d].set(S[d].I.subarray(o, o + T)); }
    for (let it = 0; it < IT; it++) {
      for (let t = 0; t < T; t++) p[t] = (Zr[0][t] ** 2 + Zi[0][t] ** 2 + Zr[1][t] ** 2 + Zi[1][t] ** 2) / 2;
      for (let t = 0; t < T; t++) { const a = p[Math.max(0, t - 1)], c = p[Math.min(T - 1, t + 1)]; ip[t] = 1 / Math.max((a + p[t] + c) / 3, 1e-10); }
      Ar.fill(0); Ai.fill(0); Pr.fill(0); Pi.fill(0);
      for (let t = DL; t < T; t++) {
        for (let k = 0; k < K; k++) for (let d = 0; d < D; d++) {
          const s = t - DL - k, j = k * D + d;
          yr[j] = s >= 0 ? S[d].R[o + s] : 0; yi[j] = s >= 0 ? S[d].I[o + s] : 0;
        }
        const w = ip[t];
        for (let a = 0; a < DK; a++) {
          const ar = yr[a] * w, ai = yi[a] * w;
          for (let b = a; b < DK; b++) { Ar[a * DK + b] += ar * yr[b] + ai * yi[b]; Ai[a * DK + b] += ai * yr[b] - ar * yi[b]; }
          for (let d = 0; d < D; d++) { const xr = S[d].R[o + t], xi = S[d].I[o + t]; Pr[a * D + d] += ar * xr + ai * xi; Pi[a * D + d] += ai * xr - ar * xi; }
        }
      }
      for (let a = 0; a < DK; a++) { Ar[a * DK + a] += 1e-10; for (let b = 0; b < a; b++) { Ar[a * DK + b] = Ar[b * DK + a]; Ai[a * DK + b] = -Ai[b * DK + a]; } }
      solve(Ar, Ai, Pr, Pi, DK, D);
      for (let t = 0; t < T; t++) {
        for (let d = 0; d < D; d++) { Zr[d][t] = S[d].R[o + t]; Zi[d][t] = S[d].I[o + t]; }
        if (t < DL) continue;
        for (let k = 0; k < K; k++) for (let dd = 0; dd < D; dd++) {
          const s = t - DL - k; if (s < 0) continue;
          const j = k * D + dd, xr = S[dd].R[o + s], xi = S[dd].I[o + s];
          for (let d = 0; d < D; d++) { const gr = Pr[j * D + d], gi = -Pi[j * D + d]; Zr[d][t] -= gr * xr - gi * xi; Zi[d][t] -= gr * xi + gi * xr; }
        }
      }
    }
    for (let d = 0; d < D; d++) { S[d].R.set(Zr[d], o); S[d].I.set(Zi[d], o); }
  }
}
