// Golden-hour backdrop: graded sky, a low sun with halo, long lit cloud bars, and a sea that
// runs from peach at the horizon to deep harbour teal below, with a glitter path under the sun.

import { DEG, SUN } from './config.js';
import { project, horizonPoints, sunVector } from './camera.js';
import { createRandom } from './random.js';

const CLOUDS = buildClouds();
const WAVES = buildWaves();
const SUN_DIR = sunVector(SUN);

function buildClouds() {
  const rng = createRandom(4242);
  const bars = [];
  // A few fixed cloud streets, mostly around the sun's quarter of the sky, plus scattered ones.
  const anchors = [300, 318, 334, 344, 356, 6, 18, 34, 56, 78, 104, 138, 176, 214, 246, 280];
  for (const az of anchors) {
    bars.push({
      az: az + rng.range(-5, 5),
      el: rng.range(2.6, 10.5),
      width: rng.range(9, 26),
      segments: rng.int(4, 7),
      tall: rng.range(0.22, 0.42),
      seed: rng.next() * 10,
    });
  }
  return bars;
}

function buildWaves() {
  const rng = createRandom(9091);
  const list = [];
  for (let i = 0; i < 150; i++) {
    list.push({
      u: rng.next(),
      v: rng.next(),
      len: rng.range(0.015, 0.085),
      alpha: rng.range(0.05, 0.18),
      phase: rng.next() * 6.28,
      warm: rng.next(),
    });
  }
  return list;
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

/** Screen y of the horizon at pixel column x. */
export function horizonYAt(cam, x) {
  const hp = horizonPoints(cam);
  const dx = hp.right.x - hp.left.x || 1;
  const t = (x - hp.left.x) / dx;
  return hp.left.y + (hp.right.y - hp.left.y) * t;
}

/** Screen position of the sun and how squarely the camera faces it. */
export function sunOnScreen(cam) {
  const D = 60000;
  const p = project(cam, cam.x + SUN_DIR.x * D, cam.y + SUN_DIR.y * D, cam.z + SUN_DIR.z * D);
  return p;
}

/** The whole backdrop: sky, sun, clouds, sea. Call before islands and aircraft. */
export function drawSkyAndSea(ctx, cam, time) {
  const W = cam.w, H = cam.h;
  const hp = horizonPoints(cam);
  const hyLeft = hp.left.y;
  const yAt = (x) => hp.left.y + (hp.right.y - hp.left.y) * ((x - hp.left.x) / ((hp.right.x - hp.left.x) || 1));
  const hyMid = clamp(yAt(W * 0.5), -H * 0.6, H * 1.25);

  // ---- sky gradient, top of screen down to just below the horizon ----
  const skyBottom = Math.max(hyMid + 30, 40);
  const sky = ctx.createLinearGradient(0, Math.min(0, skyBottom - H * 1.15), 0, skyBottom);
  sky.addColorStop(0.00, '#143354');
  sky.addColorStop(0.26, '#2f5c82');
  sky.addColorStop(0.48, '#6e8098');
  sky.addColorStop(0.66, '#c08e7e');
  sky.addColorStop(0.80, '#f0a468');
  sky.addColorStop(0.92, '#ffc57e');
  sky.addColorStop(1.00, '#ffe2a8');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // ---- sun glow and disc ----
  const sun = sunOnScreen(cam);
  let sunVisible = false;
  let sunX = W * 0.5;
  let sunY = hyMid;
  if (!sun.behind) {
    sunX = sun.x; sunY = sun.y;
    sunVisible = sunX > -420 && sunX < W + 420 && sunY > -420 && sunY < H + 420;
  }
  const facing = !sun.behind ? clamp(1 - Math.hypot(sunX - W * 0.5, sunY - H * 0.5) / (W * 1.15), 0, 1) : 0;

  if (sunVisible) {
    const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 560);
    glow.addColorStop(0.00, 'rgba(255,236,190,0.92)');
    glow.addColorStop(0.07, 'rgba(255,205,128,0.72)');
    glow.addColorStop(0.22, 'rgba(255,164,96,0.36)');
    glow.addColorStop(0.55, 'rgba(240,120,84,0.13)');
    glow.addColorStop(1.00, 'rgba(240,120,84,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - 580, sunY - 580, 1160, 1160);

    // Broad warm wash along the horizon under the sun.
    const wash = ctx.createLinearGradient(sunX - 620, 0, sunX + 620, 0);
    wash.addColorStop(0, 'rgba(255,190,120,0)');
    wash.addColorStop(0.5, 'rgba(255,196,124,0.34)');
    wash.addColorStop(1, 'rgba(255,190,120,0)');
    ctx.fillStyle = wash;
    ctx.fillRect(sunX - 620, hyMid - 130, 1240, 260);

    // The disc itself: a soft-edged golden coin.
    const disc = ctx.createRadialGradient(sunX, sunY, 2, sunX, sunY, 46);
    disc.addColorStop(0.00, '#fffdf0');
    disc.addColorStop(0.55, '#ffeebc');
    disc.addColorStop(0.86, 'rgba(255,214,140,0.92)');
    disc.addColorStop(1.00, 'rgba(255,200,120,0)');
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 46, 0, Math.PI * 2);
    ctx.fill();
  }

  // ---- cloud bars, lit by the low sun ----
  drawCloudBars(ctx, cam, time, sunVisible ? sunX : 0, sunVisible ? sunY : 0, facing);

  // ---- haze band along the horizon ----
  const haze = ctx.createLinearGradient(0, hyMid - 70, 0, hyMid + 46);
  haze.addColorStop(0.0, 'rgba(255,190,130,0)');
  haze.addColorStop(0.55, 'rgba(255,198,140,0.42)');
  haze.addColorStop(1.0, 'rgba(255,206,150,0.10)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, hyMid - 70, W, 116);

  // ---- sea: polygon below the horizon line ----
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-20, yAt(-20));
  ctx.lineTo(W + 20, yAt(W + 20));
  ctx.lineTo(W + 20, H + 20);
  ctx.lineTo(-20, H + 20);
  ctx.closePath();
  ctx.clip();

  const seaTop = hyMid;
  const sea = ctx.createLinearGradient(0, seaTop, 0, Math.max(H, seaTop + 40));
  sea.addColorStop(0.00, '#f3b680');
  sea.addColorStop(0.045, '#dd9c79');
  sea.addColorStop(0.13, '#9b8382');
  sea.addColorStop(0.27, '#4c7584');
  sea.addColorStop(0.55, '#24566b');
  sea.addColorStop(1.00, '#0d2a3b');
  ctx.fillStyle = sea;
  ctx.fillRect(-20, yAt(-20) - 1, W + 40, H - yAt(-20) + 220);

  // Warm reflection wedge under the sun.
  if (sunVisible) {
    const column = ctx.createLinearGradient(0, seaTop, 0, H);
    column.addColorStop(0, 'rgba(255,196,124,0.55)');
    column.addColorStop(0.35, 'rgba(255,170,100,0.16)');
    column.addColorStop(1, 'rgba(255,150,90,0.02)');
    ctx.fillStyle = column;
    ctx.beginPath();
    ctx.moveTo(sunX - 40, seaTop - 2);
    ctx.lineTo(sunX + 40, seaTop - 2);
    ctx.lineTo(sunX + 230, H + 20);
    ctx.lineTo(sunX - 230, H + 20);
    ctx.closePath();
    ctx.fill();

    // Glitter dashes down the sun path.
    const rows = 54;
    for (let i = 0; i < rows; i++) {
      const t = (i + 0.5) / rows;
      const y = seaTop + Math.pow(t, 1.45) * (H - seaTop) * 1.04;
      const spread = 16 + t * 170;
      const drift = Math.sin(time * 0.9 + i * 1.7) * (8 + t * 26);
      const w = (10 + t * 96) * (0.55 + 0.45 * Math.sin(i * 2.3 + time * 1.3) ** 2);
      const a = (0.62 - 0.44 * t) * (0.75 + 0.25 * Math.sin(time * 2.1 + i));
      ctx.fillStyle = `rgba(255,224,164,${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(sunX + drift, y, w, Math.max(1.2, 1.4 + t * 2.6), 0, 0, Math.PI * 2);
      ctx.fill();
      if (spread > 60 && i % 3 === 0) {
        ctx.fillStyle = `rgba(255,206,140,${(a * 0.5).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(sunX - spread * 0.55 + drift * 0.5, y + 3 + t * 6, w * 0.42, 1.2 + t * 1.2, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Long ocean swell lines across the whole sea, drifting gently.
  for (const w of WAVES) {
    const x = ((w.u + time * 0.0016 * (0.4 + w.v)) % 1) * W;
    const top = yAt(x) + 4;
    if (top > H) continue;
    const t = Math.pow(w.v, 1.55);
    const y = top + t * (H - top);
    const len = (w.len * W) * (0.35 + t * 1.4);
    const breathe = 0.6 + 0.4 * Math.sin(time * 0.8 + w.phase);
    const base = w.warm > 0.55 ? [255, 214, 160] : [196, 226, 232];
    const a = w.alpha * breathe * (0.45 + 0.55 * t);
    ctx.strokeStyle = `rgba(${base[0]},${base[1]},${base[2]},${a.toFixed(3)})`;
    ctx.lineWidth = 1 + t * 2.1;
    ctx.beginPath();
    ctx.moveTo(x - len * 0.5, y);
    ctx.quadraticCurveTo(x, y - 1.4 - t * 2.2, x + len * 0.5, y);
    ctx.stroke();
  }

  ctx.restore();
}

function drawCloudBars(ctx, cam, time, sunX, sunY, facing) {
  const D = 60000;
  const items = [];
  for (const c of CLOUDS) {
    const az = c.az * DEG;
    const el = (c.el + Math.sin(time * 0.03 + c.seed) * 0.25) * DEG;
    const dirX = Math.sin(az) * Math.cos(el);
    const dirZ = Math.cos(az) * Math.cos(el);
    const dirY = Math.sin(el);
    const p = project(cam, cam.x + dirX * D, cam.y + dirY * D, cam.z + dirZ * D);
    if (p.behind) continue;
    if (p.x < -300 || p.x > cam.w + 300 || p.y < -200 || p.y > cam.h * 0.85) continue;
    const angularDist = Math.abs(((c.az - 356 + 540) % 360) - 180);
    items.push({ c, p, dirX, dirY, dirZ, glow: Math.max(0, 1 - angularDist / 75) });
  }
  items.sort((a, b) => a.glow - b.glow);
  for (const it of items) {
    const { c, p, glow } = it;
    const radX = cam.focal * c.width * DEG * 0.5;
    const radY = radX * c.tall;
    const bright = 0.35 + 0.65 * glow;
    ctx.save();
    for (let k = 0; k < c.segments; k++) {
      const t = c.segments === 1 ? 0 : k / (c.segments - 1) - 0.5;
      const cx = p.x + t * radX * 1.7;
      const cy = p.y - Math.cos(t * Math.PI) * radY * 0.35 + ((k * 7 + c.seed) % 3 - 1) * radY * 0.12;
      const rx = radX * (0.42 + 0.2 * Math.sin(k * 1.9 + c.seed));
      const ry = radY * (0.62 + 0.28 * Math.cos(k * 1.3 + c.seed));
      // warm lit top
      const top = ctx.createLinearGradient(0, cy - ry, 0, cy + ry);
      top.addColorStop(0.0, `rgba(${Math.round(255)},${Math.round(196 + 24 * glow)},${Math.round(150 + 30 * glow)},${(0.62 * bright).toFixed(3)})`);
      top.addColorStop(0.55, `rgba(${Math.round(198 + 30 * glow)},${Math.round(138 + 20 * glow)},${Math.round(132 + 8 * glow)},${(0.5 * bright).toFixed(3)})`);
      top.addColorStop(1.0, `rgba(122,106,134,${(0.46 * bright).toFixed(3)})`);
      ctx.fillStyle = top;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // thin dark underside to seat the bar against the bright sky
    ctx.fillStyle = `rgba(96,86,120,${(0.26 * bright).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + radY * 0.52, radX * 1.5, radY * 0.26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
