// Session state: the progress saved between visits, starting a sortie, and the little message
// banner the HUD shows for radio callouts.

import { SORTIES } from './config.js';
import { createSortie, sortieSeed } from './world.js';
import { createAircraft } from './flight.js';
import { createViewState } from './render.js';

const STORE_KEY = 'skyward-post-progress-v1';

function clampInt(v, lo, hi) {
  return Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));
}

export function createState() {
  const state = {
    screen: 'title',          // title | brief | play | paused | results
    modal: null,              // 'help' | null
    viewMode: 'chase',        // chase | cockpit
    sortieIndex: 0,
    unlocked: 1,
    bestTotal: 0,
    campaign: new Array(SORTIES.length).fill(0),
    scoreTotal: 0,
    sortie: null,
    plane: null,
    time: 0,                  // animation clock (seconds)
    frameDt: 1 / 60,
    seedBase: 1,
    snap: false,
    hud: true,
    shot: null,
    muted: false,
    hint: 0,
    message: null,
    lastNextRing: -1,
    lowFuelCalled: false,
    resultsClock: 0,
    buttons: [],
    pointer: null,
    view: createViewState(),
  };
  loadProgress(state);
  return state;
}

export function loadProgress(state) {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (!raw) return;
    const p = JSON.parse(raw);
    state.unlocked = clampInt(p.unlocked ?? 1, 1, SORTIES.length);
    state.bestTotal = Math.max(0, Math.round(p.bestTotal) || 0);
  } catch { /* storage can be unavailable on file:// — the game just won't remember */ }
}

export function saveProgress(state) {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify({ unlocked: state.unlocked, bestTotal: state.bestTotal }));
  } catch { /* ignore */ }
}

export function totalScore(state) {
  return state.campaign.reduce((sum, v) => sum + (v || 0), 0);
}

/** Put a fresh aircraft on the start line of a sortie and cut to the flight screen. */
export function beginSortie(state, index) {
  const idx = clampInt(index, 0, SORTIES.length - 1);
  state.sortieIndex = idx;
  const seed = sortieSeed(idx) + (state.seedBase - 1) * 101;
  state.sortie = createSortie(idx, seed);
  state.plane = createAircraft(state.sortie, seed);
  state.campaign[idx] = 0;
  state.scoreTotal = totalScore(state);
  state.screen = 'play';
  state.modal = null;
  state.view.pose = null;
  state.view.titlePose = null;
  state.snap = true;
  state.hint = 10;
  state.resultsClock = 0;
  state.lastNextRing = 0;
  state.lowFuelCalled = false;
  setMessage(state, `SORTIE ${idx + 1} — ${state.sortie.def.name.toUpperCase()}`, 'THROTTLE UP (W)  ·  FOLLOW THE GOLD RINGS', '#ffe6a6', 3.6);
  return state;
}

export function setMessage(state, text, sub = '', color = '#ffe6a6', dur = 2.4) {
  state.message = { text, sub, color, start: state.time, until: state.time + dur };
}
