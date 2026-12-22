// True-to-scale top-down FIFA Football Pitch Sprint Simulator (105m x 68m).
import { interpolate, msToKmh, simulate, timeAtDistance } from './sim.js';

export const SCENARIOS = {
  counter:  { label: 'Counter-attack: Halfway → 18-yd box (36 m)',       startX: 52.5, dist: 36.0, viewMin: 44,  viewMax: 105 },
  boxchase: { label: 'Through-ball chase: 18-yd box → Goal line (16.5 m)', startX: 88.5, dist: 16.5, viewMin: 78,  viewMax: 105 },
  half:     { label: 'Breakaway: Goal line → Halfway line (52.5 m)',     startX: 0.0,  dist: 52.5, viewMin: 0,   viewMax: 60 },
  full:     { label: 'Full-pitch counter: Goal line → Opp. 18-yd (88.5 m)', startX: 0.0, dist: 88.5, viewMin: 0,  viewMax: 105 },
};

const PITCH_L = 105;
const PITCH_W = 68;

export function createPitchSim(root) {
  const canvas = root.querySelector('#pitch-canvas');
  const ctx = canvas.getContext('2d');
  const scenarioSel = root.querySelector('#pitch-scenario');
  const speedSel = root.querySelector('#pitch-speed');
  const playBtn = root.querySelector('#pitch-play');
  const replayBtn = root.querySelector('#pitch-replay');
  const scrub = root.querySelector('#pitch-scrub');
  const clockEl = root.querySelector('#pitch-clock');

  let runners = []; // { name, color, img, sim, finish }
  let withBall = false;
  let scenarioKey = 'counter';
  let t = 0;
  let maxT = 5;
  let playing = false;
  let lastNow = 0;
  let raf = 0;
  const imgCache = new Map();

  function loadImg(url) {
    if (!url) return null;
    if (imgCache.has(url)) return imgCache.get(url);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => draw();
    img.src = url;
    imgCache.set(url, img);
    return img;
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth || 760;
    const h = canvas.clientHeight || 360;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w, h };
  }

  function draw() {
    const { w, h } = resize();
    const sc = SCENARIOS[scenarioKey] || SCENARIOS.counter;
    const padL = 22, padR = 22, padT = 22, padB = 30;
    const pw = w - padL - padR;
    const ph = h - padT - padB;
    const xMin = sc.viewMin, xMax = sc.viewMax;
    const sx = (m) => padL + ((m - xMin) / (xMax - xMin)) * pw;
    const sy = (m) => padT + (m / PITCH_W) * ph;
    const scaleX = pw / (xMax - xMin);
    const scaleY = ph / PITCH_W;

    // Background surround
    ctx.fillStyle = '#0c1f14';
    ctx.fillRect(0, 0, w, h);

    // Clip to pitch rectangle
    ctx.save();
    ctx.beginPath();
    ctx.rect(padL, padT, pw, ph);
    ctx.clip();

    // 6.0 m mow stripes (matching our calibrated FC 27 pitch)
    const firstStripe = Math.floor(xMin / 6) * 6;
    for (let x = firstStripe; x < xMax; x += 6) {
      const idx = Math.round(x / 6);
      ctx.fillStyle = idx % 2 === 0 ? '#18542e' : '#1d6136';
      ctx.fillRect(sx(x), padT, 6 * scaleX + 1, ph);
    }

    // Standard FIFA pitch lines
    ctx.strokeStyle = 'rgba(255,255,255,0.68)';
    ctx.lineWidth = 1.6;
    // Outer boundary
    ctx.strokeRect(sx(0), sy(0), PITCH_L * scaleX, ph);
    // Halfway line + center circle (9.15 m)
    ctx.beginPath();
    ctx.moveTo(sx(52.5), sy(0));
    ctx.lineTo(sx(52.5), sy(PITCH_W));
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(sx(52.5), sy(PITCH_W / 2), 9.15 * scaleX, 9.15 * scaleY, 0, 0, Math.PI * 2);
    ctx.stroke();
    // Left penalty area (16.5m x 40.32m), 6-yd box (5.5m x 18.32m), pen spot (11m), arc
    ctx.strokeRect(sx(0), sy((PITCH_W - 40.32) / 2), 16.5 * scaleX, 40.32 * scaleY);
    ctx.strokeRect(sx(0), sy((PITCH_W - 18.32) / 2), 5.5 * scaleX, 18.32 * scaleY);
    ctx.beginPath();
    ctx.ellipse(sx(11), sy(PITCH_W / 2), 9.15 * scaleX, 9.15 * scaleY, 0, -0.93, 0.93);
    ctx.stroke();
    // Right penalty area, 6-yd box, pen spot, arc
    ctx.strokeRect(sx(PITCH_L - 16.5), sy((PITCH_W - 40.32) / 2), 16.5 * scaleX, 40.32 * scaleY);
    ctx.strokeRect(sx(PITCH_L - 5.5), sy((PITCH_W - 18.32) / 2), 5.5 * scaleX, 18.32 * scaleY);
    ctx.beginPath();
    ctx.ellipse(sx(PITCH_L - 11), sy(PITCH_W / 2), 9.15 * scaleX, 9.15 * scaleY, 0, Math.PI - 0.93, Math.PI + 0.93);
    ctx.stroke();
    // Penalty spots & center spot
    ctx.fillStyle = '#fff';
    for (const px of [11, 52.5, PITCH_L - 11]) {
      ctx.beginPath(); ctx.arc(sx(px), sy(PITCH_W / 2), 2.5, 0, Math.PI * 2); ctx.fill();
    }

    // Start line (green dashed) & Finish line (gold dashed)
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#19e68c';
    ctx.beginPath(); ctx.moveTo(sx(sc.startX), padT); ctx.lineTo(sx(sc.startX), padT + ph); ctx.stroke();
    ctx.strokeStyle = '#f5c542';
    ctx.beginPath(); ctx.moveTo(sx(sc.startX + sc.dist), padT); ctx.lineTo(sx(sc.startX + sc.dist), padT + ph); ctx.stroke();
    ctx.restore();

    // Draw runners
    if (runners.length) {
      const winnerT = Math.min(...runners.map((r) => r.finish ?? Infinity));
      const positions = runners.map((r) => {
        const finished = r.finish != null && t >= r.finish;
        const d = finished ? sc.dist : (interpolate(r.sim.points, 't', 'd', t) ?? 0);
        const v = finished ? r.sim.vmax : (interpolate(r.sim.points, 't', 'v', t) ?? 0);
        return { d, v, finished };
      });
      const leadD = Math.max(...positions.map((p) => p.d));

      runners.forEach((r, i) => {
        const { d, v, finished } = positions[i];
        const laneY = padT + ((i + 1) / (runners.length + 1)) * ph;
        const startPx = sx(sc.startX);
        const curPx = sx(sc.startX + d);

        // Speed trail
        const grad = ctx.createLinearGradient(startPx, 0, curPx, 0);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(1, r.color + '88');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(startPx, laneY);
        ctx.lineTo(curPx, laneY);
        ctx.stroke();

        // Player circle / avatar
        const rad = 14;
        ctx.save();
        ctx.beginPath();
        ctx.arc(curPx, laneY, rad, 0, Math.PI * 2);
        ctx.fillStyle = '#0d141c';
        ctx.fill();
        ctx.clip();
        if (r.img && r.img.complete && r.img.naturalWidth) {
          ctx.drawImage(r.img, curPx - rad, laneY - rad, rad * 2, rad * 2);
        }
        ctx.restore();
        ctx.beginPath();
        ctx.arc(curPx, laneY, rad, 0, Math.PI * 2);
        ctx.strokeStyle = r.color;
        ctx.lineWidth = 3;
        ctx.stroke();

        // Football at feet when With ball is active
        if (withBall) {
          ctx.beginPath();
          ctx.arc(curPx + rad + 5, laneY + 4, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = '#fff';
          ctx.fill();
          ctx.strokeStyle = '#111';
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        // Floating HUD pill
        const gapM = leadD - d;
        const info = finished
          ? `${r.finish.toFixed(2)}s${r.finish === winnerT ? ' 🏆' : ` (+${(r.finish - winnerT).toFixed(2)}s)`}`
          : `${msToKmh(v).toFixed(1)} km/h${gapM > 0.15 ? ` (−${gapM.toFixed(1)}m)` : ''}`;
        const label = `${r.shortName} · ${info}`;
        ctx.font = '600 11px system-ui, sans-serif';
        const tw = ctx.measureText(label).width + 12;
        const rawBx = curPx + tw + 24 < w - padR ? curPx + rad + (withBall ? 14 : 6) : curPx - rad - tw - 6;
        const bx = Math.max(padL + 2, Math.min(w - padR - tw - 2, rawBx));
        const by = laneY - 11;
        ctx.fillStyle = 'rgba(11, 15, 20, 0.86)';
        ctx.beginPath();
        ctx.roundRect(bx, by, tw, 22, 6);
        ctx.fill();
        ctx.strokeStyle = r.color;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#e7eef7';
        ctx.fillText(label, bx + 6, by + 15);
      });
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.font = '600 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Add players above to simulate a real match sprint on the pitch', w / 2, h / 2);
      ctx.textAlign = 'start';
    }
    ctx.restore();

    // Distance ruler along bottom
    ctx.fillStyle = '#8a9bb0';
    ctx.font = '11px ui-monospace, monospace';
    ctx.textAlign = 'center';
    const marks = [
      { m: sc.startX, text: 'START (0m)' },
      { m: sc.startX + sc.dist / 2, text: `${(sc.dist / 2).toFixed(1)}m` },
      { m: sc.startX + sc.dist, text: `FINISH (${sc.dist}m)` },
    ];
    for (const mk of marks) {
      ctx.fillText(mk.text, sx(mk.m), h - 10);
    }
    ctx.textAlign = 'start';

    // Update scrubber & clock
    scrub.max = String(maxT.toFixed(2));
    scrub.value = String(Math.min(t, maxT).toFixed(2));
    clockEl.textContent = `${t.toFixed(2)}s / ${maxT.toFixed(2)}s`;
    playBtn.textContent = playing ? '⏸ Pause' : (t >= maxT && maxT > 0 ? '↺ Replay' : '▶ Play');
  }

  function tick(now) {
    if (!playing) return;
    const speed = Number(speedSel.value) || 1;
    const dt = Math.min(0.05, (now - lastNow) / 1000) * speed;
    lastNow = now;
    t = Math.min(maxT, t + dt);
    draw();
    if (t >= maxT) {
      playing = false;
      draw();
      return;
    }
    raf = requestAnimationFrame(tick);
  }

  function start(reset = false) {
    if (!runners.length) return;
    if (reset || t >= maxT) t = 0;
    playing = true;
    lastNow = performance.now();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(tick);
    draw();
  }

  function pause() {
    playing = false;
    cancelAnimationFrame(raf);
    draw();
  }

  playBtn.addEventListener('click', () => (playing ? pause() : start(false)));
  replayBtn.addEventListener('click', () => start(true));
  scrub.addEventListener('input', () => { pause(); t = Number(scrub.value); draw(); });
  scenarioSel.addEventListener('change', () => {
    scenarioKey = scenarioSel.value;
    pause();
    t = 0;
    if (lastUpdateArgs) update(...lastUpdateArgs);
  });
  window.addEventListener('resize', draw);

  let lastUpdateArgs = null;
  function update(entries, opts) {
    lastUpdateArgs = [entries, opts];
    withBall = Boolean(opts.withBall);
    const sc = SCENARIOS[scenarioKey] || SCENARIOS.counter;
    runners = entries.map((e) => {
      const sim = simulate(e.effective, { ...opts, accelOverride: e.accelOverride || undefined, maxDist: sc.dist + 1, maxTime: 25 });
      const finish = timeAtDistance(sim.points, sc.dist);
      const parts = e.player.name.split(/\s+/);
      const shortName = parts.length > 1 ? parts.at(-1) : e.player.name;
      return { name: e.player.name, shortName, color: e.color, img: loadImg(e.avatarUrl), sim, finish };
    });
    maxT = runners.length ? Math.max(...runners.map((r) => r.finish ?? 5)) : 5;
    t = Math.min(t, maxT);
    playBtn.disabled = !runners.length;
    replayBtn.disabled = !runners.length;
    draw();
  }

  return { update, start, pause };
}
