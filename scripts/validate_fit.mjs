import fs from 'node:fs';
import { simulate, timeAtDistance, msToKmh } from '../public/sim.js';

const BASE = {
  height: 180, weight: 75, playstyles: [],
  stats: { acceleration: 85, sprintSpeed: 85, agility: 70, strength: 70, dribbling: 70, ballControl: 70, balance: 70, reactions: 70, stamina: 99 },
};
const mk = (id, over = {}) => ({
  id, height: over.height ?? BASE.height, weight: over.weight ?? BASE.weight,
  playstyles: over.playstyles ?? [], stats: { ...BASE.stats, ...(over.stats || {}) },
});
const PLAYERS = Object.fromEntries([
  mk('T01', { stats: { acceleration: 50, sprintSpeed: 50 } }),
  mk('T02', { stats: { acceleration: 99, sprintSpeed: 50 } }),
  mk('T03', { stats: { acceleration: 50, sprintSpeed: 99 } }),
  mk('T04', { stats: { acceleration: 85, sprintSpeed: 85 } }),
  mk('T05', { stats: { acceleration: 99, sprintSpeed: 99 } }),
  mk('T06', { height: 170, stats: { agility: 95, strength: 50 } }),
  mk('T07', { height: 178, stats: { agility: 85, strength: 70 } }),
  mk('T08', { height: 180, stats: { agility: 78, strength: 70 } }),
  mk('T09', { height: 183, stats: { agility: 70, strength: 78 } }),
  mk('T10', { height: 185, stats: { agility: 70, strength: 85 } }),
  mk('T11', { height: 196, stats: { agility: 50, strength: 95 } }),
  mk('T12', { weight: 58 }),
  mk('T13', { weight: 98 }),
  mk('T14', { height: 196 }),
  mk('T15', { playstyles: [{ label: 'Quick Step', plus: false }] }),
  mk('T16', { playstyles: [{ label: 'Quick Step+', plus: true }] }),
  mk('T17', { playstyles: [{ label: 'Rapid', plus: false }] }),
  mk('T18', { playstyles: [{ label: 'Rapid+', plus: true }] }),
  mk('T19', { stats: { dribbling: 50, ballControl: 50 } }),
  mk('T20', { stats: { dribbling: 99, ballControl: 99 } }),
].map((p) => [p.id, p]));

const data = JSON.parse(fs.readFileSync(new URL('../data/measured_runs.json', import.meta.url), 'utf8'));
let sqTime = 0, nTime = 0, sqV = 0, nV = 0;
for (const run of data.runs) {
  const p = PLAYERS[run.playerId];
  const sim = simulate(p, { withBall: run.withBall, maxDist: 40, maxTime: 15 });
  const m36 = run.splits.find((s) => s.d === 36).t;
  const p36 = timeAtDistance(sim.points, 36);
  const errMs = Math.round((p36 - m36) * 1000);
  const vErr = sim.vmax - run.topMs;
  sqTime += (p36 - m36) ** 2; nTime++;
  sqV += vErr ** 2; nV++;
  console.log(
    `${run.run.padEnd(7)} ${run.playerId} | 36m real=${m36.toFixed(2)}s pred=${p36.toFixed(2)}s (${errMs >= 0 ? '+' : ''}${errMs}ms) | ` +
    `vmax real=${msToKmh(run.topMs).toFixed(1)} pred=${msToKmh(sim.vmax).toFixed(1)} km/h`
  );
}
console.log(`\nRMS 36m error: ±${Math.round(Math.sqrt(sqTime / nTime) * 1000)} ms | RMS top-speed error: ±${(Math.sqrt(sqV / nV) * 3.6).toFixed(2)} km/h`);
