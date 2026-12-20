// The pages around the flight: title card, sortie briefing, how-to-fly sheet, pause card and the
// sortie results. Everything is laid out in 1280x900 design space and scaled to the canvas, and
// every interactive element registers a clickable rect the game loop hit-tests.

import { SORTIES, ISLAND_BY_ID, PALETTE } from './config.js';

const UISERIF = '"DejaVu Serif", "Liberation Serif", Georgia, serif';
const UISANS = '"DejaVu Sans", "Liberation Sans", Arial, sans-serif';
const UIMONO = '"DejaVu Sans Mono", "Liberation Mono", monospace';

function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
function pad(n, width) { return String(Math.max(0, Math.round(n))).padStart(width, '0'); }

function rr(ctx, x, y, w, h, r) {
  const q = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + q, y);
  ctx.lineTo(x + w - q, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + q);
  ctx.lineTo(x + w, y + h - q);
  ctx.quadraticCurveTo(x + w, y + h, x + w - q, y + h);
  ctx.lineTo(x + q, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - q);
  ctx.lineTo(x, y + q);
  ctx.quadraticCurveTo(x, y, x + q, y);
  ctx.closePath();
}

function spaced(ctx, text, x, y, font, colour, spacing = 0, align = 'left') {
  ctx.save();
  ctx.font = font;
  ctx.fillStyle = colour;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  if ('letterSpacing' in ctx) {
    ctx.letterSpacing = `${spacing}px`;
    ctx.fillText(text, x, y);
    ctx.letterSpacing = '0px';
  } else {
    // manual tracking for engines without letterSpacing
    if (align === 'center') x -= (text.length * spacing) / 2;
    for (const ch of text) {
      ctx.fillText(ch, x, y);
      x += ctx.measureText(ch).width + spacing;
    }
  }
  ctx.restore();
}

function wrapLines(ctx, text, maxWidth, font) {
  ctx.save();
  ctx.font = font;
  const words = text.split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const trial = line ? `${line} ${w}` : w;
    if (ctx.measureText(trial).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else line = trial;
  }
  if (line) lines.push(line);
  ctx.restore();
  return lines;
}

function drawCard(ctx, x, y, w, h, opts = {}) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 34;
  ctx.shadowOffsetY = 12;
  rr(ctx, x, y, w, h, 18);
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, opts.top ?? 'rgba(14,36,47,0.93)');
  g.addColorStop(1, opts.bottom ?? 'rgba(6,19,27,0.96)');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();

  // brass frame with a thin inner hairline
  rr(ctx, x, y, w, h, 18);
  const frame = ctx.createLinearGradient(x, y, x + w, y + h);
  frame.addColorStop(0, '#f3cd8e');
  frame.addColorStop(0.35, '#9a7038');
  frame.addColorStop(0.7, '#d8a45e');
  frame.addColorStop(1, '#7a552a');
  ctx.strokeStyle = frame;
  ctx.lineWidth = 2;
  ctx.stroke();
  rr(ctx, x + 6, y + 6, w - 12, h - 12, 13);
  ctx.strokeStyle = 'rgba(255,214,150,0.16)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawButton(ctx, b, pointer) {
  const hover = pointer && pointer.x >= b.x && pointer.x <= b.x + b.w && pointer.y >= b.y && pointer.y <= b.y + b.h;
  ctx.save();
  if (b.primary && !b.disabled) {
    const g = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
    g.addColorStop(0, hover ? '#ffe9b4' : '#ffd98f');
    g.addColorStop(1, hover ? '#eab252' : '#d99a3c');
    rr(ctx, b.x, b.y, b.w, b.h, b.h / 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = '#5a3c16';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  } else {
    rr(ctx, b.x, b.y, b.w, b.h, b.h / 2);
    ctx.fillStyle = b.disabled ? 'rgba(20,36,46,0.55)' : hover ? 'rgba(46,86,102,0.85)' : 'rgba(18,42,54,0.8)';
    ctx.fill();
    ctx.strokeStyle = b.disabled ? 'rgba(160,170,176,0.25)' : hover ? '#ffe0a0' : 'rgba(255,206,136,0.55)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
  ctx.font = `700 ${b.font ?? 16}px ${UISANS}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = b.disabled ? 'rgba(170,182,188,0.5)' : b.primary ? '#182a34' : '#ffeccb';
  ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1);
  ctx.restore();
  return hover;
}

function bullet(ctx, x, y, text, font, colour, maxWidth, lh = 22) {
  const lines = wrapLines(ctx, text, maxWidth, font);
  ctx.font = font;
  ctx.fillStyle = colour;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  lines.forEach((ln, i) => ctx.fillText(ln, x, y + i * lh));
  return y + lines.length * lh;
}

function keycap(ctx, x, y, label, w = null) {
  ctx.font = `700 12px ${UIMONO}`;
  const tw = w ?? Math.max(30, ctx.measureText(label).width + 16);
  rr(ctx, x, y - 15, tw, 22, 5);
  ctx.fillStyle = 'rgba(255,214,140,0.12)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,206,136,0.6)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = '#ffe6a6';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + tw / 2, y - 3.5);
  return x + tw + 9;
}

function emblem(ctx, cx, cy, r) {
  // A little post-horn roundel: gold ring, coral horn, three speed lines.
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = 'rgba(255,198,92,0.12)';
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#ffc65c';
  ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#e4603c';
  ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.arc(0, 2, r * 0.52, Math.PI * 0.22, Math.PI * 1.5); ctx.stroke();
  ctx.fillStyle = '#ffc65c';
  ctx.beginPath(); ctx.arc(0, 3, r * 0.16, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#ffe6a6';
  ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.moveTo(-r * 0.38, -r * 0.42); ctx.lineTo(r * 0.42, -r * 0.42); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-r * 0.3, -r * 0.64); ctx.lineTo(r * 0.3, -r * 0.64); ctx.stroke();
  ctx.restore();
}

function beginScreen(ctx, cam) {
  const u = cam.w / 1280;
  ctx.save();
  ctx.scale(u, u);
  return { u, W: 1280, H: cam.h / u };
}

// =====================================================================================
//  TITLE
// =====================================================================================

export function drawTitle(ctx, cam, state) {
  const { W, H } = beginScreen(ctx, cam);
  const buttons = [];
  const pointer = state.pointer;
  const x = 648, y = 56, w = 584, h = 788;

  drawCard(ctx, x, y, w, h);

  emblem(ctx, x + 60, y + 58, 26);
  spaced(ctx, 'TRACKWELL AI FLEET', x + 102, y + 54, `700 12px ${UISANS}`, '#ffd27a', 2.4);
  spaced(ctx, 'MAKE.FUN BOUNTY ENTRY  ·  SET IN THE GOLDEN ISLES', x + 102, y + 72, `600 10.5px ${UISANS}`, 'rgba(244,251,255,0.62)', 1.4);

  // wordmark
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `700 74px ${UISERIF}`;
  ctx.fillStyle = '#fff6e3';
  ctx.fillText('Skyward', x + 42, y + 158);
  const postGrad = ctx.createLinearGradient(0, y + 176, 0, y + 244);
  postGrad.addColorStop(0, '#ffe9b4');
  postGrad.addColorStop(1, '#e3a144');
  ctx.fillStyle = postGrad;
  ctx.fillText('Post', x + 42, y + 232);
  ctx.font = `italic 600 20px ${UISERIF}`;
  ctx.fillStyle = 'rgba(255,236,200,0.86)';
  ctx.fillText('— mail over the Golden Isles', x + 44, y + 262);

  // brass rule
  const rule = ctx.createLinearGradient(x + 42, 0, x + w - 42, 0);
  rule.addColorStop(0, 'rgba(255,206,136,0.9)');
  rule.addColorStop(1, 'rgba(255,206,136,0.05)');
  ctx.fillStyle = rule;
  ctx.fillRect(x + 42, y + 280, w - 84, 1.6);

  let ty = y + 316;
  ty = bullet(
    ctx, x + 42, ty,
    'The evening post is late and the light is going. Fly the Kestrel K-2 along the island chain, thread the glowing mail rings in order, mind your throttle and your fuel, then set her down on the marked runway. Four sorties, a fresher wind each time.',
    `400 15.5px ${UISANS}`, 'rgba(244,251,255,0.88)', w - 84, 23.5,
  );

  // controls, two columns
  const ctlY = ty + 22;
  spaced(ctx, 'CONTROLS', x + 42, ctlY, `700 11px ${UISANS}`, '#ffd27a', 2);
  const colA = x + 42, colB = x + 312;
  let ky = ctlY + 28;
  const leftKeys = [['W / S', 'throttle up / down'], ['A / D', 'bank left / right'], ['↑ / ↓', 'nose down / up'], ['Space', 'wheel brakes']];
  const rightKeys = [['Drag', 'mouse — steer & pitch'], ['Wheel', 'mouse — throttle trim'], ['V', 'chase / cockpit view'], ['P  ·  M', 'pause  ·  sound']];
  for (let i = 0; i < 4; i++) {
    let kx = keycap(ctx, colA, ky, leftKeys[i][0]);
    ctx.font = `400 13.5px ${UISANS}`;
    ctx.fillStyle = 'rgba(244,251,255,0.84)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(leftKeys[i][1], kx, ky - 3.5);
    kx = keycap(ctx, colB, ky, rightKeys[i][0]);
    ctx.font = `400 13.5px ${UISANS}`;
    ctx.fillStyle = 'rgba(244,251,255,0.84)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(rightKeys[i][1], kx, ky - 3.5);
    ky += 30;
  }

  // sortie chips
  const chipY = ky + 8;
  spaced(ctx, 'SORTIES', x + 42, chipY, `700 11px ${UISANS}`, '#ffd27a', 2);
  const unlocked = state.unlocked ?? 1;
  const chipW = 244, chipH = 34, chipGap = 10;
  for (let i = 0; i < SORTIES.length; i++) {
    const col = i % 2, row = Math.floor(i / 2);
    const bx = x + 42 + col * (chipW + chipGap);
    const by = chipY + 12 + row * (chipH + 8);
    const locked = i >= unlocked;
    const selected = state.sortieIndex === i;
    const hover = pointer && pointer.x >= bx && pointer.x <= bx + chipW && pointer.y >= by && pointer.y <= by + chipH;
    rr(ctx, bx, by, chipW, chipH, 9);
    ctx.fillStyle = locked ? 'rgba(20,34,44,0.5)' : selected ? 'rgba(255,198,92,0.2)' : hover ? 'rgba(46,86,102,0.75)' : 'rgba(18,42,54,0.7)';
    ctx.fill();
    ctx.strokeStyle = locked ? 'rgba(160,170,176,0.22)' : selected ? '#ffd27a' : 'rgba(255,206,136,0.38)';
    ctx.lineWidth = selected ? 2 : 1.2;
    ctx.stroke();
    ctx.font = `700 12.5px ${UIMONO}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = locked ? 'rgba(170,182,188,0.55)' : selected ? '#ffe6a6' : '#f4fbff';
    ctx.fillText(`${i + 1}`, bx + 12, by + chipH / 2 + 0.5);
    ctx.font = `600 13px ${UISANS}`;
    ctx.fillText(locked ? 'Locked' : SORTIES[i].name, bx + 30, by + chipH / 2 + 0.5);
    ctx.textAlign = 'right';
    ctx.font = `600 11px ${UIMONO}`;
    ctx.fillStyle = locked ? 'rgba(170,182,188,0.45)' : 'rgba(255,214,150,0.75)';
    ctx.fillText(locked ? '—' : `${SORTIES[i].rings.length} rings`, bx + chipW - 12, by + chipH / 2 + 0.5);
    if (!locked) buttons.push({ id: `sortie:${i}`, x: bx, y: by, w: chipW, h: chipH });
  }

  // action buttons
  const btnY = y + h - 78;
  const sortie = SORTIES[state.sortieIndex];
  const takeoff = { id: 'takeoff', label: `Take off  ·  ${sortie.name}  ▸`, x: x + 42, y: btnY, w: 286, h: 48, primary: true, font: 15 };
  const help = { id: 'help', label: 'How to fly', x: x + 342, y: btnY, w: 200, h: 48 };
  buttons.push(takeoff, help);
  drawButton(ctx, help, pointer);
  drawButton(ctx, takeoff, pointer);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `600 11px ${UIMONO}`;
  ctx.fillStyle = 'rgba(244,251,255,0.5)';
  const best = state.bestTotal > 0 ? `BEST TOTAL ${pad(state.bestTotal, 5)}  ·  ` : '';
  ctx.fillText(`${best}SOUND ${state.muted ? 'OFF' : 'ON'}  ·  KEYS OR MOUSE  ·  OFFLINE, NO ACCOUNT`, x + 44, y + h - 16);

  ctx.restore();
  state.buttons = buttons;
}

// =====================================================================================
//  BRIEFING
// =====================================================================================

export function drawBriefing(ctx, cam, state) {
  const { W, H } = beginScreen(ctx, cam);
  const buttons = [];
  const pointer = state.pointer;
  const def = SORTIES[state.sortieIndex];
  const dest = ISLAND_BY_ID[def.dest];
  const w = 620, h = 560, x = 68, y = Math.round((H - h) / 2);

  drawCard(ctx, x, y, w, h);
  spaced(ctx, `SORTIE ${state.sortieIndex + 1} OF ${SORTIES.length}`, x + 44, y + 54, `700 12px ${UISANS}`, '#ffd27a', 2.4);
  ctx.font = `700 46px ${UISERIF}`;
  ctx.fillStyle = '#fff6e3';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(def.name, x + 44, y + 106);

  const rule = ctx.createLinearGradient(x + 44, 0, x + w - 44, 0);
  rule.addColorStop(0, 'rgba(255,206,136,0.9)');
  rule.addColorStop(1, 'rgba(255,206,136,0.05)');
  ctx.fillStyle = rule;
  ctx.fillRect(x + 44, y + 126, w - 88, 1.6);

  let ty = bullet(ctx, x + 44, y + 160, def.brief, `400 16px ${UISANS}`, 'rgba(244,251,255,0.9)', w - 88, 24.5);

  // facts grid
  const fy = Math.max(ty + 18, y + 250);
  const facts = [
    ['MAIL RINGS', `${def.rings.length}`],
    ['DESTINATION', `${dest.name.toUpperCase()}  ·  RWY ${dest.runway.number}`],
    ['WIND', `${pad(def.wind.fromDeg, 3)}° / ${pad(def.wind.knots, 2)} KT`],
    ['FUEL ON BOARD', `${pad(def.fuel * 100, 2)} %`],
    ['PAR TIME', `${pad(Math.floor(def.parTime / 60), 2)}:${pad(def.parTime % 60, 2)}`],
    ['RUNWAY', `${dest.runway.length} M  ·  ${dest.runway.width} M WIDE`],
  ];
  const fw = 260, fh = 58, gap = 12;
  for (let i = 0; i < facts.length; i++) {
    const col = i % 2, row = Math.floor(i / 2);
    const bx = x + 44 + col * (fw + gap), by = fy + row * (fh + 10);
    rr(ctx, bx, by, fw, fh, 9);
    ctx.fillStyle = 'rgba(18,42,54,0.72)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,206,136,0.32)';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    spaced(ctx, facts[i][0], bx + 14, by + 21, `700 10px ${UISANS}`, 'rgba(255,210,122,0.9)', 1.4);
    ctx.font = `700 16px ${UIMONO}`;
    ctx.fillStyle = '#f4fbff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(facts[i][1], bx + 14, by + 44);
  }

  const btnY = y + h - 76;
  const back = { id: 'back', label: '◂  Back', x: x + 44, y: btnY, w: 150, h: 46 };
  const fly = { id: 'fly', label: 'Roll onto the runway  ·  FLY  ▸', x: x + 210, y: btnY, w: 366, h: 46, primary: true };
  buttons.push(back, fly);
  drawButton(ctx, back, pointer);
  drawButton(ctx, fly, pointer);

  ctx.restore();
  state.buttons = buttons;
}

// =====================================================================================
//  HOW TO FLY
// =====================================================================================

export function drawHelp(ctx, cam, state) {
  const { W, H } = beginScreen(ctx, cam);
  const buttons = [];
  const pointer = state.pointer;

  ctx.fillStyle = 'rgba(4,12,18,0.62)';
  ctx.fillRect(0, 0, W, H);

  const w = 900, h = 690, x = (W - w) / 2, y = (H - h) / 2;
  drawCard(ctx, x, y, w, h);
  spaced(ctx, 'HOW TO FLY THE POST', x + 48, y + 58, `700 13px ${UISANS}`, '#ffd27a', 2.6);
  ctx.font = `700 40px ${UISERIF}`;
  ctx.fillStyle = '#fff6e3';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('The Kestrel K-2 and the mail run', x + 48, y + 104);
  const rule = ctx.createLinearGradient(x + 48, 0, x + w - 48, 0);
  rule.addColorStop(0, 'rgba(255,206,136,0.9)');
  rule.addColorStop(1, 'rgba(255,206,136,0.05)');
  ctx.fillStyle = rule;
  ctx.fillRect(x + 48, y + 122, w - 96, 1.6);

  // left column: controls
  let ly = y + 164;
  spaced(ctx, 'THE CONTROLS', x + 48, ly, `700 11px ${UISANS}`, '#ffd27a', 2);
  ly += 30;
  const rows = [
    ['W / S  ·  ⇧ / ⌃', 'Throttle up / down. Full throttle cruises near 113 kt.'],
    ['A / D  ·  ← / →', 'Bank left / right. The aircraft leans into the turn.'],
    ['↑ / ↓', 'Nose down / up. Speed is life: lower the nose to regain it.'],
    ['Space', 'Wheel brakes on the rollout — stop with runway to spare.'],
    ['Mouse drag', 'Steer like a stick: drag right to bank, back to raise the nose.'],
    ['Mouse wheel', 'Trim the throttle.'],
    ['V', 'Swap the chase view and the cockpit view.'],
    ['P / Esc  ·  M', 'Pause the flight. Mute the engine and the post horn.'],
  ];
  for (const [k, v] of rows) {
    ctx.font = `700 12px ${UIMONO}`;
    ctx.fillStyle = '#ffe6a6';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(k, x + 48, ly);
    ctx.font = `400 13.5px ${UISANS}`;
    ctx.fillStyle = 'rgba(244,251,255,0.86)';
    ctx.fillText(v, x + 196, ly);
    ly += 30;
  }

  // right column: rules of the post
  let ry = y + 164;
  spaced(ctx, 'THE RULES OF THE POST', x + 500, ry, `700 11px ${UISANS}`, '#ffd27a', 2);
  ry += 30;
  const rules = [
    'Thread the rings in order. A ring pays 100 — thread the middle half of the hoop and it pays 125.',
    'The arrows and corner brackets point to the next ring. If a ring slips past, the next one lights up: keep flying.',
    'After the last ring, the HUD switches to final. Line up with the runway, keep the wings level and glide down the 3° path.',
    'Landing quality runs 0–100 from centreline, sink rate, approach speed and how much runway is left at the stop. It pays three times its score.',
    'Beat the par time and land with fuel still in the tanks for bonus points.',
    'The wing quits flying under 49 kt, and the nose drops in a stall. Add throttle, ease the nose down, live to fly again.',
    'The wind pushes you off the centreline and gusts grow with each sortie. Crab into it.',
    'Touch down on the asphalt inside the runway edges, wings level, sink under 3 m/s and at 47–70 kt.',
  ];
  const tw = w - 548;
  for (const r of rules) {
    ctx.fillStyle = '#e4603c';
    ctx.beginPath();
    ctx.arc(x + 506, ry - 5, 3, 0, Math.PI * 2);
    ctx.fill();
    ry = bullet(ctx, x + 520, ry, r, `400 13px ${UISANS}`, 'rgba(244,251,255,0.86)', tw, 19.5);
    ry += 9;
  }

  const ok = { id: 'closehelp', label: 'Got it  ·  ready to fly', x: x + w - 280, y: y + h - 68, w: 232, h: 44, primary: true };
  buttons.push(ok);
  drawButton(ctx, ok, pointer);

  ctx.restore();
  state.buttons = buttons;
}

// =====================================================================================
//  PAUSE
// =====================================================================================

export function drawPaused(ctx, cam, state) {
  const { W, H } = beginScreen(ctx, cam);
  const buttons = [];
  const pointer = state.pointer;

  ctx.fillStyle = 'rgba(4,12,18,0.55)';
  ctx.fillRect(0, 0, W, H);

  const w = 560, h = 430, x = (W - w) / 2, y = (H - h) / 2;
  drawCard(ctx, x, y, w, h);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `700 46px ${UISERIF}`;
  ctx.fillStyle = '#fff6e3';
  ctx.fillText('Paused', x + w / 2, y + 92);
  ctx.font = `italic 400 17px ${UISERIF}`;
  ctx.fillStyle = 'rgba(255,236,200,0.8)';
  ctx.fillText('The post will wait.', x + w / 2, y + 124);

  ctx.font = `600 13px ${UIMONO}`;
  ctx.fillStyle = 'rgba(244,251,255,0.72)';
  ctx.fillText('W/S throttle  ·  A/D bank  ·  ↑↓ pitch', x + w / 2, y + 170);
  ctx.fillText('SPACE brakes  ·  V view  ·  H help', x + w / 2, y + 192);

  const btnW = 300, bx = x + (w - btnW) / 2;
  const resume = { id: 'resume', label: 'Resume flight', x: bx, y: y + 232, w: btnW, h: 46, primary: true };
  const restart = { id: 'restart', label: 'Restart sortie', x: bx, y: y + 290, w: btnW, h: 44 };
  const quit = { id: 'title', label: 'Quit to title', x: bx, y: y + 344, w: btnW, h: 44 };
  buttons.push(resume, restart, quit);
  drawButton(ctx, resume, pointer);
  drawButton(ctx, restart, pointer);
  drawButton(ctx, quit, pointer);

  ctx.restore();
  state.buttons = buttons;
}

// =====================================================================================
//  RESULTS
// =====================================================================================

export function drawResults(ctx, cam, state) {
  const { W, H } = beginScreen(ctx, cam);
  const buttons = [];
  const pointer = state.pointer;
  const sortie = state.sortie;
  const def = sortie.def;
  const crashed = sortie.phase === 'crashed';
  const bd = sortie.breakdown;
  const isLast = state.sortieIndex >= SORTIES.length - 1;

  ctx.fillStyle = 'rgba(4,12,18,0.42)';
  ctx.fillRect(0, 0, W, H);

  const w = 690, h = crashed ? 560 : 724, x = (W - w) / 2, y = Math.max(24, (H - h) / 2);
  drawCard(ctx, x, y, w, h);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  if (crashed) {
    spaced(ctx, `SORTIE ${state.sortieIndex + 1}  ·  ${def.name.toUpperCase()}`, x + 48, y + 56, `700 12px ${UISANS}`, '#ff8a6c', 2.4);
    ctx.font = `700 44px ${UISERIF}`;
    ctx.fillStyle = '#fff6e3';
    ctx.fillText('The post went down', x + 48, y + 110);
    let cy = bullet(ctx, x + 48, y + 152, sortie.crashReason || 'The aircraft went down.', `600 18px ${UISANS}`, '#ffb347', w - 96, 26);
    cy = bullet(
      ctx, x + 48, cy + 18,
      `You threaded ${sortie.ringsHit} of ${sortie.rings.length} rings for ${sortie.ringPoints} points before the landing. No delivery this run — shake it off and go again.`,
      `400 15px ${UISANS}`, 'rgba(244,251,255,0.86)', w - 96, 23,
    );
    const retry = { id: 'restart', label: 'Try the sortie again', x: x + 48, y: y + h - 78, w: 280, h: 46, primary: true };
    const quit = { id: 'title', label: 'Back to title', x: x + 344, y: y + h - 78, w: 200, h: 46 };
    buttons.push(retry, quit);
    drawButton(ctx, retry, pointer);
    drawButton(ctx, quit, pointer);
    ctx.restore();
    state.buttons = buttons;
    return;
  }

  const landing = sortie.landing;
  spaced(ctx, `SORTIE ${state.sortieIndex + 1} OF ${SORTIES.length}  ·  ${def.name.toUpperCase()}`, x + 48, y + 54, `700 12px ${UISANS}`, '#ffd27a', 2.4);
  ctx.font = `700 46px ${UISERIF}`;
  ctx.fillStyle = '#fff6e3';
  ctx.fillText(isLast ? 'Last light delivered' : 'Post delivered', x + 48, y + 106);
  ctx.font = `italic 400 17px ${UISERIF}`;
  ctx.fillStyle = 'rgba(255,236,200,0.82)';
  ctx.fillText(`Down on ${sortie.destination.name} runway ${sortie.runway.number} — ${landing.grade.toLowerCase()} arrival.`, x + 48, y + 134);

  // grade seal, top right
  const sealX = x + w - 112, sealY = y + 96;
  ctx.save();
  ctx.translate(sealX, sealY);
  ctx.rotate(-0.12);
  ctx.fillStyle = 'rgba(255,198,92,0.14)';
  ctx.strokeStyle = '#ffc65c';
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(0, 0, 50, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, 42, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(255,198,92,0.55)'; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.fillStyle = '#ffe6a6';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 22px ${UISERIF}`;
  ctx.fillText(landing.grade, 0, -6);
  ctx.font = `700 10px ${UIMONO}`;
  ctx.fillStyle = 'rgba(255,230,166,0.85)';
  ctx.fillText('LANDING', 0, 16);
  ctx.fillText(`${landing.quality}/100`, 0, 29);
  ctx.restore();

  // score line
  spaced(ctx, 'SORTIE SCORE', x + 48, y + 176, `700 11px ${UISANS}`, '#ffd27a', 2);
  ctx.font = `700 60px ${UIMONO}`;
  ctx.fillStyle = '#fff6e3';
  ctx.textAlign = 'right';
  ctx.fillText(pad(sortie.score, 5), x + w - 48, y + 206);
  ctx.textAlign = 'left';

  // breakdown rows
  let ry = y + 250;
  const rows = [
    ['Rings', `${sortie.ringsHit} of ${sortie.rings.length} threaded  ·  ${sortie.ringsCentered} dead centre`, `+${bd.rings}`],
    ['Landing', `${landing.grade} — quality ${landing.quality}/100 × 3`, `+${bd.landing}`],
    ['Time bonus', `${formatTime(bd.timeTaken)} against a par of ${formatTime(bd.parTime)}`, `${bd.time >= 0 ? '+' : ''}${bd.time}`],
    ['Fuel bonus', `${Math.round(bd.fuel)}% left in the tanks`, `+${bd.fuel}`],
  ];
  const colW = w - 96;
  for (const [label, detail, pts] of rows) {
    rr(ctx, x + 48, ry, colW, 52, 10);
    ctx.fillStyle = 'rgba(18,42,54,0.62)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,206,136,0.22)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.font = `700 15px ${UISANS}`;
    ctx.fillStyle = '#ffe6a6';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(label, x + 66, ry + 23);
    ctx.font = `400 12.5px ${UISANS}`;
    ctx.fillStyle = 'rgba(244,251,255,0.68)';
    ctx.fillText(detail, x + 66, ry + 42);
    ctx.font = `700 22px ${UIMONO}`;
    ctx.fillStyle = '#f4fbff';
    ctx.textAlign = 'right';
    ctx.fillText(pts, x + w - 66, ry + 34);
    ry += 60;
  }

  // landing parts bars
  ry += 4;
  spaced(ctx, 'LANDING BREAKDOWN', x + 48, ry + 8, `700 11px ${UISANS}`, '#ffd27a', 2);
  const parts = [
    ['Centreline', landing.parts.centre],
    ['Sink rate', landing.parts.sink],
    ['Approach speed', landing.parts.speed],
    ['Rollout', landing.parts.rollout],
  ];
  const pw = (colW - 18) / 2;
  for (let i = 0; i < parts.length; i++) {
    const [name, part] = parts[i];
    const col = i % 2, row = Math.floor(i / 2);
    const bx = x + 48 + col * (pw + 18), by = ry + 24 + row * 44;
    ctx.font = `600 12px ${UIMONO}`;
    ctx.fillStyle = 'rgba(244,251,255,0.8)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(name.toUpperCase(), bx, by + 10);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffd27a';
    ctx.fillText(`${part.score}/${part.max}`, bx + pw, by + 10);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    rr(ctx, bx, by + 17, pw, 7, 3.5); ctx.fill();
    ctx.fillStyle = part.score >= part.max * 0.8 ? '#7de3b4' : '#ffb347';
    if (part.score > 0) { rr(ctx, bx, by + 17, Math.max(5, pw * (part.score / part.max)), 7, 3.5); ctx.fill(); }
  }
  ry += 24 + 2 * 44;

  // ring pips
  const pipsY = ry + 6;
  for (let i = 0; i < sortie.rings.length; i++) {
    const ring = sortie.rings[i];
    const px = x + 60 + i * 24;
    ctx.beginPath();
    ctx.arc(px, pipsY, 7, 0, Math.PI * 2);
    if (ring.result === 'centered') { ctx.fillStyle = '#ffd27a'; ctx.fill(); }
    else if (ring.result === 'hit') { ctx.fillStyle = 'rgba(255,210,122,0.35)'; ctx.fill(); ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 2; ctx.stroke(); }
    else if (ring.result === 'miss') { ctx.strokeStyle = '#ff7a5c'; ctx.lineWidth = 2; ctx.stroke(); ctx.beginPath(); ctx.moveTo(px - 4, pipsY - 4); ctx.lineTo(px + 4, pipsY + 4); ctx.moveTo(px + 4, pipsY - 4); ctx.lineTo(px - 4, pipsY + 4); ctx.stroke(); }
    else { ctx.strokeStyle = 'rgba(244,251,255,0.35)'; ctx.lineWidth = 1.6; ctx.stroke(); }
  }
  ctx.font = `600 11px ${UIMONO}`;
  ctx.fillStyle = 'rgba(244,251,255,0.55)';
  ctx.textAlign = 'left';
  ctx.fillText('RINGS: SOLID = CENTRED  ·  RING = HIT  ·  CROSS = MISSED', x + 60 + sortie.rings.length * 24 + 8, pipsY + 4);

  // campaign total
  const total = state.scoreTotal ?? sortie.score;
  ctx.font = `600 12px ${UIMONO}`;
  ctx.fillStyle = 'rgba(244,251,255,0.62)';
  ctx.textAlign = 'left';
  ctx.fillText(`CAMPAIGN TOTAL  ${pad(total, 5)}${state.bestTotal ? `   ·   BEST  ${pad(state.bestTotal, 5)}` : ''}`, x + 48, y + h - 94);

  const by = y + h - 74;
  const nextLabel = isLast ? 'Fly it all again  ▸' : `Next sortie  ·  ${SORTIES[state.sortieIndex + 1].name}  ▸`;
  const next = { id: isLast ? 'title' : 'next', label: nextLabel, x: x + 48, y: by, w: 340, h: 46, primary: true, font: 15 };
  const again = { id: 'restart', label: 'Fly again', x: x + 400, y: by, w: 120, h: 46 };
  const title = { id: 'title', label: 'Title', x: x + 530, y: by, w: 110, h: 46 };
  buttons.push(next, again, title);
  drawButton(ctx, next, pointer);
  drawButton(ctx, again, pointer);
  drawButton(ctx, title, pointer);

  ctx.restore();
  state.buttons = buttons;
}

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${pad(Math.floor(s / 60), 2)}:${pad(s % 60, 2)}`;
}

/** Hit-test the current screen's buttons with a pointer in design coordinates. */
export function hitButton(buttons, px, py) {
  if (!buttons) return null;
  for (let i = buttons.length - 1; i >= 0; i--) {
    const b = buttons[i];
    if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) return b.id;
  }
  return null;
}
