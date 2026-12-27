// F-053: how much of the talk each voice stands for, estimated from what the mixer already knows.

import { VAD_HOP } from './vad.js';
import { SR } from './dsp.js';

const STEP = 0.05;

/**
 * Voice 1's share (0–1) of the talk in the given parts [[a, b], …] of the recording, or null when it cannot be told.
 * Pauses do not count, nor the silenced parts. When both talk at once the time is split the way the mixer splits it.
 */
export function talkShare(grids, segs, silenced = []) {
  const { dn, vadIn, shared } = grids;
  if (shared && !shared.two) return null;      // both mics hear both voices, and they could not be told apart
  let one = 0, all = 0;
  for (const [a, b] of segs) {
    for (let k = Math.max(0, Math.ceil(a / STEP - 0.5)); k < dn.length && (k + 0.5) * STEP < b; k++) {
      const t = (k + 0.5) * STEP;
      if (!(vadIn[Math.min(vadIn.length - 1, Math.floor(t * SR / VAD_HOP))] > 0.6) || silenced.some((r) => t >= r.a && t < r.b)) continue;
      all++; one += 1 / (1 + Math.pow(10, -2 * dn[k] / 10));
    }
  }
  return all * STEP >= 1 ? one / all : null;
}
