// Staged demo states for the screenshots. These are not a separate renderer: each one sets up a
// real game state (sortie, aircraft, camera snapped to its view, messages) and the normal frame
// loop paints it. Reachable with ?shot=title|chase|cockpit|landing (or #shot=...) on the page.

import { DEG, KNOTS_TO_MS, FT_PER_M, FPM_PER_MS, SORTIES, ISLAND_BY_ID } from './config.js';
import { createSortie } from './world.js';
import { createAircraft } from './flight.js';
import { setMessage } from './session.js';

function threadRings(sortie, results) {
  sortie.nextRing = 0;
  sortie.ringsHit = 0;
  sortie.ringsCentered = 0;
  sortie.ringPoints = 0;
  sortie.rings.forEach((ring, i) => {
    const r = results[i] ?? null;
    ring.result = r;
    if (r === 'centered') {
      ring.offset = 5 + (i % 3);
      sortie.ringsHit += 1; sortie.ringsCentered += 1; sortie.ringPoints += 125; sortie.nextRing = i + 1;
    } else if (r === 'hit') {
      ring.offset = 16 + (i % 3) * 2;
      sortie.ringsHit += 1; sortie.ringPoints += 100; sortie.nextRing = i + 1;
    } else if (r === 'miss') {
      ring.offset = 33;
      sortie.nextRing = i + 1;
    }
  });
  sortie.prevS = null;
  sortie.score = sortie.ringPoints;
}

function fly(state, {
  index, x, z, y, headingDeg, pitch = 0, roll = 0, v = 54, throttle = 0.8,
  fuel = 0.95, vs = 0, time = 20, rings = [],
}) {
  state.sortieIndex = index;
  state.sortie = createSortie(index, 1);
  state.plane = createAircraft(state.sortie, 1);
  const plane = state.plane;
  plane.x = x; plane.z = z; plane.y = y;
  plane.heading = headingDeg * DEG;
  plane.pitch = pitch; plane.roll = roll;
  plane.v = v;
  plane.throttleLever = throttle; plane.throttle = throttle;
  plane.fuel = fuel;
  plane.vs = vs;
  plane.rpm = plane.engineOn ? 900 + 2350 * throttle + 900 * Math.max(0, Math.sin(pitch)) : 0;
  plane.gx = v * Math.cos(pitch) * Math.sin(plane.heading);
  plane.gz = v * Math.cos(pitch) * Math.cos(plane.heading);
  plane.needles = {
    asi: plane.v / KNOTS_TO_MS,
    alt: plane.y * FT_PER_M,
    vsi: plane.vs * FPM_PER_MS,
    hdg: headingDeg,
    rpm: plane.rpm,
    fuel: fuel * 100,
  };
  threadRings(state.sortie, rings);
  state.sortie.time = time;
  state.sortie.phase = 'flying';
  state.campaign[index] = 0;
  state.scoreTotal = 0;
  state.screen = 'play';
  state.modal = null;
  state.snap = true;
  state.hud = true;
  state.hint = 0;
  state.view.pose = null;
  state.time = 30.0;
  state.message = null;
  state.resultsClock = 0;
  return state;
}

/**
 * Build a staged state for a named shot. Returns the state after setting `state.shot = name`.
 * Names: title, chase, cockpit, landing.
 */
export function stageShot(state, name) {
  state.shot = name;
  state.seedBase = 1;

  if (name === 'title') {
    state.screen = 'title';
    state.modal = null;
    state.sortieIndex = 0;
    state.sortie = createSortie(0, 1);
    state.plane = createAircraft(state.sortie, 1);
    state.view.titlePose = null;
    state.time = 6.2;
    state.snap = true;
    state.message = null;
    state.hint = 0;
    return state;
  }

  if (name === 'chase') {
    // Lantern Run, ~150 m short of ring 3 over Copper Reef: two rings threaded, four to go.
    const ring = SORTIES[0].rings[2];          // [-430, 1880, 116]
    const prev = SORTIES[0].rings[1];          // [-900, 1450, 128]
    const dx = ring[0] - prev[0], dz = ring[1] - prev[1];
    const len = Math.hypot(dx, dz);
    const dirx = dx / len, dirz = dz / len;
    const back = 152;
    state.viewMode = 'chase';
    fly(state, {
      index: 0,
      x: ring[0] - dirx * back,
      z: ring[1] - dirz * back,
      y: ring[2] - 2.0,
      headingDeg: Math.atan2(dirx, dirz) / DEG,
      pitch: 0.015,
      roll: 9 * DEG,
      v: 55,
      throttle: 0.82,
      fuel: 0.93,
      vs: 0.4,
      time: 21.4,
      rings: ['centered', 'hit'],
    });
    setMessage(state, '', '', '#ffe6a6', 0.01);
    state.message = null;
    return state;
  }

  if (name === 'cockpit') {
    // Cockpit view, descending onto ring 4 with Gull's Rest and its runway ahead.
    const ring = SORTIES[0].rings[3];          // [60, 2180, 104]
    const prev = SORTIES[0].rings[2];          // [-430, 1880, 116]
    const dx = ring[0] - prev[0], dz = ring[1] - prev[1];
    const len = Math.hypot(dx, dz);
    const dirx = dx / len, dirz = dz / len;
    const back = 118;
    state.viewMode = 'cockpit';
    fly(state, {
      index: 0,
      x: ring[0] - dirx * back,
      z: ring[1] - dirz * back,
      y: ring[2] - 11.5,
      headingDeg: Math.atan2(dirx, dirz) / DEG,
      pitch: -0.012,
      roll: -6 * DEG,
      v: 51,
      throttle: 0.55,
      fuel: 0.9,
      vs: -1.6,
      time: 41.7,
      rings: ['centered', 'hit', 'centered'],
    });
    return state;
  }

  if (name === 'landing') {
    // Short final for Gull's Rest runway 02, 320 m from the numbers on the 3 degree path.
    state.viewMode = 'chase';
    const gull = ISLAND_BY_ID.gull;
    const r = gull.runway;
    const h = r.headingDeg * DEG;
    const dirx = Math.sin(h), dirz = Math.cos(h);
    const rightx = Math.cos(h), rightz = -Math.sin(h);
    const half = r.length / 2;
    const tx = gull.x - dirx * half, tz = gull.z - dirz * half;   // threshold
    const out = 230;
    const lateral = -4.2;
    const alt = out * Math.tan(3 * DEG) + 0.3;
    fly(state, {
      index: 0,
      x: tx - dirx * out + rightx * lateral,
      z: tz - dirz * out + rightz * lateral,
      y: alt,
      headingDeg: r.headingDeg - 1.2,
      pitch: -0.022,
      roll: 4 * DEG,
      v: 31,
      throttle: 0.24,
      fuel: 0.72,
      vs: -1.7,
      time: 71.2,
      rings: ['centered', 'hit', 'centered', 'hit', 'centered', 'hit'],
    });
    state.plane.needles.alt = alt * FT_PER_M;
    return state;
  }

  return null;
}

export const SHOT_NAMES = ['title', 'chase', 'cockpit', 'landing'];
