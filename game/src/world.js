// Sortie rules: the ring chain, the wind, the landing score and the sortie phase.
// The flight model moves the aircraft; this file decides what that means for the post.

import { SORTIES, ISLAND_BY_ID, RING_RADIUS, DEG, runwayFrame } from './config.js';
import { windAt } from './flight.js';
import { createRandom } from './random.js';

export const PHASE = {
  FLYING: 'flying',
  ROLLOUT: 'rollout',
  LANDED: 'landed',
  CRASHED: 'crashed',
};

/** Build the runtime state for one sortie: rings with their hoops oriented along the route. */
export function createSortie(index, seed = 1) {
  const def = SORTIES[index];
  const dest = ISLAND_BY_ID[def.dest];
  const runway = runwayFrame(dest);
  const rings = def.rings.map(([x, z, alt], i) => {
    const prev = i === 0 ? [def.start.x, def.start.z] : [def.rings[i - 1][0], def.rings[i - 1][1]];
    const next = i === def.rings.length - 1 ? [runway.threshold.x, runway.threshold.z] : [def.rings[i + 1][0], def.rings[i + 1][1]];
    let dx = next[0] - prev[0];
    let dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len; dz /= len;
    return {
      index: i,
      x, z, alt,
      dirx: dx, dirz: dz,
      rightx: dz, rightz: -dx,
      result: null,       // 'hit' | 'centered' | 'miss'
      offset: 0,
    };
  });
  return {
    index,
    def,
    seed,
    rings,
    nextRing: 0,
    prevS: null,
    prevLat: 0,
    prevVert: 0,
    destination: dest,
    runway,
    wind: { fromDeg: def.wind.fromDeg, knots: def.wind.knots, seed: seed * 0.37 + 1.7 },
    initialFuel: def.fuel,
    time: 0,
    phase: PHASE.FLYING,
    events: [],
    ringPoints: 0,
    ringsHit: 0,
    ringsCentered: 0,
    landing: null,
    crashReason: '',
    score: 0,
    breakdown: null,
  };
}

/** Wind vector (m/s) for the sortie at its current elapsed time. */
export function sortieWind(sortie) {
  return windAt(sortie.wind, sortie.time, sortie.wind.seed);
}

/** Advance ring and landing rules by dt; returns the list of things that happened. */
export function stepSortie(sortie, plane, dt) {
  const events = [];
  if (sortie.phase === PHASE.CRASHED || sortie.phase === PHASE.LANDED) return events;
  sortie.time += dt;

  if (sortie.phase === PHASE.FLYING) {
    // ---- the next hoop ----
    const ring = sortie.rings[sortie.nextRing];
    if (ring) {
      const s = (plane.x - ring.x) * ring.dirx + (plane.z - ring.z) * ring.dirz;
      const lat = (plane.x - ring.x) * ring.rightx + (plane.z - ring.z) * ring.rightz;
      const vert = plane.y - ring.alt;
      if (sortie.prevS !== null && sortie.prevS < 0 && s >= 0 && plane.v > 0) {
        const span = s - sortie.prevS;
        const f = span > 1e-6 ? -sortie.prevS / span : 0;
        const clat = sortie.prevLat + (lat - sortie.prevLat) * f;
        const cvert = sortie.prevVert + (vert - sortie.prevVert) * f;
        const offset = Math.hypot(clat, cvert);
        if (offset <= RING_RADIUS) {
          const centered = offset <= RING_RADIUS * 0.5;
          ring.result = centered ? 'centered' : 'hit';
          ring.offset = offset;
          sortie.nextRing += 1;
          sortie.ringsHit += 1;
          if (centered) sortie.ringsCentered += 1;
          sortie.ringPoints += centered ? 125 : 100;
          sortie.prevS = null;
          events.push({ type: 'ring', result: ring.result, offset, index: ring.index, last: sortie.nextRing >= sortie.rings.length });
        } else if (Math.abs(clat) < 240 && Math.abs(cvert) < 170) {
          ring.result = 'miss';
          ring.offset = offset;
          sortie.nextRing += 1;
          sortie.prevS = null;
          events.push({ type: 'ring', result: 'miss', offset, index: ring.index, last: sortie.nextRing >= sortie.rings.length });
        }
      }
      if (sortie.rings[sortie.nextRing] === ring) {
        sortie.prevS = s;
        sortie.prevLat = lat;
        sortie.prevVert = vert;
      }
    }
  }

  // ---- landing and crash events reported by the flight model ----
  for (const ev of planeEvents(plane)) {
    if (ev.type === 'stall') events.push({ type: 'stall' });
    if (ev.type === 'engine-quit') events.push({ type: 'engine-quit' });
    if (ev.type === 'touchdown') {
      sortie.phase = PHASE.ROLLOUT;
      events.push({ type: 'touchdown', ...ev });
    }
    if (ev.type === 'crashed') {
      sortie.phase = PHASE.CRASHED;
      sortie.crashReason = ev.reason;
      events.push({ type: 'crashed', reason: ev.reason });
    }
    if (ev.type === 'stopped') {
      sortie.phase = PHASE.LANDED;
      const landing = scoreLanding(plane.touchdown, ev, sortie.runway);
      sortie.landing = landing;
      const timeBonus = Math.max(0, Math.round((sortie.def.parTime - sortie.time) * 3));
      const fuelBonus = Math.round(plane.fuel * 100);
      sortie.score = sortie.ringPoints + landing.points + timeBonus + fuelBonus;
      sortie.breakdown = {
        rings: sortie.ringPoints,
        landing: landing.points,
        landingQuality: landing.quality,
        landingGrade: landing.grade,
        landingParts: landing.parts,
        time: timeBonus,
        fuel: fuelBonus,
        timeTaken: sortie.time,
        parTime: sortie.def.parTime,
      };
      events.push({ type: 'landed', landing, score: sortie.score, breakdown: sortie.breakdown });
    }
  }
  return events;
}

// The flight model returns its events from stepFlight; main passes them here via pendingEvents.
export function planeEvents(plane) {
  const list = plane.pendingEvents ?? [];
  plane.pendingEvents = [];
  return list;
}

/** Turn the touchdown numbers into a landing quality score out of 100 and a grade. */
export function scoreLanding(td, stop, runway) {
  const halfW = runway.width / 2;
  const lateral = Math.abs(td.lateral);
  // Centreline: full marks on the stripe, zero at the runway edge.
  const centreScore = Math.round(35 * Math.max(0, 1 - lateral / halfW));
  // Sink rate: greased under 1.0 m/s, full marks at 1.7, zero at the crash limit.
  let sinkScore;
  if (td.sink <= 1.7) sinkScore = 30;
  else sinkScore = Math.round(30 * Math.max(0, 1 - (td.sink - 1.7) / 3.5));
  // Approach speed: sweet spot 24-36 m/s (47-70 kt).
  const v = td.speed;
  let speedScore;
  if (v >= 24 && v <= 36) speedScore = 20;
  else if (v < 24) speedScore = Math.round(20 * Math.max(0, 1 - (24 - v) / 4));
  else speedScore = Math.round(20 * Math.max(0, 1 - (v - 36) / 26));
  // Rollout: stopped with runway to spare. stop.along is measured from the runway centre.
  const stopAt = stop.along + runway.length / 2;
  const remaining = runway.length - stopAt;
  const rollScore = Math.round(15 * Math.max(0, Math.min(1, remaining / (runway.length * 0.45))));

  const quality = Math.max(0, Math.min(100, centreScore + sinkScore + speedScore + rollScore));
  let grade;
  if (quality >= 90) grade = 'Greased';
  else if (quality >= 75) grade = 'Smooth';
  else if (quality >= 55) grade = 'Firm';
  else grade = 'Rough';
  return {
    quality,
    grade,
    points: Math.round(quality * 3),
    parts: {
      centre: { score: centreScore, max: 35 },
      sink: { score: sinkScore, max: 30 },
      speed: { score: speedScore, max: 20 },
      rollout: { score: rollScore, max: 15 },
    },
    touchdown: td,
    stop: stop,
  };
}

/** Ring guidance for the HUD: where the next hoop (or the runway) is relative to the nose. */
export function nextTarget(sortie, plane) {
  const ring = sortie.rings[sortie.nextRing];
  if (ring) {
    const dx = ring.x - plane.x;
    const dz = ring.z - plane.z;
    const dist = Math.hypot(dx, dz);
    const brg = Math.atan2(dx, dz);
    const rel = brg - plane.heading;
    const diff = Math.atan2(Math.sin(rel), Math.cos(rel));
    return {
      kind: 'ring', index: ring.index, total: sortie.rings.length,
      x: ring.x, y: ring.alt, z: ring.z, dist, offDeg: diff / DEG,
      altDelta: ring.alt - plane.y,
    };
  }
  const rwy = sortie.runway;
  const dx = rwy.threshold.x - plane.x;
  const dz = rwy.threshold.z - plane.z;
  const dist = Math.hypot(dx, dz);
  const brg = Math.atan2(dx, dz);
  const diff = Math.atan2(Math.sin(brg - plane.heading), Math.cos(brg - plane.heading));
  // Aim at the centre of the runway rather than the threshold numbers.
  const ax = rwy.cx - plane.x;
  const az = rwy.cz - plane.z;
  const along = (plane.x - rwy.threshold.x) * rwy.dir.x + (plane.z - rwy.threshold.z) * rwy.dir.z;
  const lateral = (plane.x - rwy.threshold.x) * rwy.right.x + (plane.z - rwy.threshold.z) * rwy.right.z;
  return {
    kind: 'runway', x: rwy.cx, y: 0, z: rwy.cz, dist,
    offDeg: diff / DEG, thresholdDist: -along, lateral, headingError: wrapDeg((rwy.headingDeg * DEG) - plane.heading) / DEG,
  };
}

function wrapDeg(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Deterministic per-sortie gust seed so the same sortie always blows the same way. */
export function sortieSeed(index) {
  return createRandom(1000 + index * 77).int(1, 9999);
}
