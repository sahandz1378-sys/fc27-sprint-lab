// FC27 Sprint Lab - zero-dependency server.
// Fetches live FC 27 Ultimate Team cards (gold + promo/special) on demand —
// no local player database. Supports pasting FUT.GG, FUTBIN, or EasySBC URLs
// as well as live player name search.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT) || 5173;
const API_BASE = 'https://api.easysbc.io';
const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = new Map();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

// FC 27 PlayStyle bit-index names (matches EA trait1 / icontrait1 bit positions)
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
    cardType: p.cardType || (p.versionId === 0 ? 'Gold' : 'Special'),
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
    club: '',
    nation: '',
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

/**
 * Parse a FUT.GG, FUTBIN, or EasySBC URL (or raw resourceId / player name).
 * - FUT.GG:  https://www.fut.gg/players/231747-kylian-mbappe/27-168003907/  -> resourceId 168003907
 * - FUTBIN:  https://www.futbin.com/27/player/12345/kylian-mbappe          -> slug "kylian mbappe"
 * - EasySBC: https://www.easysbc.io/players/168003907                      -> resourceId 168003907
 */
function parseInput(raw) {
  const s = raw.trim();
  // FUT.GG URL with /27-<resourceId> (or /26-<id>, /25-<id>)
  const futgg = /fut\.gg\/players\/(?:\d+-)?([^/?#]+)(?:\/\d+-(\d+))?/i.exec(s);
  if (futgg) {
    if (futgg[2]) return { kind: 'id', id: Number(futgg[2]), hint: futgg[1].replace(/-/g, ' ') };
    return { kind: 'search', query: futgg[1].replace(/-/g, ' ') };
  }
  // EasySBC URL
  const esbc = /easysbc\.io\/players\/(\d+)/i.exec(s);
  if (esbc) return { kind: 'id', id: Number(esbc[1]) };
  // FUTBIN URL: /27/player/<futbinId>/<slug>
  const futbin = /futbin\.com\/\d+\/player\/\d+\/([^/?#]+)/i.exec(s);
  if (futbin) return { kind: 'search', query: decodeURIComponent(futbin[1]).replace(/[-_]+/g, ' '), from: 'futbin' };
  // Pure numeric resourceId
  if (/^\d{4,10}$/.test(s)) return { kind: 'id', id: Number(s) };
  return { kind: 'search', query: s };
}

async function getPlayerById(id) {
  const detail = await fetchJson(`${API_BASE}/players/${id}`);
  return normalizeDetail(detail);
}

async function searchPlayers(query, limit) {
  const url = `${API_BASE}/players?search=${encodeURIComponent(query)}&limit=${limit}`;
  const json = await fetchJson(url);
  const list = json.players || [];
  return { total: list.length, players: list.map(normalizeSummary) };
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function serveStatic(req, res, pathname) {
  const rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\/+/, '');
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR)) return sendJson(res, 403, { error: 'Forbidden' });
  try {
    const body = await fs.readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    sendJson(res, 404, { error: 'Not found' });
  }
}

const server = http.createServer(async (req, res) => {
  const { pathname, searchParams } = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (pathname === '/api/resolve') {
      const q = (searchParams.get('q') || '').trim().slice(0, 300);
      const limit = Math.min(Math.max(Number(searchParams.get('limit')) || 18, 1), 30);
      if (!q) return sendJson(res, 400, { error: 'Empty query' });
      const parsed = parseInput(q);
      if (parsed.kind === 'id') {
        const player = await getPlayerById(parsed.id);
        return sendJson(res, 200, { exact: true, player, players: [player], total: 1 });
      }
      const resSearch = await searchPlayers(parsed.query, limit);
      return sendJson(res, 200, { exact: false, ...resSearch, note: parsed.from === 'futbin' ? 'FUTBIN link detected — pick the exact FC 27 card version below.' : '' });
    }
    if (pathname.startsWith('/api/player/')) {
      const id = Number(pathname.slice('/api/player/'.length));
      if (!id) return sendJson(res, 400, { error: 'Invalid player id' });
      return sendJson(res, 200, await getPlayerById(id));
    }
    if (pathname === '/api/search') {
      const q = (searchParams.get('q') || '').trim().slice(0, 60);
      const limit = Math.min(Math.max(Number(searchParams.get('limit')) || 12, 1), 30);
      return sendJson(res, 200, await searchPlayers(q, limit));
    }
  } catch (err) {
    return sendJson(res, 502, { error: err.message || 'Upstream error' });
  }
  serveStatic(req, res, pathname);
});

server.listen(PORT, () => {
  console.log(`FC27 Sprint Lab running at http://localhost:${PORT}`);
});
