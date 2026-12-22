import { ACCEL_TYPES, getAccelerate, simulate, sprintParams, timeAtDistance, interpolate, msToKmh } from './sim.js';
import { applyChem, BODY_TYPE_OPTIONS, CHEM_STYLES } from './chem.js';
import { applyEvos, getEvolutions, getPlayerById, resolveQuery } from './api.js';
import { lineChart } from './chart.js';
import { createPitchSim } from './pitch.js';

const COLORS = ['#19e68c', '#00b3ff', '#f5c542', '#ff5c8a', '#b388ff'];
const MAX_SQUAD = 5;
const STORE_KEY = 'fc27-sprint-lab:v2';

const STAT_GROUPS = {
  Pace: ['acceleration', 'sprintSpeed'],
  Shooting: ['positioning', 'finishing', 'shotPower', 'longShots', 'volleys', 'penalties'],
  Passing: ['vision', 'crossing', 'freeKickAccuracy', 'shortPassing', 'longPassing', 'curve'],
  Dribbling: ['agility', 'balance', 'reactions', 'ballControl', 'dribbling', 'composure'],
  Defending: ['interceptions', 'headingAccuracy', 'defensiveAwareness', 'standingTackle', 'slidingTackle'],
  Physical: ['jumping', 'stamina', 'strength', 'aggression'],
  Goalkeeping: ['gkDiving', 'gkHandling', 'gkKicking', 'gkPositioning', 'gkReflexes'],
};
const FACE = [['pac', 'PAC'], ['sho', 'SHO'], ['pas', 'PAS'], ['dri', 'DRI'], ['def', 'DEF'], ['phy', 'PHY']];

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const prettyStat = (k) => k.replace(/^gk/, 'GK ').replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()).trim();
const statColor = (v) => (v >= 90 ? '#19e68c' : v >= 80 ? '#7be35a' : v >= 70 ? '#c9e04a' : v >= 50 ? '#f5c542' : '#ff6b5c');
const keyOf = (p) => `${p.source}-${p.id}`;
const placeholder = (name, color = '#19e68c') => {
  const initials = name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#18212c"/><text x="50" y="62" font-family="sans-serif" font-size="38" font-weight="800" fill="${color}" text-anchor="middle">${esc(initials)}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
};
const faceOf = (p, color) => p.avatar || placeholder(p.name, color);

// ---------------- State ----------------
const state = {
  squad: [], // { player, color, accelOverride, chemStyle, chem, bodyTypeOverride }
  selected: null,
  preview: null,
  results: [],
  opts: { withBall: true, weightEffect: false, maxDist: 50 },
};

let pitchSim = null;
let allEvos = [];
let lastWasEvoLink = false;

function save() {
  localStorage.setItem(STORE_KEY, JSON.stringify({ squad: state.squad, selected: state.selected, opts: state.opts }));
}
function load() {
  try {
    const data = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (!data) return;
    state.squad = (data.squad || []).map((e) => ({
      chemStyle: 'NONE', chem: 3, bodyTypeOverride: '', accelOverride: '', evos: [], manualEvo: null, showManualEvo: false, ...e,
    }));
    state.selected = data.selected || null;
    Object.assign(state.opts, data.opts || {});
  } catch { /* ignore */ }
}

const nextColor = () => COLORS.find((c) => !state.squad.some((e) => e.color === c)) || COLORS[0];
const inSquad = (key) => state.squad.find((e) => keyOf(e.player) === key);
const effectiveOf = (e) => {
  const evolved = applyEvos(e.player, e.evos || [], e.manualEvo || null);
  return applyChem(evolved, e.chemStyle || 'NONE', e.chem ?? 3, e.bodyTypeOverride || '');
};

async function ensureFullPlayer(p) {
  if (p.hasFullStats || p.source === 'custom') return p;
  return getPlayerById(p.id);
}

async function addToSquad(rawPlayer, openEvo = false) {
  if (inSquad(keyOf(rawPlayer))) return select(keyOf(rawPlayer));
  if (state.squad.length >= MAX_SQUAD) {
    alert(`You can compare up to ${MAX_SQUAD} players. Remove one first.`);
    return;
  }
  try {
    const player = await ensureFullPlayer(rawPlayer);
    state.squad.push({
      player, color: nextColor(), accelOverride: '', chemStyle: 'NONE', chem: 3,
      bodyTypeOverride: '', evos: [], manualEvo: null, showManualEvo: openEvo,
    });
    state.preview = null;
    state.selected = keyOf(player);
    save();
    renderAll();
  } catch (err) {
    alert(`Could not load full FC 27 stats: ${err.message}`);
  }
}

function removeFromSquad(key) {
  state.squad = state.squad.filter((e) => keyOf(e.player) !== key);
  if (state.selected === key) state.selected = state.squad[0] ? keyOf(state.squad[0].player) : null;
  save();
  renderAll();
}

function select(key) {
  state.selected = key;
  state.preview = null;
  save();
  renderSquad();
  renderDetail();
}

// ---------------- Live FC 27 Resolve / Search ----------------
async function resolveInput(q) {
  const section = $('#results-section');
  const status = $('#results-status');
  section.hidden = false;
  status.textContent = `Loading live FC 27 data for “${q}”…`;
  $('#results').replaceChildren();
  try {
    const data = await resolveQuery(q, 20);
    lastWasEvoLink = Boolean(data.isEvoLink);
    if (data.exact && data.player) {
      section.hidden = true;
      await addToSquad(data.player, lastWasEvoLink);
      return;
    }
    state.results = data.players || [];
    status.textContent = data.note || (state.results.length
      ? `${state.results.length} live FC 27 card${state.results.length === 1 ? '' : 's'} found.`
      : 'No FC 27 cards found. Try a player name or paste a FUT.GG / FUTBIN URL.');
    renderResults();
  } catch (err) {
    status.textContent = `Couldn't fetch FC 27 card (${err.message}). You can still add a custom player.`;
  }
}

function renderResults() {
  const list = $('#results');
  list.replaceChildren(...state.results.map((p) => {
    const li = document.createElement('li');
    li.className = 'result';
    li.dataset.name = p.name;
    const key = keyOf(p);
    const psCount = (p.playstyles || []).length;
    li.innerHTML = `
      <img class="face" src="${esc(faceOf(p))}" alt="" loading="lazy" width="52" height="52">
      <div class="info">
        <div class="name">${esc(p.name)}</div>
        <div class="meta">${esc(p.position)} · ${esc(p.cardType || 'FC 27')} · PAC ${p.stats?.pac ?? '–'}</div>
        <div class="meta">${psCount} PlayStyle${psCount === 1 ? '' : 's'}</div>
      </div>
      <span class="ovr">${p.overall}</span>
      <div style="display:grid;gap:.3rem">
        <button type="button" class="btn small ghost" data-view>View</button>
        <button type="button" class="btn small primary" data-add ${inSquad(key) ? 'disabled' : ''}>${inSquad(key) ? 'Added' : 'Add'}</button>
      </div>`;
    li.querySelector('[data-view]').addEventListener('click', async () => {
      if (inSquad(key)) return select(key);
      state.preview = await ensureFullPlayer(p);
      renderDetail();
      $('#detail-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    li.querySelector('[data-add]').addEventListener('click', () => addToSquad(p, lastWasEvoLink));
    return li;
  }));
}

const getAcc = (p, override) => {
  const auto = getAccelerate(p);
  const type = override || auto.type;
  return { ...auto, type, label: ACCEL_TYPES[type].label, auto: auto.type };
};

// ---------------- Squad ----------------
function renderSquad() {
  const ul = $('#squad');
  $('#squad-empty').hidden = state.squad.length > 0;
  $('#squad-count').textContent = state.squad.length ? `(${state.squad.length}/${MAX_SQUAD})` : '';
  ul.replaceChildren(...state.squad.map((e) => {
    const key = keyOf(e.player);
    const chemTag = e.chemStyle && e.chemStyle !== 'NONE' && (e.chem ?? 3) > 0 ? ` · ${CHEM_STYLES[e.chemStyle]?.label}` : '';
    const li = document.createElement('li');
    li.className = `chip${state.selected === key && !state.preview ? ' active' : ''}`;
    li.style.setProperty('--c', e.color);
    li.dataset.name = e.player.name;
    li.innerHTML = `
      <button type="button" class="view" aria-pressed="${state.selected === key}">
        <img src="${esc(faceOf(e.player, e.color))}" alt="" width="28" height="28">
        <span>${esc(e.player.name)}</span> <span class="muted small">${e.player.overall ?? ''}${esc(chemTag)}</span>
      </button>
      <button type="button" class="x" aria-label="Remove ${esc(e.player.name)}">✕</button>`;
    li.querySelector('.view').addEventListener('click', () => select(key));
    li.querySelector('.x').addEventListener('click', () => removeFromSquad(key));
    return li;
  }));
}

// ---------------- Detail ----------------
function renderDetail() {
  const panel = $('#detail-panel');
  const entry = state.preview ? null : state.squad.find((e) => keyOf(e.player) === state.selected);
  const rawPlayer = state.preview || entry?.player;
  if (!rawPlayer) {
    panel.innerHTML = '<p class="muted">No player selected. Paste a FUT.GG / FUTBIN URL or search an FC 27 player above.</p>';
    return;
  }
  const p = entry ? effectiveOf(entry) : rawPlayer;
  const color = entry?.color || '#19e68c';
  const acc = getAcc(p, entry?.accelOverride);
  const params = sprintParams(p, { ...state.opts, accelOverride: entry?.accelOverride || undefined });
  const s = p.stats || {};
  const boosts = p.boosts || {};
  const isGK = p.position === 'GK';
  const groups = Object.entries(STAT_GROUPS).filter(([g]) => (g === 'Goalkeeping') === isGK || g === 'Physical' || g === 'Pace');
  const stars = (n) => (n ? '★'.repeat(n) : '–');

  const plus = (p.playstyles || []).filter((x) => x.plus);
  const normal = (p.playstyles || []).filter((x) => !x.plus);
  const psHtml = [...plus, ...normal].map((x) => `
    <li class="ps${x.plus ? ' plus' : ''}" title="${esc(x.description || '')}">${esc(x.label)}</li>`).join('');

  const accelOptions = Object.entries(ACCEL_TYPES).map(([k, v]) =>
    `<option value="${k}" ${k === acc.type && entry?.accelOverride ? 'selected' : ''}>${v.label}</option>`).join('');

  const chemOptions = Object.entries(CHEM_STYLES).map(([k, v]) =>
    `<option value="${k}" ${(entry?.chemStyle || 'NONE') === k ? 'selected' : ''}>${v.label}</option>`).join('');

  const bodyOptions = BODY_TYPE_OPTIONS.map((b) =>
    `<option value="${esc(b)}" ${(entry?.bodyTypeOverride || '') === b ? 'selected' : ''}>${esc(b)}</option>`).join('');

  const evoOptions = allEvos.map((ev) =>
    `<option value="${ev.id}">${esc(ev.name)}${ev.expired ? ' (expired)' : ''}</option>`).join('');
  const m = entry?.manualEvo || {};
  const evoChipsHtml = (entry?.evos || []).map((ev, idx) =>
    `<span class="evo-chip">${esc(ev.name)} <button type="button" data-rm-evo="${idx}" aria-label="Remove ${esc(ev.name)}">✕</button></span>`).join('');

  const chemLvl = entry?.chem ?? 3;
  panel.style.setProperty('--c', color);
  panel.innerHTML = `
    <div class="player-hero">
      <img class="face" src="${esc(faceOf(p, color))}" alt="${esc(p.name)}" width="110" height="110">
      <div>
        <div style="display:flex;align-items:center;gap:.7rem">
          <span class="big-ovr">${p.overall ?? '–'}</span>
          <div><h2>${esc(p.name)}</h2>
          <div class="hero-line">${esc(p.position)}${p.altPositions?.length ? ` <span>(${esc(p.altPositions.join(', '))})</span>` : ''} · ${esc(p.cardType || 'FC 27')}</div></div>
        </div>
        ${state.preview ? `<button type="button" class="btn primary small" id="add-preview" style="margin-top:.6rem">+ Add to comparison</button>` : ''}
      </div>
    </div>
    <div class="facts">
      <div class="fact"><span>Height</span><b>${p.height ?? '–'} cm</b></div>
      <div class="fact"><span>Weight</span><b>${p.weight ?? '–'} kg</b></div>
      <div class="fact"><span>Body Type</span><b>${esc(p.bodyType || '–')}</b></div>
      <div class="fact"><span>Foot</span><b>${esc(p.foot || '–')}</b></div>
      <div class="fact"><span>Skill moves</span><b>${stars(p.skillMoves)}</b></div>
      <div class="fact"><span>Weak foot</span><b>${stars(p.weakFoot)}</b></div>
    </div>
    ${entry ? `
    <div class="evo-box">
      <div class="evo-head">
        <strong>⚡ Evolutions</strong>
        <button type="button" class="btn ghost small" id="toggle-manual-evo">${entry.showManualEvo ? 'Hide custom Evo' : '✏️ Custom Evo stats'}</button>
      </div>
      <div class="evo-row">
        <select id="evo-select"><option value="">+ Apply live FC 27 Evolution…</option>${evoOptions}</select>
        <button type="button" class="btn primary small" id="evo-add">Add</button>
      </div>
      ${evoChipsHtml ? `<div class="evo-chips">${evoChipsHtml}</div>` : ''}
      ${entry.showManualEvo ? `
      <div class="evo-manual">
        <label>ACC <input type="number" min="1" max="99" data-mevo="acceleration" value="${m.acceleration ?? ''}" placeholder="${p.stats.acceleration}"></label>
        <label>SPD <input type="number" min="1" max="99" data-mevo="sprintSpeed" value="${m.sprintSpeed ?? ''}" placeholder="${p.stats.sprintSpeed}"></label>
        <label>AGI <input type="number" min="1" max="99" data-mevo="agility" value="${m.agility ?? ''}" placeholder="${p.stats.agility}"></label>
        <label>STR <input type="number" min="1" max="99" data-mevo="strength" value="${m.strength ?? ''}" placeholder="${p.stats.strength}"></label>
        <label>DRI <input type="number" min="1" max="99" data-mevo="dribbling" value="${m.dribbling ?? ''}" placeholder="${p.stats.dribbling}"></label>
        <label>BC <input type="number" min="1" max="99" data-mevo="ballControl" value="${m.ballControl ?? ''}" placeholder="${p.stats.ballControl}"></label>
        <label>Quick Step
          <select data-mevo="qs">
            <option value="" ${m.qs == null || m.qs === '' ? 'selected' : ''}>Card default</option>
            <option value="0" ${String(m.qs) === '0' ? 'selected' : ''}>None</option>
            <option value="1" ${String(m.qs) === '1' ? 'selected' : ''}>Quick Step</option>
            <option value="2" ${String(m.qs) === '2' ? 'selected' : ''}>Quick Step+</option>
          </select>
        </label>
        <label>Rapid
          <select data-mevo="rapid">
            <option value="" ${m.rapid == null || m.rapid === '' ? 'selected' : ''}>Card default</option>
            <option value="0" ${String(m.rapid) === '0' ? 'selected' : ''}>None</option>
            <option value="1" ${String(m.rapid) === '1' ? 'selected' : ''}>Rapid</option>
            <option value="2" ${String(m.rapid) === '2' ? 'selected' : ''}>Rapid+</option>
          </select>
        </label>
        <div style="display:flex;align-items:end"><button type="button" class="btn ghost small" id="clear-mevo" style="width:100%">Reset</button></div>
      </div>` : ''}
    </div>
    <div class="chem-box">
      <label>Chemistry Style
        <select id="chem-style">${chemOptions}</select>
      </label>
      <label>Chem (${chemLvl}/3)
        <div class="chem-diamonds" id="chem-lvl">
          ${[0, 1, 2, 3].map((n) => `<button type="button" data-chem="${n}" class="${n > 0 && n <= chemLvl ? 'on' : ''}" title="${n} Chemistry">${n === 0 ? '0' : '◆'}</button>`).join('')}
        </div>
      </label>
      <label style="grid-column:1/-1">Body Type (override)
        <select id="body-override"><option value="">Card default (${esc(rawPlayer.bodyType || 'Average')})</option>${bodyOptions}</select>
      </label>
    </div>` : ''}
    <div class="accel-badge">
      <span aria-hidden="true" style="font-size:1.4rem">🏃</span>
      <div>
        <div class="muted small">AcceleRATE${entry?.accelOverride ? ' (manual override)' : ''}</div>
        <strong>${esc(acc.label)}</strong>
        <div class="muted small">${entry?.accelOverride ? `Auto: ${esc(ACCEL_TYPES[acc.auto].label)}` : esc(acc.reason)}</div>
      </div>
      ${entry ? `<label class="visually-hidden" for="accel-override">Override AcceleRATE</label>
      <select id="accel-override"><option value="">Auto</option>${accelOptions}</select>` : ''}
    </div>
    <h3 style="margin-top:0">PlayStyles</h3>
    <ul class="playstyles">${psHtml || '<li class="muted small">No PlayStyles</li>'}</ul>
    ${isGK || !('pac' in s) ? '' : `<div class="face-stats">${FACE.map(([k, l]) => `<div><b style="color:${statColor(s[k])}">${s[k] ?? '–'}</b><span>${l}</span></div>`).join('')}</div>`}
    <div class="stat-groups">
      ${groups.map(([g, keys]) => {
        const vals = keys.filter((k) => s[k] != null);
        if (!vals.length) return '';
        const avg = Math.round(vals.reduce((a, k) => a + s[k], 0) / vals.length);
        return `<details class="stat-group" open><summary>${g} <b style="color:${statColor(avg)}">${avg}</b></summary>
          ${vals.map((k) => `<div class="stat-row" style="--sc:${statColor(s[k])}"><span>${prettyStat(k)}${boosts[k] ? `<span class="boost">+${boosts[k]}</span>` : ''}</span><b>${s[k]}</b><span class="bar"><i style="width:${s[k]}%"></i></span></div>`).join('')}
        </details>`;
      }).join('')}
    </div>
    <ul class="model-notes">
      <li>Model top speed: <strong>${msToKmh(params.vmax).toFixed(1)} km/h</strong></li>
      ${params.notes.map((n) => `<li>${esc(n)}</li>`).join('')}
    </ul>`;

  panel.querySelector('#add-preview')?.addEventListener('click', () => addToSquad(rawPlayer));
  if (entry) {
    const sel = panel.querySelector('#accel-override');
    sel.value = entry.accelOverride || '';
    sel.addEventListener('change', () => { entry.accelOverride = sel.value; save(); renderDetail(); renderCharts(); });

    const chemSel = panel.querySelector('#chem-style');
    chemSel.addEventListener('change', () => {
      entry.chemStyle = chemSel.value;
      if (entry.chemStyle !== 'NONE' && (entry.chem ?? 0) === 0) entry.chem = 3;
      save(); renderAll();
    });
    panel.querySelectorAll('[data-chem]').forEach((b) => b.addEventListener('click', () => {
      entry.chem = Number(b.dataset.chem);
      save(); renderAll();
    }));
    const bodySel = panel.querySelector('#body-override');
    bodySel.addEventListener('change', () => {
      entry.bodyTypeOverride = bodySel.value;
      save(); renderAll();
    });

    // Evolution controls
    panel.querySelector('#evo-add')?.addEventListener('click', () => {
      const id = Number(panel.querySelector('#evo-select').value);
      const ev = allEvos.find((x) => x.id === id);
      if (!ev) return;
      entry.evos = [...(entry.evos || []), ev];
      save(); renderAll();
    });
    panel.querySelectorAll('[data-rm-evo]').forEach((b) => b.addEventListener('click', () => {
      entry.evos.splice(Number(b.dataset.rmEvo), 1);
      save(); renderAll();
    }));
    panel.querySelector('#toggle-manual-evo')?.addEventListener('click', () => {
      entry.showManualEvo = !entry.showManualEvo;
      save(); renderDetail();
    });
    panel.querySelectorAll('[data-mevo]').forEach((el) => el.addEventListener('change', () => {
      entry.manualEvo = { ...(entry.manualEvo || {}), [el.dataset.mevo]: el.value };
      save(); renderAll();
    }));
    panel.querySelector('#clear-mevo')?.addEventListener('click', () => {
      entry.manualEvo = null;
      save(); renderAll();
    });
  }
}

// ---------------- Charts & Pitch ----------------
let sims = [];
function computeSims() {
  sims = state.squad.map((e) => {
    const eff = effectiveOf(e);
    return {
      entry: e,
      effective: eff,
      avatarUrl: faceOf(e.player, e.color),
      sim: simulate(eff, { ...state.opts, accelOverride: e.accelOverride || undefined, maxDist: state.opts.maxDist + 1, maxTime: 30 }),
    };
  });
}

function renderCharts() {
  computeSims();
  const maxDist = state.opts.maxDist;
  const labelOf = (e) => {
    const cs = e.chemStyle && e.chemStyle !== 'NONE' && (e.chem ?? 3) > 0 ? ` (${CHEM_STYLES[e.chemStyle].label})` : '';
    return `${e.player.name}${cs}`;
  };
  const topKmh = Math.max(30, ...sims.map(({ sim }) => msToKmh(sim.vmax)));
  const yMaxKmh = Math.ceil((topKmh + 1) / 5) * 5;
  const maxT = Math.max(1, ...sims.map(({ sim }) => timeAtDistance(sim.points, maxDist) ?? sim.points.at(-1).t));
  const tMax = Math.ceil(maxT * 2) / 2;

  lineChart($('#chart-vd'), {
    series: sims.map(({ entry, sim }) => ({ name: labelOf(entry), color: entry.color, data: sim.points.map((p) => [p.d, msToKmh(p.v)]) })),
    xMax: maxDist, yMax: yMaxKmh, xLabel: 'Distance (m)', yLabel: 'Speed (km/h)',
  });
  lineChart($('#chart-vt'), {
    series: sims.map(({ entry, sim }) => ({ name: labelOf(entry), color: entry.color, data: sim.points.map((p) => [p.t, msToKmh(p.v)]) })),
    xMax: tMax, yMax: yMaxKmh, xLabel: 'Time (s)', yLabel: 'Speed (km/h)',
  });
  lineChart($('#chart-dt'), {
    series: sims.map(({ entry, sim }) => ({ name: labelOf(entry), color: entry.color, data: sim.points.map((p) => [p.t, p.d]) })),
    xMax: tMax, yMax: maxDist, xLabel: 'Time (s)', yLabel: 'Distance (m)',
  });

  const step = 0.5;
  const dists = [];
  for (let d = step; d <= maxDist + 1e-9; d += step) dists.push(d);
  const times = sims.map(({ sim }) => dists.map((d) => interpolate(sim.points, 'd', 't', d)));
  const gapSeries = sims.map(({ entry }, i) => ({
    name: labelOf(entry), color: entry.color,
    data: [[0, 0], ...dists.map((d, j) => [d, times[i][j] - Math.min(...times.map((ts) => ts[j]))])],
  }));
  const gapMax = Math.max(0.1, ...gapSeries.flatMap((s) => s.data.map(([, y]) => y)));
  lineChart($('#chart-gap'), {
    series: gapSeries, xMax: maxDist, yMax: Math.ceil(gapMax * 20) / 20 + 0.05,
    xLabel: 'Distance (m)', yLabel: 'Seconds behind leader', yFmt: (n) => n.toFixed(2),
  });

  renderSplits();
  pitchSim?.update(sims.map((x) => ({
    player: x.entry.player, effective: x.effective, color: x.entry.color,
    accelOverride: x.entry.accelOverride, avatarUrl: x.avatarUrl,
  })), state.opts);
}

function renderSplits() {
  const table = $('#splits');
  if (!sims.length) { table.innerHTML = '<tbody><tr><td class="muted">Add players to compare split times.</td></tr></tbody>'; return; }
  const marks = [5, 10, 15, 20, 30, 36, 40, 50, 60, 80, 100].filter((d) => d <= state.opts.maxDist);
  const rows = sims.map(({ entry, sim }) => ({
    entry, sim,
    splits: marks.map((d) => timeAtDistance(sim.points, d)),
    top: msToKmh(sim.vmax),
  }));
  const best = marks.map((_, i) => Math.min(...rows.map((r) => r.splits[i] ?? Infinity)));
  const bestTop = Math.max(...rows.map((r) => r.top));
  const bestT95 = Math.min(...rows.map((r) => r.sim.t95 ?? Infinity));
  table.innerHTML = `
    <thead><tr><th>Player</th><th>Chem</th><th>AcceleRATE</th>${marks.map((d) => `<th>${d} m</th>`).join('')}<th>Top km/h</th><th>95% at</th></tr></thead>
    <tbody>${rows.map((r) => `
      <tr>
        <td><span class="who"><span class="dot" style="background:${r.entry.color}"></span>${esc(r.entry.player.name)}</span></td>
        <td class="muted small">${r.entry.chemStyle && r.entry.chemStyle !== 'NONE' && (r.entry.chem ?? 3) > 0 ? `${esc(CHEM_STYLES[r.entry.chemStyle].label)} (${r.entry.chem})` : '–'}</td>
        <td>${esc(ACCEL_TYPES[r.sim.type].label)}</td>
        ${r.splits.map((t, i) => `<td class="${rows.length > 1 && t === best[i] ? 'best' : ''}">${t?.toFixed(2) ?? '–'}s</td>`).join('')}
        <td class="${rows.length > 1 && r.top === bestTop ? 'best' : ''}">${r.top.toFixed(1)}</td>
        <td class="${rows.length > 1 && r.sim.t95 === bestT95 ? 'best' : ''}">${r.sim.t95 ? `${r.sim.t95.toFixed(2)}s` : '–'}</td>
      </tr>`).join('')}
    </tbody>`;
}

// Broken/missing images: faces fall back to an initials badge
document.addEventListener('error', (e) => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement) || img.dataset.fallback) return;
  img.dataset.fallback = '1';
  img.src = placeholder(img.alt || img.closest('[data-name]')?.dataset.name || '?');
}, true);

// ---------------- Custom player dialog ----------------
function setupDialog() {
  const dialog = $('#custom-dialog');
  const form = $('#custom-form');
  $('#custom-btn').addEventListener('click', () => dialog.showModal());

  if (!('closedBy' in HTMLDialogElement.prototype)) {
    dialog.addEventListener('click', (e) => {
      if (e.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
    });
  }

  dialog.addEventListener('close', () => {
    const value = dialog.returnValue;
    dialog.returnValue = '';
    if (value !== 'add') return;
    const f = new FormData(form);
    const num = (k) => Number(f.get(k));
    const styles = [];
    const qs = num('qs'), rapid = num('rapid');
    if (qs) styles.push({ id: 'qs', label: qs === 2 ? 'Quick Step+' : 'Quick Step', plus: qs === 2, description: '' });
    if (rapid) styles.push({ id: 'rapid', label: rapid === 2 ? 'Rapid+' : 'Rapid', plus: rapid === 2, description: '' });
    addToSquad({
      id: `${Date.now()}`, source: 'custom', name: String(f.get('name')).trim() || 'Custom', overall: null,
      cardType: 'Custom', position: String(f.get('position')).toUpperCase(), altPositions: [],
      height: num('height'), weight: num('weight'), bodyType: 'Average', playstyles: styles, hasFullStats: true,
      stats: { acceleration: num('acceleration'), sprintSpeed: num('sprintSpeed'), agility: num('agility'),
        strength: num('strength'), dribbling: num('dribbling'), balance: num('balance') },
    });
  });
}

// ---------------- Wiring ----------------
function renderAll() {
  renderSquad();
  renderDetail();
  renderCharts();
  if (state.results.length) renderResults();
}

function init() {
  load();
  pitchSim = createPitchSim($('#pitch-sim'));
  $('#opt-ball').checked = state.opts.withBall;
  $('#opt-weight').checked = state.opts.weightEffect;
  $('#opt-dist').value = state.opts.maxDist;
  $('#opt-dist-out').textContent = `${state.opts.maxDist} m`;

  $('#search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = $('#search-input').value.trim();
    if (q) resolveInput(q);
  });
  $('#close-results').addEventListener('click', () => { $('#results-section').hidden = true; });
  $('#opt-ball').addEventListener('change', (e) => { state.opts.withBall = e.target.checked; save(); renderDetail(); renderCharts(); });
  $('#opt-weight').addEventListener('change', (e) => { state.opts.weightEffect = e.target.checked; save(); renderDetail(); renderCharts(); });
  $('#opt-dist').addEventListener('input', (e) => {
    state.opts.maxDist = Number(e.target.value);
    $('#opt-dist-out').textContent = `${state.opts.maxDist} m`;
    save();
    renderCharts();
  });
  setupDialog();
  renderAll();
  getEvolutions().then((list) => { allEvos = list; renderDetail(); }).catch(() => {});

  // First visit: preload live FC 27 Mbappé & Haaland
  if (!state.squad.length && !localStorage.getItem(`${STORE_KEY}:seeded`)) {
    localStorage.setItem(`${STORE_KEY}:seeded`, '1');
    seed(['168003907', '84125165']);
  }
}

async function seed(ids) {
  for (const id of ids) {
    try {
      await addToSquad(await getPlayerById(id));
    } catch { /* offline */ }
  }
}

init();
