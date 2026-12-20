// Screenshot + smoke-test harness for Skyward Post. Drives headless Chromium over raw CDP
// (Node's built-in WebSocket/fetch, no dependencies):
//
//   node tools/capture.mjs shots [outDir]     capture the four staged shots as PNG (then convert to JPEG)
//   node tools/capture.mjs play               interactive smoke test: title -> brief -> fly, keys, ring, pause
//
// Requires a static server on http://127.0.0.1:8099 (node serve.mjs) and /usr/bin/chromium.

import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.env.SKYWARD_URL || 'http://127.0.0.1:8099/game/';
const PORT = Number(process.env.CDP_PORT || 9333);
const CHROME = process.env.CHROMIUM || '/usr/bin/chromium';
const mode = process.argv[2] || 'shots';
const outDir = process.argv[3] || 'screenshots';
const SHOTS = ['title', 'chase', 'cockpit', 'landing'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const profile = `/tmp/skyward-cdp-${process.pid}`;
  rmSync(profile, { recursive: true, force: true });
  mkdirSync(profile, { recursive: true });
  const chrome = spawn(CHROME, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--mute-audio',
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-background-networking',
    '--force-device-scale-factor=1', '--window-size=1280,900',
    `--user-data-dir=${profile}`, `--remote-debugging-port=${PORT}`, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'ignore'], env: { ...process.env, TMPDIR: '/tmp' } });

  let version = null;
  for (let i = 0; i < 80 && !version; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (r.ok) version = await r.json();
    } catch { /* not up yet */ }
    if (!version) await sleep(150);
  }
  if (!version) throw new Error('chromium CDP did not come up');

  const created = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(created.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

  let nextId = 1;
  const pending = new Map();
  const consoleLines = [];
  const exceptions = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(`${msg.error.message}`)); else resolve(msg.result);
    } else if (msg.method === 'Runtime.consoleAPICalled') {
      consoleLines.push(`[${msg.params.type}] ` + msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
    } else if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      exceptions.push(`${d.text} ${d.exception?.description ?? ''} @${d.url ?? ''}:${d.lineNumber ?? ''}`);
    } else if (msg.method === 'Log.entryAdded') {
      const e = msg.params.entry;
      if (e.level === 'error') consoleLines.push(`[log:${e.level}] ${e.text} ${e.url ?? ''}`);
    }
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`eval failed: ${r.exceptionDetails.text} ${r.exceptionDetails.exception?.description ?? ''}`);
    return r.result.value;
  };
  const navigate = async (url) => {
    const loaded = new Promise((res) => {
      const prev = ws.onmessage;
      ws.onmessage = (ev) => {
        prev(ev);
        const m = JSON.parse(ev.data);
        if (m.method === 'Page.loadEventFired') { ws.onmessage = prev; res(); }
      };
    });
    await send('Page.navigate', { url });
    await Promise.race([loaded, sleep(8000)]);
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });

  let failed = false;

  if (mode === 'shots') {
    mkdirSync(outDir, { recursive: true });
    for (const name of SHOTS) {
      const t0 = Date.now();
      await navigate(`${BASE}?shot=${name}&seed=1`);
      let ready = false;
      for (let i = 0; i < 120 && !ready; i++) {
        ready = await evaluate('window.__shotReady === true').catch(() => false);
        if (!ready) await sleep(100);
      }
      if (!ready) { console.error(`shot ${name}: __shotReady never set`); failed = true; continue; }
      await sleep(120);
      const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      const file = join(outDir, `${name}.png`);
      writeFileSync(file, Buffer.from(shot.data, 'base64'));
      const state = await evaluate('JSON.stringify({screen:window.__skyward.state.screen, view:window.__skyward.state.viewMode})');
      console.log(`shot ${name}: ${file} (${Date.now() - t0} ms) state=${state}`);
    }
  } else if (mode === 'play') {
    await navigate(`${BASE}?seed=1`);
    await sleep(500);
    const errorsBefore = exceptions.length;
    const clickDesign = async (x, y) => {
      for (const type of ['mousePressed', 'mouseReleased']) {
        await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
        await sleep(40);
      }
    };
    const key = async (code, keyName, vk, holdMs = 60) => {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: keyName, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
      await sleep(holdMs);
      await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: keyName, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
    };
    const st = () => evaluate(`(() => { const s = window.__skyward.state; return JSON.stringify({screen:s.screen, modal:s.modal, view:s.viewMode, idx:s.sortieIndex, buttons:(s.buttons||[]).map(b=>b.id), v:s.plane?+s.plane.v.toFixed(2):null, thr:s.plane?+s.plane.throttleLever.toFixed(2):null, y:s.plane?+s.plane.y.toFixed(1):null, hdg:s.plane?+(s.plane.heading*180/Math.PI).toFixed(1):null, nextRing:s.sortie?s.sortie.nextRing:null, ringsHit:s.sortie?s.sortie.ringsHit:null, time:s.sortie?+s.sortie.time.toFixed(1):null, phase:s.sortie?s.sortie.phase:null, message:s.message?s.message.text:null}); })()`);

    console.log('title:', await st());
    // click "Take off" on the title card (design coords)
    await clickDesign(648 + 42 + 143, 56 + 788 - 78 + 24);
    await sleep(250);
    console.log('after click takeoff:', await st());
    // click "Roll onto the runway" on the briefing card
    await clickDesign(68 + 210 + 183, 170 + 560 - 76 + 23);
    await sleep(300);
    console.log('after click fly:', await st());
    // fly straight with throttle up for 1.5 s
    await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyW', key: 'w', windowsVirtualKeyCode: 87 });
    await sleep(1500);
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyW', key: 'w', windowsVirtualKeyCode: 87 });
    console.log('after 1.5s W:', await st());
    // bank right
    await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyD', key: 'd', windowsVirtualKeyCode: 68 });
    await sleep(700);
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyD', key: 'd', windowsVirtualKeyCode: 68 });
    console.log('after 0.7s D:', await st());
    // toggle view
    await key('KeyV', 'v', 86);
    await sleep(250);
    console.log('after V:', await st());
    await key('KeyV', 'v', 86);
    await sleep(150);
    // pause / resume
    await key('KeyP', 'p', 80);
    await sleep(200);
    console.log('after P:', await st());
    await key('KeyP', 'p', 80);
    await sleep(200);
    console.log('after P again:', await st());
    // put the aircraft right in front of ring 2 and let the next frames thread it
    await evaluate(`(() => { const s = window.__skyward.state; const r = s.sortie.rings[s.sortie.nextRing]; const p = s.plane;
      p.x = r.x - r.dirx * 3; p.z = r.z - r.dirz * 3; p.y = r.alt; p.heading = Math.atan2(r.dirx, r.dirz); p.pitch = 0; p.roll = 0; p.v = 55; p.gx = 55*r.dirx; p.gz = 55*r.dirz; return s.sortie.nextRing; })()`);
    await sleep(400);
    console.log('after ring pass:', await st());
    // pause, open help, close, resume, restart
    await key('KeyH', 'h', 72);
    await sleep(200);
    console.log('after H (in flight):', await st());
    await key('KeyR', 'r', 82);
    await sleep(300);
    console.log('after R (restart):', await st());
    // sound/audio is muted in headless (no device) — just make sure M toggles without error
    await key('KeyM', 'm', 77);
    await sleep(120);
    console.log('after M:', await st());
    console.log('exceptions:', exceptions.length - errorsBefore, exceptions.slice(errorsBefore));
  } else if (mode === 'land') {
    // start a flight, teleport onto short final for runway 02, and land it with brakes held
    await navigate(`${BASE}?seed=1`);
    await sleep(400);
    const clickDesign = async (x, y) => {
      for (const type of ['mousePressed', 'mouseReleased']) {
        await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
        await sleep(40);
      }
    };
    await clickDesign(648 + 42 + 143, 56 + 788 - 78 + 24);
    await sleep(200);
    await clickDesign(68 + 210 + 183, 170 + 560 - 76 + 23);
    await sleep(300);
    await evaluate(`(() => { const s = window.__skyward.state; const r = s.sortie.runway; const p = s.plane;
      const dx = r.dir.x, dz = r.dir.z, rx = r.right.x, rz = r.right.z;
      const along = -70, lat = 1.5;
      p.x = r.cx + dx * along + rx * lat; p.z = r.cz + dz * along + rz * lat; p.y = 4.4;
      p.heading = r.headingDeg * Math.PI / 180; p.pitch = -0.085; p.roll = 0; p.v = 31; p.vs = -1.8;
      p.throttleLever = 0.10; p.throttle = 0.10; p.gx = 31 * dx; p.gz = 31 * dz;
      for (let i = 0; i < s.sortie.rings.length; i++) { s.sortie.nextRing = i + 1; s.sortie.rings[i].result = 'hit'; s.sortie.ringsHit++; s.sortie.ringPoints += 100; }
      s.sortie.rings[0].result = 'centered'; s.sortie.ringsCentered = 1; s.sortie.ringPoints += 25;
      window.__landHelper = setInterval(() => { const q = window.__skyward.state.plane; if (q && !q.onGround && !q.crashed) { q.pitch = -0.085; q.roll = 0; q.heading = r.headingDeg * Math.PI / 180; } }, 30);
      return 'teleported'; })()`);
    await sleep(200);
    // hold space (brakes) for the rollout
    await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Space', key: ' ', windowsVirtualKeyCode: 32 });
    let st = '';
    for (let i = 0; i < 60; i++) {
      st = await evaluate(`(() => { const s = window.__skyward.state; const p = s.plane; return JSON.stringify({screen:s.screen, phase:s.sortie.phase, msg:s.message?s.message.text:null, v:p?+p.v.toFixed(1):null, y:p?+p.y.toFixed(2):null, ground:p?!!p.onGround:null, score:s.sortie.score, bd:s.sortie.breakdown?{q:s.sortie.landing.quality,grade:s.sortie.landing.grade,parts:s.sortie.landing.parts,score:s.sortie.score,breakdown:s.sortie.breakdown}:null, buttons:s.buttons.map(b=>b.id)}); })()`);
      if (st.includes('"screen":"results"')) break;
      await sleep(250);
    }
    await evaluate('clearInterval(window.__landHelper)');
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Space', key: ' ', windowsVirtualKeyCode: 32 });
    console.log('landing:', st);
    await sleep(300);
    // click "Next sortie" on the results card and confirm the briefing for sortie 2 opens
    const nextId = await evaluate(`(() => { const s = window.__skyward.state; const b = s.buttons.find(b => b.id === 'next' || b.id === 'title'); return b ? b.id + ':' + Math.round(b.x + b.w/2) + ':' + Math.round(b.y + b.h/2) : 'none'; })()`);
    console.log('results primary button:', nextId);
    if (nextId.startsWith('next:')) {
      const [, bx, by] = nextId.split(':');
      await clickDesign(Number(bx), Number(by));
      await sleep(300);
      console.log('after next:', await evaluate(`JSON.stringify({screen:window.__skyward.state.screen, idx:window.__skyward.state.sortieIndex, unlocked:window.__skyward.state.unlocked, best:window.__skyward.state.bestTotal})`));
      const flyBtn = await evaluate(`(() => { const b = window.__skyward.state.buttons.find(b => b.id === 'fly'); return b ? Math.round(b.x + b.w/2) + ':' + Math.round(b.y + b.h/2) : 'none'; })()`);
      if (flyBtn !== 'none') {
        const [fx, fy] = flyBtn.split(':');
        await clickDesign(Number(fx), Number(fy));
        await sleep(400);
        console.log('sortie 2 started:', await evaluate(`JSON.stringify({screen:window.__skyward.state.screen, idx:window.__skyward.state.sortieIndex, sortie:window.__skyward.state.sortie.def.name, fuel:window.__skyward.state.plane.fuel, wind:window.__skyward.state.sortie.wind.knots})`));
      }
    }
    console.log('exceptions:', exceptions.length, exceptions.slice(0, 4));
  }

  console.log('console lines:', consoleLines.filter((l) => !l.includes('Download the React')).slice(0, 12));
  console.log('exceptions total:', exceptions.length, exceptions.slice(0, 6));
  ws.close();
  chrome.kill('SIGKILL');
  rmSync(profile, { recursive: true, force: true });
  if (failed || exceptions.length) process.exitCode = 1;
}

main().catch((err) => { console.error('capture failed:', err); process.exit(1); });
