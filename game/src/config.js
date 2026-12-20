// Skyward Post — world and sortie definitions, shared tuning and the golden-hour palette.
// World axes: x runs east, z runs north, y is metres above sea level. Headings are degrees
// clockwise from north (0 = north, 90 = east), matching the compass card and runway numbers.

export const DEG = Math.PI / 180;
export const KNOTS_TO_MS = 0.514444;
export const FT_PER_M = 3.28084;
export const FPM_PER_MS = 196.8504;

export const VIEW = { width: 1280, height: 900 };

export const RING_RADIUS = 26;          // metres, the hoop the mail has to pass through
export const RING_NEAR_MISS = 1.55;     // a pass outside the hoop but inside this factor still counts as a miss to talk about

// Flight envelope. Cruise at full throttle settles near 58 m/s (113 kt); the wing quits flying
// under 25 m/s (49 kt). Everything else is tuned around those two numbers.
export const FLIGHT = {
  maxThrust: 5.0,
  dragK: 0.0015,
  rollRate: 1.45,
  rollAutoLevel: 0.38,
  pitchRate: 0.46,
  pitchAutoTrim: 0.14,
  pitchLimit: 0.42,
  stallSpeed: 25,
  mushSpeed: 18,
  fuelBurnIdle: 0.012,   // percent of a full tank per second
  fuelBurnFull: 0.562,
  maxRollGround: 12 * DEG,
  brakeDecel: 5.2,
  rollingDecel: 0.5,
  maxBankCrash: 16 * DEG,
  maxSinkCrash: 5.2,     // m/s at touchdown
  maxSinkFirm: 3.4,
  maxSinkGood: 1.7,
  touchLowSpeed: 20,     // m/s, below this a touchdown stalls in
  touchHighSpeed: 42,    // m/s, above this the rollout is long and hot
  touchdownAlt: 2.2,
};

// The house colours of the post: deep harbour teal, warm ivory, coral trim and golden light.
export const PALETTE = {
  ink: '#0b1a24',
  navy: '#122b3a',
  teal: '#1d5566',
  tealLight: '#2f7f8a',
  cream: '#f3e3c2',
  ivory: '#fff6e3',
  coral: '#e4603c',
  coralDeep: '#b6402a',
  gold: '#ffc65c',
  goldBright: '#ffe6a6',
  goldDeep: '#d98a2b',
  rose: '#f08a6a',
  hudGreen: '#9ff3d8',
  hudAmber: '#ffd27a',
  hudWhite: '#f4fbff',
  hudDim: 'rgba(244,251,255,0.58)',
  panelDark: '#13222b',
  panelMid: '#1e3641',
  brass: '#c9954e',
};

// The sun: low in the north-west, throwing long warm light across the chain and sitting in
// frame on the Lantern Run legs.
export const SUN = { fromDeg: 352, elevationDeg: 9.5 };

// Eight islands of the chain. Every island has its own coast shape (from a seed), its own hills,
// and a landmark or two that makes it recognisable from the air.
export const ISLANDS = [
  {
    id: 'lantern', name: 'Lantern Cay', x: -1300, z: 1300, radius: 330, seed: 1.3,
    hills: [{ dx: 10, dz: -20, h: 74, r: 112 }, { dx: -96, dz: 76, h: 32, r: 82 }],
    lighthouse: { dx: 46, dz: 118 }, village: { dx: -40, dz: -56, count: 7 }, treeCount: 46,
  },
  {
    id: 'copper', name: 'Copper Reef', x: -480, z: 2230, radius: 270, seed: 2.4,
    hills: [{ dx: -30, dz: 10, h: 44, r: 92 }, { dx: 86, dz: -40, h: 24, r: 64 }],
    village: { dx: -16, dz: -112, count: 13 }, dock: { dx: -30, dz: -176 }, treeCount: 30,
  },
  {
    id: 'amber', name: 'Amber Atoll', x: -2330, z: 2680, radius: 390, seed: 3.1, atoll: true, lagoon: 96,
    hills: [{ dx: 0, dz: -300, h: 17, r: 74 }, { dx: 256, dz: 150, h: 19, r: 82 }, { dx: -236, dz: 170, h: 15, r: 72 }],
    palms: true, treeCount: 20,
  },
  {
    id: 'gull', name: "Gull's Rest", x: 900, z: 2900, radius: 380, seed: 4.7,
    hills: [{ dx: -176, dz: 112, h: 44, r: 100 }, { dx: 152, dz: -172, h: 54, r: 96 }],
    runway: { headingDeg: 20, length: 560, width: 22, dx: 0, dz: 0, clear: 24 },
    village: { dx: 164, dz: 118, count: 8 }, windSock: true, treeCount: 36,
  },
  {
    id: 'sable', name: 'Sable Point', x: 0, z: 3700, radius: 440, seed: 5.9,
    hills: [{ dx: -158, dz: -42, h: 128, r: 102 }, { dx: 156, dz: 54, h: 110, r: 92 }],
    runway: { headingDeg: 180, length: 560, width: 24, dx: 0, dz: 0, clear: 26 },
    lighthouse: { dx: 222, dz: -236 }, treeCount: 42,
  },
  {
    id: 'cinder', name: 'Cinder Cay', x: 2150, z: 3900, radius: 330, seed: 6.6, volcano: true,
    hills: [{ dx: 0, dz: 0, h: 172, r: 90 }], crater: 46, treeCount: 10,
  },
  {
    id: 'marrow', name: 'Marrow Key', x: -1100, z: 4500, radius: 450, seed: 7.8,
    hills: [{ dx: 196, dz: 114, h: 90, r: 106 }, { dx: -196, dz: -92, h: 58, r: 96 }],
    runway: { headingDeg: 0, length: 520, width: 22, dx: 0, dz: 0, clear: 24 },
    village: { dx: 186, dz: -152, count: 6 }, palms: true, treeCount: 38,
  },
  {
    id: 'halo', name: 'Halo Shoals', x: 420, z: 5500, radius: 300, seed: 8.2,
    hills: [{ dx: -82, dz: 20, h: 26, r: 86 }, { dx: 102, dz: -52, h: 20, r: 70 }],
    palms: true, treeCount: 16,
  },
];

export const ISLAND_BY_ID = Object.fromEntries(ISLANDS.map((isl) => [isl.id, isl]));

export function smoothstep(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Runway geometry: centre, direction, threshold and a two-digit runway label. */
export function runwayFrame(isl) {
  const r = isl.runway;
  const h = r.headingDeg * DEG;
  const dir = { x: Math.sin(h), z: Math.cos(h) };
  const right = { x: Math.cos(h), z: -Math.sin(h) };
  const cx = isl.x + (r.dx ?? 0);
  const cz = isl.z + (r.dz ?? 0);
  const half = r.length / 2;
  const threshold = { x: cx - dir.x * half, z: cz - dir.z * half };
  const end = { x: cx + dir.x * half, z: cz + dir.z * half };
  const number = String(((Math.round(r.headingDeg / 10) % 36) || 36)).padStart(2, '0');
  return { isl, cx, cz, dir, right, threshold, end, headingDeg: r.headingDeg, length: r.length, width: r.width, number };
}

/** Distance in metres from a point to the runway's centreline segment. */
export function distanceToRunway(isl, x, z) {
  const f = runwayFrame(isl);
  const dx = x - f.cx;
  const dz = z - f.cz;
  const half = f.length / 2;
  const along = Math.max(-half, Math.min(half, dx * f.dir.x + dz * f.dir.z));
  const px = f.cx + f.dir.x * along;
  const pz = f.cz + f.dir.z * along;
  return Math.hypot(x - px, z - pz);
}

/** The coastline radius of an island at angle theta (radians, 0 = north, clockwise). */
export function coastlineRadius(isl, theta) {
  if (isl.runway) {
    return isl.radius * (0.92 + 0.06 * Math.sin(2 * theta + isl.seed) + 0.04 * Math.sin(3 * theta + isl.seed * 2.3));
  }
  return isl.radius * (0.80 + 0.13 * Math.sin(2 * theta + isl.seed) + 0.09 * Math.sin(3 * theta + isl.seed * 2.3) + 0.05 * Math.sin(5 * theta + isl.seed * 0.7));
}

/** Terrain height in metres at a world point, or 0 where the sea is. */
export function islandHeightAt(isl, x, z) {
  const dx = x - isl.x;
  const dz = z - isl.z;
  const r = Math.hypot(dx, dz);
  if (r > isl.radius * 1.25) return 0;
  const theta = Math.atan2(dx, dz);
  const coastR = coastlineRadius(isl, theta);
  const u = r / coastR;
  if (u >= 1) return 0;
  const coast = Math.pow(1 - u * u, 1.15);
  let h = 0;
  for (const hill of isl.hills) {
    const ex = dx - hill.dx;
    const ez = dz - hill.dz;
    h += hill.h * Math.exp(-(ex * ex + ez * ez) / (2 * hill.r * hill.r));
  }
  if (isl.crater) {
    const cr = Math.hypot(dx, dz);
    h -= isl.crater * Math.exp(-(cr * cr) / (2 * 26 * 26));
  }
  h *= coast;
  if (isl.atoll) {
    h = (h + 5.5 * coast) * smoothstep(isl.lagoon, isl.lagoon + 95, r);
  }
  if (isl.runway) {
    const clear = isl.runway.clear ?? 26;
    h *= smoothstep(clear, clear + 72, distanceToRunway(isl, x, z));
  }
  return Math.max(0, h);
}

/** Highest terrain under or around a point (for terrain collision checks). */
export function terrainHeightAt(x, z) {
  let best = 0;
  let owner = null;
  for (const isl of ISLANDS) {
    const d = Math.hypot(x - isl.x, z - isl.z);
    if (d > isl.radius * 1.25) continue;
    const h = islandHeightAt(isl, x, z);
    if (h > best) { best = h; owner = isl; }
  }
  return { height: best, island: owner };
}

// Four sorties, each into a lower sun and a fresher wind. Rings are [x, z, altitude] triples;
// the hoop at each one faces along the leg that arrives at it.
export const SORTIES = [
  {
    id: 'lantern-run',
    name: 'Lantern Run',
    brief: "First light leg: thread six golden rings past Lantern Cay and Copper Reef, then set her down on Gull's Rest runway 02.",
    start: { x: -1300, z: 250, alt: 140, headingDeg: 2 },
    rings: [[-1220, 900, 136], [-900, 1450, 128], [-430, 1880, 116], [60, 2180, 104], [520, 2400, 94], [735, 2540, 84]],
    dest: 'gull',
    wind: { fromDeg: 330, knots: 3 },
    fuel: 1.0,
    parTime: 78,
  },
  {
    id: 'copper-crossing',
    name: 'Copper Crossing',
    brief: "Swing wide of Amber Atoll and run the reef line east with the wind on your tail. Gull's Rest runway 02 is waiting, and it is busier now.",
    start: { x: -2500, z: 2400, alt: 140, headingDeg: 40 },
    rings: [[-2000, 3000, 132], [-1500, 3180, 126], [-1000, 3180, 118], [-520, 3050, 108], [-80, 2900, 100], [350, 2620, 96], [700, 2500, 86]],
    dest: 'gull',
    wind: { fromDeg: 250, knots: 9 },
    fuel: 0.88,
    parTime: 88,
  },
  {
    id: 'sable-descent',
    name: 'Sable Descent',
    brief: 'Six low rings along the north shore, then a crosswind landing on Sable Point runway 18. Ease the throttle and watch your speed.',
    start: { x: -650, z: 5650, alt: 140, headingDeg: 195 },
    rings: [[-590, 5330, 134], [-450, 5070, 124], [-310, 4840, 112], [-190, 4630, 98], [-100, 4440, 80], [-40, 4250, 52]],
    dest: 'sable',
    wind: { fromDeg: 280, knots: 14 },
    fuel: 0.80,
    parTime: 66,
  },
  {
    id: 'last-light',
    name: 'Last Light',
    brief: 'The sun is on the water and the wind is fresh. Thread the west chain low and put the post down at Marrow Key before the light goes.',
    start: { x: 720, z: 2420, alt: 152, headingDeg: 335 },
    rings: [[420, 2800, 146], [60, 3130, 138], [-360, 3380, 128], [-760, 3540, 112], [-1030, 3660, 82], [-1090, 3900, 46]],
    dest: 'marrow',
    wind: { fromDeg: 300, knots: 21 },
    fuel: 0.68,
    parTime: 72,
  },
];
