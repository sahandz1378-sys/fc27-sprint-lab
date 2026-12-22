import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getAccelerate, simulate, timeAtDistance, sprintParams } from '../public/sim.js';

const base = (over = {}) => ({
  name: 'Test', height: 180, weight: 75, playstyles: [],
  stats: { acceleration: 85, sprintSpeed: 85, agility: 70, strength: 70, dribbling: 80 },
  ...over,
});

test('AcceleRATE classification', () => {
  assert.equal(getAccelerate(base({ height: 170, stats: { acceleration: 90, agility: 92, strength: 55 } })).type, 'EXPLOSIVE');
  assert.equal(getAccelerate(base({ height: 182, stats: { acceleration: 97, agility: 93, strength: 77 } })).type, 'MOSTLY_EXPLOSIVE');
  assert.equal(getAccelerate(base({ height: 194, stats: { acceleration: 75, agility: 60, strength: 92 } })).type, 'LENGTHY');
  assert.equal(getAccelerate(base()).type, 'CONTROLLED');
});

test('explosive leads early, lengthy catches up over distance', () => {
  const stats = { acceleration: 85, sprintSpeed: 85, agility: 75, strength: 70 };
  const ex = simulate(base({ stats }), { accelOverride: 'EXPLOSIVE', maxDist: 80, maxTime: 15 });
  const ln = simulate(base({ stats }), { accelOverride: 'LENGTHY', maxDist: 80, maxTime: 15 });
  const at = (sim, d) => timeAtDistance(sim.points, d);
  assert.ok(at(ex, 5) < at(ln, 5), 'explosive faster over 5m');
  // lengthy closes the gap: the time deficit shrinks as distance grows
  assert.ok(at(ln, 60) - at(ex, 60) < at(ln, 15) - at(ex, 15) + 0.05);
  console.log('splits ex', [5, 10, 20, 40].map((d) => at(ex, d).toFixed(2)), 't95', ex.t95.toFixed(2));
  console.log('splits ln', [5, 10, 20, 40].map((d) => at(ln, d).toFixed(2)), 't95', ln.t95.toFixed(2));
});

test('faster stats give faster times; playstyles apply', () => {
  const slow = simulate(base({ stats: { acceleration: 60, sprintSpeed: 60, agility: 60, strength: 60 } }));
  const fast = simulate(base({ stats: { acceleration: 95, sprintSpeed: 95, agility: 60, strength: 60 } }));
  assert.ok(timeAtDistance(fast.points, 30) < timeAtDistance(slow.points, 30));
  const qs = sprintParams(base({ playstyles: [{ label: 'Quick Step+', plus: true }] }));
  const none = sprintParams(base());
  assert.ok(qs.accel > none.accel);
});
