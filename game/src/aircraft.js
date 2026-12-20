// The Kestrel K-2 mail plane, drawn as vector art in metres: in the chase view as a full
// aircraft seen from behind and above (high wing, teal fin with the post-horn emblem, coral
// wingtips, spinning prop, mail pod and nav lights), and in the cockpit view as the nose
// cowling, wing roots and propeller disc framing the windscreen.

function roundedRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

/** Chase-view aircraft. relRoll is the aircraft's bank relative to the chase camera. */
export function drawChaseAircraft(ctx, cam, plane, relRoll, relPitch, time, throttle) {
  const p = projectPlane(cam, plane);
  if (!p) return;
  const scale = cam.focal / p.z;
  if (scale < 1.2) return;
  const vib = Math.sin(time * 41) * 0.015 + Math.sin(time * 27) * 0.01;
  const rpmShake = 0.3 + throttle * 0.7;

  ctx.save();
  ctx.translate(p.x, p.y + vib * rpmShake * scale * 0.6);
  ctx.rotate(relRoll);
  ctx.rotate(relPitch * 0.22);
  ctx.scale(scale, scale);

  const navy = '#0f2331';

  // ---- propeller disc ahead of the nose ----
  const propAlpha = 0.16 + 0.2 * throttle;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = `rgba(255,238,205,${propAlpha.toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(0, -4.25, 1.25, 0.2 + 0.05 * Math.sin(time * 50), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = `rgba(255,246,224,${(propAlpha * 1.3).toFixed(3)})`;
  ctx.lineWidth = 0.05;
  ctx.beginPath();
  ctx.ellipse(0, -4.25, 1.22, 0.22, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // ---- horizontal stabiliser ----
  roundedRect(ctx, -1.95, 3.28, 3.9, 0.86, 0.22);
  const stabGrad = ctx.createLinearGradient(-1.95, 0, 1.95, 0);
  stabGrad.addColorStop(0, '#fff3da');
  stabGrad.addColorStop(0.55, '#eedbb6');
  stabGrad.addColorStop(1, '#c9b087');
  ctx.fillStyle = stabGrad;
  ctx.fill();
  ctx.strokeStyle = navy;
  ctx.lineWidth = 0.1;
  ctx.stroke();
  // coral stabiliser tips
  ctx.fillStyle = '#e4603c';
  roundedRect(ctx, -1.95, 3.28, 0.55, 0.86, 0.2); ctx.fill();
  roundedRect(ctx, 1.4, 3.28, 0.55, 0.86, 0.2); ctx.fill();

  // ---- fuselage ----
  ctx.beginPath();
  ctx.moveTo(0, -4.42);
  ctx.bezierCurveTo(0.42, -4.3, 0.58, -3.5, 0.6, -2.0);
  ctx.bezierCurveTo(0.62, -0.4, 0.52, 1.6, 0.38, 3.4);
  ctx.lineTo(0.3, 4.32);
  ctx.quadraticCurveTo(0, 4.56, -0.3, 4.32);
  ctx.lineTo(-0.38, 3.4);
  ctx.bezierCurveTo(-0.52, 1.6, -0.62, -0.4, -0.6, -2.0);
  ctx.bezierCurveTo(-0.58, -3.5, -0.42, -4.3, 0, -4.42);
  ctx.closePath();
  const bodyGrad = ctx.createLinearGradient(-0.62, 0, 0.62, 0);
  bodyGrad.addColorStop(0, '#fff7e6');
  bodyGrad.addColorStop(0.4, '#f3e2c0');
  bodyGrad.addColorStop(0.75, '#d9c198');
  bodyGrad.addColorStop(1, '#b79a72');
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.strokeStyle = navy;
  ctx.lineWidth = 0.12;
  ctx.stroke();

  // teal cheat line and coral pin-stripes down the spine
  ctx.fillStyle = '#1d5566';
  roundedRect(ctx, -0.17, -4.05, 0.34, 8.15, 0.1);
  ctx.fill();
  ctx.fillStyle = '#e4603c';
  roundedRect(ctx, -0.27, -3.9, 0.075, 7.7, 0.03); ctx.fill();
  roundedRect(ctx, 0.195, -3.9, 0.075, 7.7, 0.03); ctx.fill();

  // gold post-horn roundel on the spine
  ctx.fillStyle = '#ffd27a';
  ctx.beginPath();
  ctx.arc(0, 1.15, 0.16, 0, Math.PI * 2);
  ctx.fill();

  // rear cabin glazing
  roundedRect(ctx, -0.4, -2.0, 0.8, 1.15, 0.26);
  const glass = ctx.createLinearGradient(-0.4, -2.0, 0.4, -0.85);
  glass.addColorStop(0, '#3d7386');
  glass.addColorStop(0.45, '#132f3f');
  glass.addColorStop(1, '#5d97a4');
  ctx.fillStyle = glass;
  ctx.fill();
  ctx.strokeStyle = navy;
  ctx.lineWidth = 0.09;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(235,250,255,0.55)';
  ctx.lineWidth = 0.06;
  ctx.beginPath();
  ctx.moveTo(-0.24, -1.86);
  ctx.lineTo(0.08, -1.25);
  ctx.stroke();

  // mail pod strapped under the cabin (seen peeking past the right flank)
  ctx.fillStyle = '#e4603c';
  roundedRect(ctx, 0.44, 0.9, 0.34, 1.45, 0.14);
  ctx.fill();
  ctx.fillStyle = '#f3e3c2';
  ctx.fillRect(0.44, 1.36, 0.34, 0.28);
  ctx.strokeStyle = navy;
  ctx.lineWidth = 0.07;
  roundedRect(ctx, 0.44, 0.9, 0.34, 1.45, 0.14);
  ctx.stroke();

  // tail wheel
  ctx.fillStyle = '#1a2228';
  ctx.beginPath();
  ctx.ellipse(0, 4.4, 0.2, 0.17, 0, 0, Math.PI * 2);
  ctx.fill();

  // ---- high wing, drawn over the fuselage ----
  const drawWing = (side) => {
    ctx.save();
    ctx.scale(side, 1);
    ctx.beginPath();
    ctx.moveTo(0.32, -1.66);
    ctx.lineTo(5.25, -1.52);
    ctx.quadraticCurveTo(5.72, -1.38, 5.68, -0.86);
    ctx.quadraticCurveTo(5.64, -0.36, 5.2, -0.24);
    ctx.lineTo(0.32, 0.48);
    ctx.closePath();
    const wg = ctx.createLinearGradient(0, -1.7, 0, 0.55);
    wg.addColorStop(0, '#fff8e8');
    wg.addColorStop(0.55, '#eddbb8');
    wg.addColorStop(1, '#cdb48a');
    ctx.fillStyle = wg;
    ctx.fill();
    ctx.strokeStyle = navy;
    ctx.lineWidth = 0.12;
    ctx.stroke();

    // coral wingtip
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0.32, -1.66);
    ctx.lineTo(5.25, -1.52);
    ctx.quadraticCurveTo(5.72, -1.38, 5.68, -0.86);
    ctx.quadraticCurveTo(5.64, -0.36, 5.2, -0.24);
    ctx.lineTo(0.32, 0.48);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = '#e4603c';
    ctx.fillRect(4.45, -2, 1.6, 3);
    ctx.fillStyle = '#1d5566';
    ctx.fillRect(3.95, -2, 0.34, 3);
    ctx.restore();

    // flap / aileron hinge line
    ctx.strokeStyle = 'rgba(15,35,49,0.42)';
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    ctx.moveTo(0.7, 0.16);
    ctx.lineTo(5.2, -0.34);
    ctx.stroke();

    // sun rim along the leading edge
    ctx.strokeStyle = 'rgba(255,230,176,0.75)';
    ctx.lineWidth = 0.09;
    ctx.beginPath();
    ctx.moveTo(0.5, -1.62);
    ctx.lineTo(5.2, -1.48);
    ctx.stroke();
    ctx.restore();
  };
  drawWing(-1);
  drawWing(1);

  // struts
  ctx.strokeStyle = '#4a3c32';
  ctx.lineWidth = 0.11;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 0.58, 0.42);
    ctx.lineTo(side * 2.85, -0.56);
    ctx.stroke();
  }

  // ---- vertical fin rising from the tail toward the camera ----
  ctx.beginPath();
  ctx.moveTo(-0.34, 4.28);
  ctx.quadraticCurveTo(-0.3, 3.0, -0.17, 2.34);
  ctx.quadraticCurveTo(0, 2.16, 0.17, 2.34);
  ctx.quadraticCurveTo(0.3, 3.0, 0.34, 4.28);
  ctx.quadraticCurveTo(0, 4.42, -0.34, 4.28);
  ctx.closePath();
  const finGrad = ctx.createLinearGradient(-0.34, 0, 0.34, 0);
  finGrad.addColorStop(0, '#2f7f8a');
  finGrad.addColorStop(0.5, '#1d5566');
  finGrad.addColorStop(1, '#123f4d');
  ctx.fillStyle = finGrad;
  ctx.fill();
  ctx.strokeStyle = navy;
  ctx.lineWidth = 0.1;
  ctx.stroke();
  // coral cap
  ctx.fillStyle = '#e4603c';
  ctx.beginPath();
  ctx.moveTo(-0.18, 2.55);
  ctx.quadraticCurveTo(0, 2.38, 0.18, 2.55);
  ctx.lineTo(0.2, 2.86);
  ctx.quadraticCurveTo(0, 2.72, -0.2, 2.86);
  ctx.closePath();
  ctx.fill();
  // rudder line
  ctx.strokeStyle = 'rgba(10,30,40,0.5)';
  ctx.lineWidth = 0.05;
  ctx.beginPath();
  ctx.moveTo(0.14, 2.6);
  ctx.lineTo(0.18, 4.24);
  ctx.stroke();
  // post-horn emblem
  ctx.strokeStyle = '#ffd27a';
  ctx.lineWidth = 0.07;
  ctx.beginPath();
  ctx.arc(0, 3.45, 0.14, Math.PI * 0.2, Math.PI * 1.55);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 3.47, 0.07, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-0.09, 3.62);
  ctx.lineTo(0.1, 3.62);
  ctx.stroke();

  // ---- navigation and beacon lights ----
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const glow = (x, y, r, col) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  glow(-5.62, -0.66, 0.55, 'rgba(255,90,70,0.95)');
  glow(5.62, -0.66, 0.55, 'rgba(110,255,150,0.9)');
  glow(0, 4.46, 0.4, 'rgba(255,250,230,0.85)');
  const beacon = 0.45 + 0.55 * Math.pow(Math.max(0, Math.sin(time * 5.2)), 2);
  glow(0, 2.2, 0.7, `rgba(255,80,60,${(0.85 * beacon).toFixed(3)})`);
  ctx.restore();

  ctx.restore();
}

function projectPlane(cam, plane) {
  const dx = plane.x - cam.x, dy = plane.y + 0.35 - cam.y, dz = plane.z - cam.z;
  const ex = dx * cam.cosH - dz * cam.sinH;
  const ez0 = dx * cam.sinH + dz * cam.cosH;
  const ez = ez0 * cam.cosP + dy * cam.sinP;
  const ey0 = dy * cam.cosP - ez0 * cam.sinP;
  const exr = ex * cam.cosR - ey0 * cam.sinR;
  const eyr = ex * cam.sinR + ey0 * cam.cosR;
  if (ez <= 1.5) return null;
  const s = cam.focal / ez;
  return { x: cam.cx + exr * s, y: cam.cy - eyr * s, z: ez };
}

/**
 * Cockpit-view aircraft: the nose cowling, wing roots and propeller disc drawn over the scene,
 * just above the instrument panel. `panelTop` is the screen y where the panel begins.
 */
export function drawCockpitAircraft(ctx, cam, plane, time, throttle, panelTop) {
  const W = cam.w, H = cam.h;
  const cx = W / 2;
  const baseY = panelTop + 26;
  const u = W / 1280;

  ctx.save();

  // ---- wing roots reaching out from the fuselage to the lower corners of the windscreen ----
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(cx + side * 30 * u, baseY);
    ctx.scale(side, 1);
    ctx.beginPath();
    ctx.moveTo(0, 6 * u);
    ctx.quadraticCurveTo(14 * u, -44 * u, 64 * u, -70 * u);
    ctx.lineTo(452 * u, -56 * u);
    ctx.quadraticCurveTo(520 * u, -48 * u, 548 * u, -8 * u);
    ctx.lineTo(560 * u, 46 * u);
    ctx.lineTo(24 * u, 46 * u);
    ctx.closePath();
    const wg = ctx.createLinearGradient(0, -70 * u, 0, 46 * u);
    wg.addColorStop(0, '#fff6e0');
    wg.addColorStop(0.55, '#e9d5ae');
    wg.addColorStop(1, '#b99d74');
    ctx.fillStyle = wg;
    ctx.fill();
    ctx.strokeStyle = '#0f2331';
    ctx.lineWidth = 2.2 * u;
    ctx.stroke();
    // teal band and coral tip band near the outer end of the visible wing
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 6 * u);
    ctx.quadraticCurveTo(14 * u, -44 * u, 64 * u, -70 * u);
    ctx.lineTo(452 * u, -56 * u);
    ctx.quadraticCurveTo(520 * u, -48 * u, 548 * u, -8 * u);
    ctx.lineTo(560 * u, 46 * u);
    ctx.lineTo(24 * u, 46 * u);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = 'rgba(29,85,102,0.96)';
    ctx.beginPath();
    ctx.moveTo(388 * u, -72 * u); ctx.lineTo(430 * u, -70 * u); ctx.lineTo(444 * u, 48 * u); ctx.lineTo(398 * u, 48 * u);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(228,96,60,0.96)';
    ctx.beginPath();
    ctx.moveTo(440 * u, -70 * u); ctx.lineTo(560 * u, -60 * u); ctx.lineTo(570 * u, 48 * u); ctx.lineTo(454 * u, 48 * u);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    // sun-lit leading edge
    ctx.strokeStyle = 'rgba(255,236,190,0.8)';
    ctx.lineWidth = 1.8 * u;
    ctx.beginPath();
    ctx.moveTo(64 * u, -68 * u);
    ctx.lineTo(446 * u, -55 * u);
    ctx.stroke();
    // panel line
    ctx.strokeStyle = 'rgba(15,35,49,0.35)';
    ctx.lineWidth = 1.4 * u;
    ctx.beginPath();
    ctx.moveTo(120 * u, -24 * u);
    ctx.lineTo(520 * u, -12 * u);
    ctx.stroke();
    ctx.restore();
  }

  // ---- nose cowling rising out of the panel ----
  const cowlTop = baseY - 96 * u;
  ctx.beginPath();
  ctx.moveTo(cx - 185 * u, baseY + 10 * u);
  ctx.bezierCurveTo(cx - 172 * u, baseY - 56 * u, cx - 96 * u, cowlTop, cx - 28 * u, cowlTop);
  ctx.lineTo(cx + 28 * u, cowlTop);
  ctx.bezierCurveTo(cx + 96 * u, cowlTop, cx + 172 * u, baseY - 56 * u, cx + 185 * u, baseY + 10 * u);
  ctx.closePath();
  const cg = ctx.createLinearGradient(cx - 185 * u, 0, cx + 185 * u, 0);
  cg.addColorStop(0, '#fff7e4');
  cg.addColorStop(0.38, '#f0ddb8');
  cg.addColorStop(0.72, '#d2b98e');
  cg.addColorStop(1, '#a98c66');
  ctx.fillStyle = cg;
  ctx.fill();
  ctx.strokeStyle = '#0f2331';
  ctx.lineWidth = 2.4 * u;
  ctx.stroke();

  // teal spine stripe and coral pin-stripes on the cowling
  ctx.fillStyle = '#1d5566';
  ctx.beginPath();
  ctx.moveTo(cx - 14 * u, cowlTop + 2 * u);
  ctx.lineTo(cx + 14 * u, cowlTop + 2 * u);
  ctx.lineTo(cx + 24 * u, baseY + 10 * u);
  ctx.lineTo(cx - 24 * u, baseY + 10 * u);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#e4603c';
  ctx.lineWidth = 4 * u;
  ctx.beginPath();
  ctx.moveTo(cx - 24 * u, cowlTop + 6 * u);
  ctx.lineTo(cx - 38 * u, baseY + 6 * u);
  ctx.moveTo(cx + 24 * u, cowlTop + 6 * u);
  ctx.lineTo(cx + 38 * u, baseY + 6 * u);
  ctx.stroke();

  // exhaust stub
  ctx.fillStyle = '#3a3f44';
  roundedRect(ctx, cx + 132 * u, baseY - 30 * u, 34 * u, 10 * u, 4 * u);
  ctx.fill();

  // ---- propeller: hub and a blurred disc sweeping the windscreen ----
  const propCx = cx + Math.sin(time * 30) * 0.8 * u;
  const propCy = cowlTop - 4 * u;
  ctx.save();
  // seat of the prop wash: a faint warm haze so the disc reads against the bright sky
  const haze = ctx.createRadialGradient(propCx, propCy, 10 * u, propCx, propCy, 420 * u);
  haze.addColorStop(0, 'rgba(255,236,206,0.20)');
  haze.addColorStop(0.6, 'rgba(255,222,178,0.08)');
  haze.addColorStop(1, 'rgba(255,222,178,0)');
  ctx.fillStyle = haze;
  ctx.beginPath();
  ctx.ellipse(propCx, propCy, 420 * u, 62 * u, 0, 0, Math.PI * 2);
  ctx.fill();
  // turning blade streaks
  const blur = 0.26 + throttle * 0.22;
  for (let k = 0; k < 3; k++) {
    const a = time * 26 + (k * Math.PI * 2) / 3;
    const bx = Math.cos(a) * 390 * u;
    ctx.strokeStyle = `rgba(34,28,24,${(0.30 + 0.14 * Math.abs(Math.sin(a))).toFixed(3)})`;
    ctx.lineWidth = 17 * u;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(propCx + bx * 0.05, propCy - Math.sin(a) * 2 * u);
    ctx.quadraticCurveTo(propCx + bx * 0.55, propCy + Math.sin(a) * 22 * u, propCx + bx, propCy + Math.sin(a) * 34 * u);
    ctx.stroke();
  }
  // the disc itself: a bright sweep with a darker upper rim so it reads against the sky
  ctx.fillStyle = `rgba(255,247,228,${(blur * 0.5).toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(propCx, propCy, 392 * u, 31 * u, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = `rgba(52,38,30,${(blur * 0.75).toFixed(3)})`;
  ctx.lineWidth = 4 * u;
  ctx.beginPath();
  ctx.ellipse(propCx, propCy, 392 * u, 31 * u, 0, Math.PI * 1.02, Math.PI * 1.98);
  ctx.stroke();
  ctx.strokeStyle = `rgba(255,250,236,${Math.min(0.85, blur + 0.3).toFixed(3)})`;
  ctx.lineWidth = 3 * u;
  ctx.beginPath();
  ctx.ellipse(propCx, propCy, 392 * u, 31 * u, 0, 0, Math.PI);
  ctx.stroke();
  ctx.strokeStyle = `rgba(60,44,34,${(blur * 0.55).toFixed(3)})`;
  ctx.lineWidth = 2 * u;
  ctx.beginPath();
  ctx.ellipse(propCx, propCy, 300 * u, 22 * u, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // spinner cap
  ctx.fillStyle = '#c9ae82';
  ctx.beginPath();
  ctx.ellipse(propCx, propCy, 27 * u, 21 * u, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#0f2331';
  ctx.lineWidth = 2.4 * u;
  ctx.stroke();
  ctx.fillStyle = '#1d5566';
  ctx.beginPath();
  ctx.ellipse(propCx, propCy - 2 * u, 9 * u, 7 * u, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/** Reticle / gunsight style aim pip drawn in the cockpit view when a ring is ahead. */
export function drawCockpitGlare(ctx, cam, time) {
  const W = cam.w, H = cam.h;
  // Warm sun wash across the top of the windscreen and a soft canopy vignette.
  const glare = ctx.createLinearGradient(0, 0, 0, H * 0.42);
  glare.addColorStop(0, 'rgba(255,196,124,0.16)');
  glare.addColorStop(1, 'rgba(255,196,124,0)');
  ctx.fillStyle = glare;
  ctx.fillRect(0, 0, W, H * 0.42);
  const vig = ctx.createRadialGradient(W / 2, H * 0.45, H * 0.32, W / 2, H * 0.45, H * 0.85);
  vig.addColorStop(0, 'rgba(8,20,28,0)');
  vig.addColorStop(1, 'rgba(8,20,28,0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
  void time;
}
