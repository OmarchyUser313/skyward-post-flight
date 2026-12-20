// The island chain: radial terrain meshes baked with golden-hour lighting and aerial haze, a
// surf line around every coast, and the landmarks that make each island recognisable from the
// air (lighthouse, village, dock, windsock, palm groves, the smoking cone of Cinder Cay).

import { ISLANDS, SUN, DEG, coastlineRadius, islandHeightAt, distanceToRunway } from './config.js';
import { project, projectPolygon, toCamera, clipNear, projectCamera, sunVector, NEAR_PLANE } from './camera.js';
import { createRandom, hashString } from './random.js';
import { drawBox3D, drawGlowDot } from './shapes3d.js';
import { drawRunway } from './runway.js';

const ANG_SEGMENTS = 36;
const RAD_RINGS = 10;
const HAZE = [240, 176, 134];
const LIGHT = sunVector({ fromDeg: SUN.fromDeg, elevationDeg: 30 });

export const SCENERY = {};

function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
function mix(a, b, t) { return a + (b - a) * t; }
function mixRgb(c, haze, f) { return `rgb(${Math.round(mix(c[0], haze[0], f))},${Math.round(mix(c[1], haze[1], f))},${Math.round(mix(c[2], haze[2], f))})`; }
function rgbStr(c) { return `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`; }

// ---- terrain colour: elevation bands, slope rock, a volcanic cone, and low golden sun ----
function bakeQuadColour(isl, x, z, h, peakH, outer) {
  let base;
  const f = peakH > 0 ? h / peakH : 0;
  let lava = false;
  if (outer || h < 2.0) base = [230, 198, 146];
  else if (isl.volcano) {
    if (f > 0.6) base = [82, 70, 68];
    else if (f > 0.3) base = [104, 96, 76];
    else base = [122, 126, 74];
    if (Math.hypot(x - isl.x, z - isl.z) < 36 && f > 0.78) { base = [236, 116, 52]; lava = true; }
  } else if (f < 0.28) base = [134, 142, 74];
  else if (f < 0.62) base = [98, 120, 62];
  else base = [122, 110, 68];

  const e = 2.4;
  const hx = (islandHeightAt(isl, x + e, z) - islandHeightAt(isl, x - e, z)) / (2 * e);
  const hz = (islandHeightAt(isl, x, z + e) - islandHeightAt(isl, x, z - e)) / (2 * e);
  const inv = 1 / Math.hypot(hx, 1, hz);
  const lambert = clamp((-hx * LIGHT.x + LIGHT.y - hz * LIGHT.z) * inv, 0, 1);
  const slope = Math.hypot(hx, hz);
  if (slope > 0.68 && !outer && !lava) base = [mix(base[0], 132, 0.55), mix(base[1], 120, 0.55), mix(base[2], 104, 0.55)];

  const lit = 0.42 + 0.80 * lambert;
  const r = clamp(base[0] * lit + 16 * lambert, 0, 255);
  const g = clamp(base[1] * lit + 8 * lambert, 0, 255);
  const b = clamp(base[2] * lit + 3 * lambert, 0, 255);
  return [r, g, b];
}

function buildMesh(isl) {
  const peakH = Math.max(6, isl.hills.reduce((sum, hill) => sum + hill.h, 0));
  const grid = [];
  for (let j = 0; j <= ANG_SEGMENTS; j++) {
    const theta = ((j % ANG_SEGMENTS) / ANG_SEGMENTS) * Math.PI * 2;
    const coastR = coastlineRadius(isl, theta);
    const column = [];
    for (let i = 0; i <= RAD_RINGS; i++) {
      const r = (coastR * i) / RAD_RINGS;
      const x = isl.x + Math.sin(theta) * r;
      const z = isl.z + Math.cos(theta) * r;
      const h = islandHeightAt(isl, x, z);
      column.push({ x, z, h });
    }
    grid.push(column);
  }
  const quads = [];
  for (let j = 0; j < ANG_SEGMENTS; j++) {
    for (let i = 0; i < RAD_RINGS; i++) {
      const a = grid[j][i], b = grid[j + 1][i], c = grid[j + 1][i + 1], d = grid[j][i + 1];
      const maxH = Math.max(a.h, b.h, c.h, d.h);
      if (maxH < 0.05) continue;    // lagoon water in the atoll
      const outer = i >= RAD_RINGS - 1 || maxH < 1.8;
      const cx = (a.x + b.x + c.x + d.x) / 4;
      const cz = (a.z + b.z + c.z + d.z) / 4;
      const ch = (a.h + b.h + c.h + d.h) / 4;
      const rgb = bakeQuadColour(isl, cx, cz, ch, peakH, outer);
      quads.push({
        pts: [[a.x, a.h, a.z], [b.x, b.h, b.z], [c.x, c.h, c.z], [d.x, d.h, d.z]],
        cx, cz, r: rgb[0], g: rgb[1], b: rgb[2],
      });
    }
  }
  // Coastline loop for the surf line and sand underpaint.
  const coast = [];
  const coastN = 72;
  for (let k = 0; k < coastN; k++) {
    const theta = (k / coastN) * Math.PI * 2;
    const coastR = coastlineRadius(isl, theta);
    coast.push([isl.x + Math.sin(theta) * coastR, 0.25, isl.z + Math.cos(theta) * coastR]);
  }
  return { quads, coast, peakH };
}

function buildProps(isl) {
  const rng = createRandom(hashString(isl.id));
  const props = [];
  const village = isl.village ? [isl.x + isl.village.dx, isl.z + isl.village.dz] : null;
  const light = isl.lighthouse ? [isl.x + isl.lighthouse.dx, isl.z + isl.lighthouse.dz] : null;

  // Trees, kept off the runway strip, the village square and the lighthouse rock.
  let placed = 0, tries = 0;
  while (placed < isl.treeCount && tries < isl.treeCount * 40) {
    tries++;
    const theta = rng.next() * Math.PI * 2;
    const rr = Math.sqrt(rng.next()) * coastlineRadius(isl, theta) * 0.93;
    const x = isl.x + Math.sin(theta) * rr;
    const z = isl.z + Math.cos(theta) * rr;
    const h = islandHeightAt(isl, x, z);
    if (h < 2.6) continue;
    if (isl.atoll && rr < (isl.lagoon ?? 0) + 26) continue;
    if (isl.runway && distanceToRunway(isl, x, z) < (isl.runway.clear ?? 26) + 24) continue;
    if (village && Math.hypot(x - village[0], z - village[1]) < 48) continue;
    if (light && Math.hypot(x - light[0], z - light[1]) < 18) continue;
    const palm = isl.palms ? rng.next() < 0.78 : rng.next() < 0.08;
    const size = palm ? rng.range(7.5, 11.5) : rng.range(6.5, 11);
    props.push({ kind: 'tree', x, z, y: h, size, palm, tint: rng.next() });
    placed++;
  }

  // Village houses clustered around the village mark.
  if (village) {
    const roofs = [[196, 88, 60], [52, 110, 116], [104, 98, 106], [214, 128, 70]];
    const n = isl.village.count;
    let made = 0, attempts = 0;
    while (made < n && attempts < n * 30) {
      attempts++;
      const ang = rng.next() * Math.PI * 2;
      const rad = 8 + Math.sqrt(rng.next()) * 44;
      const x = village[0] + Math.sin(ang) * rad;
      const z = village[1] + Math.cos(ang) * rad;
      const h = islandHeightAt(isl, x, z);
      if (h < 1.2) continue;
      if (isl.runway && distanceToRunway(isl, x, z) < (isl.runway.clear ?? 26) + 14) continue;
      props.push({
        kind: 'house', x, z, y: h,
        w: rng.range(5.5, 8.5), d: rng.range(4.5, 6.8), hgt: rng.range(2.8, 4.4),
        rot: rng.range(-0.6, 0.6), roof: roofs[rng.int(0, roofs.length - 1)], lit: rng.next() < 0.72,
      });
      made++;
    }
  }

  if (light) {
    const h = islandHeightAt(isl, light[0], light[1]);
    props.push({ kind: 'lighthouse', x: light[0], z: light[1], y: h, height: 25, seed: rng.next() * 6.28 });
  }
  if (isl.dock) {
    props.push({
      kind: 'dock', x: isl.x + isl.dock.dx, z: isl.z + isl.dock.dz,
      ang: Math.atan2(isl.dock.dx, isl.dock.dz),
    });
  }
  if (isl.volcano) {
    const topH = islandHeightAt(isl, isl.x, isl.z);
    for (let k = 0; k < 6; k++) props.push({ kind: 'smoke', x: isl.x, z: isl.z, y: topH + 10 + k * 20, r: 12 + k * 7, phase: k * 0.9 });
  }
  return props;
}

/** Build meshes and props for every island once at startup. */
export function initScenery() {
  for (const isl of ISLANDS) {
    const { quads, coast, peakH } = buildMesh(isl);
    SCENERY[isl.id] = { quads, coast, peakH, props: buildProps(isl) };
  }
}

/** Draw every visible island far to near; opts: { activeIslandId, wind, time }. */
export function drawIslands(ctx, cam, time, opts = {}) {
  const order = ISLANDS.map((isl) => ({ isl, d: Math.hypot(isl.x - cam.x, isl.z - cam.z) })).sort((a, b) => b.d - a.d);
  const halfFov = Math.atan((cam.w * 0.62) / cam.focal);
  for (const { isl, d } of order) {
    if (d > 17000) continue;
    const bearing = Math.atan2(isl.x - cam.x, isl.z - cam.z);
    const rel = Math.abs(Math.atan2(Math.sin(bearing - cam.heading), Math.cos(bearing - cam.heading)));
    const angularRadius = Math.atan2(isl.radius * 1.3, Math.max(d, 1));
    if (rel > halfFov + angularRadius + 0.15) continue;
    drawIsland(ctx, cam, time, isl, d, opts);
  }
}

function drawIsland(ctx, cam, time, isl, dist, opts) {
  const sc = SCENERY[isl.id];
  const hazeF = clamp((dist - 1600) / 11000, 0, 0.72);
  const foamW = clamp((cam.focal * 5.5) / Math.max(dist, 40), 1.1, 6.5);

  // ---- surf line and sand underpaint ----
  const coastPoly = projectPolygon(cam, sc.coast);
  if (coastPoly.length >= 3) {
    ctx.beginPath();
    ctx.moveTo(coastPoly[0].x, coastPoly[0].y);
    for (let i = 1; i < coastPoly.length; i++) ctx.lineTo(coastPoly[i].x, coastPoly[i].y);
    ctx.closePath();
    if (!isl.atoll) {
      ctx.fillStyle = mixRgb([232, 202, 152], HAZE, hazeF);
      ctx.fill();
    }
    ctx.strokeStyle = `rgba(255,246,230,${(0.58 * (1 - hazeF * 0.5)).toFixed(3)})`;
    ctx.lineWidth = foamW;
    ctx.stroke();
    if (dist < 4000) {
      ctx.strokeStyle = `rgba(255,232,200,${(0.26 * (1 - hazeF)).toFixed(3)})`;
      ctx.lineWidth = foamW * 2.4;
      ctx.stroke();
    }
  }

  // ---- terrain mesh, far quads first ----
  const quads = sc.quads;
  const visible = [];
  for (let i = 0; i < quads.length; i++) {
    const q = quads[i];
    const dx = q.cx - cam.x, dz = q.cz - cam.z;
    visible.push({ q, d: dx * dx + dz * dz });
  }
  visible.sort((a, b) => b.d - a.d);

  for (let i = 0; i < visible.length; i++) {
    const q = visible[i].q;
    // Quick reject when the whole quad is behind the camera.
    let front = 0;
    for (let k = 0; k < 4; k++) {
      const p = q.pts[k];
      const c = toCamera(cam, p[0], p[1], p[2]);
      if (c.z > NEAR_PLANE) front++;
    }
    if (front === 0) continue;
    let poly;
    if (front === 4) {
      poly = q.pts.map((p) => {
        const c = toCamera(cam, p[0], p[1], p[2]);
        return projectCamera(cam, c);
      });
    } else {
      poly = projectPolygon(cam, q.pts);
    }
    if (poly.length < 3) continue;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of poly) {
      if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
    }
    if (maxX < -30 || minX > cam.w + 30 || maxY < -30 || minY > cam.h + 30) continue;
    const col = mixRgb([q.r, q.g, q.b], HAZE, hazeF);
    ctx.beginPath();
    ctx.moveTo(poly[0].x, poly[0].y);
    for (let k = 1; k < poly.length; k++) ctx.lineTo(poly[k].x, poly[k].y);
    ctx.closePath();
    ctx.fillStyle = col;
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  // ---- the runway sits on the flat ground, under the trees and buildings ----
  if (isl.runway) {
    const frame = opts.frames && opts.frames[isl.id];
    if (frame) drawRunway(ctx, cam, frame, { hazeF, time, wind: opts.wind, active: opts.activeIslandId === isl.id });
  }

  // ---- landmarks and vegetation, far to near ----
  if (dist > 9000) return;
  const props = sc.props;
  const order = [];
  for (let i = 0; i < props.length; i++) {
    const p = props[i];
    const dx = p.x - cam.x, dz = p.z - cam.z;
    order.push({ p, d: Math.hypot(dx, dz), dx, dz });
  }
  order.sort((a, b) => b.d - a.d);
  for (const item of order) {
    const p = item.p;
    if (p.kind === 'tree') drawTree(ctx, cam, p, hazeF, item.d);
    else if (p.kind === 'house') drawHouse(ctx, cam, p, hazeF, item.d);
    else if (p.kind === 'lighthouse') drawLighthouse(ctx, cam, time, isl, p, hazeF, item.d);
    else if (p.kind === 'dock') drawDock(ctx, cam, p, hazeF, item.d);
    else if (p.kind === 'smoke') drawSmoke(ctx, cam, time, p, item.d);
  }
}

function drawTree(ctx, cam, t, hazeF, dist) {
  const base = project(cam, t.x, t.y - 0.6, t.z);
  if (base.behind || dist > 7500) return;
  const px = cam.focal / base.z;
  const sizePx = px * t.size;
  if (sizePx < 2.4) return;
  if (base.x < -80 || base.x > cam.w + 80 || base.y > cam.h + 40) return;
  const top = project(cam, t.x, t.y + t.size, t.z);
  const hp = Math.max(2.5, base.y - top.y);
  const w = Math.max(1.6, px * t.size * 0.5);
  const dark = mixRgb([34, 54, 38], HAZE, hazeF * 0.85);
  const mid = mixRgb([58, 80, 44], HAZE, hazeF * 0.85);
  const lit = mixRgb([118, 126, 60], HAZE, hazeF * 0.85);

  if (t.palm) {
    ctx.strokeStyle = mixRgb([84, 68, 48], HAZE, hazeF * 0.85);
    ctx.lineWidth = Math.max(1, w * 0.14);
    const tipX = base.x + w * 0.22 * (t.tint - 0.4);
    const tipY = base.y - hp;
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.quadraticCurveTo(base.x + w * 0.05, base.y - hp * 0.55, tipX, tipY);
    ctx.stroke();
    const fr = w * 1.15;
    for (let k = 0; k < 6; k++) {
      const a = -Math.PI * (0.94 - k * 0.19);
      const ex = tipX + Math.cos(a) * fr;
      const ey = tipY + Math.sin(a) * fr * 0.5 + fr * 0.24;
      ctx.strokeStyle = k % 2 === 0 ? lit : mid;
      ctx.lineWidth = Math.max(1, w * 0.17);
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.quadraticCurveTo(tipX + Math.cos(a) * fr * 0.5, tipY + Math.sin(a) * fr * 0.4 - fr * 0.08, ex, ey);
      ctx.stroke();
    }
    return;
  }

  // Cypress / pine: a stacked dark crown with a sunlit flank.
  ctx.fillStyle = mixRgb([66, 54, 40], HAZE, hazeF * 0.85);
  ctx.fillRect(base.x - w * 0.07, base.y - hp * 0.3, Math.max(1, w * 0.14), hp * 0.32);
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.ellipse(base.x, base.y - hp * 0.52, w * 0.62, hp * 0.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(base.x, base.y - hp * 1.1);
  ctx.lineTo(base.x + w * 0.42, base.y - hp * 0.42);
  ctx.lineTo(base.x - w * 0.42, base.y - hp * 0.42);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = lit;
  ctx.beginPath();
  ctx.ellipse(base.x - w * 0.18, base.y - hp * 0.62, w * 0.26, hp * 0.3, -0.12, 0, Math.PI * 2);
  ctx.fill();
}

function drawHouse(ctx, cam, h, hazeF, dist) {
  if (dist > 5200) return;
  drawBox3D(ctx, cam, {
    x: h.x, z: h.z, y0: h.y, w: h.w, d: h.d, h: h.hgt, yaw: h.rot,
    wall: [228, 210, 182], roof: h.roof, hazeF: Math.min(0.6, hazeF),
    windows: [
      { s: 0.32, t: 0.56, width: 0.15, height: 0.26, lit: h.lit },
      { s: 0.68, t: 0.56, width: 0.15, height: 0.26, lit: h.lit },
    ],
  });
}

function drawLighthouse(ctx, cam, time, isl, p, hazeF, dist) {
  if (dist > 9500) return;
  const base = project(cam, p.x, p.y, p.z);
  const top = project(cam, p.x, p.y + p.height, p.z);
  const lantern = project(cam, p.x, p.y + p.height - 2.4, p.z);
  if (base.behind || top.behind || lantern.behind) return;
  const px = cam.focal / base.z;
  const wBase = Math.max(2, px * 3.4);
  const wTop = Math.max(1.4, px * 2.0);
  const at = (t) => ({
    x: base.x + (top.x - base.x) * t,
    y: base.y + (top.y - base.y) * t,
    w: wBase + (wTop - wBase) * t,
  });

  // Rotating beam, drawn with additive light before the tower.
  if (dist < 6000) {
    const az = time * 0.55 + p.seed;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let side = 0; side < 2; side++) {
      const a = az + side * Math.PI;
      const bx = Math.sin(a), bz = Math.cos(a);
      const lx = p.x + bx * 6, lz = p.z + bz * 6;
      const endX = p.x + bx * 380, endZ = p.z + bz * 380;
      const qx = Math.cos(a) * 26, qz = -Math.sin(a) * 26;
      const poly = projectPolygon(cam, [[lx, p.y + p.height - 2.4, lz], [endX + qx, p.y + p.height + 26, endZ + qz], [endX - qx, p.y + p.height + 4, endZ - qz]]);
      if (poly.length < 3) continue;
      const grad = ctx.createLinearGradient(lantern.x, lantern.y, poly[1].x, poly[1].y);
      grad.addColorStop(0, 'rgba(255,236,176,0.34)');
      grad.addColorStop(1, 'rgba(255,220,150,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(poly[0].x, poly[0].y);
      for (let k = 1; k < poly.length; k++) ctx.lineTo(poly[k].x, poly[k].y);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Tower: cream with two coral bands.
  const bands = [[0, 0.24, [244, 232, 208]], [0.24, 0.44, [214, 96, 66]], [0.44, 0.66, [244, 232, 208]], [0.66, 0.84, [214, 96, 66]], [0.84, 0.93, [244, 232, 208]]];
  for (const [t0, t1, col] of bands) {
    const p0 = at(t0), p1 = at(t1);
    ctx.beginPath();
    ctx.moveTo(p0.x - p0.w / 2, p0.y);
    ctx.lineTo(p0.x + p0.w / 2, p0.y);
    ctx.lineTo(p1.x + p1.w / 2, p1.y);
    ctx.lineTo(p1.x - p1.w / 2, p1.y);
    ctx.closePath();
    ctx.fillStyle = mixRgb(col, HAZE, hazeF);
    ctx.fill();
    // shaded right flank
    ctx.beginPath();
    ctx.moveTo(p0.x + p0.w * 0.16, p0.y);
    ctx.lineTo(p0.x + p0.w / 2, p0.y);
    ctx.lineTo(p1.x + p1.w / 2, p1.y);
    ctx.lineTo(p1.x + p1.w * 0.16, p1.y);
    ctx.closePath();
    ctx.fillStyle = `rgba(60,44,40,${(0.22 * (1 - hazeF)).toFixed(3)})`;
    ctx.fill();
  }
  // Gallery and lantern room.
  const g = at(0.93);
  ctx.fillStyle = mixRgb([52, 50, 52], HAZE, hazeF);
  ctx.fillRect(g.x - top.w * 0.85, g.y - Math.max(1.2, top.w * 0.22), top.w * 1.7, Math.max(2, top.w * 0.4));
  ctx.fillStyle = mixRgb([255, 238, 186], HAZE, hazeF * 0.4);
  ctx.fillRect(top.x - top.w * 0.5, top.y, top.w, g.y - top.y);
  ctx.beginPath();
  ctx.moveTo(top.x - top.w * 1.0, top.y);
  ctx.lineTo(top.x, top.y - top.w * 0.95);
  ctx.lineTo(top.x + top.w * 1.0, top.y);
  ctx.closePath();
  ctx.fillStyle = mixRgb([176, 62, 48], HAZE, hazeF);
  ctx.fill();
  // Lamp glow.
  const lampR = Math.max(2, px * 2.2);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawGlowDot(ctx, lantern.x, lantern.y, lampR, 'rgba(255,246,206,0.98)', 'rgba(255,206,120,0.6)', 0.95);
  ctx.restore();
}

function drawDock(ctx, cam, d, hazeF, dist) {
  if (dist > 4200) return;
  // Dock runs from the shore out to sea along the bearing from the island centre.
  const len = 36;
  const ang = d.ang ?? 0;
  const ux = Math.sin(ang), uz = Math.cos(ang);
  const px = Math.cos(ang), pz = -Math.sin(ang);
  const w = 2.0;
  const start = [d.x, 0.55, d.z];
  const end = [d.x + ux * len, 0.55, d.z + uz * len];
  const quad = [
    [start[0] - px * w, start[1], start[2] - pz * w],
    [end[0] - px * w, end[1], end[2] - pz * w],
    [end[0] + px * w, end[1], end[2] + pz * w],
    [start[0] + px * w, start[1], start[2] + pz * w],
  ];
  const poly = projectPolygon(cam, quad);
  if (poly.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(poly[0].x, poly[0].y);
  for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
  ctx.closePath();
  ctx.fillStyle = mixRgb([124, 96, 68], HAZE, hazeF);
  ctx.fill();
  // posts
  ctx.fillStyle = mixRgb([70, 54, 42], HAZE, hazeF);
  for (let k = 1; k <= 4; k++) {
    const t = k / 4;
    const p = project(cam, d.x + ux * len * t, 0.55, d.z + uz * len * t);
    if (p.behind) continue;
    const r = Math.max(1, cam.focal * 0.35 / p.z);
    ctx.fillRect(p.x - r, p.y, r * 2, r * 5);
  }
}

function drawSmoke(ctx, cam, time, p, dist) {
  if (dist > 12000) return;
  const drift = (p.y % 60) * 0.8;
  const wob = Math.sin(time * 0.4 + p.phase) * 4;
  const s = project(cam, p.x + drift + wob, p.y, p.z + drift * 0.4);
  if (s.behind) return;
  const r = Math.max(2, (cam.focal * p.r) / s.z);
  const alpha = (0.30 * (1 - Math.min(0.8, dist / 14000))).toFixed(3);
  const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r);
  g.addColorStop(0, `rgba(236,214,200,${alpha})`);
  g.addColorStop(0.6, `rgba(206,176,166,${(alpha * 0.6).toFixed(3)})`);
  g.addColorStop(1, 'rgba(190,160,150,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
  ctx.fill();
}

export { clamp as clampTerrain, mix as mixTerrain };
