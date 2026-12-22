// Browser-side live FC 27 Ultimate Team API client (CORS-enabled, zero backend required).
// Supports FUT.GG URLs, FUTBIN URLs, EasySBC URLs, numeric IDs, and live player search.

const API_BASE = 'https://api.easysbc.io';
const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = new Map();

const PLAYSTYLE_NAMES = {
  0: 'Finesse Shot', 1: 'Chip Shot', 2: 'Power Shot', 3: 'Dead Ball', 4: 'Precision Header',
  5: 'Acrobatic', 6: 'Low Driven Shot', 7: 'Gamechanger', 8: 'Incisive Pass', 9: 'Pinged Pass',
  10: 'Long Ball Pass', 11: 'Tiki Taka', 12: 'Whipped Pass', 13: 'Inventive',
  14: 'Jockey', 15: 'Block', 16: 'Intercept', 17: 'Anticipate', 18: 'Slide Tackle', 19: 'Bruiser',
  20: 'Technical', 21: 'Rapid', 22: 'First Touch', 23: 'Trickster', 24: 'Press Proven',
  25: 'Quick Step', 26: 'Relentless', 27: 'Long Throw', 28: 'Aerial Fortress', 29: 'Enforcer',
  30: 'Far Throw', 31: 'Footwork', 32: 'Cross Claimer', 33: 'Rush Out', 34: 'Far Reach', 35: 'Deflector',
};

const BODY_TYPES = {
  1: 'Lean', 2: 'Average', 3: 'Stocky', 4: 'High & Lean', 5: 'High & Average',
  6: 'High & Stocky', 7: 'Short & Lean', 8: 'Short & Normal', 9: 'Short & Stocky',
  13: 'Unique',
};

async function fetchJson(url) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.data;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`FC 27 API responded ${res.status}`);
  const data = await res.json();
  cache.set(url, { at: Date.now(), data });
  return data;
}

function mapPlaystyles(normal = [], plus = []) {
  const mk = (id, isPlus) => {
    const base = PLAYSTYLE_NAMES[id] || `PlayStyle #${id}`;
    return { id: String(id), label: isPlus ? `${base}+` : base, plus: isPlus, description: '' };
  };
  return [...plus.map((id) => mk(id, true)), ...normal.map((id) => mk(id, false))];
}

function normalizeDetail(p) {
  const ig = p.inGameAttributes || {};
  const [pac, sho, pas, dri, def, phy] = p.attributes || [];
  const stats = {
    pac, sho, pas, dri, def, phy,
    acceleration: ig.acceleration ?? pac ?? 50,
    sprintSpeed: ig.sprintSpeed ?? pac ?? 50,
    agility: ig.agility ?? dri ?? 50,
    balance: ig.balance ?? 50,
    reactions: ig.reactions ?? 50,
    ballControl: ig.ballControl ?? dri ?? 50,
    dribbling: ig.dribbling ?? dri ?? 50,
    composure: ig.composure ?? 50,
    jumping: ig.jumping ?? 50,
    stamina: ig.stamina ?? 50,
    strength: ig.strength ?? phy ?? 50,
    aggression: ig.aggression ?? 50,
    positioning: ig.positioning ?? 50,
    finishing: ig.finishing ?? 50,
    shotPower: ig.shotPower ?? 50,
    longShots: ig.longShots ?? 50,
    volleys: ig.volleys ?? 50,
    penalties: ig.penalties ?? 50,
    vision: ig.vision ?? 50,
    crossing: ig.crossing ?? 50,
    freeKickAccuracy: ig.freeKickAccuracy ?? 50,
    shortPassing: ig.shortPassing ?? 50,
    longPassing: ig.longPassing ?? 50,
    curve: ig.curve ?? 50,
    interceptions: ig.interceptions ?? 50,
    headingAccuracy: ig.headingAccuracy ?? 50,
    defensiveAwareness: ig.defensiveAwareness ?? 50,
    standingTackle: ig.standingTackles ?? 50,
    slidingTackle: ig.slidingTackles ?? 50,
    gkDiving: ig.gkDiving ?? 10,
    gkHandling: ig.gkHandling ?? 10,
    gkKicking: ig.gkKicking ?? 10,
    gkPositioning: ig.gkPositioning ?? 10,
    gkReflexes: ig.gkReflexes ?? 10,
  };
  return {
    id: p.resourceId,
    assetId: p.assetId,
    source: 'fc27',
    name: p.name || p.cardName || 'Unknown',
    cardName: p.cardName || p.name || '',
    cardType: p.cardType || (p.versionId === 0 ? 'Base' : 'Special'),
    overall: p.rating,
    position: p.preferredPosition || (p.positions?.[0] ?? ''),
    altPositions: (p.possiblePositions || p.positions || []).filter((x) => x !== p.preferredPosition),
    height: p.height ?? 180,
    weight: p.weight ?? 75,
    bodyType: BODY_TYPES[p.bodyTypeId] || `Type ${p.bodyTypeId ?? '?'}`,
    bodyTypeId: p.bodyTypeId ?? 2,
    gender: p.gender === 'FEMALE' ? "Women's" : "Men's",
    foot: p.preferredFoot || 'Right',
    skillMoves: p.skillMoves ?? 3,
    weakFoot: p.weakFoot ?? 3,
    avatar: p.playerUrl || `https://assets.easysbc.io/fc27/players/${p.resourceId}.png`,
    playstyles: mapPlaystyles(p.playStyles, p.playStylesPlus),
    stats,
    hasFullStats: Boolean(p.inGameAttributes),
  };
}

function normalizeSummary(p) {
  const [pac, sho, pas, dri, def, phy] = p.attributes || [];
  return {
    id: p.resourceId,
    assetId: p.assetId,
    source: 'fc27',
    name: p.name || p.cardName || 'Unknown',
    cardType: p.versionId === 0 ? 'Base' : 'Special',
    overall: p.rating,
    position: p.preferredPosition || (p.positions?.[0] ?? ''),
    altPositions: (p.possiblePositions || p.positions || []).filter((x) => x !== p.preferredPosition),
    avatar: p.playerUrl || `https://assets.easysbc.io/fc27/players/${p.resourceId}.png`,
    playstyles: mapPlaystyles(p.playStyles, p.playStylesPlus),
    stats: { pac, sho, pas, dri, def, phy },
    hasFullStats: false,
  };
}

function parseInput(raw) {
  const s = raw.trim();
  const isEvoLink = /evolutions?|evo-lab|_\d+/i.test(s);
  const futgg = /fut\.gg\/players\/(?:\d+-)?([^/?#]+)(?:\/\d+-(\d+))?/i.exec(s);
  if (futgg) {
    if (futgg[2]) return { kind: 'id', id: Number(futgg[2]), isEvoLink };
    return { kind: 'search', query: futgg[1].replace(/-/g, ' '), isEvoLink };
  }
  const esbc = /easysbc\.io\/players\/(\d+)/i.exec(s);
  if (esbc) return { kind: 'id', id: Number(esbc[1]), isEvoLink };
  // FUTBIN normal & Evo URLs: /27/player/12345/slug or /27/player/12345_102_205/slug
  const futbin = /futbin\.com\/\d+\/player\/[\d_]+\/([^/?#]+)/i.exec(s);
  if (futbin) return { kind: 'search', query: decodeURIComponent(futbin[1]).replace(/[-_]+/g, ' '), from: 'futbin', isEvoLink };
  if (/^\d{4,10}$/.test(s)) return { kind: 'id', id: Number(s), isEvoLink: false };
  return { kind: 'search', query: s, isEvoLink: false };
}

export async function getPlayerById(id) {
  const detail = await fetchJson(`${API_BASE}/players/${id}`);
  return normalizeDetail(detail);
}

export async function resolveQuery(q, limit = 20) {
  const parsed = parseInput(q);
  if (parsed.kind === 'id') {
    const player = await getPlayerById(parsed.id);
    return { exact: true, player, players: [player], total: 1, isEvoLink: parsed.isEvoLink };
  }
  const json = await fetchJson(`${API_BASE}/players?search=${encodeURIComponent(parsed.query)}&limit=${limit}`);
  const players = (json.players || []).map(normalizeSummary);
  const evoNote = parsed.isEvoLink
    ? 'Evo link detected — pick the base card below, then apply the FC 27 Evo(s) or enter the evolved stats in the Evo box.'
    : (parsed.from === 'futbin' ? 'FUTBIN link detected — pick the exact FC 27 card version below.' : '');
  return { exact: false, total: players.length, players, note: evoNote, isEvoLink: parsed.isEvoLink };
}

// ---------------- Live FC 27 Evolutions ----------------
const FACE_EXPANSION = {
  pace: ['acceleration', 'sprintSpeed'],
  shooting: ['positioning', 'finishing', 'shotPower', 'longShots', 'volleys', 'penalties'],
  passing: ['vision', 'crossing', 'freeKickAccuracy', 'shortPassing', 'longPassing', 'curve'],
  dribbling: ['agility', 'balance', 'reactions', 'ballControl', 'dribbling', 'composure'],
  defending: ['interceptions', 'headingAccuracy', 'defensiveAwareness', 'standingTackle', 'slidingTackle'],
  physical: ['jumping', 'stamina', 'strength', 'aggression'],
};
const KEY_MAP = { standingTackles: 'standingTackle', slidingTackles: 'slidingTackle' };

export async function getEvolutions() {
  const json = await fetchJson(`${API_BASE}/evolutions`);
  return (json.evolutions || []).map((e) => ({
    id: e.id,
    name: e.name,
    expired: Boolean(e.expired),
    upgrades: (e.upgrades || []).flat(),
  }));
}

/** Apply an ordered chain of FC 27 Evolutions + optional manual Evo overrides to a base player. */
export function applyEvos(player, evos = [], manual = null) {
  if (!evos.length && !manual) return player;
  const stats = { ...(player.stats || {}) };
  let overall = player.overall;
  const psMap = new Map();
  for (const ps of (player.playstyles || [])) {
    const base = ps.label.replace(/\+$/, '').trim();
    psMap.set(base, { ...ps, label: ps.plus ? `${base}+` : base });
  }

  const bump = (k, amount, cap) => {
    const cur = stats[k];
    if (cur == null) return;
    const limit = cap != null ? cap : 99;
    stats[k] = Math.max(cur, Math.min(limit, cur + amount));
  };

  for (const evo of evos) {
    for (const u of (evo.upgrades || [])) {
      if (u.type === 'playstyle') {
        const base = (u.value || PLAYSTYLE_NAMES[u.id] || '').replace(/\+$/, '').trim();
        if (!base) continue;
        const prev = psMap.get(base);
        const isPlus = Boolean(u.isPlus || prev?.plus);
        psMap.set(base, { id: String(u.id ?? base), label: isPlus ? `${base}+` : base, plus: isPlus, description: '' });
      } else if (u.type === 'generic' && u.amount) {
        const key = KEY_MAP[u.key] || u.key;
        if (key === 'overall' && overall != null) {
          overall = Math.max(overall, Math.min(u.cap ?? 99, overall + u.amount));
        } else if (FACE_EXPANSION[key]) {
          for (const sub of FACE_EXPANSION[key]) bump(sub, u.amount, u.cap);
        } else if (stats[key] != null) {
          bump(key, u.amount, u.cap);
        }
      }
    }
  }

  if (manual) {
    for (const k of ['acceleration', 'sprintSpeed', 'agility', 'strength', 'dribbling', 'ballControl']) {
      if (manual[k] != null && manual[k] !== '') stats[k] = Math.max(1, Math.min(99, Number(manual[k])));
    }
    const setPs = (base, lvl) => {
      if (lvl === '' || lvl == null) return;
      const n = Number(lvl);
      if (n === 0) psMap.delete(base);
      else psMap.set(base, { id: base, label: n === 2 ? `${base}+` : base, plus: n === 2, description: '' });
    };
    setPs('Quick Step', manual.qs);
    setPs('Rapid', manual.rapid);
  }

  const hasEvo = evos.length > 0 || (manual && Object.values(manual).some((v) => v !== '' && v != null));
  return {
    ...player,
    overall,
    cardType: hasEvo ? 'Evolution' : player.cardType,
    playstyles: [...psMap.values()],
    stats,
  };
}
