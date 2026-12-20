// Small 3D primitives drawn with the scene camera: boxes (houses, hangars, towers) with sunlit
// and shaded faces and optional lit windows. Used by the island scenery and the aerodrome.

import { project } from './camera.js';
import { DEG, SUN } from './config.js';
import { sunVector } from './camera.js';

const LIGHT = sunVector({ fromDeg: SUN.fromDeg, elevationDeg: 34 });
const HAZE = [240, 176, 134];

function mix(a, b, t) {
  return a + (b - a) * t;
}

function rgb(c, haze = HAZE, hazeF = 0) {
  return `rgb(${Math.round(mix(c[0], haze[0], hazeF))},${Math.round(mix(c[1], haze[1], hazeF))},${Math.round(mix(c[2], haze[2], hazeF))})`;
}

function shade(c, k) {
  return [Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k)];
}

/**
 * Draw a box standing on y0 with footprint w (local u) by d (local v), rotated by yaw (radians,
 * local u = (cos yaw, sin yaw) in world x,z). Returns nothing; the caller controls order.
 */
export function drawBox3D(ctx, cam, opts) {
  const { x, z, y0, w, d, h, yaw = 0, wall, roof, haze = HAZE, hazeF = 0, windows = null } = opts;
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const hw = w / 2, hd = d / 2;
  const local = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
  const base = [];
  const top = [];
  for (const [u, v] of local) {
    const wx = x + u * cy - v * sy;
    const wz = z + u * sy + v * cy;
    const pb = project(cam, wx, y0, wz);
    const pt = project(cam, wx, y0 + h, wz);
    if (pb.behind || pt.behind) return;
    base.push(pb);
    top.push(pt);
  }
  const faces = [];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    // outward normal of this wall in world space
    const ux = (local[i][0] + local[j][0]) / 2;
    const vx = (local[i][1] + local[j][1]) / 2;
    const alongU = Math.abs(local[j][0] - local[i][0]) > 1e-6;
    let nx, nz;
    if (alongU) { nx = 0; nz = Math.sign(vx); } else { nx = Math.sign(ux); nz = 0; }
    const wnx = nx * cy - nz * sy;
    const wnz = nx * sy + nz * cy;
    const cx = x + (ux * cy - vx * sy);
    const cz = z + (ux * sy + vx * cy);
    const toCam = (cam.x - cx) * wnx + (cam.z - cz) * wnz;
    if (toCam <= 0) continue;
    const lambert = Math.max(0, wnx * LIGHT.x + wnz * LIGHT.z);
    const k = 0.62 + 0.55 * lambert + 0.12 * LIGHT.y;
    const depth = (base[i].z + base[j].z) / 2;
    faces.push({ i, j, depth, k });
  }
  faces.sort((a, b) => b.depth - a.depth);
  for (const f of faces) {
    const { i, j, k } = f;
    ctx.beginPath();
    ctx.moveTo(base[i].x, base[i].y);
    ctx.lineTo(base[j].x, base[j].y);
    ctx.lineTo(top[j].x, top[j].y);
    ctx.lineTo(top[i].x, top[i].y);
    ctx.closePath();
    ctx.fillStyle = rgb(shade(wall, k), haze, hazeF);
    ctx.fill();
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = 0.6;
    ctx.stroke();
    if (windows && windows.length > 0) {
      for (let wI = 0; wI < windows.length; wI++) {
        const win = windows[wI];
        if (win.wall !== undefined && win.wall !== i) continue;
        const s = win.s ?? 0.5;
        const t = win.t ?? 0.55;
        const ws = win.width ?? 0.14;
        const wt = win.height ?? 0.22;
        const p00 = bilinear(base[i], base[j], top[j], top[i], s - ws / 2, t - wt / 2);
        const p10 = bilinear(base[i], base[j], top[j], top[i], s + ws / 2, t - wt / 2);
        const p11 = bilinear(base[i], base[j], top[j], top[i], s + ws / 2, t + wt / 2);
        const p01 = bilinear(base[i], base[j], top[j], top[i], s - ws / 2, t + wt / 2);
        ctx.beginPath();
        ctx.moveTo(p00.x, p00.y); ctx.lineTo(p10.x, p10.y); ctx.lineTo(p11.x, p11.y); ctx.lineTo(p01.x, p01.y);
        ctx.closePath();
        ctx.fillStyle = win.lit ? 'rgba(255,214,132,0.95)' : 'rgba(34,52,64,0.9)';
        ctx.fill();
      }
    }
  }
  // Roof
  const lambertRoof = Math.max(0, LIGHT.y);
  const roofK = 0.72 + 0.4 * lambertRoof;
  ctx.beginPath();
  ctx.moveTo(top[0].x, top[0].y);
  for (let i = 1; i < 4; i++) ctx.lineTo(top[i].x, top[i].y);
  ctx.closePath();
  ctx.fillStyle = rgb(shade(roof, roofK), haze, hazeF);
  ctx.fill();
  ctx.strokeStyle = 'rgba(30,26,24,0.35)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
}

function bilinear(a, b, c, d, s, t) {
  // a = bottom-left, b = bottom-right, c = top-right, d = top-left
  const x = a.x * (1 - s) * (1 - t) + b.x * s * (1 - t) + c.x * s * t + d.x * (1 - s) * t;
  const y = a.y * (1 - s) * (1 - t) + b.y * s * (1 - t) + c.y * s * t + d.y * (1 - s) * t;
  return { x, y };
}

/** A soft glowing point light: used for runway edge lights, PAPI and the lighthouse lamp. */
export function drawGlowDot(ctx, x, y, radius, core, halo, alpha = 1) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, radius * 4.2);
  g.addColorStop(0, core);
  g.addColorStop(0.35, halo);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, radius * 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

export { DEG, mix, rgb, shade };
