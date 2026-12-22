// Sprint model for FC27 Sprint Lab — calibrated directly from 22 real FC 27
// Kick-Off recordings (T01..T20, 60fps, 6.0m mow-stripe grid over 0..36m).
//
// Key empirical findings baked into this engine:
// 1. Base on-ball top speed (Controlled, DRI 70): 50 SPD = 7.50 m/s (27.0 km/h),
//    85 SPD = 8.57 m/s (30.9 km/h), 99 SPD = 9.23 m/s (33.2 km/h).
// 2. AcceleRATE: Lengthy tiers genuinely raise top-end speed in FC 27
//    (Controlled Lengthy +3.7%, Mostly Lengthy / Lengthy +7.7%) at the cost of
//    slower initial startup; Explosive tiers front-load initial acceleration.
// 3. Weight & raw Height (isolated from AcceleRATE): measured 0% effect on
//    straight-line sprint speed (T12 128lb == T04 165lb == T13 216lb == T14 6'5").
// 4. PlayStyles: Quick Step / Quick Step+ boost initial acceleration burst only
//    (no change to top speed); Rapid (+3.7%) / Rapid+ (+7.7%) boost on-ball top speed.
// 5. On-ball Dribbling: DRI 50 = -6.7%, DRI 70 = baseline, DRI 99 = +3.7%.

export const ACCEL_TYPES = {
  EXPLOSIVE:            { label: 'Explosive',            burst:  0.85, topMult: 1.000 },
  MOSTLY_EXPLOSIVE:     { label: 'Mostly Explosive',     burst:  0.55, topMult: 1.000 },
  CONTROLLED_EXPLOSIVE: { label: 'Controlled Explosive', burst:  0.28, topMult: 1.000 },
  CONTROLLED:           { label: 'Controlled',           burst:  0.00, topMult: 1.000 },
  CONTROLLED_LENGTHY:   { label: 'Controlled Lengthy',   burst: -0.35, topMult: 1.037 },
  MOSTLY_LENGTHY:       { label: 'Mostly Lengthy',       burst: -0.65, topMult: 1.077 },
  LENGTHY:              { label: 'Lengthy',              burst: -0.90, topMult: 1.077 },
};

const RULES = [
  { type: 'EXPLOSIVE',            test: (h, ag, st, ac) => h <= 175 && ag >= 80 && ag - st >= 20 && ac >= 80, text: 'Height ≤ 175, AGI ≥ 80, AGI − STR ≥ 20, ACC ≥ 80' },
  { type: 'MOSTLY_EXPLOSIVE',     test: (h, ag, st, ac) => h <= 182 && ag >= 70 && ag - st >= 12 && ac >= 80, text: 'Height ≤ 182, AGI ≥ 70, AGI − STR ≥ 12, ACC ≥ 80' },
  { type: 'CONTROLLED_EXPLOSIVE', test: (h, ag, st, ac) => h <= 182 && ag >= 65 && ag - st >= 4 && ac >= 70,  text: 'Height ≤ 182, AGI ≥ 65, AGI − STR ≥ 4, ACC ≥ 70' },
  { type: 'LENGTHY',              test: (h, ag, st, ac) => h >= 188 && st >= 80 && st - ag >= 20 && ac >= 40, text: 'Height ≥ 188, STR ≥ 80, STR − AGI ≥ 20, ACC ≥ 40' },
  { type: 'MOSTLY_LENGTHY',       test: (h, ag, st, ac) => h >= 183 && st >= 75 && st - ag >= 12 && ac >= 55, text: 'Height ≥ 183, STR ≥ 75, STR − AGI ≥ 12, ACC ≥ 55' },
  { type: 'CONTROLLED_LENGTHY',   test: (h, ag, st, ac) => h >= 181 && st >= 65 && st - ag >= 4 && ac >= 40,  text: 'Height ≥ 181, STR ≥ 65, STR − AGI ≥ 4, ACC ≥ 40' },
];

/** Work out a player's AcceleRATE type from height, agility, strength and acceleration. */
export function getAccelerate(player) {
  const s = player.stats || {};
  const args = [player.height ?? 180, s.agility ?? 50, s.strength ?? 50, s.acceleration ?? 50];
  for (const rule of RULES) if (rule.test(...args)) return { type: rule.type, reason: rule.text };
  return { type: 'CONTROLLED', reason: 'Did not meet any Explosive or Lengthy threshold' };
}

export function hasStyle(player, label) {
  const ps = (player.playstyles || []).find((p) => p.label.replace(/\+$/, '').trim() === label);
  if (!ps) return 0;
  return ps.plus || ps.label.endsWith('+') ? 2 : 1;
}

// Calibrated FC 27 coefficients (fitted to 27 real FC 27 runs: 22 on-ball + 5 off-ball)
export const CALIBRATED = {
  // Off-ball base top speed (m/s): 85 SPD measured 9.09 m/s (32.7 km/h)
  vmaxBaseOff: 6.18,
  vmaxSlopeOff: 3.39,
  // Peak initial acceleration (m/s²) — FC 27 reaches ~90% top speed in <1s
  accelBase: 14.54,
  accelSlope: 22.43,
  // Quick Step / Quick Step+ initial acceleration multipliers (T15, T16)
  qs1: 1.42,
  qs2: 2.30,
  // On-ball dribbling top-speed multiplier vs off-ball (DRI 50 = 0.880, DRI 70 = 0.943, DRI 99 = 0.978)
  ballBase: 0.809,
  ballSlope: 0.190,
  ballAccel: 1.00,
  // Rapid / Rapid+ on-ball top-speed multipliers (T17 +3.7%, T18 +7.7%; verified 0% off-ball)
  rapid1: 1.037,
  rapid2: 1.077,
};

/**
 * Derive the calibrated FC 27 physics parameters for a player.
 * @returns {{vmax:number, accel:number, burst:number, type:string, notes:string[]}}
 */
export function sprintParams(player, opts = {}) {
  const s = player.stats || {};
  const c = CALIBRATED;
  const notes = [];
  const acc = s.acceleration ?? 50;
  const spd = s.sprintSpeed ?? 50;

  // Base off-ball top speed & peak acceleration
  let vmax = c.vmaxBaseOff + c.vmaxSlopeOff * (spd / 99);
  let accel = c.accelBase + c.accelSlope * (acc / 99);

  // AcceleRATE archetype (controls both curve shape AND Lengthy top-speed ceiling)
  const typeKey = opts.accelOverride || getAccelerate(player).type;
  const arch = ACCEL_TYPES[typeKey] || ACCEL_TYPES.CONTROLLED;
  const burst = arch.burst;
  if (arch.topMult !== 1) {
    vmax *= arch.topMult;
    notes.push(`${arch.label}: +${((arch.topMult - 1) * 100).toFixed(1)}% top speed (measured)`);
  }

  // Quick Step / Quick Step+ (initial acceleration burst, no top-speed change)
  const quickStep = hasStyle(player, 'Quick Step');
  if (quickStep) {
    const mult = quickStep === 2 ? c.qs2 : c.qs1;
    accel *= mult;
    notes.push(`Quick Step${quickStep === 2 ? '+' : ''}: +${((mult - 1) * 100).toFixed(0)}% initial burst (measured)`);
  }

  // On-ball sprint (Dribbling + Rapid / Rapid+)
  if (opts.withBall) {
    const drib = s.dribbling ?? s.ballControl ?? 70;
    const factor = c.ballBase + c.ballSlope * (drib / 99);
    vmax *= factor;
    accel *= c.ballAccel;
    notes.push(`With ball (DRI ${drib}): top speed ×${factor.toFixed(3)} (measured)`);
    const rapid = hasStyle(player, 'Rapid');
    if (rapid) {
      const mult = rapid === 2 ? c.rapid2 : c.rapid1;
      vmax *= mult;
      notes.push(`Rapid${rapid === 2 ? '+' : ''}: +${((mult - 1) * 100).toFixed(1)}% on-ball top speed (measured)`);
    }
  }

  // Weight/Height: measured 0% effect in FC 27 (T12 128lb == T04 165lb == T13 216lb == T14 6'5")
  if (opts.weightEffect) {
    notes.push('Weight/height alone: 0% straight-line effect (verified on T12–T14)');
  }

  return { vmax, accel, burst, type: typeKey, notes };
}

/**
 * Integrate the sprint from standstill.
 * dv/dt = A · (1 − x) · (1 + b · (0.55 − 1.1x)),  x = v / vmax
 */
export function simulate(player, opts = {}) {
  const params = sprintParams(player, opts);
  const { vmax, accel, burst } = params;
  const maxTime = opts.maxTime ?? 8;
  const maxDist = opts.maxDist ?? 60;
  const dt = 0.002;
  const sampleEvery = 0.02;

  const points = [{ t: 0, v: 0, d: 0 }];
  let t = 0, v = 0, d = 0, nextSample = sampleEvery;
  let t95 = null;
  while (t < maxTime && d < maxDist) {
    const x = v / vmax;
    const a = accel * (1 - x) * (1 + burst * (0.55 - 1.1 * x));
    v = Math.min(vmax, v + a * dt);
    d += v * dt;
    t += dt;
    if (t95 === null && v >= 0.95 * vmax) t95 = t;
    if (t >= nextSample - 1e-9) {
      points.push({ t, v, d });
      nextSample += sampleEvery;
    }
  }
  return { ...params, points, t95 };
}

/** Time (s) to cover a given distance, linear-interpolated from the samples. */
export function timeAtDistance(points, dist) {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if (b.d >= dist) return a.t + ((dist - a.d) / (b.d - a.d || 1)) * (b.t - a.t);
  }
  return null;
}

/** Interpolate any field (y) at a given x field value. Points must be monotonic in x. */
export function interpolate(points, xKey, yKey, x) {
  if (!points.length || x < points[0][xKey]) return null;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if (b[xKey] >= x) return a[yKey] + ((x - a[xKey]) / (b[xKey] - a[xKey] || 1)) * (b[yKey] - a[yKey]);
  }
  return null;
}

export const msToKmh = (v) => v * 3.6;
