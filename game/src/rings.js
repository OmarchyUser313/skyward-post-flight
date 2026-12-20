// The glowing mail rings. Each hoop is a vertical circle in the world, facing along the route;
// the next hoop burns bright gold with a pulse and spark, later ones wait as faint copper
// ghosts, and threaded ones fade behind the aircraft.

import { RING_RADIUS } from './config.js';
import { project, projectPolygon } from './camera.js';

const SEGMENTS = 30;

function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

/** Circle points of a ring in world space, optionally scaled for halo passes. */
export function ringPoints(ring, radius = RING_RADIUS) {
  const pts = [];
  for (let k = 0; k < SEGMENTS; k++) {
    const a = (k / SEGMENTS) * Math.PI * 2;
    const c = Math.cos(a) * radius;
    const s = Math.sin(a) * radius;
    pts.push([ring.x + ring.rightx * c, ring.alt + s, ring.z + ring.rightz * c]);
  }
  return pts;
}

/** Screen position and apparent radius of a ring's centre (null when behind the camera). */
export function ringScreen(cam, ring) {
  const p = project(cam, ring.x, ring.alt, ring.z);
  if (p.behind) return null;
  return { x: p.x, y: p.y, z: p.z, radiusPx: (cam.focal * RING_RADIUS) / Math.max(p.z, 0.1) };
}

/** Draw all rings of a sortie in the scene. Passed rings are drawn first. */
export function drawRings(ctx, cam, sortie, time) {
  const rings = sortie.rings;
  // Passed rings first (they are behind or beside the plane), then the live chain far to near.
  for (let i = 0; i < rings.length; i++) {
    const ring = rings[i];
    if (ring.result === null) continue;
    drawRing(ctx, cam, ring, i === sortie.nextRing ? 'next' : 'past', time);
  }
  const remaining = [];
  for (let i = sortie.nextRing; i < rings.length; i++) {
    const ring = rings[i];
    const dx = ring.x - cam.x, dz = ring.z - cam.z;
    remaining.push({ ring, d: dx * dx + dz * dz, i });
  }
  remaining.sort((a, b) => b.d - a.d);
  for (const item of remaining) {
    drawRing(ctx, cam, item.ring, item.i === sortie.nextRing ? 'next' : 'future', time, item.i - sortie.nextRing);
  }
}

function drawRing(ctx, cam, ring, state, time, ahead = 0) {
  const centre = project(cam, ring.x, ring.alt, ring.z);
  if (centre.behind || centre.z < 3) return;
  const pxPerM = cam.focal / centre.z;
  if (pxPerM * RING_RADIUS < 0.8) return;

  let pts = projectPolygon(cam, ringPoints(ring, RING_RADIUS));
  if (pts.length < 3) return;
  const midX = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const midY = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  if (midX < -120 || midX > cam.w + 120 || midY < -120 || midY > cam.h + 120) return;

  const trace = (poly) => {
    ctx.beginPath();
    ctx.moveTo(poly[0].x, poly[0].y);
    for (let k = 1; k < poly.length; k++) ctx.lineTo(poly[k].x, poly[k].y);
    ctx.closePath();
  };

  if (state === 'next') {
    const pulse = 0.5 + 0.5 * Math.sin(time * 3.0);
    const lw = clamp(pxPerM * 1.7, 2.0, 16);

    // Outer halo pulse.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const halo = projectPolygon(cam, ringPoints(ring, RING_RADIUS * (1.16 + 0.07 * pulse)));
    if (halo.length >= 3) {
      trace(halo);
      ctx.strokeStyle = `rgba(255,170,80,${(0.20 + 0.14 * pulse).toFixed(3)})`;
      ctx.lineWidth = lw * 2.6;
      ctx.stroke();
    }
    // Wide glow ring.
    trace(pts);
    ctx.shadowColor = 'rgba(255,170,70,0.95)';
    ctx.shadowBlur = Math.min(46, lw * 3.4);
    ctx.strokeStyle = 'rgba(255,196,98,0.92)';
    ctx.lineWidth = lw;
    ctx.stroke();
    ctx.shadowBlur = Math.min(22, lw * 1.6);
    ctx.strokeStyle = 'rgba(255,236,186,0.95)';
    ctx.lineWidth = lw * 0.42;
    ctx.stroke();
    ctx.restore();

    // Tick marks around the hoop, like a sight ring.
    ctx.strokeStyle = 'rgba(255,236,190,0.85)';
    ctx.lineWidth = Math.max(1.2, lw * 0.26);
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2;
      const c = Math.cos(a), s = Math.sin(a);
      const a0 = [ring.x + ring.rightx * c * RING_RADIUS * 1.08, ring.alt + s * RING_RADIUS * 1.08, ring.z + ring.rightz * c * RING_RADIUS * 1.08];
      const a1 = [ring.x + ring.rightx * c * RING_RADIUS * 1.3, ring.alt + s * RING_RADIUS * 1.3, ring.z + ring.rightz * c * RING_RADIUS * 1.3];
      const p0 = project(cam, ...a0);
      const p1 = project(cam, ...a1);
      if (p0.behind || p1.behind) continue;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }

    // Centre sparkle: a small four-point star the pilot aims at.
    const r = Math.max(3, Math.min(16, pxPerM * 1.1)) * (0.85 + 0.3 * pulse);
    ctx.save();
    ctx.translate(centre.x, centre.y);
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `rgba(255,240,200,${(0.65 + 0.3 * pulse).toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(0, -r * 2.4); ctx.lineTo(r * 0.32, -r * 0.32); ctx.lineTo(r * 2.4, 0); ctx.lineTo(r * 0.32, r * 0.32);
    ctx.lineTo(0, r * 2.4); ctx.lineTo(-r * 0.32, r * 0.32); ctx.lineTo(-r * 2.4, 0); ctx.lineTo(-r * 0.32, -r * 0.32);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  } else if (state === 'future') {
    const fade = Math.max(0.22, 0.5 - ahead * 0.05);
    const lw = clamp(pxPerM * 1.25, 1.3, 9);
    ctx.save();
    ctx.shadowColor = 'rgba(255,130,90,0.5)';
    ctx.shadowBlur = Math.min(16, lw * 2);
    trace(pts);
    ctx.strokeStyle = `rgba(248,150,110,${fade.toFixed(3)})`;
    ctx.lineWidth = lw;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = `rgba(255,214,180,${(fade * 0.7).toFixed(3)})`;
    ctx.lineWidth = Math.max(1, lw * 0.3);
    ctx.stroke();
    ctx.restore();
  } else {
    // Threaded (or missed) hoop left behind: a faint warm ghost.
    const lw = clamp(pxPerM * 1.1, 1, 7);
    trace(pts);
    ctx.strokeStyle = ring.result === 'miss' ? 'rgba(230,120,100,0.16)' : 'rgba(255,222,160,0.20)';
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}
