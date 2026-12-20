// Pinhole camera for the golden-hour scene: world space -> camera space -> screen pixels.
// Heading 0 looks north (+z), positive pitch looks up, positive roll banks right. Polygons are
// clipped against the near plane so terrain and runway markings never fold behind the camera.

import { DEG } from './config.js';

export const NEAR_PLANE = 0.6;

export function createCamera(width, height) {
  return {
    x: 0, y: 200, z: 0,
    heading: 0, pitch: 0, roll: 0,
    focal: 800, cx: width / 2, cy: height / 2,
    w: width, h: height, fovDeg: 58,
  };
}

export function setCamera(cam, pose, width, height) {
  cam.x = pose.x; cam.y = pose.y; cam.z = pose.z;
  cam.heading = pose.heading; cam.pitch = pose.pitch; cam.roll = pose.roll;
  cam.fovDeg = pose.fovDeg ?? 58;
  cam.w = width; cam.h = height;
  cam.cx = width / 2; cam.cy = height / 2;
  cam.focal = (height / 2) / Math.tan((cam.fovDeg * DEG) / 2);
  cam.sinH = Math.sin(cam.heading); cam.cosH = Math.cos(cam.heading);
  cam.sinP = Math.sin(cam.pitch); cam.cosP = Math.cos(cam.pitch);
  cam.sinR = Math.sin(cam.roll); cam.cosR = Math.cos(cam.roll);
  return cam;
}

/** World point -> camera space {x: right, y: up, z: depth}. */
export function toCamera(cam, wx, wy, wz) {
  const dx = wx - cam.x;
  const dy = wy - cam.y;
  const dz = wz - cam.z;
  // yaw: into right / forward / up-on-yaw
  const ex = dx * cam.cosH - dz * cam.sinH;
  const ez0 = dx * cam.sinH + dz * cam.cosH;
  // pitch (positive looks up)
  const ez = ez0 * cam.cosP + dy * cam.sinP;
  const ey0 = dy * cam.cosP - ez0 * cam.sinP;
  // roll (positive banks right)
  const exr = ex * cam.cosR - ey0 * cam.sinR;
  const eyr = ex * cam.sinR + ey0 * cam.cosR;
  return { x: exr, y: eyr, z: ez };
}

/** Camera-space point -> screen pixel. */
export function projectCamera(cam, c) {
  const s = cam.focal / c.z;
  return { x: cam.cx + c.x * s, y: cam.cy - c.y * s, z: c.z, s };
}

/** World point -> screen {x, y, z, s, behind}. */
export function project(cam, wx, wy, wz) {
  const c = toCamera(cam, wx, wy, wz);
  if (c.z <= NEAR_PLANE) {
    return { x: NaN, y: NaN, z: c.z, s: 0, behind: true };
  }
  const p = projectCamera(cam, c);
  p.behind = false;
  return p;
}

/** Clip a camera-space polygon to the near plane (Sutherland–Hodgman on z). */
export function clipNear(points) {
  const out = [];
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    const aIn = a.z > NEAR_PLANE;
    const bIn = b.z > NEAR_PLANE;
    if (aIn) out.push(a);
    if (aIn !== bIn) {
      const t = (NEAR_PLANE - a.z) / (b.z - a.z);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: NEAR_PLANE });
    }
  }
  return out;
}

/**
 * Project a world-space polygon to a screen-space path, clipping at the near plane.
 * Returns an array of {x, y} (empty when fully behind the camera).
 */
export function projectPolygon(cam, worldPoints) {
  const camPts = worldPoints.map((p) => toCamera(cam, p[0], p[1], p[2]));
  let anyFront = false;
  let allFront = true;
  for (const c of camPts) {
    if (c.z > NEAR_PLANE) anyFront = true;
    else allFront = false;
  }
  if (!anyFront) return [];
  const clipped = allFront ? camPts : clipNear(camPts);
  if (clipped.length < 3) return [];
  return clipped.map((c) => projectCamera(cam, c));
}

/** Screen-space bounds test with a margin in pixels. */
export function onScreen(cam, x, y, margin = 0) {
  return x >= -margin && x <= cam.w + margin && y >= -margin && y <= cam.h + margin;
}

/** Fill a projected polygon; returns true when it was drawn. */
export function fillProjected(ctx, cam, worldPoints, fillStyle) {
  const poly = projectPolygon(cam, worldPoints);
  if (poly.length < 3) return false;
  ctx.beginPath();
  ctx.moveTo(poly[0].x, poly[0].y);
  for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();
  return true;
}

/** Stroke a projected polyline (points behind camera are clipped segment by segment). */
export function strokeProjected(ctx, cam, worldPoints, strokeStyle, lineWidth, closed = false) {
  const pts = worldPoints.map((p) => toCamera(cam, p[0], p[1], p[2]));
  ctx.beginPath();
  let penDown = false;
  const n = pts.length;
  const count = closed ? n : n - 1;
  for (let i = 0; i < count; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    if (a.z > NEAR_PLANE && b.z > NEAR_PLANE) {
      const pa = projectCamera(cam, a);
      const pb = projectCamera(cam, b);
      if (!penDown) { ctx.moveTo(pa.x, pa.y); penDown = true; }
      ctx.lineTo(pb.x, pb.y);
    } else if (a.z > NEAR_PLANE && b.z <= NEAR_PLANE) {
      const t = (NEAR_PLANE - a.z) / (b.z - a.z);
      const c = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: NEAR_PLANE };
      const pa = projectCamera(cam, a);
      const pc = projectCamera(cam, c);
      if (!penDown) { ctx.moveTo(pa.x, pa.y); penDown = true; }
      ctx.lineTo(pc.x, pc.y);
      penDown = false;
    } else if (a.z <= NEAR_PLANE && b.z > NEAR_PLANE) {
      const t = (NEAR_PLANE - a.z) / (b.z - a.z);
      const c = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: NEAR_PLANE };
      const pc = projectCamera(cam, c);
      const pb = projectCamera(cam, b);
      ctx.moveTo(pc.x, pc.y);
      ctx.lineTo(pb.x, pb.y);
      penDown = true;
    }
  }
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

/** The horizon line in screen space (two points, extended across the canvas). */
export function horizonPoints(cam) {
  const far = 90000;
  const fx = cam.sinH, fz = cam.cosH;
  const rx = cam.cosH, rz = -cam.sinH;
  const left = project(cam, cam.x + fx * far - rx * far, 0, cam.z + fz * far - rz * far);
  const right = project(cam, cam.x + fx * far + rx * far, 0, cam.z + fz * far + rz * far);
  if (left.behind || right.behind) {
    return { left: { x: 0, y: cam.h * 0.5 }, right: { x: cam.w, y: cam.h * 0.5 } };
  }
  return { left, right };
}

/** Sun direction unit vector in world space from azimuth (where the sun sits) and elevation. */
export function sunVector(sun) {
  const az = sun.fromDeg * DEG;
  const el = sun.elevationDeg * DEG;
  return {
    x: Math.sin(az) * Math.cos(el),
    y: Math.sin(el),
    z: Math.cos(az) * Math.cos(el),
  };
}
