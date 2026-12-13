// Dark Forest v0.2 — simulation (fixed 10 Hz tick): Thronglets, tribes, reputation, vampires
import { W, D, H, B, DEF, RG, mulberry32 } from './world.js';
import { PenguinMixin, BEDROOMS } from './penguins.js';
import { DisasterMixin } from './disasters.js';
import { WhisperMixin, WHISPER } from './whisper.js';
export { WHISPER };
export { BEDROOMS };
const NUM = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
export const DAY = 1200, TPS = 10;
// v0.15.0 vampire scaling (Kyler, Dec 12 2026: the Thronglets always build back up). Tunable for the balance harness.
export const SC = { FLOOR_MIN: globalThis.DF_FMIN ?? 6, FLOOR_PER_V: globalThis.DF_FPV ?? 0.8, POP_PER_V: globalThis.DF_PPV ?? 5, POP_V_BASE: 48, TURN_DOOR: globalThis.DF_TD ?? 0.5, SOFT_POP: globalThis.DF_SOFT ?? 90 };
const FOOD = ['berry', 'nut', 'crop'];
// v0.11 village names: a nature-themed pool, shuffled deterministically per seed
const VILLAGE_POOL = ['Mossbrook', 'Oakhollow', 'Fernreach', 'Ashgrove', 'Thornwick', 'Emberfall', 'Briarden', 'Duskmere', 'Willowend', 'Cinderpine', 'Fernhollow', 'Alderwade', 'Bramblecot', 'Hazelford', 'Rushmere', 'Larchwood', 'Sorrelgate', 'Birchwhistle', 'Nettlecombe', 'Elderglen', 'Rowanmoor', 'Sedgewater', 'Mistleford', 'Hollyshade', 'Juniper Hollow', 'Clovermead', 'Pinecairn', 'Bracken Dell', 'Lichenstone', 'Wrenbrook'];
const TRIBE_NAMES = ['Mossbrook', 'Oakhollow', 'Fernreach', 'Ashgrove', 'Thornwick', 'Emberfall', 'Briarden', 'Duskmere', 'Willowend', 'Cinderpine'];
const TRIBE_COLORS = [0x6fc3ff, 0xffb04a, 0x9be26a, 0xe27adf, 0xfff06a, 0xff6a6a, 0x6affd8, 0xc0a0ff, 0xffffff, 0xa0ff40];
const VAMP_NAMES = ['Stefan', 'Vlad', 'Carmilla', 'Lucian', 'Mircea', 'Elisabeta', 'Dracul', 'Ilona', 'Radu', 'Mina', 'Bathory', 'Anca'];
export const VAMP_CAP = (globalThis.DF_VCAP || 64), /* v0.15.0: coven cap 64 (was 44) — Kyler: even maxed out the vampires never win */ MANSION_CAP = 12; /* v0.14: coven cap 44 (was 36) */ /* v0.13: bigger coven (was 20); 12 rooms at 83 Kingsway, overflow sleeps in hideouts */
export const BAT_SPEED = 2.6;
export const TRADE_SPEED = 0.8;
// v0.11.1 a/an for every feed line: 'a Emberfall door' → 'an Emberfall door', 'A Oakhollow guard' → 'An Oakhollow guard'.
// Vowel-sound words only; 'u'/'eu'/'one' words that start with a 'y'/'w' sound keep 'a' (a unicorn, a European, a one-eyed…).
const A_EXC = /^(u[bcdfgklmnprstvz][aeiou]|uni|use|usu|ute|uti|eu|ewe|one|once|ufo)/i;
export function fixArticles(t) { return t.replace(/\b([Aa]) ([A-Za-z][\w'-]*)/g, (m, a, w) => /^[aeiou]/i.test(w) && !A_EXC.test(w) ? `${a}n ${w}` : m); }
export const REP_APPOINT = 5, REP_DUTY = 2, REP_WIN = 12, REP_LOW = -15, DRAFT_DAYS = 4;
export const LOW_FLOOR = 5, GUARD_WIN = (globalThis.DF_GW || 0.42) /* v0.14: was 0.5 — Kyler: thronglets always win, vampires more aggressive */, SWARM_CAP = 4, RAID_SPEED = 2.9; /* v0.13: guards win their roll half the time (was 0.4); raid bats a touch faster */
export const SHADE_R = 12; // v0.9: the mansion's shadow — vampires are sun-immune within this radius of 83 Kingsway's centre
const HUT_SLOTS = 8, RING_R = 11;
const KB_MAX = globalThis.DF_KBMAX || 30, KB_DIV = globalThis.DF_KBDIV || 1.2, BITE = globalThis.DF_BITE || 56, VN0 = globalThis.DF_VN0 || 0.70, BC2 = globalThis.DF_BC2 || 90; // v0.14 kill-budget tuning (overridable for the balance harness)
export const REPAIR_DAWN = 0.24, REPAIR_DUSK = 0.64; // v0.14.1: storm-repair window — repairers head inside before the vampires leave at dusk (VN0 0.70), and resume at first light
const dist = (a, b, c, d) => Math.hypot(a - c, b - d);

export class Sim {
  constructor(world, seed) {
    this.w = world; this.seed = seed; this.r = mulberry32(seed * 31 + 5);
    { const rr = mulberry32(seed * 131 + 71), a = VILLAGE_POOL.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rr() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } this.villageNames = a; }
    this.gstats = { encounters: 0, rolls: 0, guardRollWins: 0, bySize: {}, interceptions: 0, vampDeathsFromGuards: 0, injured: 0, appointed: 0 };
    this.trades = []; this.tstats = { trades: 0, pairs: {}, goodsLost: 0, tradersLost: 0, aborted: 0, nightOut: 0 };
    this.tick = Math.round(DAY * 0.28); this.ents = []; this.byId = new Map(); this.nid = 1; this.tribes = []; this.logs = [];
    this.stats = { hoards: 0, excoms: 0, attacks: 0, kills: 0, wallBlocks: 0, huts: 0, breaches: 0, turned: 0, births: 0, deaths: 0, shares: 0, thefts: 0, founded: 0, abandons: 0 };
    this.usedNames = new Set(); this.vampIdx = 0; this.onLog = null; this.huntLogged = new Set();
    this.astarBuf = { g: new Float32Array(W * D), came: new Int32Array(W * D), stamp: new Uint32Array(W * D), s: 0 };
    this.genHideouts();
    // v0.23 settlement alignment (Kyler, 2026-10-30): villages are aligned to the settlements in his reference island (26875_7_647f.jpg) as best as the game's terrain allows. Image villages, converted from 1408px to 512 tiles (divide by 2.75): A east (985,560)->(358,204) NE, B south-east (945,850)->(344,309) SE, C south-central (525,850)->(191,309) SW. The other 5 are quadrant villages in the same pattern as before, so the total is still 8, 2 per quadrant. Nearest suitable site wins (same checks as findSite: meadow/woods/lake, no water, ground variance <=3, >=50 from other villages, >=42 from mansion, >=20 from hideouts). Where the image spot itself is not suitable, the nearest suitable spot is used: B moves to (319,333) because a game peak sits at (361,308), C moves to (242,296) because the game swamp covers (191,309) — both are the closest suitable sites, not a random quadrant pick.
    const targets = [[358, 204, 'NE'], [344, 309, 'SE'], [191, 309, 'SW'], [140, 110, 'NW'], [430, 180, 'NE'], [430, 380, 'SE'], [230, 430, 'SW'], [180, 70, 'NW']];
    for (let t = 0; t < 8; t++) {
      const [tx, tz, quad] = targets[t];
      const site = this.findSiteNear(tx, tz, quad) || this.findSite(null, 999, false, quad); if (!site) continue;
      const tr = this.foundTribe(site.x, site.z, null);
      for (let i = 0; i < 8; i++) { const e = this.spawnThronglet(site.x + (this.r() - .5) * 6, site.z + (this.r() - .5) * 6); this.join(e, tr); }
      this.log(`The ${tr.name} tribe gathered around a fire in the glade.`, 'tribe');
    }
    this.initPenguins();
    this.rockFix = this.fixRocks(); // v0.12.1 rocky-terrain collision pass
  }
  // ---------- time ----------
  get day() { return Math.floor(this.tick / DAY) + 1; }
  get tod() { return (this.tick % DAY) / DAY; }
  // v0.8 vampire threat: grows with the days, eases off when the island is nearly empty (no extinction)
  threat() { return Math.min(1, Math.max(0, (this.day - 1) / 16)); } /* v0.14: full threat by day 17 (was 25) */
  // v0.10 coven appetite: a nightly kill budget that shrinks as the Thronglets thin out, so the forest never empties
  nightKey() { return this.tod > 0.5 ? this.day : this.day - 1; }
  killBudget() { const n = this.thronglets().length; const f = Math.max(SC.FLOOR_MIN, (this.day <= 4 ? 36 : 40) - Math.round(SC.FLOOR_PER_V * this.vamps().length)); /* v0.15.0: the 'never empty the island' floor now sinks as the coven grows (was a flat 36/40), so a big coven can actually win */ return n < f ? 0 : Math.max(1, Math.min(KB_MAX, Math.round((n - f + 2) / KB_DIV))); /* v0.14: hungrier coven — lower floors, bigger nightly budget; the floor still stops it emptying the island */ /* v0.13: floors raised for the bigger starting population (8 villages); pop holds ~50+ */ }
  sated() { return (this.nightKills && this.nightKills.k === this.nightKey() ? this.nightKills.n : 0) >= this.killBudget(); }
  isGuard(v) { if (!this.guardIds || this.tick - this.guardAt >= 20) { this.guardAt = this.tick; const vs = this.vamps().filter(o => o.name !== 'Stefan' && !o.batHome && !o.hideout).sort((a, b) => a.id - b.id), n = vs.length + 1, g = n >= 6 ? 3 : n >= 3 ? 2 : n >= 2 ? 1 : 0; this.guardIds = vs.slice(0, g).map(o => o.id); } return this.guardIds.includes(v.id); }
  // ===== v0.11 village guards: 1 (small village) or 2 (8+ members) Thronglets stand guard. The ONLY Thronglets who ever resist.
  // ===== v0.11.1 'lying low': a village down to LOW_FLOOR or fewer goes quiet — the raid rotation passes it by, its people who stay near home
  // aren't scented, and at dawn a big village sends migrants to help it rebuild. Stragglers far from home are still fair game.
  lowPlan() { for (const tr of this.tribes) { if (!tr.alive || tr.outcasts) continue; const n = tr.members.size, was = !!tr.lowLie;
      if (!was && n <= LOW_FLOOR) { tr.lowLie = true; this.stats.lowLie = (this.stats.lowLie || 0) + 1; this.log(`${tr.name} is down to ${n} and lying low — doors shut, fires out, no scent on the wind.`, 'tribe'); }
      else if (was && n >= LOW_FLOOR + 3) { tr.lowLie = false; this.log(`${tr.name} has recovered to ${n} and stopped lying low.`, 'tribe'); } } }
  lyingLow(e) { const tr = e.tribe != null && this.tribes[e.tribe]; return !!(tr && tr.lowLie && tr.alive && (tr.members.size <= 2 || dist(e.x, e.z, tr.cx, tr.cz) < 30)); } // the last two are never hunted down
  sendMigrants() { for (const T of this.tribes) { if (!T.alive || !T.lowLie || T.outcasts) continue; const big = this.tribes.filter(o => o.alive && !o.outcasts && !o.lowLie && o !== T && o.members.size >= 12).sort((a, b) => b.members.size - a.members.size)[0]; if (!big) continue;
      const go = this.members(big).filter(e => e.kind === 't' && !e.bcu && !e.trade && e.guardOf == null && e.id !== big.chief && e.hp > 60).sort((a, b) => b.traits.social - a.traits.social).slice(0, 2); if (!go.length) continue;
      for (const e of go) { if (e.inHut) this.leaveHut(e); e.home = null; e.act = null; this.join(e, T); this.stats.migrants = (this.stats.migrants || 0) + 1; } this.assignHomes(big); this.assignHomes(T);
      this.log(`${go.map(e => e.name).join(' and ')} left ${big.name} at first light to help rebuild ${T.name}.`, 'tribe'); } }
  guardPlan() { this.lowPlan(); for (const tr of this.tribes) { if (!tr.alive || tr.outcasts) { if (tr.guards) tr.guards.length = 0; continue; } tr.guards = (tr.guards || []).filter(id => { const g = this.byId.get(id); const ok = g && g.alive && !g.exile && g.tribe === tr.id && !g.bcu && !(g.drafted && (this.rep(g) >= 0 || this.day - g.drafted > DRAFT_DAYS)); if (!ok && g) { if (g.drafted && g.alive && g.tribe === tr.id) { this.log(`${g.name} has earned back the respect of ${tr.name} and stood down from guard duty.`, 'tribe'); g.noDraft = this.day + 2; } g.drafted = 0; g.guardOf = null; } return ok; });
      const want = tr.members.size >= 10 ? 3 : tr.members.size >= 6 ? 2 : tr.members.size >= 3 ? 1 : 0; // v0.13: bigger villages field more guards for the night watch while (tr.guards.length > want) { const g = this.byId.get(tr.guards.pop()); if (g) g.guardOf = null; }
      const lowc = want ? [...tr.members].map(id => this.byId.get(id)).filter(o => o && o.alive && o.kind === 't' && !o.exile && !o.banishing && !o.bcu && !o.trade && o.guardOf == null && o.hp > 50 && !(o.noDraft > this.day) && this.rep(o) < REP_LOW).sort((a, b) => this.rep(a) - this.rep(b))[0] : null;
      if (lowc && tr.guards.length >= want) { const k = tr.guards.findIndex(id => { const g = this.byId.get(id); return g && !g.drafted; }); if (k >= 0) { const g = this.byId.get(tr.guards[k]); g.guardOf = null; tr.guards.splice(k, 1); } }
      if (lowc && tr.guards.length < want) { lowc.guardOf = tr.id; lowc.drafted = this.day; tr.guards.push(lowc.id); this.gstats.appointed++; this.gstats.drafted = (this.gstats.drafted || 0) + 1; this.honour(lowc, REP_APPOINT, `${lowc.name} is put on guard duty to earn back respect in ${tr.name}.`); }
      if (tr.guards.length < want) { const c = [...tr.members].map(id => this.byId.get(id)).filter(o => o && o.alive && o.kind === 't' && !o.exile && !o.bcu && !o.trade && o.guardOf == null && o.hp > 70).sort((a, b) => (b.traits.bravery || 0) - (a.traits.bravery || 0))[0];
        if (c) { c.guardOf = tr.id; tr.guards.push(c.id); this.gstats.appointed++; this.honour(c, REP_APPOINT); this.log(`${c.name} took up the watch as a guard of ${tr.name}${tr.guards.length > 1 ? ' (2 guards now stand watch)' : ''}.`, 'tribe'); } } } }
  honour(g, d, msg) { const tr = this.tribes[g.tribe]; if (!tr) return; for (const o of this.members(tr)) if (o !== g) this.opAdd(o, g.id, d); this.gstats.honours = (this.gstats.honours || 0) + 1; if (msg) this.log(msg, 'tribe'); }
  guardDay() { for (const tr of this.tribes) if (tr.alive && tr.guards) for (const id of tr.guards) { const g = this.byId.get(id); if (g && g.alive) { this.honour(g, REP_DUTY); g.dutyDays = (g.dutyDays || 0) + 1; } } }
  updateGuard(e) { const tr = this.tribes[e.guardOf]; if (!tr || !tr.alive || e.tribe !== tr.id || e.exile) { e.guardOf = null; return false; }
    if (e.inHut || e.hidden || e.hunger > 60 || e.hp < 40) return false; // shelter/eat like everyone else
    const night = this.isNight(); if (night && !this.vampNight()) return false;
    // intercept: a vampire chasing one of our villagers near the village
    if (this.vampNight() || (this.tick + e.id) % 2 === 0) { let tv = null, bd = 30; for (const v of this.ents) { if (v.kind !== 'v' || !v.alive || v.name === 'Stefan' || v.batHome || !v.assign || v.assign.type !== 'hunt') continue; const p = v.assign.e; if (!p || !p.alive || p.tribe !== tr.id || p === e || dist(p.x, p.z, tr.cx, tr.cz) > 30) continue; const d = dist(e.x, e.z, v.x, v.z); if (d < bd) { bd = d; tv = v; } }
      if (tv) { e.state = 'guarding ' + tr.name; e.act = null; e.fear = 0; if (!e.intercepting || e.intercepting !== tv.id) { e.intercepting = tv.id; this.gstats.interceptions++; e.rallied = this.tick; this.rally(e, tv); if (!this.huntLogged.has('ib' + e.id + ':' + this.nightKey())) this.huntLogged.add('ib' + e.id + ':' + this.nightKey()), this.log(`${/^[AEIOU]/.test(tr.name) ? 'An' : 'A'} ${tr.name} guard, ${e.name}, ran to block ${tv.name}.`, 'tribe'); }
        if (dist(e.x, e.z, tv.x, tv.z) < 1.6) { if (e.rallied && this.tick - e.rallied < 30 && this.ents.some(o => o.kind === 'v' && o !== tv && o.alive && o.assign && o.assign.e === e && dist(o.x, o.z, e.x, e.z) > 2.5)) { e.state = 'holding off ' + tv.name; return true; } e.rallied = 0; const sw = this.ents.filter(o => o.kind === 'v' && o.alive && o !== tv && !o.batHome && o.assign && o.assign.e === e && dist(o.x, o.z, e.x, e.z) < 7).slice(0, SWARM_CAP - 1); const allies = this.ents.filter(o => o.kind === 't' && o !== e && o.alive && o.guardOf === e.guardOf && dist(o.x, o.z, e.x, e.z) < 6).length; this.resolveGuard(e, [tv, ...sw], allies); return true; }
        this.moveTo(e, tv.x, tv.z, 0.42, 1.2); return true; } }
    e.intercepting = null;
    if (night) return this.patrolStep(e, tr, 0.3, 'patrolling '); // v0.16: waypoint loop through the whole settlement, not one creeping ring point
    // patrol the settlement by day too (in duty blocks, and all through dusk), instead of standing at one fixed square spot
    if (this.tod > 0.62 || (this.tick + e.id * 37) % 600 < 200) return this.patrolStep(e, tr, 0.3, 'patrolling ');
    return false; }
  // v0.16 guard patrol route: village centre, then 8 waypoints on a radius-9 ring
  // (inside the RING_R=11 wall, covering the hut ring at 6 and the farm ring at 7.5-9),
  // then back through the centre. Each guard starts at a different waypoint so they
  // spread out instead of bunching, and a waypoint that can't be reached in 300
  // ticks (30s) is skipped rather than freezing the guard in place.
  patrolStep(e, tr, speed, label) {
    if (!e.patrol || e.patrol.tr !== tr.id) { const pts = [[tr.cx, tr.cz]]; for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 + tr.id * 0.3; let px = tr.cx, pz = tr.cz; for (const r of [9, 7.5, 6]) { const x = Math.round(tr.cx + Math.cos(a) * r), z = Math.round(tr.cz + Math.sin(a) * r), kk = z * W + x; if (!this.w.water[kk] && this.w.stack[kk] < 4) { px = x; pz = z; break; } } pts.push([px, pz]); } e.patrol = { tr: tr.id, pts, i: e.id % pts.length, at: this.tick }; }
    const p = e.patrol.pts[e.patrol.i];
    if (dist(e.x, e.z, p[0], p[1]) < 2 || this.tick - e.patrol.at > 300) { e.patrol.i = (e.patrol.i + 1) % e.patrol.pts.length; e.patrol.at = this.tick; }
    const q = e.patrol.pts[e.patrol.i];
    e.state = label + tr.name; e.fear = 0;
    if (dist(e.x, e.z, q[0], q[1]) > 1.5) this.moveTo(e, q[0], q[1], speed, 1.2);
    return true; }
  // ===== v0.11 clockwise night-raid rotation: villages sorted by bearing around 83 Kingsway; each night the main pack raids the next one
  shelterDist(v) { const D = this.doorPt(); let d = dist(v.x, v.z, D.x, D.z); for (const h of this.hideouts) if (h.occ.size < h.cap || h.occ.has(v.id)) d = Math.min(d, dist(v.x, v.z, h.x, h.z)); return d; }
  // make sure a raid site has a couple of forest hideouts within reach (adds them in uncovered regions)
  ensureHideouts(t) { const w = this.w, LBL = { cave: 'a cave', log: 'a hollow log', crypt: 'a crypt hollow' }; let n = this.hideouts.filter(h => dist(h.x, h.z, t.cx, t.cz) < 50).length;
    for (let tries = 0; n < 2 && tries < 200; tries++) { const a = this.rnd(6.28), r = 24 + this.rnd(20), x = Math.round(t.cx + Math.cos(a) * r), z = Math.round(t.cz + Math.sin(a) * r); if (x < 3 || z < 3 || x > W - 4 || z > D - 4) continue; const k = z * W + x;
      if (w.water[k] || w.water[k + 1] || w.water[k + W] || this.safeAt(x, z) || this.tribes.some(o => o.alive && dist(x, z, o.cx, o.cz) < 16) || this.hideouts.some(h => dist(x, z, h.x, h.z) < 10)) continue; const rg = w.region[k]; if (rg === RG.SEA || rg === RG.COAST) continue;
      const kind = rg === RG.HAUNT ? 'crypt' : ['cave', 'log', 'crypt'][(this.r() * 3) | 0], h = { id: this.hideouts.length, x: x + 0.5, z: z + 0.9, kind, v: (this.r() * 1000) | 0, occ: new Set(), cap: 3, added: true }; h.name = `${LBL[kind]} in ${w.regionAt(x, z)}`; this.hideouts.push(h); n++; this.stats.hideoutsAdded = (this.stats.hideoutsAdded || 0) + 1; } }
  raidOrder() { const m = this.w.mansion; const all = this.tribes.filter(t => t.alive && !t.outcasts && t.members.size), up = all.filter(t => !t.lowLie); return (up.length ? up : all).sort((a, b) => { const ba = (Math.atan2(a.cz - m.z, a.cx - m.x) + 6.2832) % 6.2832, bb = (Math.atan2(b.cz - m.z, b.cx - m.x) + 6.2832) % 6.2832; return ba - bb || a.id - b.id; }); } // +angle with z down = clockwise on screen
  raidPick() { const nk = this.nightKey(); if (this.raid && this.raid.nk === nk) return this.raid.t; const ord = this.raidOrder(); if (!ord.length) return null; const m = this.w.mansion;
    const prev = this.raid && this.raid.t, pb = prev ? (Math.atan2(prev.cz - m.z, prev.cx - m.x) + 6.2832) % 6.2832 : -1; let t = ord.find(o => ((Math.atan2(o.cz - m.z, o.cx - m.x) + 6.2832) % 6.2832) > pb + 1e-9 && o !== prev) || ord[0];
    this.raid = { nk, t, arrived: false }; this.ensureHideouts(t); (this.raidLog || (this.raidLog = [])).push({ day: this.day, nk, id: t.id, name: t.name }); this.log(`The vampires head for ${t.name} tonight.`, 'vamp'); return t; }
  isRaider(v) { const vs = this.vamps(); return vs.length <= 2 || v.name === 'Stefan' || v.id % 8 !== 7; } /* v0.13: 1 in 8 stays behind — nearly the whole coven raids */
  raidFlight(v) { if (!this.vampNight() || v.injuredNight === this.nightKey() || !this.isRaider(v)) return false; const t = this.raidPick(); if (!t || !t.alive) return false; const nk = this.nightKey();
    if (v.raidNk === nk) return false; // already at the raid site tonight
    if (v.assign && v.assign.type === 'hunt' && v.assign.e && v.assign.e.alive && dist(v.x, v.z, v.assign.e.x, v.assign.e.z) < 10) return false; // busy with prey right here
    const m = this.w.mansion, a = Math.atan2(m.z - t.cz, m.x - t.cx) + ((v.id % 5) - 2) * 0.35, ex = t.cx + Math.cos(a) * 15, ez = t.cz + Math.sin(a) * 15;
    if (dist(v.x, v.z, ex, ez) < 6) { this.raidArrive(v, t, nk); return false; }
    if (!v.raidOut || v.raidOut !== nk) { v.raidOut = nk; this.stats.raidFlights = (this.stats.raidFlights || 0) + 1; }
    v.bat = true; v.raidFly = true; v.state = 'bat form, flying to raid ' + t.name; v.assign = null; const dx = ex - v.x, dz = ez - v.z, d = Math.hypot(dx, dz) || 1, k = Math.min(RAID_SPEED, d); v.x += dx / d * k; v.z += dz / d * k; v.dir = Math.atan2(dx, dz); v.walk += k; v.path = null; v.stuck = 0;
    if (d <= RAID_SPEED) this.raidArrive(v, t, nk);
    return true; }
  raidArrive(v, t, nk) { v.bat = false; v.raidFly = false; v.raidNk = nk; if (!this.raid.arrived) { this.raid.arrived = true; this.raidLog.at(-1).arrived = true; (this.raidHits || (this.raidHits = {}))[t.id] = (this.raidHits[t.id] || 0) + 1; this.log(`${v.name} materialized at the edge of ${t.name}${this.vamps().filter(o => o.raidOut === nk).length > 1 ? ', the pack close behind' : ''}.`, 'vamp'); } }
  // a vampire squaring up to a guard calls its pack: up to SWARM_CAP-1 nearby hunters converge on the same guard
  rally(g, v) { const nk = this.nightKey(); const pals = this.ents.filter(o => o.kind === 'v' && o.alive && o !== v && o.name !== 'Stefan' && !o.batHome && !o.inMansion && !o.hideout && o.state !== 'retreat' && o.injuredNight !== nk && o.hp >= 45 && dist(o.x, o.z, g.x, g.z) < 60).sort((a, b) => dist(a.x, a.z, g.x, g.z) - dist(b.x, b.z, g.x, g.z)).slice(0, SWARM_CAP - 1);
    for (const o of pals) o.assign = { type: 'hunt', e: g, fx: 0, fz: 0 }; if (pals.length && !this.huntLogged.has('sw' + g.id + ':' + this.nightKey())) this.huntLogged.add('sw' + g.id + ':' + this.nightKey()), this.log(`${v.name} called ${pals.map(o => o.name).join(', ')} to swarm ${/^[AEIOU]/.test(this.tribes[g.guardOf].name) ? 'an' : 'a'} ${this.tribes[g.guardOf].name} guard, ${g.name}.`, 'vamp'); }
  // resolve a swarm vs a guard: one 40/60 roll per vampire; the guard must win every roll. Vampires are only ever injured; Stefan can't be driven off.
  resolveGuard(g, vs, allyN = 0) { const tr = this.tribes[g.guardOf]; vs = vs.filter((v, i, a) => v && v.alive && v.name !== 'Stefan' && a.indexOf(v) === i).slice(0, SWARM_CAP); const n = vs.length; if (!n) return true;
    const B = this.gstats.bySize[n] || (this.gstats.bySize[n] = { encounters: 0, guardSurvived: 0 }); B.encounters++; this.gstats.encounters++; const beaten = [];
    const winP = Math.min(0.8, GUARD_WIN + 0.12 * allyN); // v0.13: a fellow guard standing with you steadies your arm
    for (const v of vs) { this.gstats.rolls++; const win = this.r() < winP; if (win) { this.gstats.guardRollWins++; beaten.push(v); v.hp = Math.min(v.hp, 40); v.state = 'retreat'; v.injuredNight = this.nightKey(); v.assign = null; this.gstats.injured++; }
      else { for (const b of beaten) this.log(`${b.name} was wounded by ${g.name} and retreated to 83 Kingsway.`, 'fight');
        this.die(g, `${/^[AEIOU]/.test(tr.name) ? 'An' : 'A'} ${tr.name} guard, ${g.name}, ${beaten.length ? `drove off ${beaten.map(b => b.name).join(' and ')} but then ` : ''}was caught by ${v.name}${n > 1 ? ` (a swarm of ${n} vampires)` : ''}.`, v); return false; } }
    B.guardSurvived++; g.fear = 40; this.honour(g, REP_WIN, `${g.name} is honoured for driving off ${beaten.map(b => b.name).join(' and ')}.`); this.log(`${/^[AEIOU]/.test(tr.name) ? 'An' : 'A'} ${tr.name} guard, ${g.name}, drove off ${n > 1 ? `a swarm of ${n} vampires (${beaten.map(b => b.name).join(', ')})` : `a vampire, ${beaten[0].name}`}! ${n > 1 ? 'They limp' : 'It limps'} back to 83 Kingsway, wounded.`, 'fight'); return true; }
  // ===== v0.11 village-to-village trade (by day only; traders are prey and never fight) =====
  tribeOf(e) { return e && e.tribe != null && !e.exile ? this.tribes[e.tribe] : null; }
  ofV(e) { const t = this.tribeOf(e); return t ? ` of ${t.name}` : ''; }
  tradeNeeds(tr) { const n = Math.max(1, tr.members.size), s = tr.stock; // v0.12: wider 'short' band + floors/caps so more goods move without emptying anyone
    const mk = (have, short, keep, cap) => ({ short: have < short, low: have < short * 1.6, spare: Math.floor(have - keep), room: Math.floor(cap - have) });
    return { food: mk(s.food, n * 3, n * 3.2, n * 9 + 40), wood: mk(s.wood, 12, 16, 90), stone: mk(s.stone, 9, 12, 70), reed: mk(s.reed, 5, 10, 50) }; }
  tradesToday(tr) { return tr.tradeDay === this.day ? (tr.tradeN || 1) : 0; }
  markTrade(tr) { if (tr.tradeDay === this.day) tr.tradeN = (tr.tradeN || 1) + 1; else { tr.tradeDay = this.day; tr.tradeN = 1; } }
  tradePlan() { const t = this.tod; if (this.isNight() || t < 0.24 || t > 0.54) return; const MAXT = 2, busy = tr => this.ents.some(o => o.alive && o.trade && (o.trade.from === tr.id || o.trade.to === tr.id)); // v0.12: up to 2 day runs per village
    const TR = this.tribes.filter(tr => tr.alive && !tr.outcasts && tr.evacuated == null && tr.members.size >= 3 && this.tradesToday(tr) < MAXT && !busy(tr));
    for (const A of TR) { if (this.tradesToday(A) >= MAXT || busy(A)) continue; const na = this.tradeNeeds(A);
      for (const B of TR) { if (B === A || this.tradesToday(B) >= MAXT || busy(B)) continue; const nb = this.tradeNeeds(B), d = dist(A.cx, A.cz, B.cx, B.cz);
        const left = (0.66 - t) * DAY, need = d * 3.0 / TRADE_SPEED + 40; if (need > left) continue; // must be home before dusk
        let want = null, pay = null; for (const k of ['food', 'wood', 'stone', 'reed']) { if (!want && na[k].short && nb[k].spare >= 3 && na[k].room >= 3) want = k; }
        if (!want) for (const k of ['food', 'wood', 'stone', 'reed']) { if (!want && na[k].low && nb[k].spare >= 6 && na[k].room >= 3) want = k; }
        if (!want) continue; for (const k of ['wood', 'stone', 'reed', 'food']) { if (k !== want && na[k].spare >= 3 && nb[k].room >= 3 && !nb[k].low) { pay = k; break; } } if (!pay) continue;
        const get = Math.min(12, nb[want].spare, na[want].room), give = Math.min(12, na[pay].spare, nb[pay].room, Math.max(3, get)); if (get < 3 || give < 3) continue;
        const cand = [...A.members].map(id => this.byId.get(id)).filter(o => o && o.alive && !o.exile && !o.trade && !o.evac && !o.inHut && !o.hidden && !o.bcu && o.kind === 't' && o.hp > 60 && o.hunger < 55 && !(o.act && (o.act.type === 'flee' || o.act.type === 'build')));
        if (!cand.length) continue; cand.sort((a, b) => dist(a.x, a.z, A.cx, A.cz) - dist(b.x, b.z, B.cx, B.cz)); const pair = cand.slice(0, give >= 6 && cand.length > 4 ? 2 : 1);
        A.stock[pay] -= give; this.markTrade(A); this.markTrade(B); const T = { from: A.id, to: B.id, leg: 'go', give: { k: pay, n: give }, get: { k: want, n: get }, start: this.tick };
        pair.forEach((o, i) => { o.trade = Object.assign({}, T, { lead: i === 0, give: { k: pay, n: i === 0 ? give : 0 }, get: { k: want, n: 0 } }); o.act = null; o.path = null; });
        this.log(`${pair.map(o => o.name).join(' and ')} of ${A.name} set out with ${give} ${pay} to trade with ${B.name}.`, 'trade'); break; } } }
  updateTrader(e) { const T = e.trade, A = this.tribes[T.from], B = this.tribes[T.to]; if (!A || !A.alive) { e.trade = null; return false; }
    if (T.leg === 'go' && (!B || !B.alive)) { T.leg = 'home'; T.get = T.give; }
    const v = this.nearestVamp(e, 7); if (v) { e.fear = 100; return false; } // flee like anyone else; goods are kept unless caught
    if (this.tod > 0.74 || this.tod < 0.22) { const carry = T.leg === 'go' ? T.give : T.get; if (carry && carry.n) A.stock[carry.k] = (A.stock[carry.k] || 0) + carry.n; this.tstats.shelteredEarly = (this.tstats.shelteredEarly || 0) + 1; this.log(`${e.name}${this.ofV(e)} cut the trading trip short and ran for shelter as dusk fell.`, 'tribe'); e.trade = null; return false; }
    const late = this.tod > 0.66 || this.tod < 0.22; if (late && T.leg === 'go') { T.leg = 'home'; T.get = T.give; T.aborted = true; this.tstats.aborted++; }
    const tgt = T.leg === 'go' ? B : A; e.state = T.leg === 'go' ? 'trading → ' + B.name : 'heading home to ' + A.name; e.act = null;
    if (this.moveTo(e, tgt.cx, tgt.cz + 1.5, late ? 0.55 : TRADE_SPEED, 2.2)) {
      if (T.leg === 'go') { if (T.lead) { const have = Math.max(0, Math.min(T.get.n || 12, Math.floor(B.stock[T.get.k] - 2))), got = Math.min(have, 12); const want = this.tribeOf(e) ? this.tradeNeeds(B)[T.get.k].spare : 0;
          const n = Math.max(0, Math.min(got, want + 0, 12)); B.stock[T.give.k] += T.give.n; B.stock[T.get.k] -= n; T.get = { k: T.get.k, n };
          const key = [A.name, B.name].sort().join(' ↔ '); this.tstats.trades++; this.tstats.pairs[key] = (this.tstats.pairs[key] || 0) + 1; this.trades.push({ day: this.day, a: A.name, b: B.name, give: T.give, get: T.get });
          this.log(n > 0 ? `${A.name} traded ${T.give.n} ${T.give.k} to ${B.name} for ${n} ${T.get.k}.` : `${A.name} gave ${T.give.n} ${T.give.k} to ${B.name} as a gift — ${B.name} had nothing to spare in return.`, 'trade'); }
        T.leg = 'home'; return true; }
      if (T.lead && T.get.n > 0) A.stock[T.get.k] += T.get.n; e.trade = null; e.state = 'idle'; return false; }
    return true; }
  ease() { const n = this.thronglets().length; return n < 14 ? 0.25 : n < 24 ? 0.55 : n < 34 ? 0.8 : 1; }
  vampName() { if (this.vampIdx < VAMP_NAMES.length) return VAMP_NAMES[this.vampIdx++]; const used = new Set(this.vamps().map(v => v.name)); for (let k = 2; k < 20; k++) for (const n of VAMP_NAMES.slice(1)) { const c = n + ' ' + ['II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][Math.min(8, k - 2)]; if (!used.has(c)) return c; } return 'Vampire ' + this.nid; }
  get SHADE_R() { return SHADE_R; }
  inShade(x, z) { const m = this.w.mansion; return dist(x, z, m.x, m.z) < SHADE_R; }
  vampNight() { const t = this.tod; return t < 0.22 || t > VN0; } // vampires leave right at dusk (v0.14: a little earlier, 0.70 — was 0.72 — so they catch the last ones running home)
  isNight() { const t = this.tod; return t < 0.22 || t > 0.78; }
  repairWindow() { const t = this.tod; return !this.isNight() && t >= REPAIR_DAWN && t < REPAIR_DUSK; } // v0.14.1: storm repairs only in safe daylight
  repairPause(tr) { const key = this.day + (this.tod < 0.5 ? 0 : 0.5); if (tr.repairPausedAt === key) return; tr.repairPausedAt = key; const j = tr.jobs[0]; if (!j || !j.urgent || this.tod < 0.5 || !j.lastTick || this.tick - j.lastTick > 400) return; tr.repairPaused = true; // only announce it if they were actually out working this evening
    this.log(`🌙 ${tr.name} stops its wall repairs as dusk falls and everyone heads inside — ${j.blocks.length - j.idx} gap${j.blocks.length - j.idx > 1 ? 's' : ''} left for first light.`, 'build'); this.emit('repair-pause', `🌙 ${tr.name} pauses repairs for the night`, tr.cx, tr.cz); }
  repairResume(tr) { if (!tr.repairPaused) return; tr.repairPaused = false; this.log(`☀️ First light: ${tr.name} is back out patching its walls.`, 'build'); }
  dayAmt() { const t = this.tod, s = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); }; return s(0.18, 0.3, t) * (1 - s(0.7, 0.82, t)); }
  stamp() { return (this.isNight() ? 'Night ' : 'Day ') + this.day; }
  log(text, kind = 'info') { text = fixArticles(text); const L = { tick: this.tick, text: `${this.stamp()}: ${text}`, kind }; this.logs.push(L); if (this.logs.length > 400) this.logs.shift(); this.onLog && this.onLog(L); }
  rnd(a = 1, b) { return b === undefined ? this.r() * a : a + this.r() * (b - a); }
  // ---------- names ----------
  name() { const A = 'MTPZNBKRLGFWDSHV', V = ['i', 'o', 'a', 'u', 'e', 'oo', 'ee', 'y'], E = ['b', 'k', 'p', 'n', 'm', 't', 'g', 'x', 'z', 'ff', 'll', 'sh', ''];
    for (let i = 0; i < 40; i++) { const n = A[this.rnd(A.length) | 0] + V[this.rnd(V.length) | 0] + E[this.rnd(E.length) | 0] + (i > 20 ? (i | 0) : ''); if (!this.usedNames.has(n) && n.length > 1 && !/^(hut|huts|tribe|guard|chief|elder|elders|trader|village|gate|wall|farm|fire|stone|wood|camp)$/i.test(n)) { /* v0.12.1: no Thronglet named like a village word ("Hut") */ this.usedNames.add(n); return n; } } return 'T' + this.nid; }
  // ---------- spawning ----------
  spawnThronglet(x, z, traits) {
    x = Math.max(2, Math.min(W - 3, x)); z = Math.max(2, Math.min(D - 3, z));
    const r = this.r;
    const e = { id: this.nid++, kind: 't', name: this.name(), x, z, px: x, pz: z, y: this.w.top(x | 0, z | 0), dir: r() * 6.28, hp: 100, hunger: 20 + r() * 20, energy: 80, fear: 0,
      inv: { berry: 0, nut: 0, crop: 0, wood: 0, stone: 0, reed: 0 }, traits: traits || { greed: Math.pow(r(), 1.6), loyalty: r(), bravery: r(), social: r() },
      tribe: null, exile: false, op: new Map(), mem: [], bad: { hoard: 0, abandon: 0, attack: 0 }, act: null, path: null, stuck: 0, pathCool: 0, born: this.tick, state: 'idle', home: null, alive: true, walk: 0, cool: 0 };
    if (!traits && r() < 0.18) e.traits.greed = 0.8 + r() * 0.2; // a few natural hoarders
    this.ents.push(e); this.byId.set(e.id, e); return e;
  }
  spawnVampire(x, z, name, turned) {
    const e = { id: this.nid++, kind: 'v', name: name || this.vampName(), x, z, px: x, pz: z, y: this.w.top(x | 0, z | 0), dir: 0, hp: 170, maxhp: 170, // v0.13: tougher coven
      act: null, path: null, stuck: 0, pathCool: 0, alive: true, walk: 0, cool: 0, kills: 0, turned: !!turned, assign: null, wait: 0, state: 'resting' };
    if (e.name === 'Stefan') { e.hp = e.maxhp = 220; } e.hp = e.maxhp = Math.round(e.maxhp * (1 + 0.7 * this.threat()));
    this.ents.push(e); this.byId.set(e.id, e); return e;
  }
  vamps() { return this.ents.filter(e => e.kind === 'v' && e.alive); }
  thronglets() { return this.ents.filter(e => e.kind === 't' && e.alive); }
  // ---------- tribes ----------
  // v0.10: vampire daytime hideouts — caves, hollow logs, crypt hollows scattered through the forest. Not buildings; Thronglets never use them.
  genHideouts() { const w = this.w, rr = mulberry32(this.seed * 977 + 13), m = w.mansion, KINDS = ['cave', 'log', 'crypt'], LBL = { cave: 'a cave', log: 'a hollow log', crypt: 'a crypt hollow' }; this.hideouts = [];
    const N = 6, cell = (W - 40) / N;
    for (let gz = 0; gz < N; gz++) for (let gx = 0; gx < N; gx++) { for (let t = 0; t < 30; t++) { const x = Math.round(20 + (gx + 0.15 + rr() * 0.7) * cell), z = Math.round(20 + (gz + 0.15 + rr() * 0.7) * cell), k = z * W + x;
        if (w.water[k] || w.water[k + 1] || w.water[k + W] || dist(x, z, m.x, m.z) < 28) continue; const rg = w.region[k]; if (rg === RG.SEA || rg === RG.COAST) continue;
        const kind = rg === RG.HAUNT ? 'crypt' : KINDS[(rr() * 3) | 0], h = { id: this.hideouts.length, x: x + 0.5, z: z + 0.9, kind, v: (rr() * 1000) | 0, occ: new Set(), cap: 3 }; h.name = `${LBL[kind]} in ${w.regionAt(x, z)}`; this.hideouts.push(h); break; } } }
  mansionFull(v) { let n = 0; for (const o of this.ents) if (o.kind === 'v' && o.alive && o !== v && (o.inMansion || (o.homePlan && o.homePlan.m))) n++; return n >= MANSION_CAP; }
  hideoutFor(v) { let best = null, bd = 1e9; for (const h of this.hideouts) { if (h.occ.size >= h.cap && !h.occ.has(v.id)) continue; const d = dist(v.x, v.z, h.x, h.z); if (d < bd) { bd = d; best = h; } } return best; }
  leaveHideout(v) { if (v.hideout) { v.hideout.occ.delete(v.id); v.hideout = null; } }
  findSiteNear(tx, tz, quad) {
    const w = this.w;
    for (let r = 0; r <= 120; r++) {
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const x = tx + dx, z = tz + dz;
        if (x < 16 || z < 16 || x > W - 17 || z > D - 17) continue;
        if (quad) { const q = (z < D / 2 ? 'N' : 'S') + (x < W / 2 ? 'W' : 'E'); if (q !== quad) continue; }
        if (dist(x, z, w.mansion.x, w.mansion.z) < 42) continue;
        const rg = w.region[z * W + x]; if (rg !== RG.MEADOW && rg !== RG.WOODS && rg !== RG.LAKE) continue;
        if (this.tribes.some(t => t.alive && dist(x, z, t.cx, t.cz) < 50)) continue;
        if (this.hideouts && this.hideouts.some(h => dist(x, z, h.x, h.z) < 20)) continue;
        const g0 = w.ground[z * W + x]; let ok = true, var_ = 0;
        for (let dz2 = -13; dz2 <= 13 && ok; dz2 += 2) for (let dx2 = -13; dx2 <= 13; dx2 += 2) { const k = (z + dz2) * W + x + dx2; if (w.water[k]) { ok = false; break; } var_ = Math.max(var_, Math.abs(w.ground[k] - g0)); }
        if (!ok || var_ > 3) continue;
        return { x, z };
      }
    }
    return null;
  }
  findSite(near, maxD = 999, south = false, quad = null) {
    const w = this.w;
    for (let tries = 0; tries < 600; tries++) {
      let x, z;
      if (near && tries < 400) { const a = this.rnd(6.28), d = this.rnd(10, maxD); x = Math.round(near.x + Math.cos(a) * d); z = Math.round(near.z + Math.sin(a) * d); }
      else { x = 24 + (this.rnd(W - 48) | 0); z = 24 + (this.rnd(D - 48) | 0); }
      if (x < 16 || z < 16 || x > W - 17 || z > D - 17) continue;
      if (south && tries < 500 && z < D / 2 + 10) continue; // v0.13: lower-half settlements stay south of the middle line
      if (quad && tries < 500) { const q = (z < D / 2 ? 'N' : 'S') + (x < W / 2 ? 'W' : 'E'); if (q !== quad) continue; } // v0.17: a village assigned to a quadrant must land in that quadrant (fallback to anywhere after 500 tries so a village is never lost)
      if (dist(x, z, w.mansion.x, w.mansion.z) < 42) continue;
      { const rg = w.region[z * W + x]; if (rg !== RG.MEADOW && rg !== RG.WOODS && rg !== RG.LAKE) continue; } // v0.17: villages are only ever founded on meadow, woods, or lakeshore — never on rock, ruins, marsh, or haunted ground, no matter how many tries it takes
      if (this.tribes.some(t => t.alive && dist(x, z, t.cx, t.cz) < (near ? 34 : tries < 400 ? 50 : 34))) continue; // v0.17: prefer 50 tiles between starting villages, fall back to 34 so a village is never lost
      if (this.hideouts && this.hideouts.some(h => dist(x, z, h.x, h.z) < 20)) continue;
      const g0 = w.ground[z * W + x]; let ok = true, var_ = 0;
      for (let dz = -13; dz <= 13 && ok; dz += 2) for (let dx = -13; dx <= 13; dx += 2) { const k = (z + dz) * W + x + dx; if (w.water[k]) { ok = false; break; } var_ = Math.max(var_, Math.abs(w.ground[k] - g0)); }
      if (!ok || var_ > (tries > 300 ? 6 : 3)) continue;
      return { x, z };
    }
    return null;
  }
  foundTribe(x, z, founders) {
    const i = this.tribes.length, w = this.w;
    const tr = { id: i, name: this.tribeName(i), bornAt: this.tick, /* v0.14: every new village gets an unused tribe name */ color: TRIBE_COLORS[i % TRIBE_COLORS.length], cx: x + 0.5, cz: z + 0.5, x, z,
      stock: { food: 6, wood: 0, stone: 0, reed: 0 }, huts: [], farms: [], jobs: [], wall: null, members: new Set(), chief: null, founded: this.day, alive: true, outcasts: !!founders };
    this.tribes.push(tr); this.stats.founded++;
    // clear the glade: chop trees / remove outcrops inside the future ring
    for (const n of w.nodes) if (n.amt > 0 && dist(n.x, n.z, x, z) < RING_R + 2) { if (n.type === 'wood' || n.type === 'nut') tr.stock.wood += 3; if (n.type === 'stone') tr.stock.stone += 4; this.depleteNode(n, true); }
    const g = w.ground[z * W + x]; w.set(x, g, z, B.CHEST); w.set(x + 1, g, z, B.TORCH);
    tr.chest = { x, z };
    return tr;
  }
  join(e, tr) { if (e.tribe != null) this.tribes[e.tribe].members.delete(e.id); e.tribe = tr.id; e.exile = false; tr.members.add(e.id); if (!tr.chief) tr.chief = e.id; }
  members(tr) { const out = []; for (const id of tr.members) { const e = this.byId.get(id); if (e && e.alive) out.push(e); } return out; }
  rep(e) { if (e.tribe == null) return 0; const m = this.members(this.tribes[e.tribe]); let s = 0, n = 0; for (const o of m) if (o !== e) { s += o.op.get(e.id) || 0; n++; } return n ? s / n : 0; }
  opAdd(o, id, d) { o.op.set(id, Math.max(-100, Math.min(100, (o.op.get(id) || 0) + d))); }
  witness(actor, kind, delta, rad = 13, victim) {
    const seen = [];
    for (const o of this.ents) { if (o.kind !== 't' || !o.alive || o === actor) continue; if (dist(o.x, o.z, actor.x, actor.z) > rad) continue;
      const f = delta < 0 ? 0.6 + o.traits.loyalty * 0.8 : 1; this.opAdd(o, actor.id, delta * f * (o === victim ? 2 : 1)); o.mem.push({ t: this.tick, txt: `${kind}: ${actor.name}` }); if (o.mem.length > 12) o.mem.shift(); seen.push(o); }
    return seen;
  }
  // ---------- resource nodes ----------
  depleteNode(n, silent) {
    const w = this.w; n.amt = 0; n.timer = n.regrow || 0;
    if (n.type === 'berry') { for (const [x, y, z] of n.blocks) w.set(x, y, z, B.BUSH); }
    else if (n.type === 'reed' || n.type === 'stone' || n.type === 'wood' || n.type === 'pile' || (n.type === 'nut' && silent)) { for (const [x, y, z] of n.blocks) w.set(x, y, z, 0); n.dead = !n.regrow || silent || n.type === 'stone'; if (n.type === 'nut') n.dead = true; }
  }
  regrowNode(n) {
    const w = this.w; n.amt = n.max;
    if (n.type === 'berry') for (const [x, y, z] of n.blocks) w.set(x, y, z, B.BERRY);
    if (n.type === 'reed') for (const [x, y, z] of n.blocks) w.set(x, y, z, B.REED);
  }
  nearestNode(e, types, maxD = 90) {
    let best = null, bd = maxD;
    for (const n of this.w.nodes) { if (n.amt <= 0 || n.dead || n.held || !types.includes(n.type) || (e.skipNode && e.skipNode.n === n && this.tick < e.skipNode.until)) continue; const d = Math.abs(n.x - e.x) + Math.abs(n.z - e.z); if (d < bd) { if (n.claim && n.claim !== e.id && this.byId.get(n.claim)?.alive && this.r() < 0.7) continue; bd = d; best = n; } }
    return best;
  }
  // ---------- passability & movement ----------
  passable(e, fx, fz, x, z) {
    const w = this.w; if (!w.inb(x, z)) return false; const k = z * W + x;
    if (w.water[k]) return false;
    const g = w.gates.get(k);
    if (g) {
      const tr = this.tribes[g.tribe];
      if (e.kind === 'p' || e.kind === 'm') return g.open > 0 || !tr.alive || !this.isNight();
      if (e.kind === 't') { if (e.banishing || e.tribe === g.tribe || (e.evac && e.evac.host === g.tribe) || (!this.isNight() && !(e.exTribe === g.tribe))) { g.open = Math.max(g.open, 14); return true; } return false; }
      return g.open > 0 || !tr.alive;
    }
    const rb = w.rubble && (w.rubble[k] || w.rubble[fz * W + fx]); // v0.12: rubble is floor decor — walkers step over it freely
    if (w.stack[k] > 1 && !(w.rubble && w.rubble[k] && w.stack[k] <= 3)) return false;
    if (w.top(x, z) - w.top(fx, fz) > (rb ? 3 : 1)) return false;
    return true;
  }
  standY(x, z) { const k = z * W + x; return this.w.gates.has(k) ? this.w.ground[k] : this.w.top(x, z); }
  astar(e, tx, tz, cap = 7000) {
    const w = this.w, buf = this.astarBuf, sx = e.x | 0, sz = e.z | 0; tx |= 0; tz |= 0;
    if (++buf.s > 4e9) buf.s = 1; const st = buf.s, G = buf.g, C = buf.came, S = buf.stamp;
    const heap = [], push = (f, k) => { heap.push([f, k]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    const s0 = sz * W + sx; S[s0] = st; G[s0] = 0; C[s0] = -1; push(0, s0);
    let n = 0, best = s0, bh = 1e9; const goal = tz * W + tx;
    while (heap.length && n++ < cap) {
      const [, k] = pop(); const x = k % W, z = (k / W) | 0;
      const h = Math.abs(x - tx) + Math.abs(z - tz); if (h < bh) { bh = h; best = k; } if (k === goal || h <= 1) { best = k; break; }
      for (let d = 0; d < 8; d++) {
        const dx = [1, -1, 0, 0, 1, 1, -1, -1][d], dz = [0, 0, 1, -1, 1, -1, 1, -1][d], nx = x + dx, nz = z + dz;
        if (!this.passable(e, x, z, nx, nz)) continue;
        if (d >= 4 && (!this.passable(e, x, z, x + dx, z) || !this.passable(e, x, z, x, z + dz) || !this.passable(e, x + dx, z, nx, nz) || !this.passable(e, x, z + dz, nx, nz))) continue; /* v0.12.1: no corner-cutting past a cliff step */
        const nk = nz * W + nx, ng = G[k] + (d >= 4 ? 1.414 : 1);
        if (S[nk] === st && G[nk] <= ng + 0.01) continue; /* v0.12.1: float32 rounding made equal-cost nodes re-push forever */ S[nk] = st; G[nk] = ng; C[nk] = k; push(ng + Math.hypot(nx - tx, nz - tz) * 1.2, nk);
      }
    }
    const path = []; let k = best; while (k !== -1 && k !== s0 && path.length < 2000) { path.push(k); k = C[k]; } path.reverse(); return path;
  }
  moveTo(e, tx, tz, speed, arrive = 0.7) {
    if (e.park && this.tick < e.park.until && Math.hypot(e.park.tx - tx, e.park.tz - tz) < 4) return true; e.mvTx = tx; e.mvTz = tz; e.mvAt = this.tick; // v0.12.1: last move goal (stuck tests)
    const dx = tx - e.x, dz = tz - e.z, d = Math.hypot(dx, dz);
    if (d < arrive) { e.path = null; e.prog = null; return true; }
    // v0.12.1 unstick: progress = getting >=1 tile closer to the goal. No progress for 60 ticks → escalate:
    // 1) long-range replan, 2) sidestep + replan, 3+) hop to the nearest walkable tile ~5 tiles along the way (repeats every 60 ticks)
    if (!this.exitOk(e)) this.settle(e);
    if (e.mvT < this.tick - 5 || !e.prog) e.prog = { tx, tz, x: e.x, z: e.z, best: d, t: this.tick, lv: 0 };
    else if (d < e.prog.best - 1 || Math.hypot(e.x - e.prog.x, e.z - e.prog.z) > 4) { e.prog.best = d; e.prog.x = e.x; e.prog.z = e.z; e.prog.t = this.tick; e.prog.lv = 0; }
    else if (Math.hypot(e.prog.tx - tx, e.prog.tz - tz) > 3) { e.prog.tx = tx; e.prog.tz = tz; e.prog.best = Math.min(e.prog.best, d); } // goal moved: keep the clock running
    e.mvT = this.tick;
    if (this.tick - e.prog.t > (e.prog.lv ? 45 : 60)) { this.unstick(e, tx, tz); e.prog.t = this.tick; e.prog.best = Math.hypot(tx - e.x, tz - e.z); e.prog.x = e.x; e.prog.z = e.z; if (e.prog.lv >= 3) return false; }
    const tkey = ((tz | 0) * W + (tx | 0));
    if (e.pathKey !== tkey) { e.path = null; e.pathKey = tkey; }
    let gx = tx, gz = tz;
    if (e.path && e.path.length) { const p = e.path[0]; gx = p % W + 0.5; gz = ((p / W) | 0) + 0.5; while (e.path && Math.hypot(gx - e.x, gz - e.z) < speed + 0.35) { e.path.shift(); if (!e.path.length) { e.path = null; gx = tx; gz = tz; break; } const q = e.path[0]; gx = q % W + 0.5; gz = ((q / W) | 0) + 0.5; } }
    let ax = gx - e.x, az = gz - e.z; const ad = Math.hypot(ax, az) || 1; ax /= ad; az /= ad;
    const step = Math.min(speed, ad + 0.01), cx = e.x | 0, cz = e.z | 0;
    const angs = e.path ? [0, 0.5, -0.5] : [0, 0.6 * (e.det || 1), -0.6 * (e.det || 1), 1.2 * (e.det || 1), -1.2 * (e.det || 1), 1.9, -1.9];
    for (const a of angs) {
      const ca = Math.cos(a), sa = Math.sin(a), vx = ax * ca - az * sa, vz = ax * sa + az * ca;
      const nx = e.x + vx * step, nz = e.z + vz * step, ncx = nx | 0, ncz = nz | 0;
      if ((ncx === cx && ncz === cz) || this.passable(e, cx, cz, ncx, ncz)) {
        if (ncx !== cx && ncz !== cz && !(this.passable(e, cx, cz, ncx, cz) && this.passable(e, cx, cz, cx, ncz) && this.passable(e, ncx, cz, ncx, ncz) && this.passable(e, cx, ncz, ncx, ncz))) continue;
        e.x = nx; e.z = nz; e.dir = Math.atan2(vx, vz); e.walk += step; if (a !== 0) { e.stuck++; } else e.stuck = Math.max(0, e.stuck - 1);
        if (e.stuck > 14 && !e.path && e.pathCool <= 0) this.plan(e, tx, tz);
        return false;
      }
    }
    e.stuck += 3; e.det = -(e.det || 1);
    if (e.pathCool <= 0) this.plan(e, tx, tz);
    return false;
  }
  // v0.12.1 rocky-terrain collision pass (runs once at load):
  // 1) natural stone ledges drawn as a single rock sprite but 2-3 blocks tall → walk-over rock like boulders (visual = 1-tile rock, collision was a 2-3 high wall)
  // 2) cliff-ringed rock plateaus that could be walked down but never back up → scree ramps (rubble cells allow a 3-step) on the easiest cliff spots
  fixRocks() { const w = this.w, P = { kind: 'p' }, out = { ledges: 0, ramps: 0, compsBefore: 0, compsAfter: 0, unjoined: 0 }, m = w.mansion;
    const isRock = b => b === B.STONE || b === B.MOSS || b === B.COBBLE;
    // v0.13: a rubble tile must never stand taller than a 3-step, or the rubble flag lies and walkers wedge on it.
    // Trimming the top blocks off a tall rubble column is invisible (one rock sprite per tile) and makes the flag true.
    const trim = (x, z, max = 3) => { const k = z * W + x; let cut = false; for (let guard = 0; w.stack[k] > max && guard < 8; guard++) { const y = w.ground[k] + w.stack[k] - 1; w.data[w.idx(x, y, z)] = 0; w.recalcStack(x, z); cut = true; } if (cut) w.dirty.add((x >> 5) + "," + (z >> 5)); return cut; };
    for (let z = 1; z < D - 1; z++) for (let x = 1; x < W - 1; x++) { const k = z * W + x; if (w.rubble[k] || w.water[k] || w.gates.has(k)) continue; const st = w.stack[k]; if (st < 2 || st > 3) continue; if (Math.abs(x - m.x) < 10 && Math.abs(z - m.z) < 9) continue;
      let ok = true; for (let y = w.ground[k]; y < w.ground[k] + st; y++) if (!isRock(w.get(x, y, z))) { ok = false; break; } if (ok) { w.rubble[k] = 1; out.ledges++; } }
    const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]], comp = new Int32Array(W * D);
    const label = () => { comp.fill(-1); const sizes = []; for (let k0 = 0; k0 < W * D; k0++) { if (comp[k0] >= 0) continue; const x0 = k0 % W, z0 = (k0 / W) | 0; if (x0 < 1 || z0 < 1 || x0 > W - 2 || z0 > D - 2 || this.blockedTile(P, x0, z0)) continue; const id = sizes.length, q = [k0]; comp[k0] = id; let n = 0;
        while (q.length) { const k = q.pop(); n++; const x = k % W, z = (k / W) | 0; for (const [dx, dz] of N4) { const nx = x + dx, nz = z + dz, nk = nz * W + nx; if (comp[nk] >= 0 || !this.passable(P, x, z, nx, nz) || !this.passable(P, nx, nz, x, z)) continue; comp[nk] = id; q.push(nk); } } sizes.push(n); } return sizes; };
    const Dp = this.doorPt(); let sizes = label(); out.compsBefore = sizes.filter(n => n >= 20).length;
    for (let pass = 0; pass < 8; pass++) { const main = comp[((Dp.z + 1) | 0) * W + (Dp.x | 0)]; const cand = new Map();
      for (let z = 1; z < D - 1; z++) for (let x = 1; x < W - 1; x++) { const k = z * W + x, c = comp[k]; if (c < 0 || c === main || sizes[c] < 20) continue;
        for (const [dx, dz] of N4) { const nk = (z + dz) * W + x + dx, c2 = comp[nk]; if (c2 !== main) continue; const diff = Math.abs(w.top(x, z) - w.top(x + dx, z + dz)); if (diff > 3) continue;
          let L = cand.get(c); if (!L) cand.set(c, L = []); L.push([diff, k, nk]); } }
      if (!cand.size) break;
      for (const [c, L] of cand) { L.sort((a, b) => a[0] - b[0]); const want = Math.max(2, Math.min(12, Math.round(sizes[c] / 1500))), picked = [];
        for (const [, k, nk] of L) { if (picked.length >= want) break; const x = k % W, z = (k / W) | 0; if (picked.some(p => Math.abs(p[0] - x) + Math.abs(p[1] - z) < 24)) continue; picked.push([x, z]); w.rubble[k] = 1; w.rubble[nk] = 1; trim(x, z); trim(nk % W, (nk / W) | 0); out.ramps++; } }
      sizes = label(); }
    // 3) mesas too tall for scree (cliff 4+ all round): cut a 2-wide stone stair into the cliff, 1 block per tile, at the lowest edge(s)
    out.stairs = 0; const nearVillage = (x, z) => this.tribes.some(t => Math.hypot(t.x - x, t.z - z) < 11) || (Math.abs(x - m.x) < 16 && Math.abs(z - m.z) < 15);
    const lower = (x, z, t) => { const k = z * W + x; if (w.water[k] || w.ground[k] <= t) return true; if (w.stack[k] > 0 && !w.rubble[k]) { let rock = true; for (let y = w.ground[k]; y < w.ground[k] + w.stack[k]; y++) if (!isRock(w.get(x, y, z))) { rock = false; break; } if (!rock) return false; } /* v0.13: stairs may cut through solid rock, never through trees/structures */ const surf = w.get(x, w.ground[k] - 1, z) || B.STONE;
      for (let y = t; y < w.ground[k] + w.stack[k] + 1 && y < H; y++) w.data[w.idx(x, y, z)] = 0; w.ground[k] = t; w.data[w.idx(x, t - 1, z)] = surf === B.GRASS ? B.GRASS : B.STONE; w.recalcStack(x, z); w.rubble[k] = 1; w.dirty.add((x >> 5) + "," + (z >> 5)); return true; };
    for (let pass = 0; pass < 6; pass++) { const main = comp[((Dp.z + 1) | 0) * W + (Dp.x | 0)]; const best = new Map();
      for (let z = 2; z < D - 2; z++) for (let x = 2; x < W - 2; x++) { const k = z * W + x, c = comp[k]; if (c < 0 || c === main || sizes[c] < 6 || nearVillage(x, z)) continue;
        for (const [dx, dz] of N4) { const bx = x - dx, bz = z - dz, nk = bz * W + bx; if (comp[nk] !== main) continue; const diff = w.top(x, z) - w.top(bx, bz); if (Math.abs(diff) < 2 || Math.abs(diff) > 40) continue;
          let L = best.get(c); if (!L) best.set(c, L = []); if (diff > 0) L.push([diff, x, z, dx, dz, w.top(bx, bz)]); else if (!nearVillage(bx, bz)) L.push([-diff, bx, bz, -dx, -dz, w.top(x, z)]); /* pit: cut the stair up out of it into the rim */ } }
      if (!best.size) break; let did = 0;
      for (const [c, L] of best) { L.sort((a, b) => a[0] - b[0]); const picked = [];
        for (const [diff, x, z, dx, dz, base] of L) { if (picked.length >= 3) break; if (picked.some(p => Math.abs(p[0] - x) + Math.abs(p[1] - z) < 40)) continue;
          const lx = dz !== 0 ? 1 : 0, lz = dx !== 0 ? 1 : 0; let ok = true; const cells = [];
          for (let i = 0, done = 0; i <= diff + 14 && ok && done < 2; i++) { let met = 0; for (const s2 of [0, 1]) { const X0 = x + dx * i + lx * s2, Z0 = z + dz * i + lz * s2; if (w.inb(X0, Z0) && w.top(X0, Z0) <= base + 1 + i && i > 0) met++; } if (met === 2) done++; for (const s2 of [0, 1]) { const X = x + dx * i + lx * s2, Z = z + dz * i + lz * s2; if (X < 2 || Z < 2 || X > W - 3 || Z > D - 3 || w.water[Z * W + X] || nearVillage(X, Z) || (w.stack[Z * W + X] > 0 && !w.rubble[Z * W + X])) ok = false; else cells.push([X, Z, base + 1 + i]); } }
          if (!ok) continue; for (const [X, Z, t] of cells) lower(X, Z, t); picked.push([x, z]); out.stairs++; (out.stairAt = out.stairAt || []).push([x, z, dx, dz, diff]); did++; } }
      if (!did) break; sizes = label(); }
    { const main = comp[((Dp.z + 1) | 0) * W + (Dp.x | 0)]; out.compsAfter = sizes.filter(n => n >= 20).length; out.unjoined = sizes.reduce((a, n, i) => a + (i !== main && n >= 20 ? n : 0), 0); out.mainSize = sizes[main]; }
    { // v0.13 final sweep: every rubble tile on the map, whatever pass marked it, is trimmed to a 3-step so nothing wedges on a rubble square
      let trimmed = 0; for (let z = 1; z < D - 1; z++) for (let x = 1; x < W - 1; x++) { const k = z * W + x; if (w.rubble[k] && w.stack[k] > 3 && trim(x, z)) trimmed++; } out.trimmed = trimmed; }
    return out; }
  // ---------- v0.12.1 anti-stuck helpers ----------
  blockedTile(e, x, z) { const w = this.w; if (!w.inb(x, z)) return true; const k = z * W + x; if (w.gates.has(k)) return false; return !!(w.water[k] || (w.stack[k] > 1 && !(w.rubble && w.rubble[k] && w.stack[k] <= 3))); }
  exitOk(e) { const cx = e.x | 0, cz = e.z | 0; if (this.blockedTile(e, cx, cz)) return false; for (let d = 0; d < 8; d++) { const nx = cx + [1, -1, 0, 0, 1, 1, -1, -1][d], nz = cz + [0, 0, 1, -1, 1, -1, 1, -1][d]; if (this.passable(e, cx, cz, nx, nz)) return true; } return false; }
  walkSpot(e, X, Z) { if (!this.validDrop(e, X, Z)) return false; if (e.kind === 'v' && this.safeAt(X + 0.5, Z + 0.5)) return false; for (let d = 0; d < 8; d++) { const nx = X + [1, -1, 0, 0, 1, 1, -1, -1][d], nz = Z + [0, 0, 1, -1, 1, -1, 1, -1][d]; if (this.passable(e, X, Z, nx, nz)) return true; } return false; }
  nearWalk(e, x, z, R = 24) { const X = Math.max(1, Math.min(W - 2, x | 0)), Z = Math.max(1, Math.min(D - 2, z | 0)); if (this.walkSpot(e, X, Z)) return { x: X + 0.5, z: Z + 0.5 };
    for (let r = 1; r <= R; r++) { let best = null, bd = 1e9; for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) { if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue; if (!this.walkSpot(e, X + dx, Z + dz)) continue; const q = dx * dx + dz * dz; if (q < bd) { bd = q; best = { x: X + dx + 0.5, z: Z + dz + 0.5 }; } } if (best) return best; } return null; }
  settle(e) { const p = this.nearWalk(e, e.x, e.z); if (!p) return false; e.x = e.px = p.x; e.z = e.pz = p.z; e.y = this.standY(p.x | 0, p.z | 0); e.path = null; e.pathKey = -1; this.stats.settled = (this.stats.settled || 0) + 1; return true; }
  unstick(e, tx, tz) { const lv = ++e.prog.lv; this.stats.unstuck = (this.stats.unstuck || 0) + 1; e.stuck = 0;
    const g = e.ustk; if (g && Math.hypot(g.tx - tx, g.tz - tz) < 3 && this.tick - g.t < 400) { g.n++; g.t = this.tick; } else e.ustk = { tx, tz, n: 1, t: this.tick };
    if (e.ustk.n >= 4 && !e.act) { e.park = { tx, tz, until: this.tick + 600 }; e.path = null; e.ustk = null; e.prog.lv = 0; this.stats.gaveUp = (this.stats.gaveUp || 0) + 1; return; } /* v0.12.1: unreachable idle post (guard spot behind trees): stay put here instead */
    if (e.ustk.n >= 4 && e.act) { if (e.act.n) e.skipNode = { n: e.act.n, until: this.tick + 2400 }; /* that node is out of reach from here: don't re-pick it */ e.act = null; e.path = null; e.pathKey = -1; e.ustk = null; e.prog.lv = 0; this.stats.gaveUp = (this.stats.gaveUp || 0) + 1; return; } /* unreachable chore (behind a wall it may not pass): pick another */
    if (lv === 2) { const cx0 = e.x | 0, cz0 = e.z | 0, opts = []; for (let r = 1; r <= 3 && !opts.length; r++) for (let oz = -r; oz <= r; oz++) for (let ox = -r; ox <= r; ox++) { const X = cx0 + ox, Z = cz0 + oz; if (Math.max(Math.abs(ox), Math.abs(oz)) === r && this.walkSpot(e, X, Z)) opts.push([X, Z]); }
      if (opts.length) { const [X, Z] = opts[(this.r() * opts.length) | 0]; e.x = e.px = X + 0.5; e.z = e.pz = Z + 0.5; } }
    if (lv <= 2) { let p = this.astar(e, tx, tz, 200000); const pe = p.length ? p[p.length - 1] : -1, full = pe >= 0 && Math.hypot(pe % W + 0.5 - tx, ((pe / W) | 0) + 0.5 - tz) <= 3; if (!full) { if (lv === 1) { e.prog.lv = 2; return this.unstick(e, tx, tz); } e.prog.lv = 2; } /* no full route: go straight to sidestep, then hop next time */ e.path = p.length ? p : null; e.pathKey = ((tz | 0) * W + (tx | 0)); e.pathCool = 60; return; }
    // hop: never through a closed village wall unless it's the walker's own village (gates/exile rules stay intact)
    const dd = Math.hypot(tx - e.x, tz - e.z) || 1, ring0 = this.safeAt(e.x, e.z); let p = null;
    for (const k of [5, 3, 2, 10, 16, 24]) { const q = this.nearWalk(e, e.x + (tx - e.x) / dd * Math.min(k, dd), e.z + (tz - e.z) / dd * Math.min(k, dd), k > 5 ? 10 : 6); /* far hops only when stranded (cliff pocket / islet) */ if (!q || Math.hypot(tx - q.x, tz - q.z) > dd - 1.2) continue; const ring1 = this.safeAt(q.x, q.z); if (ring1 !== ring0 && !(e.kind === 't' && !e.exile && ((ring1 && ring1.id === e.tribe) || (ring0 && ring0.id === e.tribe)))) continue; p = q; break; }
    if (p) { e.x = e.px = p.x; e.z = e.pz = p.z; e.y = this.standY(p.x | 0, p.z | 0); this.stats.hops = (this.stats.hops || 0) + 1; }
    e.path = null; e.pathKey = -1; e.pathCool = 0; e.prog.lv = 2; }
  plan(e, tx, tz) { e.path = this.astar(e, tx, tz); e.pathCool = 25; e.stuck = 0; if (!e.path.length) e.path = null; }
  insideRing(tr, x, z) { return dist(x, z, tr.cx, tr.cz) < RING_R - 0.6; }
  safeAt(x, z) { for (const tr of this.tribes) if (tr.alive && tr.wall && tr.wall.done && !tr.wall.breached && !(tr.wall.gateOpenUntil > this.tick) && this.insideRing(tr, x, z)) return tr; return null; }
  // ---------- planning (tribe level) ----------
  hutBlueprint(tr, slot) {
    const w = this.w, a = slot / HUT_SLOTS * Math.PI * 2 + tr.id; const hx = Math.round(tr.x + Math.cos(a) * 6), hz = Math.round(tr.z + Math.sin(a) * 6);
    const ddx = tr.x - hx, ddz = tr.z - hz; const door = Math.abs(ddx) > Math.abs(ddz) ? [Math.sign(ddx), 0] : [0, Math.sign(ddz)];
    const blocks = []; let maxg = 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) maxg = Math.max(maxg, w.ground[(hz + dz) * W + hx + dx]);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dz) continue; if (dx === door[0] && dz === door[1]) continue; const g = w.ground[(hz + dz) * W + hx + dx];
      for (let y = g; y < maxg + 2; y++) blocks.push({ x: hx + dx, y, z: hz + dz, b: B.PLANK, cost: 'wood' }); }
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) blocks.push({ x: hx + dx, y: maxg + 2, z: hz + dz, b: B.THATCH, cost: 'reed|wood' });
    blocks.push({ x: hx, y: maxg + 3, z: hz, b: B.THATCH, cost: 'reed|wood' });
    const hut = { x: hx, z: hz, door: { x: hx + 0.5, z: hz + 2.25 }, inside: { x: hx + 0.5, z: hz + 0.5 }, level: 0, owners: [], slot, doorDir: door, occ: new Set() };
    return { type: 'hut', hut, blocks, idx: 0, label: 'hut' };
  }
  ringCells(tr) {
    const cells = new Map();
    for (let dz = -RING_R - 1; dz <= RING_R + 1; dz++) for (let dx = -RING_R - 1; dx <= RING_R + 1; dx++) { const d = Math.hypot(dx, dz); if (d >= RING_R - 0.5 && d < RING_R + 0.5) cells.set((tr.z + dz) * W + tr.x + dx, [tr.x + dx, tr.z + dz]); }
    for (const [k, [x, z]] of [...cells]) for (const [ex, ez] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const dk = (z + ez) * W + x + ex; if (cells.has(dk) && !cells.has(z * W + x + ex) && !cells.has((z + ez) * W + x)) cells.set(z * W + x + ex, [x + ex, z]); }
    const out = [...cells.values()].map(([x, z]) => ({ x, z, a: Math.atan2(z + 0.5 - tr.cz, x + 0.5 - tr.cx), gate: false }));
    const gateAngs = [-Math.PI / 2 + tr.id * 0.7, Math.PI / 2 + tr.id * 0.7].map(a => Math.atan2(Math.sin(a), Math.cos(a)));
    for (const c of out) for (const ga of gateAngs) { let d = Math.abs(c.a - ga); d = Math.min(d, 6.283 - d); if (d < 1.3 / RING_R) c.gate = ga; }
    const start = this.rnd(-3, 3); out.sort((p, q) => ((p.a - start + 12.566) % 6.283) - ((q.a - start + 12.566) % 6.283));
    return out;
  }
  wallJob(tr, level) {
    const w = this.w, blocks = [];
    for (const c of tr.wall.cells) { const g = w.ground[c.z * W + c.x];
      if (c.gate) { if (level === 1) { blocks.push({ x: c.x, y: g, z: c.z, b: B.GATE, cost: 'wood', gate: true }); blocks.push({ x: c.x, y: g + 1, z: c.z, b: B.GATE, cost: 'wood' }); } else blocks.push({ x: c.x, y: g + 2, z: c.z, b: B.COBBLE, cost: 'stone' }); continue; }
      if (level === 1) { blocks.push({ x: c.x, y: g, z: c.z, b: B.LOG, cost: 'wood' }); blocks.push({ x: c.x, y: g + 1, z: c.z, b: B.LOG, cost: 'wood' }); }
      else blocks.push({ x: c.x, y: g + 2, z: c.z, b: B.COBBLE, cost: 'stone' });
    }
    if (level === 2) for (const c of tr.wall.cells) if (c.gate) { const g = w.ground[c.z * W + c.x]; const ix = Math.round(c.x + (tr.cx - c.x) / RING_R * 1.5), iz = Math.round(c.z + (tr.cz - c.z) / RING_R * 1.5); blocks.push({ x: ix, y: w.ground[iz * W + ix], z: iz, b: B.TORCH, cost: 'wood', soft: true }); }
    return { type: level === 1 ? 'wall' : 'fort', blocks, idx: 0, label: level === 1 ? 'palisade' : 'stone fortification' };
  }
  planTribe(tr) {
    const m = this.members(tr), n = m.length; if (!n) { if (tr.alive) { tr.alive = false; this.log(`The ${tr.name} tribe has perished. Its huts stand empty.`, 'death'); } return; }
    if (tr.jobs.length > 1) return;
    const has = t => tr.jobs.some(j => j.type === t);
    // repair breaches first
    if (tr.wall && tr.wall.done) {
      const miss = []; for (const c of tr.wall.cells) { const g = this.w.ground[c.z * W + c.x]; for (let y = 0; y < 2; y++) if (this.w.get(c.x, g + y, c.z) === 0) miss.push({ x: c.x, y: g + y, z: c.z, b: c.gate ? B.GATE : B.LOG, cost: 'wood' }); }
      if (miss.length && !has('repair')) { tr.jobs.unshift({ type: 'repair', blocks: miss, idx: 0, label: 'wall repair' }); return; }
      if (!miss.length && tr.wall.breached) { tr.wall.breached = false; this.log(`${tr.name} patched the breach in its wall.`, 'build'); }
    }
    const huts = tr.huts.length + tr.jobs.filter(j => j.type === 'hut').length;
    const farms = tr.farms.length + (has('farm') ? 1 : 0);
    if (huts < 1) { tr.jobs.push(this.hutBlueprint(tr, tr.huts.length + (has('hut') ? 1 : 0))); return; }
    if (huts < Math.min(HUT_SLOTS, Math.ceil((n + 1) / 3)) && (huts < 2 || tr.huts.reduce((a, h) => a + this.hutCap(h), 0) < n + 1) && !has('hut')) { tr.jobs.push(this.hutBlueprint(tr, this.freeSlot(tr))); return; }
    if (farms < 2 && !has('farm')) { tr.jobs.push(this.farmJob(tr)); return; }
    if (!tr.wall && this.day >= 2 && tr.huts.length >= 2) { tr.wall = { cells: this.ringCells(tr), done: false, level: 0, breached: false }; tr.jobs.push(this.wallJob(tr, 1)); this.log(`${tr.name} began raising a palisade around its village square.`, 'build'); return; }
    if (huts < Math.min(HUT_SLOTS, Math.ceil(n / 3)) && !has('hut')) { tr.jobs.push(this.hutBlueprint(tr, this.freeSlot(tr))); return; }
    if (farms < Math.min(6, Math.ceil(n / 3)) && !has('farm')) { tr.jobs.push(this.farmJob(tr)); return; }
    if (tr.wall && tr.wall.done && tr.wall.level === 1 && this.day >= 4 && !has('fort')) { tr.jobs.push(this.wallJob(tr, 2)); this.log(`${tr.name} started fortifying its palisade with stone.`, 'build'); return; }
    const up = tr.huts.find(h => h.level === 1); if (up && tr.wall && tr.wall.done && tr.stock.stone > 6 && !has('upgrade')) { tr.jobs.push(this.upgradeJob(tr, up)); return; }
  }
  freeSlot(tr) { const used = new Set([...tr.huts.map(h => h.slot), ...tr.jobs.filter(j => j.type === 'hut').map(j => j.hut.slot)]); for (let i = 0; i < HUT_SLOTS; i++) { const s = (i * 3) % HUT_SLOTS; if (!used.has(s)) return s; } return 0; }
  farmJob(tr) {
    const w = this.w; const blocks = [];
    for (let t = 0; t < 40 && blocks.length < 4; t++) {
      const a = this.rnd(6.28), d = this.rnd(7.5, 9); const x = Math.round(tr.x + Math.cos(a) * d), z = Math.round(tr.z + Math.sin(a) * d);
      if (tr.huts.some(h => Math.abs(h.x - x) < 3 && Math.abs(h.z - z) < 3) || tr.jobs.some(j => j.hut && Math.abs(j.hut.x - x) < 3 && Math.abs(j.hut.z - z) < 3)) continue;
      if (tr.farms.some(f => Math.abs(f.x - x) < 2 && Math.abs(f.z - z) < 2)) continue;
      const g = w.ground[z * W + x]; if (w.stack[z * W + x] || w.water[z * W + x]) continue;
      for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) blocks.push({ x: x + dx, y: g - 1, z: z + dz, b: B.FARM, cost: null, farm: true });
    }
    return { type: 'farm', blocks, idx: 0, label: 'crop field' };
  }
  upgradeJob(tr, hut) {
    const blocks = []; const w = this.w;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) for (let y = 0; y < 6; y++) { const gy = w.ground[(hut.z + dz) * W + hut.x + dx] + y; if (w.get(hut.x + dx, gy, hut.z + dz) === B.PLANK) blocks.push({ x: hut.x + dx, y: gy, z: hut.z + dz, b: B.COBBLE, cost: 'stone' }); }
    const tx = hut.x + hut.doorDir[0] * 2 + hut.doorDir[1], tz = hut.z + hut.doorDir[1] * 2 + hut.doorDir[0];
    blocks.push({ x: tx, y: w.ground[tz * W + tx], z: tz, b: B.TORCH, cost: 'wood', soft: true });
    return { type: 'upgrade', hut, blocks, idx: 0, label: 'hut upgrade' };
  }
  placeJobBlock(tr, job, e) {
    const bl = job.blocks[job.idx]; let cost = bl.cost;
    if (cost === 'reed|wood') cost = tr.stock.reed > 0 ? 'reed' : 'wood';
    if (cost && tr.stock[cost] < 1) return cost;
    if (cost) tr.stock[cost]--;
    const w = this.w;
    if (bl.soft && w.stack[bl.z * W + bl.x] > 0) { } else w.set(bl.x, bl.y, bl.z, bl.b); if (w.rubble) w.rubble[bl.z * W + bl.x] = 0; // built over: no longer rubble
    if (bl.gate) w.gates.set(bl.z * W + bl.x, { tribe: tr.id, open: 0, x: bl.x, z: bl.z });
    if (bl.farm) { const f = tr.farms.find(f => Math.abs(f.x - bl.x) <= 1 && Math.abs(f.z - bl.z) <= 1 && f.cells.length < 4); if (f) f.cells.push([bl.x, bl.z]); else tr.farms.push({ x: bl.x, z: bl.z, cells: [[bl.x, bl.z]], stage: -1, timer: 0 }); }
    if (job.type === 'wall' || job.type === 'repair' || job.type === 'fort') this.stats.wallBlocks++;
    if (job.urgent) job.lastTick = this.tick;
    if (job.urgent) (this.fx || (this.fx = [])).push({ k: 'repair', x: bl.x + 0.5, z: bl.z + 0.5, tick: this.tick });
    job.idx++;
    if (job.idx >= job.blocks.length) this.finishJob(tr, job, e);
    return null;
  }
  finishJob(tr, job, e) {
    tr.jobs.splice(tr.jobs.indexOf(job), 1);
    if (job.type === 'hut') { job.hut.level = 1; tr.huts.push(job.hut); this.stats.huts++; this.log(`${e.name} finished a new hut in ${tr.name} (${tr.huts.length} huts).`, 'build'); this.assignHomes(tr); }
    if (job.type === 'wall') { tr.wall.done = true; tr.wall.level = 1; this.log(`${tr.name} closed its palisade ring! The square is safe at night — while the gates hold.`, 'build'); }
    if (job.type === 'fort') { tr.wall.level = 2; this.log(`${tr.name} crowned its walls with stone and lit torches at the gates.`, 'build'); }
    if (job.type === 'upgrade') { job.hut.level = 2; this.log(`${e.name} rebuilt a ${tr.name} hut in stone.`, 'build'); }
    if (job.type === 'farm') this.log(`${e.name} tilled a new crop field for ${tr.name}.`, 'build');
    if (job.type === 'repair' && job.urgent) { tr.wall.breached = false; tr.repairing = null; this.stats.stormRepairs = (this.stats.stormRepairs || 0) + 1; this.log(`🧱 ${tr.name}'s walls are whole again — impenetrable once more. ${e.name} set the last ${job.blocks[job.blocks.length - 1].b === B.COBBLE ? 'stone' : 'log'}.`, 'build'); this.emit('repaired', `🧱 ${tr.name}'s walls are repaired`, tr.cx, tr.cz); }
  }
  hutCap(h) { return h.level >= 2 ? 4 : 3; }
  assignHomes(tr) { const m = this.members(tr); tr.huts.forEach(h => h.owners = []); let hi = 0;
    for (const e of m) { while (hi < tr.huts.length && tr.huts[hi].owners.length >= this.hutCap(tr.huts[hi])) hi++; const h = tr.huts[hi]; if (!h) { e.home = null; continue; } h.owners.push(e.id); e.home = h; }
    for (const h of tr.huts) for (const id of [...h.occ]) { const o = this.byId.get(id); if (!o || !o.alive || o.tribe !== tr.id) { h.occ.delete(id); if (o) this.leaveHut(o); } } }
  enterHut(e, h) { h.occ.add(e.id); e.inHut = h; e.x = h.door.x; e.z = h.door.z; e.path = null; e.act = { type: 'inHut', h }; }
  leaveHut(e, flee) { const h = e.inHut; if (!h) return; h.occ.delete(e.id); e.inHut = null; e.x = h.door.x + (this.r() - .5); e.z = h.door.z + (this.r() - .5); e.px = e.x; e.pz = e.z; e.act = flee ? { type: 'flee', x: e.x + this.rnd(-10, 10), z: e.z + this.rnd(-10, 10), t: 30 } : null; }
  // ---------- main tick ----------
  step() {
    const prevT = this.tod; this.tick++; const t = this.tod;
    for (const e of this.ents) { e.px = e.x; e.pz = e.z; }
    const cross = th => prevT < th && t >= th;
    if (cross(0.665)) this.retreat();
    if (cross(0.72)) this.dusk();
    if (cross(0.79)) this.nightfall();
    if (cross(0.24)) this.dawn();
    if (cross(WHISPER.T_WHISPER)) this.whisperNight(); /* v0.15.0 The Whisper */
    this.whisperTick();
    for (const g of this.w.gates.values()) if (g.open > 0) g.open--;
    if (this.tick % 60 === 0) for (const tr of this.tribes) if (tr.alive) this.planTribe(tr);
    if (this.tick % 20 === 0) this.updateNodesAndFarms();
    if (this.tick % 10 === 0) this.vampPlan();
    this.disasterTick(); // v0.14 eruptions + storms
    if (this.tick % 25 === 0) { this.tradePlan(); this.guardPlan(); }
    for (const e of this.ents) { if (!e.alive) continue; if (e.pathCool > 0) e.pathCool--; if (e.held || e.scripted) { if (e.held) { e.px = e.x; e.pz = e.z; } continue; } if (e.kind === 't') this.updateT(e); else if (e.kind === 'p') this.updateP(e); else if (e.kind === 'm') this.updateM(e); else this.updateV(e); if ((e.kind === 'v' || (this.tick + e.id) % 20 === 0) && e.alive && !e.bat && !e.batHome && !e.inHut && !e.inMansion && !e.hidden && !e.hideout && !e.swim && !e.held && !this.exitOk(e)) this.settle(e); /* v0.12.1 watchdog: nobody stays wedged */ e.y = this.standY(e.x | 0, e.z | 0); }
    // soft separation so crowds don't stack on one spot
    if (this.tick % 2 === 0) { const grid = new Map(); for (const e of this.ents) { if (!e.alive || e.kind !== 't') continue; const k = ((e.z | 0) >> 1) * 256 + ((e.x | 0) >> 1); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(e); }
      for (const a of grid.values()) for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) { const p = a[i], q = a[j], dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
        if (d < 0.55) { const ux = d > 0.001 ? dx / d : 1, uz = d > 0.001 ? dz / d : 0, push = (0.55 - d) * 0.5;
          for (const [e, sg] of [[q, 1], [p, -1]]) { const nx = e.x + ux * push * sg, nz = e.z + uz * push * sg; if (((nx | 0) === (e.x | 0) && (nz | 0) === (e.z | 0)) || this.passable(e, e.x | 0, e.z | 0, nx | 0, nz | 0)) { e.x = nx; e.z = nz; } } } } }
    if (this.tick % 100 === 0) { this.ents = this.ents.filter(e => e.alive || this.tick - e.died < 300); }
    if (this.fx && this.fx.length > 120) this.fx.splice(0, this.fx.length - 120); // v0.14 render fx queue (repair dust / storm debris)
  }
  updateNodesAndFarms() {
    for (const n of this.w.nodes) if (n.amt <= 0 && !n.dead && !n.held && n.timer > 0) { n.timer -= 20; if (n.timer <= 0) this.regrowNode(n); }
    const day = !this.isNight();
    for (const tr of this.tribes) for (const f of tr.farms) if (f.stage >= 0 && f.stage < 3 && day) { f.timer += 20; if (f.timer > 260) { f.timer = 0; f.stage++; this.setCrop(f); } }
  }
  setCrop(f) { for (const [x, z] of f.cells) { const g = this.w.ground[z * W + x]; this.w.set(x, g, z, f.stage < 0 ? 0 : B.CROP0 + f.stage); } }
  dusk() {
    for (const tr of this.tribes) {
      if (!tr.alive || this.day < 2) continue; const m = this.members(tr); if (m.length < 4) continue;
      let worst = null, wr = 1e9; for (const e of m) { const r = this.rep(e); if (r < wr) { wr = r; worst = e; } }
      if (worst && wr < -30) {
        const why = Object.entries(worst.bad).sort((a, b) => b[1] - a[1])[0];
        const reason = { hoard: 'hoarding food', abandon: 'abandoning tribemates to the dark', attack: 'attacking a tribe member' }[why[0]] || 'bad faith';
        tr.members.delete(worst.id); worst.exTribe = tr.id; worst.tribe = null; worst.exile = true; worst.banishing = true; worst.home = null; worst.exiledDay = this.day; worst.exReason = why[0]; worst.exRep = wr; worst.asked = new Set([tr.id]); worst.refusedAll = false; this.leaveHut(worst); worst.act = null;
        this.stats.excoms++; this.assignHomes(tr);
        this.log(`The ${tr.name} tribe voted to cast out ${worst.name} for ${reason} (reputation ${wr.toFixed(0)}). ${worst.name} is driven past the gate as night falls.`, 'exile');
      }
    }
  }
  retreat() {
    for (const tr of this.tribes) { if (!tr.alive) continue; const m = this.members(tr); if (!m.length) continue; let strag = [];
      for (const e of m) { if (e.inHut || e.banishing) continue; const busy = e.act && (e.act.type === 'harvest' || e.act.type === 'build');
        if (busy && (e.traits.bravery > 0.72 || e.traits.greed > 0.82) && this.r() < 0.35) { strag.push(e); continue; }
        if (!e.act || !['eat', 'eatStock', 'fight', 'flee', 'goHut'].includes(e.act.type)) e.act = null; }
      const cap = tr.huts.reduce((s, h) => s + this.hutCap(h), 0);
      this.log(`As the light failed, ${tr.name} called its people home${tr.huts.length ? ` — ${Math.min(cap, m.length)} beds in ${tr.huts.length} hut${tr.huts.length > 1 ? 's' : ''}` : ''}${tr.wall && tr.wall.done ? ' and the gates were barred' : ''}.${strag.length ? ` ${strag[0].name} stayed out to finish ${strag[0].act.type === 'build' ? 'building' : 'a harvest'}.` : ''}`, 'tribe'); }
  }
  shelterCount() { let inHut = 0, inWalls = 0, hidden = 0, out = 0; for (const e of this.thronglets()) { if (e.tribe == null) continue; if (e.inHut) inHut++; else if (this.safeAt(e.x, e.z)) inWalls++; else if (e.hidden) hidden++; else out++; } return { inHut, inWalls, hidden, out }; }
  nightfall() {
    const vs = this.vamps(); const want = Math.max(1, Math.round(Math.min(VAMP_CAP, 2 + this.day + Math.floor(this.day / 3) + Math.floor(Math.max(0, this.thronglets().length - SC.POP_V_BASE) / SC.POP_PER_V)) * this.ease())); /* v0.15.0: the coven also grows with the Thronglet population (+1 per 5 above 48) */ // v0.13: faster coven growth
    const arrivals = Math.min(this.day >= 6 ? 3 : 2, want - vs.length, VAMP_CAP - vs.length);
    for (let k = 0; k < arrivals; k++) { const Dp = this.doorPt(), sp = this.nearWalk({ kind: 'v' }, Dp.x + this.rnd(-1.5, 1.5), Dp.z + 1 + this.rnd(0, 1.5), 12) || { x: Dp.x, z: Dp.z + 1 }; const v = this.spawnVampire(sp.x, sp.z); // v0.12.1: arrive on walkable ground at the red door, not inside the house
      this.log(v.name === 'Stefan' ? `The red door of 83 Kingsway creaks open. Stefan, the vampire, wakes hungry.` : `${v.name} arrives at 83 Kingsway to hunt beside Stefan.`, 'vamp'); }
    this.huntLogged.clear(); { const c = this.shelterCount(); (this.nightStats = this.nightStats || []).push({ day: this.day, ...c, kills0: this.stats.kills, deaths0: this.stats.deaths }); }
    this.storm = this.day >= 2 && this.r() < 0.4; if (this.storm) { this.stats.storms = (this.stats.storms || 0) + 1; this.log(`A storm breaks over 83 Kingsway. Rain hammers the island and masks every whimper — hiding will be easier tonight.`, 'hide'); }
    // v0.14: eruptions are now an occasional scheduled event with a warning and an evacuation (js/disasters.js), not 35% of nights
  }
  dawn() {
    this.guardDay(); /* v0.12.2 reputation trickle for guards on duty */
    this.whisperDawn(); /* v0.15.0: discover last night's door-opener */
    for (const e of this.thronglets()) { e.lockedOut = false; e.ateEve = false; }
    if (this.vamps().some(v => v.name === 'Stefan' && v.alive)) this.log(`At dawn, Stefan retreated to 83 Kingsway${this.storm ? ' as the storm blew itself out' : ''}${this.volcanoErupt ? ' as the volcano quieted' : ''}.`, 'vamp'); this.storm = false; this.lowPlan(); this.sendMigrants(); this.settlePlan(); /* v0.14 new settlements + minimum 8 villages */
    for (const tr of this.tribes) {
      if (!tr.alive) continue; const m = this.members(tr); if (!m.length) continue;
      let chief = null, cs = -1e9; for (const e of m) { const s = this.rep(e) + e.traits.bravery * 10 + Math.min(10, (this.tick - e.born) / DAY * 2); if (s > cs) { cs = s; chief = e; } }
      if (chief && chief.id !== tr.chief) { tr.chief = chief.id; this.log(`${chief.name} is now the most respected voice in ${tr.name}.`, 'tribe'); }
      let births = 0; const pop = this.thronglets().length;
      const bcap = pop < 60 ? 4 : pop < BC2 ? 2 : 1; /* v0.13: bigger island, bigger families; v0.14: smaller families once the island is crowded (was 3) — the coven's terror keeps big families rare */
      while (tr.evacuated == null && births < bcap && tr.stock.food >= m.length * 2 + 6 && m.length + births < tr.huts.reduce((a, h) => a + this.hutCap(h), 0) && pop + births < 200 && !(pop > SC.SOFT_POP && this.r() < Math.min(0.85, (pop - SC.SOFT_POP) / 40)) /* v0.15.0 soft cap: births thin out above 90 */) {
        if (m.length < 2) break; const a = m[this.rnd(m.length) | 0], b = m.filter(o => o !== a)[this.rnd(m.length - 1) | 0]; const mut = k => Math.max(0, Math.min(1, (a.traits[k] + b.traits[k]) / 2 + (this.r() - 0.5) * 0.3));
        const c = this.spawnThronglet(tr.cx + this.rnd(-2, 2), tr.cz + this.rnd(-2, 2), { greed: mut('greed'), loyalty: mut('loyalty'), bravery: mut('bravery'), social: mut('social') });
        this.join(c, tr); tr.stock.food -= 6; births++; this.stats.births++; this.assignHomes(tr);
        this.log(`A new Thronglet, ${c.name}, was born in ${tr.name} (child of ${a.name} & ${b.name}).`, 'birth');
      }
    }
  }
  // ---------- Thronglet AI ----------
  invFood(e) { return e.inv.berry + e.inv.nut + e.inv.crop; }
  invMat(e) { return e.inv.wood + e.inv.stone + e.inv.reed; }
  takeFood(e) { for (const k of FOOD) if (e.inv[k] > 0) { e.inv[k]--; return true; } return false; }
  nearestVamp(e, rad) { let best = null, bd = rad; for (const v of this.ents) { if (v.kind !== 'v' || !v.alive || /^resting/.test(v.state) || v.batHome) continue; const d = dist(v.x, v.z, e.x, e.z); if (d < bd) { bd = d; best = v; } } return best; }
  allies(e, rad) { let n = 0; if (e.tribe == null) return 0; for (const o of this.ents) if (o !== e && o.alive && o.kind === 't' && o.tribe === e.tribe && dist(o.x, o.z, e.x, e.z) < rad) n++; return n; }
  die(e, cause, killer) {
    if (e.trade && e.alive) { const T = e.trade, g = T.leg === 'go' ? T.give : T.get; this.tstats.goodsLost += g.n; this.tstats.tradersLost++; e.trade = null; cause += ` The ${g.n} ${g.k} ${e.id % 2 ? 'she' : 'he'} carried for ${this.tribes[T.from].name} lay scattered on the path.`; }
    if (e.kind === 'v' && e.name === 'Stefan') { e.hp = Math.max(e.hp, 1); return; } // Stefan is immortal
    if (e.held) { e.hp = Math.max(e.hp, 1); return; } // v0.12: nothing dies in the player's hand
    if (e.hidden) this.leaveSpot(e); if (e.inHut) { e.inHut.occ.delete(e.id); e.inHut = null; }
    e.alive = false; e.died = this.tick; this.stats.deaths++;
    if (e.tribe != null) { const tr = this.tribes[e.tribe]; tr.members.delete(e.id); this.assignHomes(tr); }
    if (e.kind === 't') { this.dropAll(e); }
    if (killer) { killer.kills++; this.stats.kills++; if (killer.kind === 'v') { const k = this.nightKey(); if (!this.nightKills || this.nightKills.k !== k) this.nightKills = { k, n: 0 }; this.nightKills.n++; } if (e.spottedAt && this.tick - e.spottedAt < 900) { this.pstats.spotKills++; } }
    this.log(cause, 'death'); if (e.kind === 't') this.lowPlan();
  }
  dropAll(e) { }
  updateT(e) {
    e.hunger += 0.026 * (e.exile ? 1.2 : 1) * (e.inHut || e.state === 'sleep' ? 0.5 : 1); e.energy -= this.isNight() ? 0.02 : 0.03; e.fear = Math.max(0, e.fear - 0.3);
    if (e.hunger >= 100) { e.hunger = 100; e.hp -= 0.06; if (e.hp <= 0) return this.die(e, `${e.name} starved to death${e.exile ? ', alone in the forest' : ''}.`); }
    if (e.hp < 100 && e.hunger < 60) e.hp = Math.min(100, e.hp + 0.02);
    if (e.cool > 0) e.cool--;
    if (e.evac && this.updateEvac(e)) return; // v0.14 volcano evacuation
    if (e.trade) { if (this.updateTrader(e)) return; }
    if (e.guardOf != null && this.updateGuard(e)) return;
    // threat check (staggered)
    if (e.hidden && (this.tick + e.id) % 4 === 0) { const v = this.nearestVamp(e, 9); if (v) e.fear = Math.min(100, e.fear + 3 + 8 * (1 - e.hidden.conceal) + (e.traits.bravery < 0.3 ? 4 : 0)); }
    if ((this.tick + e.id) % 4 === 0 && !e.banishing && !e.bcu && !e.hidden && !e.inHut) {
      const v = this.nearestVamp(e, 9);
      if (v) {
        e.fear = Math.min(100, e.fear + 15);
        const al = this.allies(e, 6);
        if (false) { /* v0.10: Thronglets are prey — they never fight vampires, only flee or hide */ }
        else if (!e.act || e.act.type !== 'flee') {
          // abandoning a tribemate who is being attacked?
          if (e.tribe != null) for (const o of this.ents) if (o.kind === 't' && o.alive && o !== e && o.tribe === e.tribe && o.attackedBy && this.tick - o.attackedAt < 20 && dist(o.x, o.z, e.x, e.z) < 7 && e.traits.bravery < 0.45) {
            e.bad.abandon++; this.stats.abandons++; this.opAdd(o, e.id, -30); this.witness(e, 'abandon', -10, 10, o);
            if (!this.huntLogged.has('ab' + e.id)) { this.huntLogged.add('ab' + e.id); this.log(`${e.name}${this.ofV(e)} fled and left ${o.name} to ${o.attackedBy}.`, 'social'); } break; }
          if (e.home && !e.lockedOut && e.tribe != null && (this.isNight() || this.tod > 0.6)) { if (!e.act || e.act.type !== 'goHut') e.act = { type: 'goHut', h: e.home, run: true }; } else {
          const home = this.homePoint(e); const safeHome = home && this.safeAt(home.x, home.z);
          let fx, fz; if (safeHome && dist(home.x, home.z, e.x, e.z) > 2) { fx = home.x; fz = home.z; } else { const a = Math.atan2(e.z - v.z, e.x - v.x); fx = e.x + Math.cos(a) * 12; fz = e.z + Math.sin(a) * 12; }
          e.act = { type: 'flee', x: fx, z: fz, t: 25 };
          }
        }
      }
    }
    if (!e.act) this.decide(e);
    if (e.act) this.exec(e);
  }
  homePoint(e) { if (e.tribe == null) return null; const tr = this.tribes[e.tribe]; if (e.home) return e.home.inside; return { x: tr.cx + ((e.id * 7) % 5) - 2, z: tr.cz + ((e.id * 3) % 5) - 2 }; }
  decide(e) {
    const tr = e.tribe != null ? this.tribes[e.tribe] : null, t = this.tod, night = this.isNight();
    if (e.banishing) { const ex = this.tribes[e.exTribe]; const a = Math.atan2(e.z - ex.cz, e.x - ex.cx) || this.rnd(6); e.act = { type: 'banish', x: ex.cx + Math.cos(a) * (RING_R + 6), z: ex.cz + Math.sin(a) * (RING_R + 6) }; return; }
    if (e.hunger > 55) {
      if (this.invFood(e) > 0) { e.act = { type: 'eat', t: 8 }; return; }
      if (tr && tr.stock.food > 0) { e.act = { type: 'eatStock' }; return; }
      // hungry and greedy with weak loyalty: rob a tribemate
      if (tr && e.hunger > 80 && e.traits.greed > 0.7 && e.traits.loyalty < 0.45) { const v = this.members(tr).find(o => o !== e && this.invFood(o) > 0 && dist(o.x, o.z, e.x, e.z) < 25); if (v) { e.act = { type: 'steal', o: v }; return; } }
    }
    if (!tr) return this.decideLoner(e);
    const urg = tr.jobs[0] && tr.jobs[0].urgent ? tr.jobs[0] : null; // v0.14: after a storm, everyone who can rushes to patch the walls
    // v0.14.1: ...but only in the safe daylight window — repairs pause before dusk (REPAIR_DUSK, well before the vampires leave at VN0) and resume at first light
    if (urg && this.repairWindow() && e.hunger < 85 && urg.idx < urg.blocks.length) { const need = urg.blocks[urg.idx].cost; if (!need || tr.stock[need] >= 1) { this.repairResume(tr); e.act = { type: 'build', job: urg, rush: true }; return; } }
    if (urg && !this.repairWindow()) this.repairPause(tr);
    if (night || t >= 0.655 || (urg && t >= REPAIR_DUSK)) {
      if (e.hunger > 30 && tr.stock.food > 0 && !e.ateEve && dist(e.x, e.z, tr.cx, tr.cz) < 22) { e.ateEve = true; e.act = { type: 'eatStock' }; return; }
      if (e.home && !e.lockedOut) { e.act = { type: 'goHut', h: e.home }; return; }
      if (!this.safeAt(tr.cx, tr.cz) && night) { const sp = this.pickSpot(e, 30); if (sp) { e.act = { type: 'seekSpot', sp }; return; } }
      const h = this.homePoint(e); if (night && dist(h.x, h.z, e.x, e.z) > 35) { const sp = this.pickSpot(e, 25); if (sp) { e.act = { type: 'seekSpot', sp }; return; } } e.act = { type: 'home', x: h.x, z: h.z }; return; }
    if (e.energy < 15) { const h = this.homePoint(e); e.act = { type: 'home', x: h.x, z: h.z, nap: true }; return; }
    // share with the hungry
    if (this.invFood(e) >= 1 && e.traits.greed < 0.5) { const o = this.members(tr).find(o => o !== e && o.hunger > 50 && this.invFood(o) === 0 && dist(o.x, o.z, e.x, e.z) < 20); if (o) { e.act = { type: 'share', o }; return; } }
    if (this.invFood(e) + this.invMat(e) >= 6) { e.act = { type: 'deposit' }; return; }
    const n = tr.members.size, opts = [];
    const job = tr.jobs[0];
    const foodNeed = tr.stock.food < n * 3 ? 60 : tr.stock.food < n * 6 ? 30 : 8;
    opts.push(['forage', foodNeed + this.rnd(15)]);
    const ripe = tr.farms.find(f => f.stage === 3 || f.stage === -1);
    if (ripe) opts.push(['farm', 45 + this.rnd(15), ripe]);
    if (job) {
      let need = job.blocks[job.idx].cost; if (need === 'reed|wood') need = tr.stock.reed > 0 ? 'reed' : 'wood';
      if (!need || tr.stock[need] >= 1) opts.push(['build', 55 + this.rnd(20), job]); else opts.push(['gather', 50 + this.rnd(20), need]);
      if (need === 'wood' && tr.stock.wood < 3) opts.push(['gather', 45, 'wood']);
    }
    if (tr.stock.stone < 8 && this.day >= 2) opts.push(['gather', 25 + this.rnd(10), 'stone']);
    if (tr.stock.reed < 4) opts.push(['gather', 18 + this.rnd(10), 'reed']);
    opts.push(['social', 10 + e.traits.social * 25 * this.rnd(1)]);
    opts.sort((a, b) => b[1] - a[1]); const [type, , arg] = opts[0];
    if (type === 'forage') { const nd = this.nearestNode(e, ['berry', 'nut']); if (nd) { nd.claim = e.id; e.act = { type: 'harvest', n: nd, kind: nd.type }; } else e.act = { type: 'wander', x: e.x + this.rnd(-20, 20), z: e.z + this.rnd(-20, 20), t: 60 }; }
    else if (type === 'gather') { const nd = this.nearestNode(e, [arg === 'wood' ? 'wood' : arg], 120) || (arg === 'wood' ? this.nearestNode(e, ['nut'], 120) : null); if (nd) { nd.claim = e.id; e.act = { type: 'harvest', n: nd, kind: arg }; } else e.act = { type: 'wander', x: e.x + this.rnd(-25, 25), z: e.z + this.rnd(-25, 25), t: 60 }; }
    else if (type === 'build') e.act = { type: 'build', job: arg };
    else if (type === 'farm') e.act = { type: 'farm', f: arg };
    else { const m = this.members(tr).filter(o => o !== e); const o = m[this.rnd(m.length) | 0]; if (o) e.act = { type: 'social', o, t: 30 }; else e.act = { type: 'wander', x: tr.cx + this.rnd(-6, 6), z: tr.cz + this.rnd(-6, 6), t: 40 }; }
  }
  decideLoner(e) {
    const night = this.isNight();
    // exiles must find a new tribe that will take them in; ask one at a time, by day
    if (e.exile && !e.refusedAll) {
      const left = this.tribes.filter(t => t.alive && t.members.size && !e.asked.has(t.id)).sort((a, b) => dist(a.cx, a.cz, e.x, e.z) - dist(b.cx, b.cz, e.x, e.z));
      if (!left.length) { e.refusedAll = true; this.stats.trueOutcasts = (this.stats.trueOutcasts || 0) + 1; this.log(`Every tribe has turned ${e.name} away. ${e.name} is a true outcast now and must hide in the wilds each night.`, 'exile'); }
      else if (!night && this.tod < 0.62) { e.act = { type: 'petition', tr: left[0] }; return; }
    }
    // join an existing tribe if a wanderer (not an exile) and near one by day
    if (!e.exile && !night) { const tr = this.tribes.filter(t => t.alive).sort((a, b) => dist(a.cx, a.cz, e.x, e.z) - dist(b.cx, b.cz, e.x, e.z))[0]; if (tr && dist(tr.cx, tr.cz, e.x, e.z) < 60) { this.join(e, tr); this.assignHomes(tr); this.log(`The wanderer ${e.name} was welcomed into ${tr.name}.`, 'tribe'); return; } }
    if (!night) this.learnSpots(e);
    if (!night && (!e.exile || (e.refusedAll && this.day - (e.exiledDay || 0) >= 2 && this.r() < 0.02))) {
      const mates = this.ents.filter(o => o !== e && o.alive && o.kind === 't' && o.tribe == null && dist(o.x, o.z, e.x, e.z) < 14);
      if (mates.length || (e.traits.bravery > 0.45 && this.day - (e.exiledDay || 0) >= 1)) {
        const site = this.findSite(e, 50);
        if (site) { const tr = this.foundTribe(site.x, site.z, true); this.join(e, tr); for (const o of mates) this.join(o, tr); e.op.clear(); this.assignHomes(tr);
          this.log(mates.length ? `${e.name} and ${mates.map(o => o.name).join(', ')} founded ${tr.name}, a tribe of outcasts.` : `Exiled ${e.name} survived the night and founded a new tribe: ${tr.name}.`, 'tribe'); return; }
      }
    }
    if (e.hunger > 40 || this.invFood(e) < 3) { const nd = this.nearestNode(e, ['berry', 'nut']); if (nd) { e.act = { type: 'harvest', n: nd, kind: nd.type, loner: true }; return; } }
    if (night || this.tod > 0.72) { const sp = this.pickSpot(e, 80); if (sp) { e.act = { type: 'seekSpot', sp }; return; } e.act = { type: 'hide', t: 60 }; return; }
    e.act = { type: 'wander', x: e.x + this.rnd(-25, 25), z: e.z + this.rnd(-25, 25), t: 80 };
  }
  exec(e) {
    const a = e.act, sp = 0.2 * (e.hp < 40 ? 0.7 : 1), tr = e.tribe != null ? this.tribes[e.tribe] : null;
    e.state = a.type;
    switch (a.type) {
      case 'flee': if (this.moveTo(e, a.x, a.z, 0.3) || --a.t <= 0) e.act = null; break;
      case 'listen': e.dir = Math.atan2(a.p.x - e.x, a.p.z - e.z); if (--a.t <= -5 || !a.p.alive) e.act = null; break;
      case 'bcu': this.bcuWalk(e); break;
      case 'banish': if (this.moveTo(e, a.x, a.z, 0.24, 1.2) || (e.stuckT = (e.stuckT || 0) + 1) > 400) { e.banishing = false; e.stuckT = 0; e.act = null; } break;
      case 'eat': if (--a.t <= 0) { if (this.takeFood(e)) { e.hunger = Math.max(0, e.hunger - 40); } e.act = null; } break;
      case 'eatStock': if (!tr) { e.act = null; break; } if (this.moveTo(e, tr.cx, tr.cz + 1, sp, 1.6) || dist(e.x, e.z, tr.cx, tr.cz + 1) < 3.2 || (a.t = (a.t || 0) + 1) > 120) { while (tr.stock.food > 0 && e.hunger > 25) { tr.stock.food--; e.hunger = Math.max(0, e.hunger - 40); } e.act = null; } break;
      case 'harvest': {
        const n = a.n; if (n.amt <= 0 || n.dead) { e.act = null; break; }
        if (this.moveTo(e, n.x + 0.5, n.z + 0.5, sp, 1.4)) {
          if (e.cool > 0) break; e.cool = 3;
          const k = a.kind === 'wood' ? 'wood' : n.type === 'nut' && a.kind === 'nut' ? 'nut' : n.type; n.amt--; e.inv[k === 'nut' || k === 'berry' || k === 'wood' || k === 'stone' || k === 'reed' ? k : 'berry']++;
          if (n.amt <= 0) { if (n.type === 'nut' && a.kind !== 'wood') { n.timer = 900; } else this.depleteNode(n); }
          const carry = this.invFood(e) + this.invMat(e);
          if (n.amt <= 0 || carry >= 10) { e.act = null; if (a.loner && e.hunger > 40) e.act = { type: 'eat', t: 6 }; }
        }
        break; }
      case 'deposit': {
        if (!tr) { e.act = null; break; }
        if (this.moveTo(e, tr.cx + 0.5, tr.cz + 0.5, sp, 1.8)) {
          const food = this.invFood(e), n = tr.members.size;
          for (const k of ['wood', 'stone', 'reed']) { tr.stock[k] += e.inv[k]; e.inv[k] = 0; }
          if (food >= 3 && tr.stock.food < n * 4 && e.traits.greed > 0.6 && this.r() < e.traits.greed * 0.95) {
            const keep = food, kind = e.inv.berry >= e.inv.nut ? 'berries' : 'nuts'; e.hoard = (e.hoard || 0) + keep;
            e.bad.hoard++; this.stats.hoards++; const seen = this.witness(e, 'hoard', -14, 14);
            if (seen.length && e.hoard >= 4 && e.hoardLogDay !== this.day && (e.hoardLogDay = this.day)) this.log(`${e.name} hoarded ${e.hoard} ${kind} while ${tr.name}'s stores ran low; ${seen.slice(0, 2).map(o => o.name).join(' and ')} saw it.`, 'social');
            e.inv.berry = Math.min(e.inv.berry, 6); e.inv.nut = Math.min(e.inv.nut, 6);
          } else { tr.stock.food += food; e.inv.berry = e.inv.nut = e.inv.crop = 0; if (food >= 3) this.witness(e, 'gave', +1.5, 8); e.hoard = 0; }
          e.act = null;
        }
        break; }
      case 'build': {
        const job = a.job; if (!tr || !tr.jobs.includes(job) || job.idx >= job.blocks.length) { e.act = null; break; }
        if (job.urgent && !this.repairWindow()) { this.repairPause(tr); e.act = null; break; } // v0.14.1: drop the trowel at dusk — decide() sends them indoors
        const bl = job.blocks[job.idx]; if (a.rush) e.state = 'repair';
        if (this.moveTo(e, bl.x + 0.5, bl.z + 0.5, sp * (a.rush ? 1.6 : 1), 2.2)) { if (e.cool > 0) break; e.cool = 2; const miss = this.placeJobBlock(tr, job, e); if (miss) e.act = null; }
        break; }
      case 'farm': {
        const f = a.f; if (!tr) { e.act = null; break; }
        if (this.moveTo(e, f.x + 1, f.z + 1, sp, 1.8)) {
          if (f.stage === -1) { f.stage = 0; f.timer = 0; this.setCrop(f); }
          else if (f.stage === 3) { f.stage = -1; this.setCrop(f); e.inv.crop += 6; this.witness(e, 'harvest', +1, 8); }
          e.act = { type: 'deposit' };
        }
        break; }
      case 'share': {
        const o = a.o; if (!o.alive || this.invFood(e) === 0) { e.act = null; break; }
        if (this.moveTo(e, o.x, o.z, sp, 1.4)) { let g = 0; while (this.invFood(e) > 0 && g < 3) { this.takeFood(e); o.inv.berry++; g++; }
          this.opAdd(o, e.id, 22); this.witness(e, 'share', +7, 12); this.stats.shares++;
          if (this.r() < 0.35) this.log(`${e.name}${this.ofV(e)} shared food with a starving ${o.name}.`, 'good'); e.act = null; }
        break; }
      case 'steal': {
        const o = a.o; if (!o.alive || this.invFood(o) === 0) { e.act = null; break; }
        if (this.moveTo(e, o.x, o.z, sp * 1.2, 1.2)) { let g = 0; while (this.invFood(o) > 0 && g < 4) { this.takeFood(o); e.inv.berry++; g++; }
          o.hp -= 15; e.bad.attack++; this.stats.thefts++; this.opAdd(o, e.id, -60); const seen = this.witness(e, 'attack', -26, 12, o);
          this.log(`${e.name}${this.ofV(e)} struck ${o.name} and took ${g} food${seen.length > 1 ? `; ${seen.filter(s => s !== o).slice(0, 2).map(s => s.name).join(' and ')} witnessed it` : ''}.`, 'social');
          if (o.hp <= 0) this.die(o, `${o.name} died from ${e.name}'s blows.`);
          e.act = { type: 'eat', t: 6 }; }
        break; }
      case 'social': {
        const o = a.o; if (!o.alive) { e.act = null; break; }
        if (this.moveTo(e, o.x, o.z, sp, 1.6)) { if (--a.t <= 0) {
          this.opAdd(e, o.id, 2); this.opAdd(o, e.id, 2);
          // gossip: pass on a strong opinion of a third party, weighted by trust
          let bestId = null, bv = 0; for (const [id, v] of e.op) if (id !== o.id && Math.abs(v) > Math.abs(bv)) { bv = v; bestId = id; }
          if (bestId != null) { const trust = ((o.op.get(e.id) || 0) + 100) / 200; const cur = o.op.get(bestId) || 0; this.opAdd(o, bestId, (bv - cur) * 0.3 * trust);
            const tgt = this.byId.get(bestId); if (tgt && bv < -40 && this.r() < 0.12) this.log(`${e.name}${this.ofV(e)} whispered to ${o.name} about ${tgt.name}'s ${tgt.bad.hoard >= tgt.bad.attack ? 'hoarding' : 'violence'}.`, 'social'); }
          e.act = null; } }
        else if (--a.t < -120) e.act = null;
        break; }
      case 'home': {
        if (this.moveTo(e, a.x, a.z, sp, 0.8)) { e.state = 'sleep'; e.energy = Math.min(100, e.energy + 0.25); if (!this.isNight() && this.tod < 0.7 && (!a.nap || e.energy > 80)) e.act = null; else if ((this.tick + e.id) % 50 === 0) e.act = null; }
        break; }
      case 'seekSpot': { const sp = a.sp; if (this.dayAmt() > 0.6 && this.tod < 0.7) { e.act = null; break; }
        if (sp.occ.size >= sp.cap && !sp.occ.has(e.id)) { e.act = null; a.sp.full = this.tick; break; }
        const d = dist(e.x, e.z, sp.x, sp.z); let arrived;
        if (sp.kind === 'islet' && (d < 30 && (a.swim || this.w.water[(e.z | 0) * W + (e.x | 0)] || (e.stuck > 20)))) { a.swim = true; e.swim = d > 3; const k = Math.min(0.13, d); e.x += (sp.x - e.x) / d * k; e.z += (sp.z - e.z) / d * k; e.dir = Math.atan2(sp.x - e.x, sp.z - e.z); e.walk += k; arrived = d < 1.2; }
        else arrived = this.moveTo(e, sp.x, sp.z, 0.22, 1.0);
        if ((a.t = (a.t || 0) + 1) > 1400) { e.act = null; break; }
        if (arrived && e.attackedAt && this.tick - e.attackedAt < 12 && this.nearestVamp(e, 2.2)) { /* v0.10: fangs already in — no slipping into a hiding spot mid-bite */ }
        else if (arrived) { e.swim = false; sp.occ.add(e.id); e.hidden = sp; this.knowSpot(e, sp); e.act = { type: 'hiding', sp }; e.nearMiss = null;
          if (e.exile || e.tribe == null || !this.huntLogged.has('hid' + e.id)) { this.huntLogged.add('hid' + e.id); if (e.exile || e.tribe == null || this.r() < 0.4) this.log(`${e.exile ? 'Exile ' : e.tribe != null ? 'Straggler ' : ''}${e.name} hid in the ${sp.label} in ${sp.region}${sp.occ.size > 1 ? ` (${sp.occ.size} huddled there)` : ''}.`, 'hide'); } }
        break; }
      case 'hiding': { const sp = a.sp; e.state = 'hiding'; e.energy = Math.min(100, e.energy + 0.12);
        if (!this.isNight() && this.tod > 0.25 && this.tod < 0.7) { this.leaveSpot(e);
          if (e.nearMiss) { const m = e.nearMiss; this.log(`${e.exile ? 'Exile ' : ''}${e.name} hid in the ${sp.label} in ${sp.region}; ${m.v} passed within ${NUM[m.d] || m.d} steps and never saw ${e.id % 2 ? 'her' : 'him'}.`, 'hide'); this.stats.nearMisses = (this.stats.nearMisses || 0) + 1; }
          this.stats.hidSurvived = (this.stats.hidSurvived || 0) + 1; e.nearMiss = null; e.act = null; }
        break; }
      case 'goHut': { const h = a.h; if (!tr || !tr.huts.includes(h)) { e.lockedOut = true; e.act = null; break; }
        if (this.moveTo(e, h.door.x, h.door.z, sp * (a.run ? 1.5 : 1.15), 1.6) || dist(e.x, e.z, h.door.x, h.door.z) < 2.6) {
          if (h.occ.size >= this.hutCap(h)) { e.lockedOut = true; e.act = null; if (this.isNight()) { this.stats.lockedOut = (this.stats.lockedOut || 0) + 1; if (!this.huntLogged.has('lo' + e.id)) { this.huntLogged.add('lo' + e.id); this.log(`${e.name} reached a full ${tr.name} hut and was locked out — ${tr.wall && tr.wall.done ? 'huddling by the fire' : 'looking for somewhere to hide'}.`, 'hide'); } } break; }
          if (this.isNight() && h.occ.size && this.tod > 0.84 && this.tod < 0.97 && !this.huntLogged.has('late' + tr.id)) { this.huntLogged.add('late' + tr.id); this.log(`${e.name} came running in from the dark and pounded on a ${tr.name} door until it opened.`, 'hide'); }
          this.enterHut(e, h); }
        else if ((a.t = (a.t || 0) + 1) > 900) e.act = null;
        break; }
      case 'inHut': { e.state = 'inHut'; e.energy = Math.min(100, e.energy + 0.25); if (e.hp < 100) e.hp = Math.min(100, e.hp + 0.03);
        if (!e.inHut) { e.act = null; break; }
        if (!this.isNight() && this.tod > 0.25 && this.tod < 0.7) { this.leaveHut(e); e.lockedOut = false; e.ateEve = false; }
        break; }
      case 'petition': { const T = a.tr; if (!T.alive || this.isNight()) { e.act = null; break; }
        if (!e.toldOut) e.toldOut = new Set(); if (!e.toldOut.has(T.id)) { e.toldOut.add(T.id); this.log(`Exile ${e.name} set out for ${T.name} to beg for a place among them.`, 'exile'); }
        if (this.moveTo(e, T.cx + 0.5, T.cz + 2, 0.22, 2.5) || (e.stuck > 60 && dist(e.x, e.z, T.cx, T.cz) < RING_R + 3)) {
          e.asked.add(T.id); this.stats.petitions = (this.stats.petitions || 0) + 1; const m = this.members(T); let op = 0; for (const o of m) op += o.op.get(e.id) || 0; op = m.length ? op / m.length : 0;
          const beds = T.huts.reduce((q, h) => q + this.hutCap(h), 0) - m.length, food = T.stock.food / Math.max(1, m.length);
          const reasonPen = { hoard: 30, attack: 25, abandon: 15, opener: WHISPER.REASON_PEN }[e.exReason] || 10;
          const score = 28 + op + (e.exRep || 0) * 0.35 - reasonPen + (beds > 0 ? 12 : T.wall && T.wall.done ? -4 : -14) + (food >= 3 ? 10 : food >= 1 ? 0 : -15) + (e.traits.bravery - 0.5) * 10 + this.rnd(-10, 10);
          const why = { hoard: 'a hoarder', attack: 'violent', abandon: 'one who abandons others', fired: 'a fired penguin', opener: 'the one who unbarred a door to the vampires' }[e.exReason] || 'cast out';
          if (score > 0) { this.join(e, T); e.adoptedDay = this.day; e.exile = false; e.banishing = false; e.refusedAll = false; e.home = null; this.assignHomes(T); this.stats.adopted = (this.stats.adopted || 0) + 1; e.act = null;
            this.log(`${T.name} took in exile ${e.name}${beds > 0 ? ' and gave ' + (e.id % 2 ? 'her' : 'him') + ' a bed' : ''}. ${e.name} is safe again.`, 'tribe'); }
          else { this.stats.refused = (this.stats.refused || 0) + 1; e.act = null;
            this.log(`${T.name} turned exile ${e.name} away${beds <= 0 ? ': no beds to spare' : food < 1 ? ': their stores are thin' : `; word had reached them that ${e.name} was ${why}`}.`, 'exile'); }
        } else if ((a.t = (a.t || 0) + 1) > 1500) e.act = null;
        break; }
      case 'hide': e.state = 'hide'; e.energy = Math.min(100, e.energy + 0.15); if (--a.t <= 0) e.act = null; break;
      case 'wander': if (this.moveTo(e, a.x, a.z, sp * 0.8) || --a.t <= 0) e.act = null; break;
      case 'fight': e.act = null; break; // removed in v0.10
      default: e.act = null;
    }
  }
  // ---------- Vampire AI ----------
  vampPlan() {
    if (!this.vampNight()) return;
    const vs = this.vamps().filter(v => v.hp > 38 && v.state !== 'retreat'); /* v0.12.2: hurt vampires rejoin the pack hunt at 38 hp (was 45) */ if (!vs.length) return;
    this.detectHidden(vs);
    const targets = this.thronglets().filter(e => !e.bcu && !e.inHut && !this.lyingLow(e) && !this.safeAt(e.x, e.z) && !e.hidden && !(e.swim && e.act && e.act.sp && dist(e.x, e.z, e.act.sp.x, e.act.sp.z) < 8));
    const leader = vs.find(v => v.name === 'Stefan') || vs[0];
    const np = vs.length >= 10 ? 4 : vs.length >= 7 ? 3 : vs.length >= 4 ? 2 : 1; const packs = Array.from({ length: np }, (_, k) => vs.filter((_, i) => i % np === k));
    const taken = new Set();
    const walled = this.tribes.some(t => t.alive && t.wall && t.wall.done);
    for (const [pi, pack] of packs.entries()) {
      const L = pack.includes(leader) ? leader : pack[0];
      let best = null, bs = -1e9;
      { const cur = L.assign && L.assign.type === 'hunt' && L.assign.e; if (cur && cur.alive && !cur.inHut && !cur.hidden && !this.safeAt(cur.x, cur.z) && !taken.has(cur.id) && dist(L.x, L.z, cur.x, cur.z) < 50) best = cur; }
      const siege = pi >= 1 && walled && (this.day % 2 === 0 || this.day >= 6); /* v0.14: nightly sieges from day 6 (was day 10) */
      if (!siege && !best) for (const e of targets) { if (taken.has(e.id)) continue; let nearAlly = 30; for (const o of this.ents) if (o !== e && o.alive && o.kind === 't' && dist(o.x, o.z, e.x, e.z) < nearAlly) nearAlly = dist(o.x, o.z, e.x, e.z);
        const RT = this.raid && this.raid.nk === this.nightKey() && this.isRaider(L) ? this.raid.t : null; const s = nearAlly * 1.5 + (e.exile || e.tribe == null ? 15 : 0) + (100 - e.hp) * 0.05 - dist(L.x, L.z, e.x, e.z) / 2.5 + (RT ? (dist(e.x, e.z, RT.cx, RT.cz) < 32 ? 45 : -25) : 0); if (s > bs) { bs = s; best = e; } }
      if (best) {
        taken.add(best.id);
        const ax = best.x - L.x, az = best.z - L.z, ad = Math.hypot(ax, az) || 1;
        pack.forEach((v, i) => { const side = i === 0 ? 0 : (i % 2 ? 1 : -1) * (1 + (i >> 1));
          v.assign = { type: 'hunt', e: best, fx: -az / ad * 6 * side, fz: ax / ad * 6 * side }; });
        if (!this.huntLogged.has('h' + best.id) && this.tick - (this.lastStalkLog || 0) > 150) { this.huntLogged.add('h' + best.id); this.lastStalkLog = this.tick;
          const names = pack.map(v => v.name); this.log(`${names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names.at(-1) + ' are flanking' : names[0] + ' is stalking'} ${best.exile ? 'exile ' : ''}${best.name}${this.ofV(best)} ${this.placeName(best.x, best.z)}.`, 'vamp'); }
      } else {
        // everyone is behind walls: pin the gates of the weakest village, and try to breach
        const villages = this.tribes.filter(t => t.alive && t.wall && t.wall.done && t.huts.some(h => !h.occ.size));
        const tv = villages.sort((a, b) => a.wall.level - b.wall.level || dist(a.cx, a.cz, L.x, L.z) - dist(b.cx, b.cz, L.x, L.z))[0];
        if (!tv || pi === 0) { // nobody to catch outside: circle the edge of a sleeping village, waiting for a door to open
          const vs2 = this.tribes.filter(t => t.alive && t.members.size).sort((a, b) => dist(a.cx, a.cz, L.x, L.z) - dist(b.cx, b.cz, L.x, L.z)); const tv2 = vs2[(pi + this.day) % Math.max(1, Math.min(2, vs2.length))]; if (!tv2) continue;
          pack.forEach((v, i) => { if (!v.assign || v.assign.type !== 'stalk' || v.assign.tr !== tv2) v.assign = { type: 'stalk', tr: tv2, a: this.rnd(6.28) + i * 1.3 }; });
          if (!this.huntLogged.has('st' + tv2.id)) { this.huntLogged.add('st' + tv2.id); this.log(`${pack.map(v => v.name).join(' and ')} circle${pack.length > 1 ? '' : 's'} the edge of ${tv2.name}. Every door is shut; ${pack.length > 1 ? 'they wait' : 'he waits'} for someone to step outside.`, 'vamp'); }
          continue; }
        const gates = tv.wall.cells.filter(c => c.gate);
        pack.forEach((v, i) => { const g = gates[(i * 3) % gates.length]; const ox = g.x + 0.5 - tv.cx, oz = g.z + 0.5 - tv.cz, od = Math.hypot(ox, oz);
          if (!v.assign || v.assign.type !== 'pin' || v.assign.tr !== tv) v.assign = { type: 'pin', tr: tv, g, x: g.x + 0.5 + ox / od * 2, z: g.z + 0.5 + oz / od * 2, wait: 0 }; });
        if (!this.huntLogged.has('pin' + tv.id)) { this.huntLogged.add('pin' + tv.id); this.log(`${pack.map(v => v.name).join(' and ')} pinned the gates of ${tv.name}, waiting for someone to open them.`, 'vamp'); }
      }
    }
  }
  placeName(x, z) {
    const w = this.w; for (const tr of this.tribes) if (tr.alive && dist(x, z, tr.cx, tr.cz) < RING_R + 8) return `outside the walls of ${tr.name}`;
    if (dist(x, z, w.mansion.x, w.mansion.z) < 30) return 'in the shadow of 83 Kingsway';
    for (const sp of w.spots) if (dist(x, z, sp.x, sp.z) < 4) return `by the ${sp.label} in ${sp.region}`;
    for (let r = 1; r < 5; r++) for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) { const k = ((z | 0) + dz) * W + (x | 0) + dx; if (w.water[k]) return `by the water in ${w.regionAt(x, z)}`; }
    return 'in ' + w.regionAt(x, z);
  }
  // ---------- hiding spots ----------
  knowSpot(e, sp) { if (!e.known) e.known = new Set(); if (!e.known.has(sp.id)) { e.known.add(sp.id); e.mem.push({ t: this.tick, txt: `knows the ${sp.label} in ${sp.region}` }); if (e.mem.length > 12) e.mem.shift(); } }
  learnSpots(e) {
    if ((this.tick + e.id) % 40) return;
    for (const sp of this.w.spots) if (Math.abs(sp.x - e.x) < 9 && Math.abs(sp.z - e.z) < 9) this.knowSpot(e, sp);
    // exiles share what they know
    for (const o of this.ents) { if (o === e || !o.alive || o.kind !== 't' || o.tribe != null || !o.known || dist(o.x, o.z, e.x, e.z) > 5) continue;
      const add = [...o.known].filter(id => !e.known || !e.known.has(id)); if (!add.length) continue; for (const id of add) this.knowSpot(e, this.w.spots[id]);
      this.opAdd(e, o.id, 12); this.opAdd(o, e.id, 8); const sp = this.w.spots[add[0]];
      if (!this.huntLogged.has('sh' + o.id + '-' + e.id)) { this.huntLogged.add('sh' + o.id + '-' + e.id); this.log(`${o.exile ? 'Exile ' : ''}${o.name} showed ${e.name} the ${sp.label} in ${sp.region}${add.length > 1 ? ` and ${add.length - 1} other hiding place${add.length > 2 ? 's' : ''}` : ''}.`, 'hide'); } }
  }
  pickSpot(e, maxD) {
    let best = null, bs = -1e9;
    for (const sp of this.w.spots) { if (sp.occ.size >= sp.cap || (sp.full && this.tick - sp.full < 100)) continue; const d = dist(sp.x, sp.z, e.x, e.z), known = e.known && e.known.has(sp.id); if (d > (known ? maxD * 2 : maxD)) continue;
      const s = sp.conceal * 50 - d * 0.7 + (known ? 18 : 0) - sp.occ.size * 4; if (s > bs) { bs = s; best = sp; } }
    return best;
  }
  leaveSpot(e) { if (e.hidden) e.hidden.occ.delete(e.id); e.hidden = null; }
  detectHidden(vs) {
    for (const e of this.ents) { if (!e.alive || e.kind !== 't' || !e.hidden) continue; const sp = e.hidden;
      for (const v of vs) { const d = dist(v.x, v.z, e.x, e.z), DR = 9 + 5 * this.threat(); /* v0.14: sharper ears (was 8 + 4*threat) */ if (d > DR) continue;
        const noise = 0.25 + (e.fear > 60 ? 0.45 : e.fear > 30 ? 0.2 : 0) + (sp.occ.size > 2 ? 0.15 : 0);
        const p = (1 - sp.conceal) * (1 - d / DR) * noise * (this.storm ? 0.55 : 1) * 1.6;
        if (this.r() < p) { this.leaveSpot(e); e.act = { type: 'flee', x: e.x + this.rnd(-10, 10), z: e.z + this.rnd(-10, 10), t: 25 }; this.stats.found = (this.stats.found || 0) + 1;
          this.log(`${v.name} heard ${e.fear > 60 ? 'the panicked breathing of ' : 'a rustle — '}${e.exile ? 'exile ' : ''}${e.name}, flushed from the ${sp.label} in ${sp.region}!`, 'vamp'); v.assign = { type: 'hunt', e, fx: 0, fz: 0 }; for (const o of vs) if (o !== v && !(o.assign && o.assign.type === 'hunt' && o.assign.e.alive) && dist(o.x, o.z, e.x, e.z) < 30) o.assign = { type: 'hunt', e, fx: this.rnd(-6, 6), fz: this.rnd(-6, 6) }; break; }
        if (d < 3.6 && (!e.nearMiss || d < e.nearMiss.d)) e.nearMiss = { v: v.name, d: Math.max(1, Math.round(d)) };
      } }
  }
  // v0.10 bat form: near dawn a vampire bursts into a bat and flies straight home, over terrain and walls. Bats never hunt or bite.
  batFly(v, tx, tz) { if (!v.batHome) { v.batHome = true; v.batAt = this.tick; v.assign = null; this.stats.batForms = (this.stats.batForms || 0) + 1; if (!v.batLogged || v.batLogged !== this.day) { v.batLogged = this.day; this.log(v.state === 'retreat' && this.vampNight() ? `${v.name}, wounded, burst into a bat and fled for 83 Kingsway.` : `${v.name} sensed the coming dawn and burst into a bat in a puff of smoke.`, 'vamp'); } }
    v.bat = true; const dx = tx - v.x, dz = tz - v.z, d = Math.hypot(dx, dz) || 1, k = Math.min(BAT_SPEED, d); v.x += dx / d * k; v.z += dz / d * k; v.dir = Math.atan2(dx, dz); v.walk += k; v.path = null; v.stuck = 0; return d <= BAT_SPEED; }
  unBat(v) { if (v.batHome) { v.batHome = false; v.unbatAt = this.tick; } const was = v.bat; v.bat = false; if (was && !v.inMansion && !v.hideout && !v.held && !this.exitOk(v)) this.settle(v); }
  enterMansion(v) { const D = this.doorPt(); v.matDoorDist = dist(v.x, v.z, D.x, D.z); v.inMansion = true; v.x = v.px = this.w.mansion.x; v.z = v.pz = this.w.mansion.z; this.stats.mansionEntries = (this.stats.mansionEntries || 0) + 1;
    if (this.onDoor) this.onDoor(v, v.matDoorDist); if (!v.doorLog || v.doorLog !== this.day) { v.doorLog = this.day; this.log(`${v.name} landed at the door of 83 Kingsway as a bat and slipped inside.`, 'vamp'); } }
  doorPt() { const d = this.w.mansion.door; return { x: d.x + 0.5, z: d.z + 0.5 }; }
  sunBurn(v) { if (v.batHome) { this.stats.batSunHits = (this.stats.batSunHits || 0) + 1; return false; } // bat form is sun-proof; batSunHits counts late bats (should be 0)
 if (v.name === 'Stefan') { if (!v.batHome) v.state = 'returning'; return false; } // immortal: no burn, he just hurries for shelter
    v.hp -= 0.6; if (v.hp <= 0) { this.die(v, `${v.name} was caught by the sunrise and burned to ash.`); return true; } return false; }
  fly(v, tx, tz, sp) { const dx = tx - v.x, dz = tz - v.z, d = Math.hypot(dx, dz) || 1, k = Math.min(sp, d); const nx = v.x + dx / d * k, nz = v.z + dz / d * k;
    if (this.safeAt(nx, nz) && !this.safeAt(v.x, v.z)) { v.bat = false; return this.moveTo(v, tx, tz, 0.4); }
    v.bat = true; v.x = Math.max(1, Math.min(W - 2, nx)); v.z = Math.max(1, Math.min(D - 2, nz)); v.dir = Math.atan2(dx, dz); v.walk += k; v.path = null; return d < 1; }
  updateV(v) {
    if (v.door && this.doorVamp(v)) return; /* v0.15.0 The Whisper: an unbarred door */
    if (v.raidFly && !(this.vampNight() && /flying to raid/.test(v.state))) v.raidFly = false;
    const m = this.w.mansion, tod = this.tod; let night = this.vampNight() && !(tod > 0.15 + 0.04 * this.threat() && tod < 0.5);
    if (night && tod < 0.5 && (this.tick + v.id) % 5 === 0) v.shD = this.shelterDist(v); if (night && tod < 0.5 && (0.215 - tod) * DAY < (v.shD || 0) / BAT_SPEED + 45) night = false; // far from shelter: head back early
    if (v.cool > 0) v.cool--;
    if (night && v.inMansion && v.injuredNight !== this.nightKey() && v.hp >= 45) { v.inMansion = false; const D = this.doorPt(); v.x = v.px = D.x; v.z = v.pz = D.z + 0.6; }
    if (night && (v.hideout || (v.homePlan && v.homePlan.h))) { if (v.hideout) this.log(`${v.name} slipped out of ${v.hideout.name} as dusk fell.`, 'vamp'); if (v.homePlan && v.homePlan.h) v.homePlan.h.occ.delete(v.id); this.leaveHideout(v); v.homePlan = null; }
    if (!night || v.hp < 45 || v.state === 'retreat' || v.injuredNight === this.nightKey()) {
      if (v.hp < 45 && night && v.state !== 'retreat') { v.state = 'retreat'; this.log(`${v.name}, wounded, fled back to 83 Kingsway.`, 'fight'); }
      if (night && v.hideout && v.restHide !== this.nightKey()) this.leaveHideout(v);
      if (night && v.hideout) { v.state = 'resting in ' + v.hideout.name; v.hp = Math.min(v.maxhp, v.hp + 0.15); return; }
      if (night && !v.inMansion && this.mansionFull(v)) { const h = this.hideoutFor(v); if (h) { v.state = 'retreat'; if (this.batFly(v, h.x, h.z)) { v.x = h.x; v.z = h.z; this.unBat(v); h.occ.add(v.id); v.hideout = h; v.restHide = this.nightKey(); } return; } } /* v0.12.2: mansion full, so a wounded vampire hides out instead */
      if (night && !v.inMansion) { const D = this.doorPt(); v.state = 'retreat'; if (this.batFly(v, D.x, D.z)) { v.x = D.x; v.z = D.z; this.unBat(v); this.enterMansion(v); } return; } // wounded/driven off: bat straight back inside 83 Kingsway for the night
      const shade = this.inShade(v.x, v.z), dawn = !night && this.dayAmt() > 0.02;
      // dawn plan: the mansion if reachable before the sun bites, else the nearest free hideout
      if (!night && !v.hideout && !shade && !v.homePlan) { const t = this.tod, left = Math.max(0, ((t < 0.5 ? 0.215 : 1.215) - t) * DAY), reach = left * BAT_SPEED * 0.9;
        const dm = dist(v.x, v.z, this.doorPt().x, this.doorPt().z); const h = this.hideoutFor(v); v.homePlan = (!h || (!this.mansionFull(v) && (dm <= reach || dist(v.x, v.z, h.x, h.z) > dm))) ? { m: true } : { h }; if (v.homePlan.h) { v.homePlan.h.occ.add(v.id); } }
      if (night) v.homePlan = null;
      const H = v.homePlan && v.homePlan.h;
      if (H && !v.hideout) { const d = dist(v.x, v.z, H.x, H.z); if (d > 0.6) { this.batFly(v, H.x, H.z); v.state = 'bat form, flying to ' + H.name;
          if (dawn && !v.rushLogged) { v.rushLogged = this.day; this.log(`Dawn caught ${v.name} far from 83 Kingsway — racing for ${H.name}.`, 'vamp'); }
          if (this.dayAmt() > 0.25) this.sunBurn(v); return; }
        this.unBat(v); v.hideout = H; v.x = H.x; v.z = H.z; this.log(`${v.name} crawled into ${H.name} to sleep out the day.`, 'vamp'); }
      if (v.hideout) { this.unBat(v); v.state = 'resting in ' + v.hideout.name; v.bat = false; v.hp = Math.min(v.maxhp, v.hp + 0.15); return; }
      if (v.batHome && !(v.homePlan && v.homePlan.h)) { const D = this.doorPt(); v.state = 'bat form, flying home';
        if (this.batFly(v, D.x, D.z)) { v.x = D.x; v.z = D.z; this.unBat(v); this.enterMansion(v); } return; }
      if (!night && !v.inMansion && !shade && !(v.homePlan && v.homePlan.h)) { const D = this.doorPt(); this.batFly(v, D.x, D.z); v.state = 'bat form, flying home'; if (dist(v.x, v.z, D.x, D.z) < 0.01) { this.unBat(v); this.enterMansion(v); } return; }
      if (v.inMansion) { v.bat = false; v.state = 'resting inside 83 Kingsway'; v.hp = Math.min(v.maxhp, v.hp + 0.15); return; }
      const home = dist(v.x, v.z, m.x, m.z) < 3 || (shade && !night && v.hp >= 45 && v.state !== 'retreat') || (shade && dawn);
      if (!home) { if (!night) { this.batFly(v, m.x, m.z + 4); v.state = 'bat form, flying home'; } else if (dist(v.x, v.z, m.x, m.z) > 14) this.fly(v, m.x, m.z, 1.6); else { v.bat = false; this.moveTo(v, m.x, m.z, 0.42, 1.5); }
        if (dawn && !v.rushLogged) { v.rushLogged = this.day; this.log(`Dawn caught ${v.name} out — rushing for the shadow of 83 Kingsway.`, 'vamp'); }
        if (this.dayAmt() > 0.25 && !shade) { if (this.sunBurn(v)) return; } if (!v.batHome) v.state = v.state === 'retreat' ? 'retreat' : 'returning'; }
      else { this.unBat(v); if (v.rushLogged && v.rushLogged === this.day && !v.shadeLogged) { v.shadeLogged = this.day; this.log(`${v.name} reached the mansion's shadow — safe from the sun.`, 'vamp'); }
        v.bat = false; v.state = shade && !night && dist(v.x, v.z, m.x, m.z) >= 3 ? 'loitering' : 'resting'; v.hp = Math.min(v.maxhp, v.hp + 0.15);
        if (!night && (this.tick + v.id) % 400 === 0) { const a = this.rnd(6.28), r = 4 + this.rnd(SHADE_R - 5.5); const sp = this.nearWalk(v, m.x + Math.cos(a) * r, m.z + Math.sin(a) * r, 4); v.loiter = sp && this.inShade(sp.x, sp.z) ? { x: sp.x, z: sp.z, t: this.tick } : null; } /* v0.12.1: loiter only to a walkable shaded tile, give up after 200 ticks */
        if (v.loiter && this.tick - (v.loiter.t || 0) > 200) v.loiter = null;
        if (!night && v.loiter && this.inShade(v.loiter.x, v.loiter.z)) { const ox = v.x, oz = v.z; if (this.moveTo(v, v.loiter.x, v.loiter.z, 0.12, 0.8)) v.loiter = null; if (!this.inShade(v.x, v.z)) { v.x = ox; v.z = oz; v.loiter = null; } }
        if (v.hp > v.maxhp * 0.8 && night && v.injuredNight !== this.nightKey()) v.state = 'prowl'; }
      return;
    }
    if (v.batHome) this.unBat(v);
    if (v.state === 'resting' || /^resting in/.test(v.state)) v.state = 'prowl';
    if (this.raidFlight(v)) return;
    // v0.10 opportunism: an exposed Thronglet close by beats any distant plan (pins, sieges, far targets);
    // anything wandering onto the 83 Kingsway grounds is sensed by the whole coven (up to 90 tiles)
    const onTurf = e => dist(e.x, e.z, this.w.mansion.x, this.w.mansion.z) < 34; // trespassers on the 83 Kingsway grounds are always fair game
    if (this.sated() && v.assign && v.assign.type === 'hunt' && !onTurf(v.assign.e)) { v.assign = null; if (!v.satedLog || v.satedLog !== this.nightKey()) { v.satedLog = this.nightKey(); } }
    const full = this.sated(); if ((this.tick + v.id) % 3 === 0) { const R = full ? 0 : 36 + 16 * this.threat() /* v0.14: was 30 + 14*threat (v0.13: 20 + 10*threat) — the coven scents prey from farther off */, cur = v.assign && v.assign.type === 'hunt' && v.assign.e.alive ? dist(v.x, v.z, v.assign.e.x, v.assign.e.z) : 1e9; let best = null, bsc = 1e9;
      for (const e of this.ents) { if (e.kind !== 't' || !e.alive || e.inHut || e.hidden || e.bcu) continue; /* v0.12.1: brochure recruits walking to 83 Kingsway are spared */ const d = dist(v.x, v.z, e.x, e.z), turf = cur > 8 && onTurf(e) && d < 90, crowd = this.ents.reduce((n, o) => n + (o.kind === 'v' && o !== v && o.alive && o.assign && o.assign.e === e ? 1 : 0), 0), live = e.attackedAt && this.tick - e.attackedAt < 30, sc = d + (live ? -12 : crowd * 25) - (turf ? 1000 : 0); if (crowd >= SWARM_CAP) continue; if ((d < R || turf || (live && d < 45)) && (turf || d < cur * 0.6) && sc < bsc && !this.safeAt(e.x, e.z)) { bsc = sc; best = e; } }
      if (best && !(v.assign && v.assign.e === best)) { v.assign = { type: 'hunt', e: best, fx: 0, fz: 0 }; if (best.state !== 'flee') { best.fear = Math.max(best.fear || 0, 60); } } }
    // v0.11 mansion guards: 1-3 vampires (never Stefan) patrol the 83 Kingsway grounds at night and pounce on anything that wanders in
    if (this.isGuard(v)) { const m = this.w.mansion; v.guard = true;
      if (!(v.assign && v.assign.type === 'hunt' && v.assign.e.alive && !v.assign.e.inHut && dist(v.assign.e.x, v.assign.e.z, m.x, m.z) < 55)) { let best = null, bd = 1e9;
        for (const e of this.ents) { if (e.kind !== 't' || !e.alive || e.inHut || e.hidden || e.bcu || !onTurf(e) || this.safeAt(e.x, e.z)) continue; const d = dist(v.x, v.z, e.x, e.z), crowd = this.ents.reduce((n, o) => n + (o.kind === 'v' && o !== v && o.alive && o.assign && o.assign.e === e ? 1 : 0), 0), sc = d + crowd * 12; if (sc < bd) { bd = sc; best = e; } }
        if (best) { v.assign = { type: 'hunt', e: best, fx: 0, fz: 0 }; if (!v.guardLog || this.tick - v.guardLog > 300) { v.guardLog = this.tick; this.log(`${v.name}, guarding 83 Kingsway, spotted ${best.name} on the grounds.`, 'vamp'); } }
        else { v.assign = null; v.bat = false; v.state = 'guarding 83 Kingsway'; const gi = this.guardIds.indexOf(v.id), n = this.guardIds.length, a = this.tick * 0.004 + gi * 6.283 / n, r = 13 + 2 * Math.sin(this.tick * 0.01 + gi); // v0.12.1: ring stays clear of the mansion footprint
          const px = m.x + Math.cos(a) * r, pz = m.z + Math.sin(a) * r; if (dist(v.x, v.z, px, pz) > 24) this.fly(v, px, pz, 1.4); else this.moveTo(v, px, pz, 0.35, 1.2); return; } } }
    else v.guard = false;
    const as = v.assign;
    if (as && as.type === 'hunt' && (as.e.inHut || as.e.bcu)) { v.assign = null; return; }
    if (as && as.type === 'hunt' && as.e.alive && as.e.hidden) { v.search = { x: as.e.x, z: as.e.z, t: 220, who: as.e.name }; v.assign = null; }
    if (as && as.type === 'hunt' && as.e.alive && !as.e.hidden && !this.safeAt(as.e.x, as.e.z)) {
      const e = as.e, d = dist(v.x, v.z, e.x, e.z); v.state = 'hunting';
      let tx = e.x, tz = e.z; if ((as.fx || as.fz) && d > 4) { tx += as.fx; tz += as.fz; if (dist(v.x, v.z, tx, tz) < 2.5) { as.fx = as.fz = 0; } }
      // v0.10 chase: lunge at close range, bat-hop over anything that blocks the path
      let caught = false;
      const gfast = v.guard && dist(e.x, e.z, this.w.mansion.x, this.w.mansion.z) < 55;
      if (d < (gfast ? 5 : 4.2)) { v.bat = false; const k = Math.min(d, 0.85), lx = v.x, lz = v.z; v.x += (e.x - v.x) / (d || 1) * k; v.z += (e.z - v.z) / (d || 1) * k; if (this.blockedTile(v, v.x | 0, v.z | 0)) { v.x = lx; v.z = lz; } /* v0.12.1: a lunge never ends in water/rock */ v.dir = Math.atan2(e.x - v.x, e.z - v.z); v.walk += k; v.path = null; caught = dist(v.x, v.z, e.x, e.z) < 1.3; if (!v.lunged || this.tick - v.lunged > 60) { v.lunged = this.tick; } }
      else if (d > 10 || v.stuck > 6 || v.chaseBat > 0) { if (v.stuck > 6) { v.chaseBat = 25; v.stuck = 0; } if (v.chaseBat > 0) v.chaseBat--; this.fly(v, tx, tz, d > 18 ? 1.9 + 0.4 * this.threat() : 1.1); }
      else { v.bat = false; this.moveTo(v, tx, tz, gfast ? 0.9 : 0.78 + 0.2 * this.threat() * this.ease(), 1.0); } /* v0.14: was 0.72 + 0.18 */
      if (caught && this.lyingLow(e) && (dist(e.x, e.z, this.w.mansion.x, this.w.mansion.z) >= 34 || this.tribes[e.tribe].members.size <= 2)) { v.assign = null; return; } /* v0.12.1: a village's last two are spared even near 83 Kingsway */
      if (caught && e.guardOf != null && e.alive) { if (v.name === 'Stefan') { v.assign = null; return; } if (v.cool > 0) return; v.cool = 4; if (!e.rallied) { e.rallied = this.tick; this.rally(e, v); } if (this.tick - e.rallied < 25 && e.fear < 99) { const near = this.ents.filter(o => o.kind === 'v' && o !== v && o.alive && o.assign && o.assign.e === e && dist(o.x, o.z, e.x, e.z) < 7); if (near.length && near.some(o => dist(o.x, o.z, e.x, e.z) > 2.5)) return; } e.rallied = 0; const sw = this.ents.filter(o => o.kind === 'v' && o.alive && o !== v && !o.batHome && o.assign && o.assign.e === e && dist(o.x, o.z, e.x, e.z) < 7); const allies = this.ents.filter(o => o.kind === 't' && o !== e && o.alive && o.guardOf === e.guardOf && dist(o.x, o.z, e.x, e.z) < 6).length; this.resolveGuard(e, [v, ...sw], allies); return; }
      if (caught) {
        if (v.cool > 0) return; const tf = onTurf(e); v.cool = tf ? 3 : 3; // on 83 Kingsway's own grounds the coven is at its deadliest
        e.hp -= (BITE + 30 * this.threat()) * (0.5 + 0.5 * this.ease()) /* v0.14: was 46 + 24*threat */ * (tf ? 1.7 : 1); e.fear = 100; e.attackedBy = v.name; e.attackedAt = this.tick; this.stats.attacks++;
        const pack = this.vamps().filter(o => dist(o.x, o.z, e.x, e.z) < 5);
        if (!this.huntLogged.has('a' + e.id)) { this.huntLogged.add('a' + e.id); this.log(pack.length > 1 ? `${pack.map(o => o.name).join(' and ')} cornered ${e.exile ? 'exile ' : ''}${e.name}${this.ofV(e)} ${this.placeName(e.x, e.z)}.` : `${v.name} sank fangs into ${e.exile ? 'exile ' : ''}${e.name}${this.ofV(e)} ${this.placeName(e.x, e.z)}.`, 'vamp'); }
        if (e.hp <= 0) { this.die(e, `${e.name}${e.exile ? ', the exile,' : this.ofV(e)} was drained by ${v.name}.`, v);
          if (this.r() < (this.thronglets().length > 30 ? 0.35 : 0.1) && this.vamps().length < VAMP_CAP) { const nv = this.spawnVampire(e.x, e.z, e.name + ' the Turned', true); nv.state = 'prowl'; this.stats.turned++; this.log(`${e.name}${this.ofV(e)} rose again with red eyes — ${nv.name} now hunts with Stefan.`, 'vamp'); }
          v.assign = null; }
      }
      return;
    }
    if (as && as.type === 'stalk') { const T = as.tr; v.state = 'stalking'; as.a += 0.004; const R = RING_R + 4.5, tx = T.cx + Math.cos(as.a) * R, tz = T.cz + Math.sin(as.a) * R;
      if (dist(v.x, v.z, tx, tz) > 18) this.fly(v, tx, tz, 1.0); else { v.bat = false; if (this.moveTo(v, tx, tz, 0.22, 1.5)) as.a += 0.05; }
      return; }
    if (as && as.type === 'pin') {
      v.state = 'pinning';
      const g = as.g, k = g.z * W + g.x, gate = this.w.gates.get(k);
      if (gate && gate.open > 0 && dist(v.x, v.z, g.x + .5, g.z + .5) < 4) { this.moveTo(v, as.tr.cx, as.tr.cz, 0.34, 1); if (!as.slipped) { as.slipped = true; as.tr.wall.breached = true; this.log(`A gate of ${as.tr.name} swung open — ${v.name} slipped inside the walls!`, 'vamp'); } return; }
      if (as.slipped && this.insideRing(as.tr, v.x, v.z)) { v.assign = null; return; }
      if (this.moveTo(v, as.x, as.z, 0.3, 1.2)) {
        if (++as.wait > Math.max(20, 70 - 50 * this.threat())) { // breach: tear at the nearest wall block
          let best = null, bd = 4; const gatesOk = this.day >= 3; for (const c of as.tr.wall.cells) { if (c.gate && !gatesOk) continue; const d = dist(c.x + .5, c.z + .5, v.x, v.z); if (d < bd) { bd = d; best = c; } }
          if (best && v.cool <= 0) { v.cool = Math.round((as.tr.wall.level >= 2 ? 40 : 22) * (1 - 0.5 * this.threat())); if (best.gate) { this.stats.gateHits = (this.stats.gateHits || 0) + 1; if (!as.gateLogged) { as.gateLogged = true; this.log(`${v.name} is battering the gate of ${as.tr.name}!`, 'vamp'); } } const gy = this.w.ground[best.z * W + best.x]; for (let y = gy + 3; y >= gy; y--) { if (this.w.get(best.x, y, best.z)) { this.w.set(best.x, y, best.z, 0); break; } }
            if (this.w.stack[best.z * W + best.x] <= 1 && !as.tr.wall.breached) { as.tr.wall.breached = true; this.stats.breaches++; this.log(`${v.name} tore a breach in the ${as.tr.name} wall!`, 'vamp'); v.assign = null; } }
        }
      }
      return;
    }
    v.state = 'prowl';
    if (v.search && v.search.t-- > 0) { v.state = 'searching'; const S = v.search; if (!v.prowl || dist(v.x, v.z, v.prowl.x, v.prowl.z) < 1.5 || this.tick % 60 === 0) v.prowl = { x: S.x + this.rnd(-5, 5), z: S.z + this.rnd(-5, 5) };
      if (!S.logged && dist(v.x, v.z, S.x, S.z) < 6) { S.logged = true; this.log(`${v.name} circles ${this.placeName(S.x, S.z)}, sniffing for ${S.who}.`, 'vamp'); }
      this.moveTo(v, v.prowl.x, v.prowl.z, 0.24); return; }
    if (!v.prowl || dist(v.x, v.z, v.prowl.x, v.prowl.z) < 2 || this.tick % 300 === 0) v.prowl = { x: Math.max(20, Math.min(W - 20, m.x + this.rnd(-170, 170))), z: Math.max(20, Math.min(D - 20, m.z + this.rnd(-170, 170))) };
    if (dist(v.x, v.z, v.prowl.x, v.prowl.z) > 25) this.fly(v, v.prowl.x, v.prowl.z, 0.9); else { v.bat = false; this.moveTo(v, v.prowl.x, v.prowl.z, 0.26); }
  }
  // ---------- god tools ----------
  // ---------- v0.12: player trading (optional, tap a village → Trade) ----------
  playerStock() { if (!this.pstock) this.pstock = { food: 24, wood: 24, stone: 24, reed: 24 }; return this.pstock; }
  tradeOffers(tr) { // 1–2 clear offers; rates damped by scarcity, clamped 1:2 … 2:1, floors/caps respected, day only
    if (!tr || !tr.alive || tr.outcasts || this.isNight() || this.tod < 0.24 || this.tod > 0.7) return [];
    if (tr.pTradeDay === this.day && (tr.pTradeN || 0) >= 2) return []; const nd = this.tradeNeeds(tr), P = this.playerStock(), out = [];
    const ks = ['food', 'wood', 'stone', 'reed'], wants = ks.filter(k => nd[k].low && nd[k].room >= 3).sort((a, b) => tr.stock[a] / (nd[a].room + tr.stock[a]) - tr.stock[b] / (nd[b].room + tr.stock[b]));
    const gives = ks.filter(k => nd[k].spare >= 3).sort((a, b) => nd[b].spare - nd[a].spare);
    for (const w of wants) for (const g of gives) { if (w === g || out.length >= 2 || out.some(o => o.give.k === g || o.get.k === w)) continue;
      const scarce = Math.max(0.5, Math.min(2, (nd[g].spare + 3) / Math.max(3, nd[w].room * 0.4))); // more spare/greater need → better rate, clamped
      const pay = Math.min(6, P[w], nd[w].room); if (pay < 2) continue; const get = Math.max(1, Math.min(nd[g].spare, Math.round(pay * scarce), 10)); out.push({ tr: tr.id, give: { k: w, n: pay }, get: { k: g, n: get } }); }
    if (!out.length && P.food >= 3 && nd.food.room >= 3) { const g = gives[0]; if (g && g !== 'food') out.push({ tr: tr.id, give: { k: 'food', n: 3 }, get: { k: g, n: Math.min(3, nd[g].spare) } }); }
    return out; }
  playerTrade(o) { const tr = this.tribes[o.tr], P = this.playerStock(); const fresh = this.tradeOffers(tr).find(x => x.give.k === o.give.k && x.get.k === o.get.k); if (!fresh || P[fresh.give.k] < fresh.give.n) return false;
    P[fresh.give.k] -= fresh.give.n; tr.stock[fresh.give.k] += fresh.give.n; tr.stock[fresh.get.k] -= fresh.get.n; P[fresh.get.k] = Math.min(99, P[fresh.get.k] + fresh.get.n);
    if (tr.pTradeDay === this.day) tr.pTradeN = (tr.pTradeN || 0) + 1; else { tr.pTradeDay = this.day; tr.pTradeN = 1; }
    this.pstatsTrade = this.pstatsTrade || { n: 0, goods: 0 }; this.pstatsTrade.n++; this.pstatsTrade.goods += fresh.give.n + fresh.get.n;
    this.log(`You traded ${fresh.give.n} ${fresh.give.k} to ${tr.name} for ${fresh.get.n} ${fresh.get.k}.`, 'trade'); return fresh; }
  playerAutoTrade() { for (const tr of this.tribes) { const o = this.tradeOffers(tr)[0]; if (o) this.playerTrade(o); } } // test/demo helper
  // ---------- v0.12: pick up & drop anything that moves ----------
  canGrab(e) { return !!(e && e.alive && ['t', 'v', 'p', 'm'].includes(e.kind) && !e.held); }
  grab(e) { if (!this.canGrab(e)) return null;
    if (e.inHut) { e.inHut.occ.delete(e.id); e.x = e.inHut.door.x; e.z = e.inHut.door.z; e.inHut = null; }
    if (e.hidden) this.leaveSpot(e); if (e.hideout) this.leaveHideout(e); if (e.homePlan && e.homePlan.h) e.homePlan.h.occ.delete(e.id);
    if (e.inMansion) { const D = this.doorPt(); e.inMansion = false; e.x = D.x; e.z = D.z + 0.6; }
    e.heldFrom = { x: e.x, z: e.z, wasBat: !!(e.bat || e.batHome) }; e.held = true; e.bat = false; e.raidFly = false; e.path = null; e.act = null; if (e.kind === 'v') { e.assign = null; if (e.batHome) this.unBat(e); }
    if (!Number.isFinite(e.x) || !Number.isFinite(e.z)) { e.x = this.w.mansion.x; e.z = this.w.mansion.z + 4; }
    this.gstatsGrab = this.gstatsGrab || { grabs: 0, drops: 0, snapped: 0 }; this.gstatsGrab.grabs++; return e; }
  carry(e, x, z) { if (!e || !e.held || !Number.isFinite(x) || !Number.isFinite(z)) return; e.x = e.px = Math.max(1, Math.min(W - 2, x)); e.z = e.pz = Math.max(1, Math.min(D - 2, z)); }
  validDrop(e, x, z) { const w = this.w; if (!w.inb(x, z) || x < 1 || z < 1 || x > W - 2 || z > D - 2) return false; const k = z * W + x; if (w.water[k] || w.gates.has(k)) return false;
    if (w.stack[k] > 0 && !(w.rubble && w.rubble[k] && w.stack[k] <= 3)) return false; // walls, huts, trees, the mansion: never land inside
    const m = w.mansion; if (Math.abs(x + 0.5 - m.x) < 8 && Math.abs(z + 0.5 - m.z) < 7) return false;
    for (const tr of this.tribes) for (const h of tr.huts) if (Math.abs(x - h.x) <= 1 && Math.abs(z - h.z) <= 1) return false; return true; }
  snapDrop(e, x, z) { x = Number.isFinite(x) ? x : this.w.mansion.x; z = Number.isFinite(z) ? z : this.w.mansion.z + 6; let X = Math.max(1, Math.min(W - 2, x | 0)), Z = Math.max(1, Math.min(D - 2, z | 0));
    if (this.validDrop(e, X, Z)) return { x: X + 0.5, z: Z + 0.5, snapped: Math.abs(X + 0.5 - x) > 0.75 || Math.abs(Z + 0.5 - z) > 0.75 };
    for (let r = 1; r < 140; r++) { let best = null, bd = 1e9; for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) { if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue; const a = X + dx, b = Z + dz; if (!this.validDrop(e, a, b)) continue; const d = dx * dx + dz * dz; if (d < bd) { bd = d; best = { x: a + 0.5, z: b + 0.5, snapped: true }; } } if (best) return best; }
    const m = this.w.mansion; return { x: m.x, z: m.z + 9, snapped: true }; }
  drop(e, x, z, quiet) { if (!e || !e.held) return null; const p = this.snapDrop(e, x, z); e.held = false; e.x = e.px = p.x; e.z = e.pz = p.z; e.y = this.standY(e.x | 0, e.z | 0);
    e.path = null; e.act = null; e.stuck = 0; e.pathCool = 0; e.fear = Math.min(100, (e.fear || 0) + (e.kind === 't' ? 30 : 0)); if (e.state && /flying|bat/.test(e.state)) e.state = 'idle';
    this.gstatsGrab.drops++; if (p.snapped) this.gstatsGrab.snapped++;
    if (e.kind === 't') { // re-home: a loner dropped inside a living village is taken in; everyone else will walk home
      const tr = this.tribes.find(t => t.alive && !t.outcasts && dist(e.x, e.z, t.cx, t.cz) < RING_R + 2); if (tr && e.tribe == null && !e.exile) { this.join(e, tr); this.assignHomes(tr); this.log(`${tr.name} took in ${e.name}, who dropped out of the sky into their village.`, 'tribe'); }
      if (e.trade) { const T = e.trade, A = this.tribes[T.from]; if (A && T.leg === 'home' && T.get && T.get.n && T.lead) { /* still carrying goods: keep the trip, just replan */ } } }
    if (e.kind === 'v') { e.assign = null; e.homePlan = null; e.shD = this.shelterDist(e); if (!this.vampNight() && this.inShade(e.x, e.z)) e.state = 'returning'; } // sun rules unchanged: shade only near the mansion
    if (!quiet) { const m = this.w.mansion, v = this.tribes.find(t => t.alive && !t.outcasts && dist(e.x, e.z, t.cx, t.cz) < RING_R + 8), to = v ? v.name : dist(e.x, e.z, m.x, m.z) < 30 ? '83 Kingsway' : this.w.regionAt(e.x, e.z).replace(/^the /, 'the ');
      this.log(`You carried ${e.name} to ${to}${p.snapped ? ' (set down on the nearest solid ground)' : ''}.`, 'god'); }
    return p; }
  godPenguin(x, z) { if (this.penguins().length >= BEDROOMS) { this.log(`Every bedroom at 83 Kingsway is full — no room for another penguin.`, 'god'); return null; } const p = this.spawnPenguin(x, z); this.log(`A god placed a penguin, ${p.name}, ${this.placeName(x, z)}.`, 'god'); return p; }
  // ---------- v0.13: pick up & move resource nodes (god's hand for map assets, not just creatures) ----------
  nodeBlock(n) { return n.type === 'berry' ? B.BERRY : n.type === 'nut' ? B.NUTLEAF : n.type === 'reed' ? B.REED : n.type === 'stone' ? B.STONE : B.LOG; }
  canGrabNode(n) { return !!(n && !n.held && !n.tree && !n.dead && n.amt > 0 && ['berry', 'nut', 'reed', 'stone', 'wood'].includes(n.type)); }
  grabNode(n) { if (!this.canGrabNode(n)) return null; n.ox = n.x; n.oz = n.z; n.heldAmt = n.amt; n.amt = 0; n.held = true; n.timer = 0;
    for (const [x, y, z] of n.blocks) this.w.set(x, y, z, 0);
    this.gstatsNode = this.gstatsNode || { grabs: 0, drops: 0 }; this.gstatsNode.grabs++; return n; }
  carryNode(n, x, z) { if (!n || !n.held || !Number.isFinite(x) || !Number.isFinite(z)) return; n.x = Math.max(1, Math.min(W - 2, x)); n.z = Math.max(1, Math.min(D - 2, z)); }
  dropNode(n, x, z) { if (!n || !n.held) return null; const w = this.w; let X = Math.max(1, Math.min(W - 2, x | 0)), Z = Math.max(1, Math.min(D - 2, z | 0));
    const okAt = (a, b) => { if (!w.inb(a, b)) return false; const k = b * W + a; if (w.water[k] || w.gates.has(k) || w.stack[k] > 0) return false; const m = w.mansion; if (Math.abs(a + 0.5 - m.x) < 8 && Math.abs(b + 0.5 - m.z) < 7) return false; return true; };
    if (!okAt(X, Z)) { let found = null; for (let r = 1; r < 60 && !found; r++) for (let dz = -r; dz <= r && !found; dz++) for (let dx = -r; dx <= r; dx++) { if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue; if (okAt(X + dx, Z + dz)) { found = [X + dx, Z + dz]; break; } }
      if (found) { X = found[0]; Z = found[1]; } else { X = Math.max(1, Math.min(W - 2, n.ox | 0)); Z = Math.max(1, Math.min(D - 2, n.oz | 0)); } }
    const g = w.top(X, Z), b = this.nodeBlock(n); w.set(X, g, Z, b); n.blocks = [[X, g, Z]]; w.nodeAt.delete((n.oz | 0) * W + (n.ox | 0)); w.nodeAt.set(Z * W + X, n); n.x = X; n.z = Z; n.amt = n.heldAmt || 1; n.heldAmt = 0; n.held = false; n.timer = 0; n.dead = false;
    this.gstatsNode.drops++; this.log(`You moved ${n.type === 'berry' ? 'a berry bush' : n.type === 'nut' ? 'a nut cache' : n.type === 'reed' ? 'a reed bed' : n.type === 'stone' ? 'a stone pile' : 'a log pile'} to ${this.placeName(X, Z)}.`, 'god'); return { x: X + 0.5, z: Z + 0.5 }; }
  godDrop(type, x, z) {
    const w = this.w; x |= 0; z |= 0; if (!w.inb(x, z) || w.water[z * W + x]) return false;
    const g = w.top(x, z); let blocks = [];
    if (type === 'berry') { w.set(x, g, z, B.BERRY); blocks = [[x, g, z]]; w.addNode('berry', x, z, 10, blocks, { regrow: 700 }); }
    else if (type === 'nut') { w.set(x, g, z, B.NUTLEAF); blocks = [[x, g, z]]; w.addNode('nut', x, z, 10, blocks, { regrow: 0, pile: true }); }
    else if (type === 'reed') { w.set(x, g, z, B.REED); blocks = [[x, g, z]]; w.addNode('reed', x, z, 6, blocks, { regrow: 500 }); }
    else if (type === 'stone') { w.set(x, g, z, B.STONE); blocks = [[x, g, z]]; w.addNode('stone', x, z, 12, blocks); }
    else if (type === 'wood') { w.set(x, g, z, B.LOG); blocks = [[x, g, z]]; w.addNode('wood', x, z, 10, blocks); }
    this.log(`A god's hand dropped ${type === 'berry' ? 'berries' : type === 'nut' ? 'nuts' : type === 'reed' ? 'reeds' : type} ${this.placeName(x, z)}.`, 'god');
    return true;
  }
  godVampire(x, z) { const m = this.w.mansion; if (this.vamps().length >= VAMP_CAP) { this.log(`Every vampire room at 83 Kingsway is taken — no room for another vampire.`, 'god'); return null; }
    if (x == null || !this.w.inb(x | 0, z | 0) || this.w.water[(z | 0) * W + (x | 0)]) { x = m.x + this.rnd(-2, 2); z = m.z + this.rnd(-2, 2); }
    const v = this.spawnVampire(x, z); v.godMade = true; v.state = this.isNight() ? 'prowl' : 'returning'; v.alert = this.tick;
    this.log(`A god summoned a vampire, ${v.name}, ${this.placeName(x, z)}. ${v.name} takes a room at 83 Kingsway beside Stefan.`, 'god'); return v; }
  godSpawn(x, z) { const e = this.spawnThronglet(x, z); this.log(`A god placed a new Thronglet, ${e.name}, ${this.placeName(x, z)}.`, 'god'); return e; }
}

Object.assign(Sim.prototype, PenguinMixin, DisasterMixin, WhisperMixin);
