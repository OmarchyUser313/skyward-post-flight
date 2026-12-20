// Aircraft flight model: throttle, bank-to-turn, pitch, the stall, fuel burn, and the landing
// (touchdown, rollout, stopping on the runway). Emits events the sortie rules and the cockpit
// react to: touchdown, stopped, crashed, engine-quit, stall.

import { FLIGHT, DEG, KNOTS_TO_MS, runwayFrame, terrainHeightAt, distanceToRunway } from './config.js';

const G = 9.81;

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function wrapPi(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function createAircraft(sortie, seed = 1) {
  const s = sortie.def.start;
  return {
    x: s.x,
    y: s.alt,
    z: s.z,
    heading: s.headingDeg * DEG,
    pitch: 0,
    roll: 0,
    v: 52,                 // true airspeed, m/s
    vs: 0,                 // vertical speed, m/s
    gx: 0, gz: 0,          // ground velocity, m/s
    throttle: sortie.def.fuel < 0.75 ? 0.72 : 0.8,
    throttleLever: sortie.def.fuel < 0.75 ? 0.72 : 0.8,
    fuel: sortie.def.fuel,
    rpm: 2100,
    engineOn: true,
    onGround: false,
    stopped: false,
    crashed: false,
    crashReason: '',
    stall: 0,
    stallWarning: false,
    brake: false,
    touchdown: null,
    rollout: null,
    seed,
    // instrument easing
    needles: { asi: 0, alt: 0, vsi: 0, hdg: 0, rpm: 0, fuel: 0 },
  };
}

/** Translate the pilot's control axes into one physics step. */
export function stepFlight(plane, controls, dt, env) {
  const events = [];
  dt = Math.min(dt, 0.05);
  if (plane.crashed || plane.stopped) return events;

  // Throttle lever moves with W/S (and the mouse wheel in main.js); the engine spools after it.
  plane.throttleLever = clamp(plane.throttleLever + (controls.throttle ?? 0) * 0.62 * dt, 0, 1);
  plane.throttle = plane.throttleLever;
  if (!plane.engineOn) plane.throttle = 0;

  if (plane.onGround) return stepRollout(plane, controls, dt, env, events);

  // ---- airborne ----
  const v = plane.v;
  const stallSev = clamp((FLIGHT.stallSpeed - v) / FLIGHT.stallSpeed, 0, 1);
  plane.stall = stallSev;
  plane.stallWarning = v < FLIGHT.stallSpeed * 1.13;
  if (stallSev > 0.55 && !plane.stalledNoted) {
    plane.stalledNoted = true;
    events.push({ type: 'stall' });
  }
  if (stallSev === 0) plane.stalledNoted = false;

  const lift = clamp((v - FLIGHT.mushSpeed) / (FLIGHT.stallSpeed - FLIGHT.mushSpeed), 0, 1);
  const authority = clamp((v - 16) / 30, 0.22, 1.2);

  // Roll: ailerons bank the plane, and it gently levels itself when the stick is free.
  const rollIn = clamp(controls.roll ?? 0, -1, 1);
  if (Math.abs(rollIn) > 0.02) {
    plane.roll += rollIn * FLIGHT.rollRate * authority * dt;
  } else {
    const step = FLIGHT.rollAutoLevel * authority * dt;
    plane.roll -= Math.sign(plane.roll) * Math.min(Math.abs(plane.roll), step);
  }
  plane.roll = clamp(plane.roll, -70 * DEG, 70 * DEG);

  // Pitch: stick back raises the nose; the nose drops in a stall and is slow to answer.
  // The stick input is eased over ~0.15 s so a tap gives a small, readable change of attitude.
  const pitchIn = clamp(controls.pitch ?? 0, -1, 1);
  plane.pitchCtrl = (plane.pitchCtrl ?? 0) + (pitchIn - (plane.pitchCtrl ?? 0)) * Math.min(1, dt * 7);
  const pitchCmd = plane.pitchCtrl;
  const pitchAuthority = authority * (0.35 + 0.65 * lift);
  if (Math.abs(pitchCmd) > 0.02) {
    plane.pitch += pitchCmd * FLIGHT.pitchRate * pitchAuthority * dt;
  } else {
    const step = FLIGHT.pitchAutoTrim * dt;
    plane.pitch -= Math.sign(plane.pitch) * Math.min(Math.abs(plane.pitch), step);
  }
  if (stallSev > 0) plane.pitch -= stallSev * 0.62 * dt;           // the nose falls through
  if (!plane.engineOn) plane.pitch -= 0.10 * dt;                    // gliding sink needs back stick
  plane.pitch = clamp(plane.pitch, -FLIGHT.pitchLimit, FLIGHT.pitchLimit);

  // Speed: thrust, drag (more in a bank or a stall), and gravity along the flight path.
  const fullThrottle = plane.engineOn ? FLIGHT.maxThrust : 0;
  const thrust = fullThrottle * plane.throttle;
  const bankDrag = 1 + 0.42 * Math.abs(Math.sin(plane.roll));
  const drag = FLIGHT.dragK * v * v * bankDrag + stallSev * 2.4;
  const dv = thrust - drag - G * Math.sin(plane.pitch) * 0.82;
  plane.v = clamp(v + dv * dt, 9, 92);
  const vNew = plane.v;

  // Turn: bank produces a heading rate that tightens as the plane slows.
  const turnRate = (G / Math.max(vNew, 21)) * Math.tan(plane.roll) * 0.86 * (0.3 + 0.7 * lift);
  plane.heading = wrapPi(plane.heading + turnRate * dt);

  // Vertical speed: climb on pitch, sink a little in a bank, and sink hard in a stall.
  const bankSink = vNew * (1 - Math.cos(plane.roll)) * 0.26;
  const stallSink = stallSev * 12.5;
  plane.vs = vNew * Math.sin(plane.pitch) * (0.5 + 0.5 * lift) - bankSink - stallSink;

  // Ground track is the air vector plus the wind.
  const groundFactor = plane.engineOn ? 1 : 0.9;
  plane.gx = vNew * Math.cos(plane.pitch) * groundFactor * Math.sin(plane.heading) + env.windX;
  plane.gz = vNew * Math.cos(plane.pitch) * groundFactor * Math.cos(plane.heading) + env.windZ;

  // Advance position.
  plane.x += plane.gx * dt;
  plane.z += plane.gz * dt;
  plane.y += plane.vs * dt;

  // Fuel burn follows the throttle; the engine quits when the tank is dry.
  if (plane.engineOn) {
    const burn = (FLIGHT.fuelBurnIdle + FLIGHT.fuelBurnFull * Math.pow(plane.throttle, 1.5)) * 0.01;
    plane.fuel = Math.max(0, plane.fuel - burn * dt);
    if (plane.fuel <= 0) {
      plane.engineOn = false;
      events.push({ type: 'engine-quit' });
    }
  }
  plane.rpm = plane.engineOn
    ? 900 + 2350 * plane.throttle + 900 * Math.max(0, Math.sin(plane.pitch)) + 500 * stallSev
    : 0;

  // ---- ground contact ----
  const runway = env.runway;
  if (runway) {
    const dx = plane.x - runway.cx;
    const dz = plane.z - runway.cz;
    const along = dx * runway.dir.x + dz * runway.dir.z;
    const lateral = dx * runway.right.x + dz * runway.right.z;
    const half = runway.length / 2;
    const halfW = runway.width / 2;
    const overRunway = along >= -half - 6 && along <= half + 40 && Math.abs(lateral) <= halfW + 3.2;
    if (overRunway && plane.y <= FLIGHT.touchdownAlt) {
      return beginTouchdown(plane, runway, { along, lateral, sink: -plane.vs, bank: plane.roll, speed: plane.v }, events, dt);
    }
  }

  if (plane.y <= 1.1) {
    const ground = terrainHeightAt(plane.x, plane.z);
    if (plane.y <= ground.height + 1.4) {
      crashPlane(plane, ground.island ? `Flew into the hills of ${ground.island.name}` : 'Ditched in the sea', events);
      return events;
    }
  }

  return events;
}

function beginTouchdown(plane, runway, touchdown, events, dt) {
  const halfW = runway.width / 2;
  const onCentre = Math.abs(touchdown.lateral) <= halfW + 0.5;
  plane.y = 0;
  plane.vs = 0;
  plane.pitch = 0;
  plane.roll = 0;

  if (!onCentre) {
    crashPlane(plane, 'Touched down beside the runway', events);
    return events;
  }
  if (Math.abs(touchdown.bank) > FLIGHT.maxBankCrash) {
    crashPlane(plane, 'A wingtip caught the runway', events);
    return events;
  }
  if (touchdown.sink > FLIGHT.maxSinkCrash) {
    crashPlane(plane, 'Came down too hard and buckled the gear', events);
    return events;
  }
  if (touchdown.speed < FLIGHT.touchLowSpeed) {
    crashPlane(plane, 'Stalled onto the runway', events);
    return events;
  }
  if (touchdown.speed > 62) {
    crashPlane(plane, 'Touched down far too fast and ground-looped', events);
    return events;
  }

  plane.onGround = true;
  plane.heading = runway.headingDeg * DEG;
  plane.v = touchdown.speed;
  plane.x = runway.cx + runway.dir.x * touchdown.along + runway.right.x * touchdown.lateral;
  plane.z = runway.cz + runway.dir.z * touchdown.along + runway.right.z * touchdown.lateral;
  plane.touchdown = {
    sink: touchdown.sink,
    bank: touchdown.bank,
    speed: touchdown.speed,
    lateral: touchdown.lateral,
    along: -runway.length / 2 + touchdown.along,   // distance past the threshold
  };
  plane.rollout = { along: touchdown.along, lateral: touchdown.lateral };
  events.push({ type: 'touchdown', ...plane.touchdown });
  return events;
}

function stepRollout(plane, controls, dt, env, events) {
  const runway = env.runway;
  const ro = plane.rollout;
  if (!runway || !ro) return events;
  const half = runway.length / 2;
  const halfW = runway.width / 2;
  plane.brake = !!controls.brake;

  // Wheel steering with A/D, but only a few degrees either side of the centreline.
  const steer = clamp(controls.roll ?? 0, -1, 1);
  const axis = runway.headingDeg * DEG;
  let heading = plane.heading - axis;
  heading = wrapPi(heading) + steer * 0.42 * dt * clamp(plane.v / 16, 0.25, 1);
  heading = clamp(heading, -0.14, 0.14);
  plane.heading = axis + heading;

  // Deceleration: brakes, rolling resistance, and rough grass if it leaves the asphalt.
  const onAsphalt = Math.abs(ro.lateral) <= halfW && ro.along <= half && ro.along >= -half;
  let decel = FLIGHT.rollingDecel + 0.0012 * plane.v * plane.v;
  if (plane.brake) decel += FLIGHT.brakeDecel;
  if (!onAsphalt) decel += 1.8;
  plane.v = Math.max(0, plane.v - decel * dt);

  ro.along += Math.cos(heading) * plane.v * dt;
  ro.lateral += Math.sin(heading) * plane.v * dt;
  plane.x = runway.cx + runway.dir.x * ro.along + runway.right.x * ro.lateral;
  plane.z = runway.cz + runway.dir.z * ro.along + runway.right.z * ro.lateral;
  plane.y = 0;
  plane.vs = 0;
  plane.pitch = 0;
  plane.roll = 0;
  plane.gx = 0; plane.gz = 0;
  plane.rpm = plane.engineOn ? 850 + 500 * plane.throttle : 0;
  if (plane.engineOn) plane.fuel = Math.max(0.01, plane.fuel - 0.004 * dt);

  // Leaving the runway at speed ends badly; rolling slowly onto the grass is survivable.
  if (Math.abs(ro.lateral) > halfW + 0.8 && plane.v > 3.5) {
    crashPlane(plane, 'Veered off the runway', events);
    return events;
  }
  if (ro.along > half + 12 && plane.v > 2.5) {
    crashPlane(plane, 'Overran the end of the runway', events);
    return events;
  }

  if (plane.v <= 0.6) {
    plane.v = 0;
    plane.stopped = true;
    plane.brake = true;
    events.push({
      type: 'stopped',
      along: ro.along,
      lateral: ro.lateral,
      onAsphalt,
    });
  }
  return events;
}

function crashPlane(plane, reason, events) {
  plane.crashed = true;
  plane.crashReason = reason;
  plane.vs = Math.min(plane.vs, 0);
  events.push({ type: 'crashed', reason });
}

/** Wind vector in m/s for a sortie at time t; gusts grow with the sortie's wind strength. */
export function windAt(wind, t, seed) {
  const toward = (wind.fromDeg + 180) * DEG;
  const wobble =
    0.55 * Math.sin(t * 0.63 + seed) +
    0.30 * Math.sin(t * 1.41 + seed * 2.3) +
    0.15 * Math.sin(t * 2.87 + seed * 4.1);
  const gustiness = clamp(0.12 + wind.knots * 0.012, 0.12, 0.36);
  const speed = wind.knots * KNOTS_TO_MS * (1 + gustiness * wobble);
  return { x: Math.sin(toward) * speed, z: Math.cos(toward) * speed, speed, gust: wobble };
}

/** Where the aircraft would touch down if it held its present descent, for HUD guidance. */
export function runwayApproachInfo(plane, runway) {
  const dx = plane.x - runway.threshold.x;
  const dz = plane.z - runway.threshold.z;
  const along = dx * runway.dir.x + dz * runway.dir.z;      // negative = before the threshold
  const lateral = dx * runway.right.x + dz * runway.right.z;
  const distance = Math.hypot(dx, dz);
  const offsetDeg = Math.atan2(lateral, Math.max(1, along)) / DEG;
  return { along, lateral, distance, offsetDeg };
}
