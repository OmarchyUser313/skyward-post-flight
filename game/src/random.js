// Small deterministic random helpers: one seed per run keeps scenery, trees and gusts repeatable
// so a screenshot or a bug can be reproduced exactly.

export function createRandom(seed) {
  let state = (seed >>> 0) || 0x9e3779b9;
  function next() {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  return {
    next,
    range(min, max) { return min + (max - min) * next(); },
    int(min, max) { return Math.floor(min + (max - min + 1) * next()); },
    pick(list) { return list[Math.floor(next() * list.length) % list.length]; },
    signed() { return next() * 2 - 1; },
  };
}

/** Stable hash of a string into a 32-bit seed. */
export function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Smooth, looping noise from a sum of sines; used for gusts and engine wobble. */
export function wave(t, seed) {
  return (
    0.55 * Math.sin(t * 0.63 + seed) +
    0.30 * Math.sin(t * 1.41 + seed * 2.3) +
    0.15 * Math.sin(t * 2.87 + seed * 4.1)
  );
}
