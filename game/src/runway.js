// Aerodrome: the marked runway (asphalt, centreline, threshold keys, runway number, aiming
// blocks), its lighting (edge lights, PAPI, sequenced approach lights), the windsock and the
// hangar and tower beside it. Drawn in the scene camera so every marking sits on the ground.

import { DEG } from './config.js';
import { project, projectPolygon, fillProjected, strokeProjected } from './camera.js';
import { drawGlowDot, drawBox3D } from './shapes3d.js';

function mix(a, b, t) { return a + (b - a) * t; }

function pave(c, hazeF) {
  const haze = [236, 176, 134];
  return `rgb(${Math.round(mix(c[0], haze[0], hazeF))},${Math.round(mix(c[1], haze[1], hazeF))},${Math.round(mix(c[2], haze[2], hazeF))})`;
}

/** Draw the runway and everything on it for one airport frame. */
export function drawRunway(ctx, cam, frame, opts = {}) {
  const { hazeF = 0, time = 0, wind = { toX: 0, toZ: 1 }, active = true } = opts;
  const { cx, cz, dir, right, length: L, width: W, headingDeg } = frame;
  const distCam = Math.hypot(cam.x - cx, cam.z - cz);
  if (distCam > 14000) return;
  const P = (along, lateral, y) => [
    cx + dir.x * along + right.x * lateral,
    y,
    cz + dir.z * along + right.z * lateral,
  ];
  const h = -L / 2;   // threshold along-coordinate

  // ---- paved surface: shoulder then asphalt ----
  fillProjected(ctx, cam, [P(h - 4, -W / 2 - 1.6, 0.05), P(-h + 4, -W / 2 - 1.6, 0.05), P(-h + 4, W / 2 + 1.6, 0.05), P(h - 4, W / 2 + 1.6, 0.05)], pave([116, 104, 92], hazeF));
  fillProjected(ctx, cam, [P(h, -W / 2, 0.09), P(-h, -W / 2, 0.09), P(-h, W / 2, 0.09), P(h, W / 2, 0.09)], pave([40, 45, 53], hazeF));

  // Warm sheen down the centre of the asphalt where the low sun catches it.
  fillProjected(ctx, cam, [P(h + 20, -W * 0.18, 0.10), P(-h - 20, -W * 0.18, 0.10), P(-h - 20, W * 0.18, 0.10), P(h + 20, W * 0.18, 0.10)], `rgba(255,196,140,${(0.10 * (1 - hazeF)).toFixed(3)})`);

  const paint = `rgba(250,242,224,${(0.94 - hazeF * 0.35).toFixed(3)})`;

  // ---- threshold piano keys ----
  const keyW = 1.45, keyGap = 1.15;
  const keysPerSide = 4;
  for (let side = -1; side <= 1; side += 2) {
    for (let k = 0; k < keysPerSide; k++) {
      const latCenter = side * (1.6 + keyGap + k * (keyW + keyGap) + keyW / 2);
      if (Math.abs(latCenter) + keyW / 2 > W / 2 - 0.8) continue;
      fillProjected(ctx, cam, [
        P(h + 0.6, latCenter - keyW / 2, 0.12), P(h + 22, latCenter - keyW / 2, 0.12),
        P(h + 22, latCenter + keyW / 2, 0.12), P(h + 0.6, latCenter + keyW / 2, 0.12),
      ], paint);
    }
  }

  // ---- centreline dashes ----
  for (let along = h + 34; along < -h - 24; along += 30) {
    fillProjected(ctx, cam, [
      P(along, -0.48, 0.12), P(along + 15, -0.48, 0.12), P(along + 15, 0.48, 0.12), P(along, 0.48, 0.12),
    ], paint);
  }

  // ---- aiming point blocks ----
  for (let side = -1; side <= 1; side += 2) {
    fillProjected(ctx, cam, [
      P(h + 150, side * 4.4 - 1.3, 0.12), P(h + 160, side * 4.4 - 1.3, 0.12),
      P(h + 160, side * 4.4 + 1.3, 0.12), P(h + 150, side * 4.4 + 1.3, 0.12),
    ], paint);
  }

  // ---- touchdown zone blocks ----
  for (let side = -1; side <= 1; side += 2) {
    fillProjected(ctx, cam, [
      P(h + 88, side * 4.5 - 0.9, 0.12), P(h + 97, side * 4.5 - 0.9, 0.12),
      P(h + 97, side * 4.5 + 0.9, 0.12), P(h + 88, side * 4.5 + 0.9, 0.12),
    ], paint);
  }

  // ---- the runway number, laid flat on the asphalt like paint ----
  drawRunwayNumber(ctx, cam, P, h + 62, frame.number, hazeF);

  // ---- lighting only on the active field ----
  if (active) {
    // Edge lights every 30 m down both sides.
    for (let along = h; along <= -h + 1; along += 30) {
      for (let side = -1; side <= 1; side += 2) {
        const p = project(cam, ...P(along, side * (W / 2 + 1.4), 0.9));
        if (p.behind) continue;
        if (p.x < -60 || p.x > cam.w + 60 || p.y < -60 || p.y > cam.h + 60) continue;
        const r = Math.min(3.2, Math.max(1.1, cam.focal * 0.9 / p.z));
        drawGlowDot(ctx, p.x, p.y, r, 'rgba(255,246,214,0.95)', 'rgba(255,184,92,0.55)', 0.9);
      }
    }
    // Threshold bar lights.
    for (let lat = -W / 2; lat <= W / 2 + 0.01; lat += W / 6) {
      const p = project(cam, ...P(h - 1.5, lat, 0.8));
      if (p.behind) continue;
      drawGlowDot(ctx, p.x, p.y, Math.min(3.4, Math.max(1.2, cam.focal * 1.0 / p.z)), 'rgba(210,255,220,0.95)', 'rgba(120,240,170,0.5)', 0.95);
    }

    // Sequenced approach lights marching in from the threshold.
    for (let i = 0; i < 12; i++) {
      const along = h - 34 - i * 30;
      const p = project(cam, ...P(along, 0, 0.9));
      if (p.behind || p.x < -80 || p.x > cam.w + 80) continue;
      const pulse = (i + Math.floor(time * 6)) % 4 === 0 ? 1 : 0.52;
      const r = Math.min(3.6, Math.max(1.3, cam.focal * 1.15 / p.z));
      drawGlowDot(ctx, p.x, p.y, r, `rgba(255,248,224,${(0.95 * pulse).toFixed(2)})`, `rgba(255,190,100,${(0.6 * pulse).toFixed(2)})`, 0.95);
    }
    // Crossbar at the approach end.
    const barAlong = h - 96;
    for (let lat = -6; lat <= 6.01; lat += 3) {
      const p = project(cam, ...P(barAlong, lat, 0.9));
      if (p.behind) continue;
      drawGlowDot(ctx, p.x, p.y, Math.min(3, Math.max(1.1, cam.focal * 0.95 / p.z)), 'rgba(255,248,224,0.92)', 'rgba(255,190,100,0.55)', 0.9);
    }

    // PAPI: four lights on the left of the strip. Two white over two red = on the glide path.
    const papiColours = [
      ['rgba(255,84,64,0.98)', 'rgba(255,70,50,0.55)'],
      ['rgba(255,84,64,0.98)', 'rgba(255,70,50,0.55)'],
      ['rgba(255,252,240,0.98)', 'rgba(255,210,150,0.55)'],
      ['rgba(255,252,240,0.98)', 'rgba(255,210,150,0.55)'],
    ];
    for (let k = 0; k < 4; k++) {
      const lat = -(W / 2 + 5.6 + k * 3.2);
      const p = project(cam, ...P(h + 64, lat, 1.1));
      if (p.behind) continue;
      const r = Math.min(3.0, Math.max(1.2, cam.focal * 1.0 / p.z));
      drawGlowDot(ctx, p.x, p.y, r, papiColours[k][0], papiColours[k][1], 1);
    }
  }

  // ---- aerodrome buildings & windsock ----
  if (distCam < 6500) {
    const yaw = -headingDeg * DEG;
    const B = (along, lateral) => [cx + dir.x * along + right.x * lateral, cz + dir.z * along + right.z * lateral];
    // Hangar on the right side, cream walls and a coral roof.
    if (distCam < 4200) {
      const [hx, hz] = B(h + 168, W / 2 + 30);
      drawBox3D(ctx, cam, {
        x: hx, z: hz, y0: 0, w: 28, d: 18, h: 8.5, yaw, wall: [226, 208, 180], roof: [196, 88, 60], hazeF,
        windows: [{ s: 0.5, t: 0.48, width: 0.46, height: 0.66, lit: false, wall: 0 }, { s: 0.5, t: 0.48, width: 0.46, height: 0.66, lit: false, wall: 2 }],
      });
      const [tx, tz] = B(h + 120, W / 2 + 16);
      drawBox3D(ctx, cam, {
        x: tx, z: tz, y0: 0, w: 6.5, d: 6.5, h: 6.5, yaw, wall: [232, 220, 198], roof: [44, 104, 112], hazeF,
        windows: [{ s: 0.5, t: 0.66, width: 0.5, height: 0.3, lit: true, wall: 0 }, { s: 0.5, t: 0.66, width: 0.5, height: 0.3, lit: true, wall: 2 }],
      });
      // Control cab on top of the tower.
      drawBox3D(ctx, cam, { x: tx, z: tz, y0: 6.5, w: 8.6, d: 8.6, h: 2.6, yaw, wall: [64, 128, 138], roof: [210, 196, 170], hazeF });
      // Fuel tanks.
      for (let k = 0; k < 2; k++) {
        const [fx, fz] = B(h + 138 + k * 11, W / 2 + 46);
        drawBox3D(ctx, cam, { x: fx, z: fz, y0: 0, w: 8, d: 8, h: 5.4, yaw, wall: [206, 198, 184], roof: [150, 142, 130], hazeF });
      }
      // Windsock.
      drawWindsock(ctx, cam, ...B(h + 72, W / 2 + 10), wind, hazeF);
    }
  }
}

function drawRunwayNumber(ctx, cam, P, along, number, hazeF) {
  const p0 = project(cam, ...P(along, 0, 0.14));
  const pr = project(cam, ...P(along, 6, 0.14));
  const pu = project(cam, ...P(along + 8, 0, 0.14));
  if (p0.behind || pr.behind || pu.behind || p0.z < 12) return;
  const rx = (pr.x - p0.x) / 6, ry = (pr.y - p0.y) / 6;    // screen vector per metre to the right
  const ux = (pu.x - p0.x) / 8, uy = (pu.y - p0.y) / 8;    // screen vector per metre down the runway
  // Local text space: 1 unit = 1/24 m across, 1/20 m along. Text "up" is along the runway.
  ctx.save();
  ctx.setTransform(rx / 26, ry / 26, -ux / 20, -uy / 20, p0.x, p0.y);
  ctx.font = '900 200px "DejaVu Sans", "Liberation Sans", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = `rgba(250,242,224,${(0.94 - hazeF * 0.35).toFixed(3)})`;
  ctx.fillText(number, 0, 0);
  ctx.restore();
}

function drawWindsock(ctx, cam, x, z, wind, hazeF) {
  const base = project(cam, x, 0, z);
  const top = project(cam, x, 6.6, z);
  if (base.behind || top.behind || base.z > 5000) return;
  const px = cam.focal / base.z;
  ctx.strokeStyle = 'rgba(40,36,34,0.9)';
  ctx.lineWidth = Math.max(1, px * 0.22);
  ctx.beginPath();
  ctx.moveTo(base.x, base.y);
  ctx.lineTo(top.x, top.y);
  ctx.stroke();
  // Sock streams downwind, drooping a little.
  const wl = Math.hypot(wind.toX, wind.toZ) || 1;
  const tx = x + (wind.toX / wl) * 3.6;
  const tz = z + (wind.toZ / wl) * 3.6;
  const end = project(cam, tx, 5.4, tz);
  if (end.behind) return;
  const r = Math.max(2, px * 0.55);
  const ang = Math.atan2(end.y - top.y, end.x - top.x);
  ctx.save();
  ctx.translate(top.x, top.y);
  ctx.rotate(ang);
  const len = Math.hypot(end.x - top.x, end.y - top.y);
  ctx.fillStyle = 'rgba(240,110,62,0.95)';
  ctx.beginPath();
  ctx.moveTo(0, -r); ctx.lineTo(len, -r * 0.55); ctx.lineTo(len, r * 0.55); ctx.lineTo(0, r);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(250,244,232,0.95)';
  ctx.beginPath();
  ctx.moveTo(len * 0.36, -r * 0.86); ctx.lineTo(len * 0.56, -r * 0.76); ctx.lineTo(len * 0.56, r * 0.76); ctx.lineTo(len * 0.36, r * 0.86);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
