// Skyward Post — game loop, state machine and input wiring.
//
// Screens: title -> brief -> play <-> paused -> results -> title / next sortie.
// Shot staging: ?shot=title|chase|cockpit|landing (or #shot=...) paints one staged frame from the
// real renderer and flags window.__shotReady for the screenshot harness.

import { createInput } from './input.js';
import { createState, beginSortie, saveProgress, totalScore, setMessage } from './session.js';
import { renderFrame } from './render.js';
import { drawTitle, drawBriefing, drawHelp, drawPaused, drawResults, hitButton } from './screens.js';
import { stepFlight } from './flight.js';
import { stepSortie, sortieWind, PHASE } from './world.js';
import { SORTIES, KNOTS_TO_MS } from './config.js';
import { createSound } from './sound.js';
import { stageShot, SHOT_NAMES } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d', { alpha: false });
canvas.width = 1280;
canvas.height = 900;

const state = createState();
const input = createInput(canvas);
const sound = createSound();

// ---- URL options: ?seed=N, ?shot=<name> (also accepted in the hash as #shot=...) ----
const search = new URLSearchParams(window.location.search);
const hashText = window.location.hash.replace(/^#/, '');
const hash = new URLSearchParams(hashText.includes('=') ? hashText : `shot=${hashText}`);
const seedParam = Number(search.get('seed') ?? hash.get('seed'));
if (Number.isFinite(seedParam) && seedParam >= 1) state.seedBase = Math.floor(seedParam);
const shotName = search.get('shot') ?? hash.get('shot');
const shotMode = !!(shotName && SHOT_NAMES.includes(shotName));
if (shotMode) {
  stageShot(state, shotName);
  state.muted = true;
}

// ---- click edge detection + hover ----
let prevDown = false;
function pointerDesign() {
  const cw = canvas.clientWidth || 1280, ch = canvas.clientHeight || 900;
  return { x: (input.mouse.x / cw) * 1280, y: (input.mouse.y / ch) * 900 };
}

function activate(id) {
  sound.resume();
  sound.ui();
  if (id.startsWith('sortie:')) {
    state.sortieIndex = Number(id.slice(7));
    return;
  }
  switch (id) {
    case 'takeoff':
      state.screen = 'brief';
      state.modal = null;
      break;
    case 'fly':
      beginSortie(state, state.sortieIndex);
      break;
    case 'back':
      state.screen = 'title';
      break;
    case 'help':
      state.modal = 'help';
      break;
    case 'closehelp':
      state.modal = null;
      break;
    case 'resume':
      state.screen = 'play';
      state.view.pose = null;
      state.snap = true;
      break;
    case 'restart':
      state.modal = null;
      beginSortie(state, state.sortieIndex);
      break;
    case 'title':
      state.screen = 'title';
      state.modal = null;
      state.sortie = null;
      state.plane = null;
      state.view.titlePose = null;
      state.view.pose = null;
      state.snap = true;
      break;
    case 'next':
      state.sortieIndex = Math.min(SORTIES.length - 1, state.sortieIndex + 1);
      state.screen = 'brief';
      state.modal = null;
      state.view.titlePose = null;
      state.snap = true;
      break;
    default:
      break;
  }
}

function handleRingEvent(ev) {
  const sortie = state.sortie;
  const n = sortie.rings.length;
  sound.ring(ev.result);
  const sub = ev.last ? `LAST RING — RUNWAY ${sortie.runway.number} AHEAD · FINAL APPROACH` : `RING ${ev.index + 1} OF ${n}`;
  if (ev.result === 'centered') setMessage(state, 'DEAD CENTRE  +125', sub, '#ffe6a6', 2.2);
  else if (ev.result === 'hit') setMessage(state, 'RING THREADED  +100', sub, '#ffe6a6', 2.0);
  else setMessage(state, 'MISSED THE HOOP', `${sub} · KEEP FLYING`, '#ffb347', 2.2);
}

function handleEvents(events) {
  const sortie = state.sortie;
  const plane = state.plane;
  for (const ev of events) {
    switch (ev.type) {
      case 'ring':
        handleRingEvent(ev);
        break;
      case 'stall':
        sound.stalled();
        setMessage(state, 'STALL — EASE THE NOSE DOWN', 'ADD THROTTLE · SPEED IS LIFE', '#ff8a6c', 2.0);
        break;
      case 'engine-quit':
        setMessage(state, 'ENGINE OUT', 'GLIDE FOR THE FIELD — NOSE DOWN FOR SPEED', '#ffb347', 3.0);
        break;
      case 'touchdown':
        sound.touchdown(ev.sink);
        setMessage(
          state,
          `TOUCHDOWN  ·  ${ev.sink.toFixed(1)} M/S  ·  ${Math.round(ev.speed / KNOTS_TO_MS)} KT`,
          ev.sink > 3.0 ? 'FIRM ARRIVAL — BRAKE NOW (SPACE)' : 'HOLD HER STRAIGHT — SPACE TO BRAKE',
          ev.sink > 3.0 ? '#ffb347' : '#9ff3d8', 2.4,
        );
        break;
      case 'crashed':
        sound.crashed();
        setMessage(state, 'THE POST WENT DOWN', ev.reason.toUpperCase(), '#ff8a6c', 2.6);
        state.resultsClock = 0;
        state.pendingResults = 'crashed';
        break;
      case 'landed': {
        sound.landed();
        const idx = state.sortieIndex;
        state.campaign[idx] = sortie.score;
        state.scoreTotal = totalScore(state);
        state.unlocked = Math.max(state.unlocked, Math.min(SORTIES.length, idx + 2));
        if (state.scoreTotal > state.bestTotal) {
          state.bestTotal = state.scoreTotal;
        }
        saveProgress(state);
        setMessage(state, `POST DELIVERED  ·  ${sortie.landing.grade.toUpperCase()}  ·  ${sortie.score} PTS`, `LANDING QUALITY ${sortie.landing.quality}/100`, '#ffe6a6', 2.6);
        state.resultsClock = 0;
        state.pendingResults = 'landed';
        break;
      }
      default:
        break;
    }
  }
}

function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

function stepOnce(controls, dt) {
  const sortie = state.sortie;
  const plane = state.plane;
  const w = sortieWind(sortie);
  const env = { windX: w.x, windZ: w.z, runway: sortie.runway };
  const fl = stepFlight(plane, controls, dt, env);
  plane.pendingEvents = fl;
  const events = stepSortie(sortie, plane, dt);
  handleEvents(events);
}

function readControls() {
  let rollAxis = 0;
  if (input.isDown('rollLeft')) rollAxis -= 1;
  if (input.isDown('rollRight')) rollAxis += 1;
  let pitchAxis = 0;
  if (input.isDown('pitchUp')) pitchAxis += 1;
  if (input.isDown('pitchDown')) pitchAxis -= 1;
  let thrAxis = 0;
  if (input.isDown('throttleUp')) thrAxis += 1;
  if (input.isDown('throttleDown')) thrAxis -= 1;
  const wheel = input.takeWheel();
  if (wheel !== 0 && state.plane) {
    state.plane.throttleLever = clamp(state.plane.throttleLever - wheel * 0.035, 0, 1);
  }
  return {
    throttle: thrAxis,
    roll: clamp(rollAxis + input.drag.x, -1, 1),
    pitch: clamp(pitchAxis + input.drag.y, -1, 1),
    brake: input.isDown('brake'),
  };
}

function handleKeys() {
  if (input.wasTapped('mute')) {
    state.muted = !state.muted;
    sound.setMuted(state.muted);
  }
  const inFlight = state.screen === 'play' || state.screen === 'paused';
  if (input.wasTapped('view') && inFlight) {
    state.viewMode = state.viewMode === 'chase' ? 'cockpit' : 'chase';
    state.view.pose = null;
    state.snap = true;
  }
  if (input.wasTapped('pause')) {
    if (state.modal === 'help') state.modal = null;
    else if (state.screen === 'play') state.screen = 'paused';
    else if (state.screen === 'paused') { state.screen = 'play'; state.view.pose = null; state.snap = true; }
  }
  if (input.wasTapped('help')) {
    if (state.screen === 'title' || state.screen === 'paused' || state.screen === 'results') {
      state.modal = state.modal === 'help' ? null : 'help';
    } else if (state.screen === 'play' && state.hud) {
      state.hint = 12;
    }
  }
  if (input.wasTapped('confirm')) {
    if (state.modal === 'help') state.modal = null;
    else if (state.screen === 'title') { sound.resume(); state.screen = 'brief'; }
    else if (state.screen === 'brief') { sound.resume(); beginSortie(state, state.sortieIndex); }
    else if (state.screen === 'paused') { state.screen = 'play'; state.view.pose = null; state.snap = true; }
    else if (state.screen === 'results') {
      if (state.sortie.phase === PHASE.LANDED && state.sortieIndex < SORTIES.length - 1) {
        state.sortieIndex += 1;
        state.screen = 'brief';
        state.view.titlePose = null;
        state.snap = true;
      } else if (state.sortie.phase === PHASE.LANDED) {
        activate('title');
      } else {
        beginSortie(state, state.sortieIndex);
      }
    }
  }
  if (input.wasTapped('retry') && (inFlight || state.screen === 'results')) {
    state.modal = null;
    beginSortie(state, state.sortieIndex);
  }
}

function handlePointer() {
  const p = pointerDesign();
  state.pointer = p;
  const down = input.mouse.down;
  if (down && !prevDown && state.buttons && state.buttons.length) {
    const id = hitButton(state.buttons, p.x, p.y);
    if (id) activate(id);
  }
  prevDown = down;
}

function renderUi() {
  const helpOpen = state.modal === 'help';
  if (state.screen === 'title') {
    if (helpOpen) drawHelp(ctx, state.view.camera, state); else drawTitle(ctx, state.view.camera, state);
  } else if (state.screen === 'brief') {
    if (helpOpen) drawHelp(ctx, state.view.camera, state); else drawBriefing(ctx, state.view.camera, state);
  } else if (state.screen === 'paused') {
    if (helpOpen) drawHelp(ctx, state.view.camera, state); else drawPaused(ctx, state.view.camera, state);
  } else if (state.screen === 'results') {
    if (helpOpen) drawHelp(ctx, state.view.camera, state); else drawResults(ctx, state.view.camera, state);
  } else {
    state.buttons = [];
  }
}

// ---- main tick ----
let last = performance.now();
let shotFrames = 0;

function tick(nowMs) {
  const rawDt = Math.min(0.05, Math.max(0, (nowMs - last) / 1000));
  last = nowMs;
  const dt = rawDt > 0 ? rawDt : 1 / 60;
  state.frameDt = dt;

  if (!shotMode) {
    state.time += dt;
    handlePointer();
    handleKeys();

    if (state.screen === 'play') {
      state.hint = Math.max(0, state.hint - dt);
      if (!state.pendingResults) {
        const controls = readControls();
        let remaining = dt;
        while (remaining > 1e-5 && state.screen === 'play' && !state.pendingResults) {
          const step = Math.min(remaining, 1 / 50);
          stepOnce(controls, step);
          remaining -= step;
        }
        // low fuel callout, once per sortie
        if (!state.lowFuelCalled && state.plane && state.plane.fuel < 0.15 && state.plane.engineOn) {
          state.lowFuelCalled = true;
          setMessage(state, 'LOW FUEL', '15% — BRING HER HOME', '#ffb347', 2.6);
        }
      } else {
        state.resultsClock += dt;
        const delay = state.pendingResults === 'landed' ? 1.8 : 1.5;
        if (state.resultsClock >= delay) {
          state.screen = 'results';
          state.pendingResults = null;
          state.buttons = [];
        }
      }
    }
    input.endFrame(dt);
    sound.update(state.plane, state.screen === 'play' || state.screen === 'paused');
  }

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (state.screen === 'title' || state.screen === 'brief') {
    renderFrame(ctx, state);
    renderUi();
  } else if (state.screen === 'play') {
    state.buttons = [];
    renderFrame(ctx, state);
    renderUi();
  } else if (state.screen === 'paused' || state.screen === 'results') {
    renderFrame(ctx, state);
    renderUi();
  }
  ctx.restore();

  input.consumeTaps();

  // hidden status line for assistive tech
  if (statusEl && !shotMode) {
    const text = state.screen === 'play' && state.plane && state.sortie
      ? `Sortie ${state.sortieIndex + 1} ${state.sortie.def.name}. ${Math.round(state.plane.v / KNOTS_TO_MS)} knots, ${Math.round(state.plane.y * 3.28084)} feet, heading ${String(Math.round(((state.plane.heading * 180 / Math.PI) % 360 + 360) % 360)).padStart(3, '0')}.`
      : state.screen === 'title' ? 'Skyward Post — main menu.' : `Screen: ${state.screen}.`;
    if (text !== lastStatus) { lastStatus = text; statusEl.textContent = text; }
  }

  if (shotMode) {
    shotFrames += 1;
    if (shotFrames === 3) window.__shotReady = true;
  }
}

const statusEl = document.getElementById('status');
let lastStatus = '';

if (shotMode) {
  window.__shotReady = false;
  // staged frame: the normal loop paints it with the animation clock frozen, then flags ready
} else {
  // audio can only start on a gesture
  const unlockAudio = () => { sound.resume(); sound.setMuted(state.muted); };
  window.addEventListener('pointerdown', unlockAudio);
  window.addEventListener('keydown', unlockAudio);
  if (document.fonts && document.fonts.ready) document.fonts.ready.catch(() => {});
}
requestAnimationFrame(function loop(ts) {
  if (!last || last === ts || last > ts) last = ts;
  tick(ts);
  requestAnimationFrame(loop);
});

// expose a read-only handle for the screenshot harness and curious pilots
window.__skyward = {
  get state() { return state; },
  shot: shotName ?? null,
};
