// Cockpit instrument panel (backlit airspeed, attitude, altimeter, vertical speed, heading,
// RPM and fuel gauges, annunciator lights) and the HUD drawn in both views: the airspeed,
// altitude and heading strip along the top, the sortie and fuel strips, the ring/runway
// guidance and the radio-callout messages.

import { DEG, FT_PER_M, FPM_PER_MS, KNOTS_TO_MS, FLIGHT, PALETTE } from './config.js';
import { ringScreen } from './rings.js';
import { project } from './camera.js';

const FONT_MONO = '"DejaVu Sans Mono", "Liberation Mono", ui-monospace, monospace';
const FONT_UI = '"DejaVu Sans", "Liberation Sans", Arial, sans-serif';

function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
function wrap360(deg) { return ((deg % 360) + 360) % 360; }
function pad(n, width) { return String(Math.max(0, Math.round(n))).padStart(width, '0'); }

function cardinal(deg) {
  const names = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  return names[Math.round(wrap360(deg) / 22.5) % 16];
}

function roundRectPath(ctx, x, y, w, h, r) {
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

// =====================================================================================
//  Cockpit instrument panel
// =====================================================================================

export const PANEL_HEIGHT = 330;    // design pixels at 1280 wide

export function drawInstrumentPanel(ctx, cam, plane, sortie, time) {
  const u = cam.w / 1280;
  const top = cam.h - PANEL_HEIGHT * u;
  ctx.save();
  ctx.scale(u, u);
  const W = 1280, H = cam.h / u;

  // ---- glare shield hood ----
  const hood = ctx.createLinearGradient(0, top - 22, 0, top + 14);
  hood.addColorStop(0, '#060d12');
  hood.addColorStop(0.55, '#1a2e39');
  hood.addColorStop(1, '#0d1a22');
  ctx.fillStyle = hood;
  ctx.beginPath();
  ctx.moveTo(-10, top + 14);
  ctx.lineTo(-10, top - 4);
  ctx.quadraticCurveTo(640, top - 28, 1290, top - 4);
  ctx.lineTo(1290, top + 14);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,206,140,0.38)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-10, top - 3);
  ctx.quadraticCurveTo(640, top - 27, 1290, top - 3);
  ctx.stroke();

  // ---- panel body ----
  const body = ctx.createLinearGradient(0, top + 10, 0, H);
  body.addColorStop(0, '#274351');
  body.addColorStop(0.35, '#1b323f');
  body.addColorStop(1, '#0c171e');
  ctx.fillStyle = body;
  ctx.fillRect(-10, top + 10, 1300, H - top);
  // brass trim strip
  const trim = ctx.createLinearGradient(0, top + 9, 0, top + 17);
  trim.addColorStop(0, '#f0c584');
  trim.addColorStop(0.5, '#a4763c');
  trim.addColorStop(1, '#6a4a24');
  ctx.fillStyle = trim;
  ctx.fillRect(-10, top + 9, 1300, 6);
  // rivets
  ctx.fillStyle = 'rgba(255,224,170,0.28)';
  for (let x = 28; x < 1280; x += 52) {
    ctx.beginPath();
    ctx.arc(x, top + 26, 2.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // ---- annunciator lights ----
  const ann = [
    { label: 'MASTER', on: true, color: '#68e08f' },
    { label: 'STALL', on: plane.stallWarning && Math.sin(time * 12) > -0.2, color: '#ff5a44' },
    { label: 'LOW FUEL', on: plane.fuel < 0.15 && Math.sin(time * 6) > -0.3, color: '#ffb347' },
    { label: 'BRAKE', on: !!plane.brake, color: '#68e08f' },
    { label: 'ENGINE', on: plane.engineOn, color: '#ffd27a' },
  ];
  const annW = 84, annH = 22, annGap = 9;
  const annTotal = ann.length * annW + (ann.length - 1) * annGap;
  let ax = 640 - annTotal / 2;
  ctx.font = `700 11px ${FONT_UI}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const a of ann) {
    roundRectPath(ctx, ax, top + 36, annW, annH, 4);
    ctx.fillStyle = a.on ? a.color : 'rgba(18,30,38,0.9)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(8,16,22,0.9)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = a.on ? '#0b1a22' : 'rgba(190,206,214,0.35)';
    ctx.fillText(a.label, ax + annW / 2, top + 36 + annH / 2 + 0.5);
    ax += annW + annGap;
  }

  // ---- gauge values in real units ----
  const kt = plane.v / KNOTS_TO_MS;
  const altFt = Math.max(0, plane.y * FT_PER_M);
  const vsiFpm = plane.vs * FPM_PER_MS;
  const hdg = wrap360(plane.heading / DEG);
  const rpm = plane.rpm;
  const fuelPct = plane.fuel * 100;

  // smooth the needles a little so they read like real instruments
  const n = plane.needles;
  const ease = 0.28;
  n.asi += (kt - n.asi) * ease;
  n.alt += (altFt - n.alt) * ease;
  n.vsi += (vsiFpm - n.vsi) * ease;
  n.rpm += (rpm - n.rpm) * ease;
  n.fuel += (fuelPct - n.fuel) * ease;

  const cy = top + 158;
  drawAirspeedGauge(ctx, 136, cy, 88, n.asi, kt);
  drawAttitudeGauge(ctx, 336, cy, 100, plane.roll, plane.pitch);
  drawAltimeterGauge(ctx, 528, cy, 88, n.alt, altFt);
  drawVsiGauge(ctx, 696, cy, 70, n.vsi, vsiFpm);
  drawHeadingGauge(ctx, 866, cy, 88, hdg);
  drawRpmGauge(ctx, 1048, cy, 62, n.rpm, rpm, plane.engineOn);
  drawFuelGauge(ctx, 1192, cy, 62, n.fuel, fuelPct);

  // ---- engraved plate ----
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,214,150,0.62)';
  ctx.font = `700 10px ${FONT_UI}`;
  if ('letterSpacing' in ctx) { ctx.letterSpacing = '2px'; }
  ctx.fillText('KESTREL K-2  ·  SKYWARD POST  ·  MAIL MUST FLY', 28, H - 16);
  if ('letterSpacing' in ctx) { ctx.letterSpacing = '0px'; }

  // ---- control yoke, bottom centre ----
  ctx.fillStyle = '#0d1318';
  ctx.fillRect(630, H - 34, 20, 40);
  ctx.strokeStyle = '#2e3a44';
  ctx.lineWidth = 2;
  ctx.strokeRect(630, H - 34, 20, 40);
  const bar = ctx.createLinearGradient(0, H - 52, 0, H - 28);
  bar.addColorStop(0, '#2c3944');
  bar.addColorStop(0.5, '#18222a');
  bar.addColorStop(1, '#0b1116');
  ctx.fillStyle = bar;
  roundRectPath(ctx, 486, H - 52, 308, 24, 12);
  ctx.fill();
  ctx.strokeStyle = '#33424d';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  for (const gx of [486, 734]) {
    roundRectPath(ctx, gx, H - 60, 60, 36, 11);
    const gg = ctx.createLinearGradient(gx, H - 60, gx + 60, H - 24);
    gg.addColorStop(0, '#3a4854');
    gg.addColorStop(0.5, '#1a242c');
    gg.addColorStop(1, '#0a1015');
    ctx.fillStyle = gg;
    ctx.fill();
    ctx.strokeStyle = '#46545f';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  ctx.restore();
}

// ---- shared gauge chrome ----
function polar(angle, r) {
  return [Math.sin(angle) * r, -Math.cos(angle) * r];
}

function gaugeAngle(spec, value) {
  const f = clamp((value - spec.min) / (spec.max - spec.min), 0, 1);
  return (spec.start + f * spec.sweep) * DEG;
}

function drawGaugeChrome(ctx, label, sublabel, digital) {
  // bezel
  ctx.fillStyle = '#081117';
  ctx.beginPath(); ctx.arc(0, 0, 112, 0, Math.PI * 2); ctx.fill();
  const bez = ctx.createLinearGradient(-100, -100, 100, 100);
  bez.addColorStop(0, '#f0c684');
  bez.addColorStop(0.33, '#9a7038');
  bez.addColorStop(0.6, '#d8a45e');
  bez.addColorStop(1, '#6e4c26');
  ctx.strokeStyle = bez;
  ctx.lineWidth = 7;
  ctx.beginPath(); ctx.arc(0, 0, 106, 0, Math.PI * 2); ctx.stroke();
  // backlit face
  const face = ctx.createRadialGradient(0, -16, 6, 0, 0, 100);
  face.addColorStop(0, '#fffbea');
  face.addColorStop(0.55, '#f7e8c9');
  face.addColorStop(0.86, '#e4cd9f');
  face.addColorStop(1, '#c2a377');
  ctx.fillStyle = face;
  ctx.beginPath(); ctx.arc(0, 0, 101, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(70,52,28,0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, 100, 0, Math.PI * 2); ctx.stroke();
  // soft inner shadow at the rim makes the face sit under glass
  const rim = ctx.createRadialGradient(0, 0, 78, 0, 0, 101);
  rim.addColorStop(0, 'rgba(60,40,20,0)');
  rim.addColorStop(1, 'rgba(60,40,20,0.30)');
  ctx.fillStyle = rim;
  ctx.beginPath(); ctx.arc(0, 0, 100, 0, Math.PI * 2); ctx.fill();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (digital !== null && digital !== undefined) {
    roundRectPath(ctx, -38, 15, 76, 23, 4);
    ctx.fillStyle = '#15100b';
    ctx.fill();
    ctx.strokeStyle = 'rgba(180,132,70,0.8)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = '#ffc65c';
    ctx.font = `700 15px ${FONT_MONO}`;
    ctx.fillText(digital, 0, 27.5);
  }
  // instrument nameplate across the lower glass, so the caption never fights the dial numerals
  if (label) {
    roundRectPath(ctx, -44, 45, 88, 25, 4);
    ctx.fillStyle = 'rgba(18,15,12,0.9)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(196,148,84,0.7)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#ffe0a8';
    ctx.font = `700 ${sublabel ? 9.5 : 10.5}px ${FONT_UI}`;
    if ('letterSpacing' in ctx) {
      ctx.letterSpacing = '1.1px';
      ctx.fillText(label, 0, sublabel ? 55 : 58);
      ctx.letterSpacing = '0px';
    } else {
      ctx.fillText(label, 0, sublabel ? 55 : 58);
    }
    if (sublabel) {
      ctx.fillStyle = 'rgba(255,224,168,0.68)';
      ctx.font = `600 7.5px ${FONT_UI}`;
      ctx.fillText(sublabel, 0, 65);
    }
  }
}

function drawGaugeTicks(ctx, spec) {
  const minorTotal = spec.major * (spec.minor ?? 5);
  ctx.strokeStyle = '#2a221a';
  for (let i = 0; i <= minorTotal; i++) {
    const v = spec.min + ((spec.max - spec.min) * i) / minorTotal;
    const a = gaugeAngle(spec, v);
    const major = i % (spec.minor ?? 5) === 0;
    const [x0, y0] = polar(a, major ? 76 : 86);
    const [x1, y1] = polar(a, 96);
    ctx.lineWidth = major ? 3.4 : 1.7;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
  // labels
  ctx.fillStyle = '#2a221a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const tick of spec.labels) {
    const a = gaugeAngle(spec, tick.v);
    const [tx, ty] = polar(a, 64);
    ctx.font = tick.big ? `800 21px ${FONT_UI}` : `700 16px ${FONT_UI}`;
    ctx.fillText(tick.t, tx, ty + 0.5);
  }
}

function drawGaugeArcs(ctx, spec) {
  if (!spec.arcs) return;
  for (const arc of spec.arcs) {
    const a0 = gaugeAngle(spec, arc.from) - Math.PI / 2;
    const a1 = gaugeAngle(spec, arc.to) - Math.PI / 2;
    ctx.strokeStyle = arc.color;
    ctx.lineWidth = arc.width ?? 5;
    ctx.beginPath();
    ctx.arc(0, 0, arc.r ?? 83, a0, a1);
    ctx.stroke();
  }
}

function drawNeedle(ctx, spec, value, colour = '#221913') {
  const a = gaugeAngle(spec, value);
  ctx.save();
  ctx.rotate(a);
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(-3.4, 16);
  ctx.lineTo(-2.2, -62);
  ctx.lineTo(0, -80);
  ctx.lineTo(2.2, -62);
  ctx.lineTo(3.4, 16);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#e4603c';
  ctx.beginPath();
  ctx.moveTo(-2.1, -56);
  ctx.lineTo(0, -80);
  ctx.lineTo(2.1, -56);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // hub
  const hub = ctx.createRadialGradient(-2, -3, 1, 0, 0, 10);
  hub.addColorStop(0, '#ffe0a6');
  hub.addColorStop(0.6, '#b6833f');
  hub.addColorStop(1, '#5e3f1c');
  ctx.fillStyle = hub;
  ctx.beginPath(); ctx.arc(0, 0, 9.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#221913';
  ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI * 2); ctx.fill();
}

function drawGlassGlint(ctx) {
  ctx.strokeStyle = 'rgba(255,255,255,0.26)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, 86, -2.55, -1.75);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, 90, -2.45, -2.05);
  ctx.stroke();
}

function drawAirspeedGauge(ctx, cx, cy, r, value, exact) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(r / 100, r / 100);
  drawGaugeChrome(ctx, 'AIRSPEED', 'KNOTS', pad(exact, 3));
  const spec = {
    min: 0, max: 160, start: -120, sweep: 240, major: 8, minor: 2,
    labels: [0, 20, 40, 60, 80, 100, 120, 140, 160].map((v) => ({ v, t: String(v) })),
    arcs: [
      { from: 38, to: 88, color: '#f2f6f0', width: 5, r: 86 },
      { from: 46, to: 98, color: '#3f9d58', width: 4, r: 80 },
      { from: 98, to: 126, color: '#e0b23a', width: 4, r: 80 },
      { from: 127, to: 128, color: '#d84834', width: 6, r: 80 },
    ],
  };
  drawGaugeArcs(ctx, spec);
  drawGaugeTicks(ctx, spec);
  // stall wedge needle
  ctx.save();
  ctx.rotate(gaugeAngle(spec, 49));
  ctx.strokeStyle = 'rgba(216,72,52,0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, -92); ctx.lineTo(0, -80); ctx.stroke();
  ctx.restore();
  drawNeedle(ctx, spec, value);
  drawGlassGlint(ctx);
  ctx.restore();
}

function drawAltimeterGauge(ctx, cx, cy, r, smoothAlt, exactFt) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(r / 100, r / 100);
  drawGaugeChrome(ctx, 'ALTITUDE', 'FEET', pad(exactFt, 4));
  const spec = {
    min: 0, max: 1000, start: 0, sweep: 360,
    labels: [0, 100, 200, 300, 400, 500, 600, 700, 800, 900].map((v) => ({ v, t: String(v / 100) })),
  };
  // ticks every 20 ft, majors every 100
  ctx.strokeStyle = '#2a221a';
  for (let i = 0; i < 50; i++) {
    const v = i * 20;
    const a = gaugeAngle(spec, v);
    const major = i % 5 === 0;
    const [x0, y0] = polar(a, major ? 76 : 86);
    const [x1, y1] = polar(a, 96);
    ctx.lineWidth = major ? 3.2 : 1.5;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  }
  ctx.fillStyle = '#2a221a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const tick of spec.labels) {
    const a = gaugeAngle(spec, tick.v);
    const [tx, ty] = polar(a, 62);
    ctx.font = `700 17px ${FONT_UI}`;
    ctx.fillText(tick.t, tx, ty + 0.5);
  }
  drawNeedle(ctx, spec, smoothAlt % 1000, '#221913');
  drawGlassGlint(ctx);
  ctx.restore();
}

function drawVsiGauge(ctx, cx, cy, r, valueFpm, exactFpm) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(r / 100, r / 100);
  drawGaugeChrome(ctx, 'VERT SPEED', 'FPM ×100', `${exactFpm >= 0 ? '+' : '−'}${pad(Math.abs(exactFpm), 3)}`);
  const spec = {
    min: -2000, max: 2000, start: 0, sweep: 360,
    labels: [{ v: -1000, t: '10' }, { v: 1000, t: '10' }],
  };
  ctx.strokeStyle = '#2a221a';
  for (let i = -20; i <= 20; i++) {
    const v = i * 100;
    if (v === 0) continue;
    const a = gaugeAngle(spec, v);
    const major = i % 2 === 0;
    const [x0, y0] = polar(a, major ? 78 : 86);
    const [x1, y1] = polar(a, 96);
    ctx.lineWidth = major ? 3 : 1.5;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  }
  ctx.fillStyle = '#2a221a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 16px ${FONT_UI}`;
  ctx.fillText('0', 0, -62);
  ctx.fillText('10', 60, 14);
  ctx.fillText('10', -60, 14);
  drawNeedle(ctx, spec, clamp(valueFpm, -2000, 2000));
  drawGlassGlint(ctx);
  ctx.restore();
}

function drawHeadingGauge(ctx, cx, cy, r, headingDeg) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(r / 100, r / 100);
  drawGaugeChrome(ctx, 'HEADING', 'COMPASS', null);
  // compass card, rotated so the current heading sits under the lubber line
  const hdg = wrap360(headingDeg);
  for (let k = 0; k < 36; k++) {
    const deg = k * 10;
    const a = deg * DEG - hdg * DEG;
    const major = k % 3 === 0;
    const [x0, y0] = polar(a, major ? 74 : 86);
    const [x1, y1] = polar(a, 96);
    ctx.strokeStyle = '#2a221a';
    ctx.lineWidth = major ? 3.2 : 1.5;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    if (major) {
      const [tx, ty] = polar(a, 62);
      const names = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
      ctx.fillStyle = names[deg] ? '#b6402a' : '#2a221a';
      ctx.font = names[deg] ? `800 21px ${FONT_UI}` : `700 15px ${FONT_UI}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(names[deg] ?? String(deg / 10), tx, ty + 0.5);
    }
  }
  // fixed little aircraft silhouette in the middle
  ctx.save();
  ctx.fillStyle = '#e4603c';
  ctx.strokeStyle = '#221913';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, -22);
  ctx.lineTo(4, -4); ctx.lineTo(18, 2); ctx.lineTo(18, 7); ctx.lineTo(4, 5);
  ctx.lineTo(3, 15); ctx.lineTo(9, 20); ctx.lineTo(9, 23); ctx.lineTo(0, 21);
  ctx.lineTo(-9, 23); ctx.lineTo(-9, 20); ctx.lineTo(-3, 15);
  ctx.lineTo(-4, 5); ctx.lineTo(-18, 7); ctx.lineTo(-18, 2); ctx.lineTo(-4, -4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  // lubber line at the top
  ctx.fillStyle = '#ffb347';
  ctx.beginPath();
  ctx.moveTo(0, -99);
  ctx.lineTo(-7, -86);
  ctx.lineTo(7, -86);
  ctx.closePath();
  ctx.fill();
  drawGlassGlint(ctx);
  ctx.restore();
}

function drawAttitudeGauge(ctx, cx, cy, r, roll, pitch) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(r / 100, r / 100);
  // bezel
  ctx.fillStyle = '#081117';
  ctx.beginPath(); ctx.arc(0, 0, 113, 0, Math.PI * 2); ctx.fill();
  const bez = ctx.createLinearGradient(-100, -100, 100, 100);
  bez.addColorStop(0, '#f0c684');
  bez.addColorStop(0.35, '#9a7038');
  bez.addColorStop(0.65, '#d8a45e');
  bez.addColorStop(1, '#6e4c26');
  ctx.strokeStyle = bez;
  ctx.lineWidth = 7;
  ctx.beginPath(); ctx.arc(0, 0, 106, 0, Math.PI * 2); ctx.stroke();

  // ball
  ctx.save();
  ctx.beginPath(); ctx.arc(0, 0, 100, 0, Math.PI * 2); ctx.clip();
  ctx.translate(0, pitch * 205);
  ctx.rotate(-roll);
  const sky = ctx.createLinearGradient(0, -300, 0, 0);
  sky.addColorStop(0, '#1d5c88');
  sky.addColorStop(0.7, '#5aa7cf');
  sky.addColorStop(1, '#a9d8e8');
  ctx.fillStyle = sky;
  ctx.fillRect(-360, -420, 720, 420);
  const ground = ctx.createLinearGradient(0, 0, 0, 320);
  ground.addColorStop(0, '#9a6a3e');
  ground.addColorStop(1, '#4e3220');
  ctx.fillStyle = ground;
  ctx.fillRect(-360, 0, 720, 420);
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-360, 0); ctx.lineTo(360, 0); ctx.stroke();
  // pitch ladder: lines every 5 degrees, labelled every 10
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = `700 11px ${FONT_UI}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let d = -30; d <= 30; d += 5) {
    if (d === 0) continue;
    const y = -d * 4.0;
    const half = d % 10 === 0 ? 34 : 18;
    ctx.lineWidth = d % 10 === 0 ? 2 : 1.4;
    ctx.beginPath();
    ctx.moveTo(-half, y); ctx.lineTo(half, y);
    ctx.stroke();
    if (d % 10 === 0) {
      ctx.fillText(String(Math.abs(d)), -half - 12, y);
      ctx.fillText(String(Math.abs(d)), half + 12, y);
    }
  }
  ctx.restore();

  // bank scale at the top of the ball
  ctx.strokeStyle = 'rgba(255,252,240,0.9)';
  for (const b of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
    const a = (b * DEG);
    const len = b % 30 === 0 ? 12 : 8;
    const [x0, y0] = polar(a, 100);
    const [x1, y1] = polar(a, 100 - len);
    ctx.lineWidth = b === 0 ? 2.6 : 1.8;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  }
  // rotating bank pointer
  ctx.save();
  ctx.rotate(roll);
  ctx.fillStyle = '#ffb347';
  ctx.beginPath();
  ctx.moveTo(0, -86); ctx.lineTo(-7, -98); ctx.lineTo(7, -98);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // fixed aircraft symbol
  ctx.strokeStyle = '#241a12';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(-52, 0); ctx.lineTo(-16, 0);
  ctx.moveTo(16, 0); ctx.lineTo(52, 0);
  ctx.stroke();
  ctx.strokeStyle = '#ffb347';
  ctx.lineWidth = 4.4;
  ctx.beginPath();
  ctx.moveTo(-52, 0); ctx.lineTo(-16, 0);
  ctx.moveTo(16, 0); ctx.lineTo(52, 0);
  ctx.stroke();
  ctx.fillStyle = '#ffb347';
  ctx.strokeStyle = '#241a12';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.rect(-5, -5, 10, 10);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 4.6, 0, Math.PI * 2);
  ctx.fillStyle = '#241a12';
  ctx.fill();

  // glass glint
  ctx.strokeStyle = 'rgba(255,255,255,0.24)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(0, 0, 86, -2.6, -1.8);
  ctx.stroke();

  // nameplate
  roundRectPath(ctx, -42, 52, 84, 22, 4);
  ctx.fillStyle = 'rgba(18,15,12,0.9)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(196,148,84,0.7)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = '#ffe0a8';
  ctx.font = `700 9.5px ${FONT_UI}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if ('letterSpacing' in ctx) {
    ctx.letterSpacing = '1.1px';
    ctx.fillText('ATTITUDE', 0, 63.5);
    ctx.letterSpacing = '0px';
  } else {
    ctx.fillText('ATTITUDE', 0, 63.5);
  }
  ctx.restore();
}

function drawRpmGauge(ctx, cx, cy, r, value, exactRpm, engineOn) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(r / 100, r / 100);
  drawGaugeChrome(ctx, 'RPM', 'x100', pad(Math.round(exactRpm), 4));
  const spec = {
    min: 0, max: 3000, start: -120, sweep: 240, major: 6, minor: 2,
    labels: [0, 5, 10, 15, 20, 25, 30].map((v) => ({ v: v * 100, t: String(v) })),
    arcs: [
      { from: 1200, to: 2700, color: '#3f9d58', width: 5, r: 84 },
      { from: 2800, to: 2810, color: '#d84834', width: 6, r: 84 },
    ],
  };
  drawGaugeArcs(ctx, spec);
  drawGaugeTicks(ctx, spec);
  drawNeedle(ctx, spec, value);
  if (!engineOn) {
    ctx.fillStyle = 'rgba(20,14,10,0.55)';
    ctx.beginPath(); ctx.arc(0, 0, 100, 0, Math.PI * 2); ctx.fill();
  }
  drawGlassGlint(ctx);
  ctx.restore();
}

function drawFuelGauge(ctx, cx, cy, r, value, exact) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(r / 100, r / 100);
  drawGaugeChrome(ctx, 'FUEL', 'PERCENT', `${pad(exact, 2)}%`);
  const spec = {
    min: 0, max: 100, start: -120, sweep: 240, major: 4, minor: 4,
    labels: [{ v: 0, t: 'E', big: true }, { v: 25, t: '¼' }, { v: 50, t: '½' }, { v: 75, t: '¾' }, { v: 100, t: 'F', big: true }],
    arcs: [
      { from: 0, to: 15, color: '#d84834', width: 5, r: 84 },
      { from: 15, to: 100, color: '#3f9d58', width: 4, r: 84 },
    ],
  };
  drawGaugeArcs(ctx, spec);
  drawGaugeTicks(ctx, spec);
  drawNeedle(ctx, spec, value);
  drawGlassGlint(ctx);
  ctx.restore();
}

// =====================================================================================
//  HUD (both views)
// =====================================================================================

function hudPanel(ctx, x, y, w, h) {
  roundRectPath(ctx, x, y, w, h, 10);
  ctx.fillStyle = 'rgba(7,21,29,0.62)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,206,136,0.42)';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  // top inner sheen
  ctx.strokeStyle = 'rgba(255,236,200,0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + 12, y + 2.5);
  ctx.lineTo(x + w - 12, y + 2.5);
  ctx.stroke();
}

/**
 * Draw the HUD. view = {plane, sortie, target, viewMode, score, totalScore, sortieIndex,
 * sortieCount, message, time, flying, hint}
 */
export function drawHud(ctx, cam, view) {
  const u = cam.w / 1280;
  ctx.save();
  ctx.scale(u, u);
  const W = 1280;
  const H = cam.h / u;
  const { plane, sortie, target } = view;
  const kt = plane.v / KNOTS_TO_MS;
  const altFt = Math.max(0, plane.y * FT_PER_M);
  const vsi = plane.vs * FPM_PER_MS;
  const hdg = wrap360(plane.heading / DEG);

  ctx.textBaseline = 'alphabetic';

  // ---------------- AIRSPEED ----------------
  hudPanel(ctx, 20, 16, 304, 104);
  ctx.fillStyle = PALETTE.hudAmber;
  ctx.font = `700 12px ${FONT_UI}`;
  ctx.textAlign = 'left';
  block(ctx, 'A I R S P E E D', 38, 40, PALETTE.hudAmber, `700 12px ${FONT_UI}`, 2.2);
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = `600 11px ${FONT_MONO}`;
  const gs = Math.hypot(plane.gx, plane.gz) / KNOTS_TO_MS;
  ctx.fillText(`GS ${pad(gs, 3)} KT`, 304, 40);
  ctx.textAlign = 'right';
  ctx.fillStyle = plane.stallWarning ? '#ff7a5c' : PALETTE.hudWhite;
  ctx.font = `700 54px ${FONT_MONO}`;
  ctx.fillText(pad(kt, 3), 232, 92);
  ctx.fillStyle = PALETTE.hudAmber;
  ctx.font = `700 15px ${FONT_UI}`;
  ctx.fillText('KT', 292, 92);
  // stall-speed strip
  const spX = 38, spY = 102, spW = 268;
  ctx.fillStyle = 'rgba(255,255,255,0.13)';
  roundRectPath(ctx, spX, spY, spW, 5, 2.5); ctx.fill();
  const frac = clamp(kt / 140, 0, 1);
  const spCol = kt < 52 ? '#ff6a4c' : kt > 125 ? '#ffb347' : '#7de3b4';
  roundRectPath(ctx, spX, spY, Math.max(4, spW * frac), 5, 2.5); ctx.fillStyle = spCol; ctx.fill();
  const stallX = spX + spW * (49 / 140);
  ctx.fillStyle = '#ff6a4c';
  ctx.fillRect(stallX - 1, spY - 4, 2, 13);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,150,120,0.85)';
  ctx.font = `600 9px ${FONT_MONO}`;
  ctx.fillText('STALL 49', 305, 116);

  // ---------------- HEADING ----------------
  hudPanel(ctx, 468, 16, 344, 104);
  block(ctx, 'H E A D I N G', 486, 38, PALETTE.hudAmber, `700 12px ${FONT_UI}`, 1.6);
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = `600 11px ${FONT_MONO}`;
  ctx.fillText(`WIND ${pad(sortie.wind.fromDeg, 3)}° / ${pad(sortie.wind.knots, 2)} KT`, 796, 38);
  // compass tape
  const tapeX = 484, tapeY = 46, tapeW = 312, tapeH = 34;
  roundRectPath(ctx, tapeX, tapeY, tapeW, tapeH, 5);
  ctx.fillStyle = 'rgba(4,14,20,0.7)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,206,136,0.2)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.save();
  roundRectPath(ctx, tapeX, tapeY, tapeW, tapeH, 5);
  ctx.clip();
  const pxPerDeg = 4.2;
  const centerX = tapeX + tapeW / 2;
  const first = Math.floor((hdg - 40) / 5) * 5;
  ctx.textAlign = 'center';
  for (let d = first; d <= hdg + 40; d += 5) {
    const x = centerX + (d - hdg) * pxPerDeg;
    const major = ((d % 30) + 360) % 360 === 0;
    const mid = ((d % 10) + 360) % 360 === 0;
    ctx.strokeStyle = major ? 'rgba(255,226,170,0.95)' : mid ? 'rgba(244,251,255,0.75)' : 'rgba(244,251,255,0.4)';
    ctx.lineWidth = major ? 2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x, tapeY + tapeH - 2);
    ctx.lineTo(x, tapeY + tapeH - (major ? 12 : mid ? 9 : 6));
    ctx.stroke();
    if (major) {
      const label = pad(((d % 360) + 360) % 360 / 10, 2).replace(/^0(\d)$/, '$1');
      ctx.fillStyle = 'rgba(255,226,170,0.95)';
      ctx.font = `700 11px ${FONT_MONO}`;
      ctx.fillText(String(((d % 360) + 360) % 360), x, tapeY + 14);
    }
  }
  ctx.restore();
  // caret and readout
  ctx.fillStyle = '#ffb347';
  ctx.beginPath();
  ctx.moveTo(centerX, tapeY + tapeH + 1);
  ctx.lineTo(centerX - 6, tapeY + tapeH + 9);
  ctx.lineTo(centerX + 6, tapeY + tapeH + 9);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = PALETTE.hudWhite;
  ctx.textAlign = 'center';
  ctx.font = `700 22px ${FONT_MONO}`;
  ctx.fillText(`${pad(hdg, 3)}°  ${cardinal(hdg)}`, centerX, tapeY + tapeH + 30);

  // ---------------- ALTITUDE ----------------
  hudPanel(ctx, 956, 16, 304, 104);
  block(ctx, 'A L T I T U D E', 974, 40, PALETTE.hudAmber, `700 12px ${FONT_UI}`, 2.2);
  ctx.textAlign = 'right';
  ctx.fillStyle = vsi >= 0 ? '#9ff3d8' : '#ffd0a0';
  ctx.font = `600 11px ${FONT_MONO}`;
  ctx.fillText(`VS ${vsi >= 0 ? '+' : '−'}${pad(Math.abs(vsi), 3)} FPM`, 1242, 40);
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.hudWhite;
  ctx.font = `700 54px ${FONT_MONO}`;
  ctx.fillText(pad(altFt, 4), 1168, 92);
  ctx.fillStyle = PALETTE.hudAmber;
  ctx.font = `700 15px ${FONT_UI}`;
  ctx.fillText('FT', 1230, 92);
  // vertical-speed strip
  const vsX = 974, vsY = 102, vsW = 268;
  ctx.fillStyle = 'rgba(255,255,255,0.13)';
  roundRectPath(ctx, vsX, vsY, vsW, 5, 2.5); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.4)';
  ctx.fillRect(vsX + vsW / 2 - 0.8, vsY - 3, 1.6, 11);
  const vsFrac = clamp(vsi / 2000, -1, 1);
  const vsMarkerX = vsX + vsW / 2 + vsFrac * (vsW / 2 - 4);
  ctx.fillStyle = vsi >= 0 ? '#7de3b4' : '#ffb347';
  roundRectPath(ctx, vsMarkerX - 5, vsY - 3, 10, 11, 3); ctx.fill();

  // ---------------- SORTIE STRIP ----------------
  hudPanel(ctx, 20, 130, 470, 66);
  const sIdx = view.sortieIndex + 1, sCnt = view.sortieCount;
  block(ctx, `SORTIE ${sIdx}/${sCnt}  ·  ${sortie.def.name.toUpperCase()}`, 38, 152, PALETTE.hudAmber, `700 13px ${FONT_UI}`, 1.5);
  // ring pips
  const pipsY = 174;
  for (let i = 0; i < sortie.rings.length; i++) {
    const ring = sortie.rings[i];
    const px = 44 + i * 22;
    ctx.beginPath();
    ctx.arc(px, pipsY, 6.5, 0, Math.PI * 2);
    if (ring.result === 'centered') {
      ctx.fillStyle = '#ffd27a'; ctx.fill();
    } else if (ring.result === 'hit') {
      ctx.fillStyle = 'rgba(255,210,122,0.35)'; ctx.fill();
      ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 2; ctx.stroke();
    } else if (ring.result === 'miss') {
      ctx.strokeStyle = '#ff7a5c'; ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(px - 4, pipsY - 4); ctx.lineTo(px + 4, pipsY + 4); ctx.moveTo(px + 4, pipsY - 4); ctx.lineTo(px - 4, pipsY + 4); ctx.stroke();
    } else if (i === sortie.nextRing) {
      ctx.strokeStyle = '#ffe6a6'; ctx.lineWidth = 2.4; ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgba(244,251,255,0.35)'; ctx.lineWidth = 1.6; ctx.stroke();
    }
  }
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.hudWhite;
  ctx.font = `700 13px ${FONT_MONO}`;
  const hitCount = sortie.ringsHit;
  ctx.fillText(`RINGS ${hitCount}/${sortie.rings.length}`, 474, 154);
  ctx.fillStyle = PALETTE.hudAmber;
  ctx.font = `700 16px ${FONT_MONO}`;
  ctx.fillText(`SCORE ${pad(sortie.score + (sortie.phase === 'landed' ? 0 : 0), 5)}`, 474, 182);

  // ---------------- FUEL / THROTTLE / TIME STRIP ----------------
  hudPanel(ctx, 790, 130, 470, 66);
  block(ctx, 'F U E L', 808, 152, PALETTE.hudAmber, `700 11px ${FONT_UI}`, 1.5);
  const fbX = 808, fbY = 160, fbW = 180, fbH = 12;
  roundRectPath(ctx, fbX, fbY, fbW, fbH, 4);
  ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fill();
  const fuelFrac = clamp(plane.fuel, 0, 1);
  ctx.fillStyle = plane.fuel < 0.15 ? (Math.sin(view.time * 8) > 0 ? '#ff5a44' : '#b6402a') : plane.fuel < 0.3 ? '#ffb347' : '#6fd3b0';
  if (fuelFrac > 0.01) { roundRectPath(ctx, fbX, fbY, Math.max(5, fbW * fuelFrac), fbH, 4); ctx.fill(); }
  ctx.fillStyle = PALETTE.hudWhite;
  ctx.textAlign = 'left';
  ctx.font = `700 12px ${FONT_MONO}`;
  ctx.fillText(`${pad(fuelFrac * 100, 2)}%`, fbX + fbW + 8, fbY + 11);
  ctx.fillStyle = PALETTE.hudAmber;
  ctx.font = `700 10px ${FONT_UI}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  if ('letterSpacing' in ctx) ctx.letterSpacing = '1px';
  ctx.fillText('THROTTLE', 808, 190);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  const tbX = 884, tbY = 179, tbW = 104, tbH = 10;
  roundRectPath(ctx, tbX, tbY, tbW, tbH, 4);
  ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fill();
  if (plane.throttle > 0.01) { roundRectPath(ctx, tbX, tbY, Math.max(4, tbW * plane.throttleLever), tbH, 4); ctx.fillStyle = '#ffd27a'; ctx.fill(); }
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.hudWhite;
  ctx.font = `700 13px ${FONT_MONO}`;
  ctx.fillText(`T+${formatTime(sortie.time)}`, 1242, 154);
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = `600 11px ${FONT_MONO}`;
  ctx.fillText(`PAR ${formatTime(sortie.def.parTime)}   WIND ${pad(sortie.wind.knots, 2)} KT`, 1242, 174);

  // ---------------- RING / RUNWAY GUIDANCE ----------------
  if (view.flying && target) {
    if (target.kind === 'ring') drawRingGuidance(ctx, cam, view, target, W, H);
    else drawRunwayGuidance(ctx, cam, view, target, W, H);
  }

  // ---------------- flight path marker ----------------
  if (view.flying && !plane.onGround) {
    const ahead = 380;
    const gs = Math.hypot(plane.gx, plane.gz) || 1;
    const dx = plane.gx / gs, dz = plane.gz / gs;
    const vy = plane.vs / gs;
    const fp = project(cam, plane.x + dx * ahead, plane.y + vy * ahead, plane.z + dz * ahead);
    if (!fp.behind) {
      const fx = fp.x / u, fy = fp.y / u;
      ctx.strokeStyle = 'rgba(255,236,190,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(fx, fy, 7, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(fx - 20, fy); ctx.lineTo(fx - 7, fy);
      ctx.moveTo(fx + 7, fy); ctx.lineTo(fx + 20, fy);
      ctx.moveTo(fx, fy - 7); ctx.lineTo(fx, fy - 14);
      ctx.stroke();
    }
  }

  // ---------------- message banner ----------------
  if (view.message && view.time < view.message.until) {
    const left = view.message.until - view.time;
    const alpha = clamp(left / 0.5, 0, 1) * clamp((view.message.until - view.message.start) - left < 0 ? 1 : 1, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    ctx.font = `800 30px ${FONT_UI}`;
    ctx.fillStyle = 'rgba(6,18,25,0.55)';
    const tw = ctx.measureText(view.message.text).width;
    roundRectPath(ctx, 640 - tw / 2 - 26, 198, tw + 52, view.message.sub ? 74 : 48, 10);
    ctx.fill();
    ctx.fillStyle = view.message.color ?? '#ffe6a6';
    ctx.fillText(view.message.text, 640, 232);
    if (view.message.sub) {
      ctx.font = `600 15px ${FONT_MONO}`;
      ctx.fillStyle = 'rgba(244,251,255,0.88)';
      ctx.fillText(view.message.sub, 640, 260);
    }
    ctx.restore();
  }

  // ---------------- control hint (chase view, first seconds or on H) ----------------
  const showHint = view.hint > 0 && view.viewMode === 'chase';
  if (showHint) {
    ctx.globalAlpha = clamp(view.hint / 1.5, 0, 1) * 0.92;
    ctx.textAlign = 'center';
    ctx.font = `600 13px ${FONT_MONO}`;
    const text = 'W/S THROTTLE   A/D BANK   ↑↓ PITCH   SPACE BRAKES   V VIEW   P PAUSE   M SOUND';
    const tw = ctx.measureText(text).width;
    roundRectPath(ctx, 640 - tw / 2 - 20, H - 46, tw + 40, 30, 8);
    ctx.fillStyle = 'rgba(6,18,25,0.6)'; ctx.fill();
    ctx.fillStyle = 'rgba(255,236,200,0.92)';
    ctx.fillText(text, 640, H - 26);
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}

function block(ctx, text, x, y, color, font, spacing) {
  ctx.save();
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  if ('letterSpacing' in ctx) {
    ctx.letterSpacing = `${spacing}px`;
    ctx.fillText(text, x, y);
    ctx.letterSpacing = '0px';
  } else {
    ctx.fillText(text, x, y);
  }
  ctx.restore();
}

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${pad(Math.floor(s / 60), 2)}:${pad(s % 60, 2)}`;
}

function drawRingGuidance(ctx, cam, view, target, W, H) {
  const u = cam.w / 1280;
  const sortie = view.sortie;
  const ring = sortie.rings[target.index];
  const scr = ringScreen(cam, ring);
  const label = `RING ${target.index + 1}  ·  ${pad(target.dist, 3)} M`;
  if (scr && scr.x / u > 40 && scr.x / u < W - 40 && scr.y / u > 150 && scr.y / u < H - 80) {
    const x = scr.x / u, y = scr.y / u;
    const r = clamp(scr.radiusPx / u, 26, 150) + 14;
    ctx.strokeStyle = 'rgba(255,220,150,0.95)';
    ctx.lineWidth = 2.4;
    const corner = clamp(r * 0.42, 12, 26);
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      ctx.beginPath();
      ctx.moveTo(x + sx * r, y + sy * (r - corner));
      ctx.lineTo(x + sx * r, y + sy * r);
      ctx.lineTo(x + sx * (r - corner), y + sy * r);
      ctx.stroke();
    }
    // leader + label above the hoop
    const labelY = clamp(y - r - 24, 170, H - 90);
    ctx.font = `700 13px ${FONT_MONO}`;
    const tw = ctx.measureText(label).width;
    roundRectPath(ctx, x - tw / 2 - 10, labelY - 16, tw + 20, 24, 6);
    ctx.fillStyle = 'rgba(7,21,29,0.66)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,206,136,0.5)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#ffe6a6';
    ctx.textAlign = 'center';
    ctx.fillText(label, x, labelY + 1);
    if (Math.abs(target.altDelta) > 6) {
      const hint = target.altDelta > 0 ? `CLIMB ${Math.round(target.altDelta)} M` : `DESCEND ${Math.round(-target.altDelta)} M`;
      ctx.font = `700 11px ${FONT_MONO}`;
      const hw = ctx.measureText(hint).width;
      roundRectPath(ctx, x - hw / 2 - 8, labelY + 10, hw + 16, 18, 5);
      ctx.fillStyle = 'rgba(7,21,29,0.7)';
      ctx.fill();
      ctx.fillStyle = target.altDelta > 0 ? '#9ff3d8' : '#ffd0a0';
      ctx.fillText(hint, x, labelY + 23);
    }
  } else {
    drawSteerArrow(ctx, target.offDeg, label, W, H, '#ffe6a6');
  }
}

function drawRunwayGuidance(ctx, cam, view, target, W, H) {
  const u = cam.w / 1280;
  const plane = view.plane;
  const rwy = view.sortie.runway;
  const ahead = target.thresholdDist;
  if (ahead < -30 && view.sortie.phase !== 'rollout') {
    // already past the threshold
    drawSteerArrow(ctx, target.offDeg, 'GO AROUND — TURN BACK TO THE FIELD', W, H, '#ffb347');
    return;
  }
  if (ahead > 3800) {
    // still out with the rings; point at the field
    drawSteerArrow(ctx, target.offDeg, `RWY ${rwy.number}  ·  ${(target.dist / 1000).toFixed(1)} KM`, W, H, '#ffe6a6');
    return;
  }
  // ---- final approach panel on the right side ----
  const X = 986, Y = 218, PW = 276, PH = 196;
  hudPanel(ctx, X, Y, PW, PH);
  ctx.textAlign = 'left';
  block(ctx, `FINAL  ·  RUNWAY ${rwy.number}`, X + 16, Y + 28, '#ffe6a6', `800 15px ${FONT_UI}`, 1.4);
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = `600 11px ${FONT_MONO}`;
  ctx.fillText(`${view.sortie.destination.name.toUpperCase()}  ·  ${pad(target.thresholdDist, 4)} M TO THRESHOLD`, X + 16, Y + 46);

  // localiser bar
  const lat = target.lateral;
  const locY = Y + 72;
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  roundRectPath(ctx, X + 16, locY, PW - 32, 8, 4); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fillRect(X + PW / 2 - 1, locY - 5, 2, 18);
  const maxLat = Math.max(40, rwy.width * 2.2);
  const mX = X + PW / 2 + clamp(lat / maxLat, -1, 1) * (PW / 2 - 22);
  ctx.fillStyle = Math.abs(lat) < rwy.width / 2 ? '#7de3b4' : '#ffb347';
  ctx.beginPath();
  ctx.moveTo(mX, locY - 8); ctx.lineTo(mX - 6, locY - 18); ctx.lineTo(mX + 6, locY - 18);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = PALETTE.hudWhite;
  ctx.font = `700 12px ${FONT_MONO}`;
  ctx.textAlign = 'left';
  ctx.fillText(Math.abs(lat) < 2 ? 'ON CENTRELINE' : `${lat < 0 ? '◀ LEFT' : 'RIGHT ▶'} ${Math.abs(lat).toFixed(0)} M`, X + 16, locY + 28);

  // glideslope: the 3 degree path is the target
  const expected = Math.max(0, target.thresholdDist) * Math.tan(3 * DEG);
  const gsDev = plane.y - expected;       // positive = above the path
  const gsY = Y + 122;
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  roundRectPath(ctx, X + 16, gsY, PW - 32, 8, 4); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fillRect(X + PW / 2 - 1, gsY - 5, 2, 18);
  const gsX = X + PW / 2 + clamp(-gsDev / 45, -1, 1) * (PW / 2 - 22);
  ctx.fillStyle = Math.abs(gsDev) < 9 ? '#7de3b4' : '#ffb347';
  ctx.beginPath();
  ctx.moveTo(gsX, gsY - 8); ctx.lineTo(gsX - 6, gsY - 18); ctx.lineTo(gsX + 6, gsY - 18);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = PALETTE.hudWhite;
  ctx.fillText(Math.abs(gsDev) < 5 ? 'ON GLIDEPATH' : gsDev > 0 ? `HIGH  +${Math.round(gsDev * FT_PER_M)} FT` : `LOW  −${Math.round(-gsDev * FT_PER_M)} FT`, X + 16, gsY + 28);

  // speed & sink callout line
  const kt = plane.v / KNOTS_TO_MS;
  const sink = -plane.vs;
  ctx.textAlign = 'left';
  ctx.fillStyle = kt >= 50 && kt <= 75 ? '#7de3b4' : '#ffb347';
  ctx.font = `700 12px ${FONT_MONO}`;
  ctx.fillText(`${pad(kt, 3)} KT`, X + 16, Y + 176);
  ctx.fillStyle = sink < 3.2 ? '#7de3b4' : '#ffb347';
  ctx.fillText(`${sink >= 0 ? 'SINK' : 'CLIMB'} ${Math.abs(sink).toFixed(1)} M/S`, X + 104, Y + 176);
}

/** Edge-of-screen arrow pointing toward a target that is off-screen or behind. */
function drawSteerArrow(ctx, offDeg, label, W, H, color) {
  const cx = W / 2, cy = 430;
  const rx = 470, ry = 300;
  const ang = offDeg * DEG;
  const ax = cx + Math.sin(ang) * rx;
  const ay = cy - Math.cos(ang) * ry;
  ctx.save();
  ctx.translate(clamp(ax, 90, W - 90), clamp(ay, 190, H - 120));
  ctx.rotate(ang);
  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(8,18,26,0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -26); ctx.lineTo(20, 12); ctx.lineTo(0, 3); ctx.lineTo(-20, 12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.rotate(-ang);
  ctx.font = `700 13px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(7,21,29,0.7)';
  const tw = ctx.measureText(label).width;
  roundRectPath(ctx, -tw / 2 - 10, 22, tw + 20, 24, 6);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillText(label, 0, 39);
  ctx.restore();
}
