// Generates a separate FC 27 Squads save file containing all 20 isolated
// Sprint Lab calibration players (T01..T20), cloned from Test Subject 001.
// Leaves the original Squads file untouched and writes a backup copy first.
import fs from 'node:fs';
import path from 'node:path';

const SETTINGS_DIR = 'C:/Users/sahan/AppData/Local/EA SPORTS FC 27/settings';
const SRC_FILE = path.join(SETTINGS_DIR, 'Squads20261222174406264');
const BACKUP_DIR = 'C:/Users/sahan/.gemini/antigravity/scratch/fc27-sprint-lab/backups';
const OUT_FILE = path.join(SETTINGS_DIR, 'Squads20261222174406264');

// PlayStyle bitmasks (verified against EA's API & CZUM juxV/OjQY)
const PS_RAPID = 1 << 21;      // 2097152
const PS_QUICK_STEP = 1 << 25; // 33554432

// Exact 20-player calibration matrix (defaults: 180cm / 5'11", 75kg / 165lbs,
// AGI 70, STR 70, DRI 70, BC 70, BAL 70, REA 70, STA 99, no PlayStyles)
const BASE = {
  height: 180, weight: 75,
  acceleration: 85, sprintSpeed: 85,
  agility: 70, strength: 70,
  dribbling: 70, ballControl: 70, balance: 70, reactions: 70, stamina: 99,
  trait1: 0, icontrait1: 0,
};

const ROSTER = [
  // Batch 1: Core Speed & Acceleration (Controlled)
  { first: 'T01', last: 'Base5050',     acceleration: 50, sprintSpeed: 50 },
  { first: 'T02', last: 'Base9950',     acceleration: 99, sprintSpeed: 50 },
  { first: 'T03', last: 'Base5099',     acceleration: 50, sprintSpeed: 99 },
  { first: 'T04', last: 'Base8585',     acceleration: 85, sprintSpeed: 85 },
  { first: 'T05', last: 'Base9999',     acceleration: 99, sprintSpeed: 99 },
  // Batch 2: AcceleRATE Curves (all ACC 85, SPD 85, 75 kg / 165 lbs)
  { first: 'T06', last: 'Explosive',    height: 170, agility: 95, strength: 50 },
  { first: 'T07', last: 'MostlyExp',    height: 178, agility: 85, strength: 70 },
  { first: 'T08', last: 'CtrlExp',      height: 180, agility: 78, strength: 70 },
  { first: 'T09', last: 'CtrlLen',      height: 183, agility: 70, strength: 78 },
  { first: 'T10', last: 'MostlyLen',    height: 185, agility: 70, strength: 85 },
  { first: 'T11', last: 'Lengthy',      height: 196, agility: 50, strength: 95 },
  // Batch 3: Weight & Height Isolation (Controlled: AGI 70, STR 70)
  { first: 'T12', last: 'Light128',     weight: 58 },
  { first: 'T13', last: 'Heavy216',     weight: 98 },
  { first: 'T14', last: 'TallCtrl',     height: 196 },
  // Batch 4: Sprint PlayStyles (Controlled, ACC 85, SPD 85)
  { first: 'T15', last: 'QuickStep',    trait1: PS_QUICK_STEP },
  { first: 'T16', last: 'QuickStepP',   icontrait1: PS_QUICK_STEP },
  { first: 'T17', last: 'Rapid',        trait1: PS_RAPID },
  { first: 'T18', last: 'RapidP',       icontrait1: PS_RAPID },
  // Batch 5: On-ball Dribbling Penalty (Controlled, ACC 85, SPD 85)
  { first: 'T19', last: 'Drib50',       dribbling: 50, ballControl: 50 },
  { first: 'T20', last: 'Drib99',       dribbling: 99, ballControl: 99 },
].map((p) => ({ ...BASE, ...p }));

// ---------------- CRC32 helpers ----------------
const tblIEEE = new Uint32Array(256);
const tblMSB = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i, m = i << 24;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    m = (m & 0x80000000) ? ((m << 1) ^ 0x04c11db7) : (m << 1);
  }
  tblIEEE[i] = c >>> 0;
  tblMSB[i] = m >>> 0;
}
function crcIEEE(b) {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = tblIEEE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function crcEA(b) {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = tblMSB[((c >>> 24) ^ b[i]) & 0xff] ^ ((c << 8) >>> 0);
  return c >>> 0;
}

// ---------------- Bit-packing helpers ----------------
function readBitsLE(buf, byteOff, bitOff, numBits) {
  let val = 0;
  for (let i = 0; i < numBits; i++) {
    const b = bitOff + i;
    val += ((buf[byteOff + (b >> 3)] >> (b & 7)) & 1) * (2 ** i);
  }
  return val;
}
function writeBitsLE(buf, byteOff, bitOff, numBits, value) {
  let v = value;
  for (let i = 0; i < numBits; i++) {
    const b = bitOff + i;
    const idx = byteOff + (b >> 3);
    const mask = 1 << (b & 7);
    if (v % 2 === 1) buf[idx] |= mask;
    else buf[idx] &= ~mask;
    v = Math.floor(v / 2);
  }
}
function writeFixedString(buf, byteOff, bitOff, numBits, str) {
  const len = numBits >> 3;
  const start = byteOff + (bitOff >> 3);
  buf.fill(0, start, start + len);
  const bytes = Buffer.from(str, 'utf8');
  bytes.copy(buf, start, 0, Math.min(bytes.length, len - 1));
}

// ---------------- Backup & Load ----------------
fs.mkdirSync(BACKUP_DIR, { recursive: true });
const backupPath = path.join(BACKUP_DIR, path.basename(SRC_FILE) + '.bak');
if (!fs.existsSync(backupPath)) {
  fs.copyFileSync(SRC_FILE, backupPath);
  console.log('Backed up original to:', backupPath);
}

const buf = Buffer.from(fs.readFileSync(SRC_FILE));
const dbOff = buf.indexOf(Buffer.from([0x44, 0x42, 0x00, 0x08]));
const db = buf.subarray(dbOff);
const dbSize = db.readUInt32LE(8);
const numTables = db.readUInt32LE(16);
const dirEnd = 24 + numTables * 8;

const tables = {};
const tableList = [];
for (let i = 0; i < numTables; i++) {
  const name = db.subarray(24 + i * 8, 28 + i * 8).toString('ascii');
  const relOff = db.readUInt32LE(28 + i * 8);
  const off = dirEnd + 4 + relOff;
  const recSize = db.readUInt32LE(off + 4);
  const maxRec = db.readUInt16LE(off + 16);
  const validRec = db.readUInt16LE(off + 18);
  const numFields = db.readUInt8(off + 24);
  const fields = {};
  for (let f = 0; f < numFields; f++) {
    const fo = off + 36 + f * 16;
    const fname = db.subarray(fo + 8, fo + 12).toString('ascii');
    fields[fname] = {
      type: db.readUInt32LE(fo),
      bitOffset: db.readUInt32LE(fo + 4),
      name: fname,
      numBits: db.readUInt32LE(fo + 12),
    };
  }
  const dataOff = off + 36 + numFields * 16;
  const t = { i, name, off, recSize, maxRec, validRec, numFields, fields, dataOff };
  tables[name] = t;
  tableList.push(t);
}
// Compute each table's end offset (right before its trailing 4-byte CRC)
for (let i = 0; i < tableList.length; i++) {
  const t = tableList[i];
  const nextOff = i + 1 < tableList.length ? tableList[i + 1].off : dbSize;
  t.crcDataOff = nextOff - 4;
}

// Sanity check: verify ALL existing CRCs match before we touch anything!
function verifyAllCrcs(label) {
  const hdrOk = crcEA(db.subarray(0, 20)) === db.readUInt32LE(20);
  const dirOk = crcEA(db.subarray(24, dirEnd)) === db.readUInt32LE(dirEnd);
  const fbOk = crcIEEE(buf.subarray(1174)) === buf.readUInt32LE(1142);
  let badTables = 0;
  for (const t of tableList) {
    const hOk = crcEA(db.subarray(t.off, t.off + 32)) === db.readUInt32LE(t.off + 32);
    const dOk = crcEA(db.subarray(t.off + 36, t.crcDataOff)) === db.readUInt32LE(t.crcDataOff);
    if (!hOk || !dOk) badTables++;
  }
  console.log(`CRC check [${label}]:`, { fbOk, hdrOk, dirOk, badTables });
  if (!fbOk || !hdrOk || !dirOk || badTables > 0) throw new Error(`CRC verification failed at ${label}`);
}
verifyAllCrcs('BEFORE');

// ---------------- Helpers to edit table rows ----------------
function setField(t, row, fieldName, value) {
  const f = t.fields[fieldName];
  if (!f) throw new Error(`Missing field ${fieldName} in ${t.name}`);
  writeBitsLE(db, t.dataOff + row * t.recSize, f.bitOffset, f.numBits, value);
}
function getField(t, row, fieldName) {
  const f = t.fields[fieldName];
  return readBitsLE(db, t.dataOff + row * t.recSize, f.bitOffset, f.numBits);
}
function copyRow(t, srcRow, dstRow) {
  db.copy(db, t.dataOff + dstRow * t.recSize, t.dataOff + srcRow * t.recSize, t.dataOff + (srcRow + 1) * t.recSize);
}
function setValidRec(t, count) {
  t.validRec = count;
  db.writeUInt16LE(count, t.off + 18);
}
function updateTableCrcs(t) {
  db.writeUInt32LE(crcEA(db.subarray(t.off, t.off + 32)), t.off + 32);
  db.writeUInt32LE(crcEA(db.subarray(t.off + 36, t.crcDataOff)), t.crcDataOff);
}

// ---------------- Find unused jersey numbers on Team 244 ----------------
const links = tables.RrqT;
const usedJerseys = new Set();
for (let r = 0; r < links.validRec; r++) {
  if (getField(links, r, 'mCXg') === 244) usedJerseys.add(getField(links, r, 'JFiY'));
}
const freeJerseys = [];
for (let n = 1; n <= 99; n++) if (!usedJerseys.has(n)) freeJerseys.push(n);

// ---------------- Apply T01..T20 ----------------
const pl = tables.CZUM;
const names = tables.nQVU;
const qm = tables.QMqB;

const BASE_PID = 279970; // Existing Test Subject 001
const BASE_PL_ROW = 21625;
const BASE_NAME_ROW = 1;
const BASE_LINK_POOL_ROW = 23596; // team 112429
const BASE_LINK_CLUB_ROW = 23597; // team 244
const BASE_QM_ROW = 1109;

function applyPlayerStats(row, pid, p) {
  setField(pl, row, 'ykFq', pid);
  setField(pl, row, 'GEba', pid - 1);
  setField(pl, row, 'ypBQ', p.height - 130);
  setField(pl, row, 'sNZW', p.weight - 30);
  setField(pl, row, 'SPge', p.acceleration - 1);
  setField(pl, row, 'NrcP', p.sprintSpeed - 1);
  setField(pl, row, 'RRQB', p.agility - 1);
  setField(pl, row, 'nmgT', p.strength - 1);
  setField(pl, row, 'nEbM', p.dribbling - 1);
  setField(pl, row, 'MgwU', p.ballControl - 1);
  setField(pl, row, 'onkY', p.balance - 1);
  setField(pl, row, 'YCnI', p.reactions - 1);
  setField(pl, row, 'XjDq', p.stamina - 1);
  setField(pl, row, 'juxV', p.trait1);
  setField(pl, row, 'OjQY', p.icontrait1);
}

function applyPlayerName(row, pid, p) {
  const ro = names.dataOff + row * names.recSize;
  writeFixedString(db, ro, names.fields.HdeP.bitOffset, names.fields.HdeP.numBits, p.first);
  writeFixedString(db, ro, names.fields.xnfZ.bitOffset, names.fields.xnfZ.numBits, ''); // keep commonname empty like EA does
  writeFixedString(db, ro, names.fields.kRfb.bitOffset, names.fields.kRfb.numBits, p.last);
  writeFixedString(db, ro, names.fields.rREd.bitOffset, names.fields.rREd.numBits, `${p.first} ${p.last}`);
  setField(names, row, 'ykFq', pid);
}

// Update all 20 existing rows in-place (stats + clean names)
for (let i = 0; i < ROSTER.length; i++) {
  const p = ROSTER[i];
  const pid = BASE_PID + i;
  let plRow = -1;
  for (let r = 0; r < pl.validRec; r++) if (getField(pl, r, 'ykFq') === pid) { plRow = r; break; }
  let nRow = -1;
  for (let r = 0; r < names.validRec; r++) if (getField(names, r, 'ykFq') === pid) { nRow = r; break; }
  if (plRow !== -1) applyPlayerStats(plRow, pid, p);
  if (nRow !== -1) applyPlayerName(nRow, pid, p);
}

// Prepare Team 244 Team Sheet in RrqT:
// - Keep existing GK (pos 0) at pos 0, give GK jersey #99 (raw 98)
// - Put T01..T10 in the 10 outfield Starting XI slots, T11..T17 on Bench (28), T18..T20 in Reserves (29)
// - Move all other non-GK players on Team 244 to Reserves (29) with jerseys >= 30
// - Give T01..T20 jersey numbers #1..#20 (raw 0..19) so their test ID is on their back!
const OUTFIELD_SLOTS = [26, 24, 18, 15, 13, 10, 7, 6, 4, 3];
let spareJersey = 30;
for (let r = 0; r < links.validRec; r++) {
  if (getField(links, r, 'mCXg') !== 244) continue;
  const pid = getField(links, r, 'ykFq');
  const pos = getField(links, r, 'vjla');
  if (pid >= BASE_PID && pid < BASE_PID + ROSTER.length) {
    const idx = pid - BASE_PID; // 0..19
    const newPos = idx < 10 ? OUTFIELD_SLOTS[idx] : idx < 17 ? 28 : 29;
    setField(links, r, 'vjla', newPos);
    setField(links, r, 'JFiY', idx); // raw 0..19 -> jersey #1..#20
  } else if (pos === 0) {
    setField(links, r, 'JFiY', 98); // GK gets #99
  } else {
    setField(links, r, 'vjla', 29); // Reserves
    setField(links, r, 'JFiY', spareJersey++);
  }
}

// Recalculate modified table CRCs and outer FBCHUNKS CRC
for (const name of ['CZUM', 'nQVU', 'RrqT']) updateTableCrcs(tables[name]);
buf.writeUInt32LE(crcIEEE(buf.subarray(1174)), 1142);

// Final verification
verifyAllCrcs('AFTER');

fs.writeFileSync(OUT_FILE, buf);
console.log(`Wrote ${ROSTER.length} players to: ${OUT_FILE} (${buf.length} bytes)`);
