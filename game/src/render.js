// Frame composer: works out the camera pose for the chase or cockpit view, draws the golden-hour
// scene (sky and sea, islands with their runways, the mail rings, the aircraft), then lays the
// instrument panel and HUD over the top. Title and briefing screens share a slow cinematic
// establishing shot of Gull's Rest with the low sun behind the runway.

import { DEG, ISLAND_BY_ID, SORTIES, FLIGHT, terrainHeightAt, runwayFrame } from './config.js';
import { createCamera, setCamera } from './camera.js';
import { drawSkyAndSea } from './sky.js';
import { initScenery, drawIslands } from './terrain.js';
import { drawRings } from './rings.js';
import { drawChaseAircraft, drawCockpitAircraft, drawCockpitGlare } from './aircraft.js';
import { drawInstrumentPanel, drawHud, PANEL_HEIGHT } from './instruments.js';
import { nextTarget, sortieWind, PHASE } from './world.js';

const FRAMES = {};
for (const isl of Object.values(ISLAND_BY_ID)) {
  if (isl.runway) FRAMES[isl.id] = runwayFrame(isl);
}

let sceneryReady = false;
export function initRenderer() {
  if (sceneryReady) return;
  initScenery();
  sceneryReady = true;
}

/** Create the per-session camera state that the renderer eases between frames. */
export function createViewState() {
  return {
    camera: createCamera(1280, 900),
    pose: null,           // eased camera pose
    titlePose: null,
    frameDt: 1 / 60,
  };
}

function ease(current, target, k) {
  return current + (target - current) * k;
}

function easeAngle(current, target, k) {
  let d = target - current;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return current + d * k;
}

function wrapPi(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// -------------------------------------------------------------------------------------
//  camera poses
// -------------------------------------------------------------------------------------

function titleTargetPose(time) {
  const isl = ISLAND_BY_ID.gull;
  const sway = Math.sin(time * 0.09);
  const x = isl.x - 78 + sway * 22;
  const z = isl.z - 560 + Math.cos(time * 0.07) * 12;
  const y = 58 + Math.sin(time * 0.13) * 3;
  // look a little to the right of the island so the sun, island and runway sit left of the card
  const heading = Math.atan2(isl.x - x, isl.z - z) + 0.27;
  return { x, y, z, heading, pitch: -0.052 + Math.sin(time * 0.11) * 0.004, roll: 0.012 * Math.sin(time * 0.17), fovDeg: 60 };
}

function chaseTargetPose(plane) {
  const D = 25.5, HC = 6.4;
  const fx = Math.sin(plane.heading), fz = Math.cos(plane.heading);
  const x = plane.x - fx * D;
  const z = plane.z - fz * D;
  let y = plane.y + HC;
  const ground = terrainHeightAt(x, z).height;
  if (y < ground + 2.6) y = ground + 2.6;
  // aim a little above the aircraft so the horizon, ring and aircraft all sit in frame
  const aimY = plane.y + 3.5 + plane.pitch * 14;
  const pitch = Math.atan2(aimY - y, D);
  // a whisper of engine vibration
  const t = plane._t ?? 0;
  const vib = 0.0011 * (0.35 + plane.throttle * 0.65);
  return {
    x, y, z,
    heading: plane.heading + Math.sin(t * 19) * vib * 0.5,
    pitch: pitch + Math.sin(t * 23 + 1.3) * vib,
    roll: plane.roll * 0.3 + Math.sin(t * 17 + 0.6) * vib * 0.7,
    fovDeg: 62,
  };
}

function cockpitTargetPose(plane) {
  const fx = Math.sin(plane.heading), fz = Math.cos(plane.heading);
  const rx = Math.cos(plane.heading), rz = -Math.sin(plane.heading);
  const seat = 0.55;      // pilots sit on the left
  return {
    x: plane.x + fx * 0.9 - rx * seat,
    y: plane.y + 1.08,
    z: plane.z + fz * 0.9 - rz * seat,
    heading: plane.heading,
    pitch: plane.pitch + 0.055,
    roll: plane.roll,
    fovDeg: 74,
  };
}

// -------------------------------------------------------------------------------------
//  the frame
// -------------------------------------------------------------------------------------

/**
 * Render the scene for the current state. state: {screen, viewMode, plane, sortie, sortieIndex,
 * scoreTotal, message, hint, time, view (createViewState), frameDt, hud}
 */
export function renderFrame(ctx, state) {
  initRenderer();
  const view = state.view;
  const cam = view.camera;
  const W = cam.w, H = cam.h;
  const dt = state.frameDt ?? 1 / 60;
  const k = state.snap ? 1 : 1 - Math.exp(-dt * 7.5);

  const backdrop = state.screen === 'title' || state.screen === 'brief';
  let targetPose;
  if (backdrop) {
    targetPose = titleTargetPose(state.time);
    view.titlePose = view.titlePose ? easePose(view.titlePose, targetPose, k) : targetPose;
    setCamera(cam, view.titlePose, W, H);
    drawBackdrop(ctx, cam, state);
    return;
  }

  const plane = state.plane;
  const cockpit = state.viewMode === 'cockpit';
  targetPose = cockpit ? cockpitTargetPose(plane) : chaseTargetPose(plane);
  view.pose = view.pose ? easePose(view.pose, targetPose, k) : targetPose;
  if (state.snap) view.pose = targetPose;
  setCamera(cam, view.pose, W, H);

  drawBackdrop(ctx, cam, state, plane);

  if (cockpit) {
    const panelTop = H - PANEL_HEIGHT * (W / 1280);
    drawCockpitAircraft(ctx, cam, plane, state.time, plane.throttle, panelTop);
    drawCockpitGlare(ctx, cam, state.time);
    // when the panel is hidden (results card), skip the instruments
    if (state.hud !== false) drawInstrumentPanel(ctx, cam, plane, state.sortie, state.time);
  } else if (state.hud !== false) {
    const relRoll = plane.roll - view.pose.roll;
    const relPitch = plane.pitch - view.pose.pitch;
    drawChaseAircraft(ctx, cam, plane, relRoll, relPitch, state.time, plane.throttle);
  }

  if (state.hud !== false) {
    const sortie = state.sortie;
    const view3 = {
      plane,
      sortie,
      sortieIndex: state.sortieIndex,
      sortieCount: SORTIES.length,
      viewMode: state.viewMode,
      time: state.time,
      message: state.message,
      hint: state.hint ?? 0,
      flying: sortie.phase === PHASE.FLYING && state.screen === 'play',
      target: sortie.phase === PHASE.FLYING ? nextTarget(sortie, plane) : null,
    };
    drawHud(ctx, cam, view3);
  }
}

function easePose(cur, target, k) {
  return {
    x: ease(cur.x, target.x, k),
    y: ease(cur.y, target.y, k),
    z: ease(cur.z, target.z, k),
    heading: easeAngle(cur.heading, target.heading, k),
    pitch: ease(cur.pitch, target.pitch, k),
    roll: ease(cur.roll, target.roll, k),
    fovDeg: ease(cur.fovDeg, target.fovDeg, k),
  };
}

/** Sky, sea, islands (with runways and their lights) and the ring chain. */
function drawBackdrop(ctx, cam, state, plane = null) {
  const time = state.time;
  drawSkyAndSea(ctx, cam, time);

  let wind = { toX: 0, toZ: 1, speed: 2 };
  if (state.sortie) {
    const w = sortieWind(state.sortie);
    const len = Math.hypot(w.x, w.z) || 1;
    wind = { toX: w.x / len, toZ: w.z / len, speed: w.speed };
  }
  const destId = state.sortie ? state.sortie.destination.id : ISLAND_BY_ID.gull.id;
  drawIslands(ctx, cam, time, {
    frames: FRAMES,
    activeIslandId: destId,
    wind,
    time,
  });

  if (state.sortie && plane) {
    drawRings(ctx, cam, state.sortie, time);
  }
}

/** Draw a full 1280x900 frame at an arbitrary canvas size (used for screenshots). */
export function renderAt(ctx, state, width, height) {
  state.view.camera.w = width;
  state.view.camera.h = height;
  renderFrame(ctx, state);
}

export { FLIGHT, DEG, wrapPi, PANEL_HEIGHT };
