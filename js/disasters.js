// Dark Forest v0.14.2 — amplified storm/volcano wall damage + god-mode Wreck village (2026-11-20):
//  * new settlements: when a village fills up, settlers found a new village somewhere random on the map; every new
//    village gets a tribe name and the same label as the original 8 (minimap + close-up), with a pop-in when it appears
//  * a minimum of 8 villages: if villages are lost, a big village sends settlers to refound one
//  * Mount Cinderwrath erupts now and then (warning first, then the eruption): villages in its shadow pack up and
//    evacuate to a safe village, then go home when the ash settles
//  * storms: hurricanes along the coast, tornadoes inland, plus volcano lava bombs. They wreck village walls and buildings in range
//    (most/all wall segments, and the huts inside); the village stays exposed for a vulnerable window, then the Thronglets rush to repair
// Everything here is drawn procedurally by render2d.js (no new art files).
import { W, D, B, RG } from './world.js';
import { REPAIR_DUSK } from './sim.js';
const DAYT = 1200, RING_R = 11;
const dist = (a, b, c, d) => Math.hypot(a - c, b - d);
export const MIN_VILLAGES = 8, MAX_VILLAGES = 14, EXTRA_CAP = 12; // extras bud off sporadically up to 12; outcast camps can push the total a little higher
export const ERUPT = { WARN: 160, ERUPT: 720, CLEAR: 320 };
export const GOD_COOL = 150; // v0.14.1 God-menu disaster buttons: ~15 s at 1x after a god-made disaster starts or ends before that button works again (no spamming)
export const COAST_MAX = 60, INLAND_MIN = 80; // tiles from the sea: hurricanes only hit villages this close to the coast, tornadoes only ones this far inland
export const STORM = { WARN: 120, tornado: 500, hurricane: 800 }; // v0.14.5: slower, longer crossings so you can watch them travel (~50 s tornado / ~80 s hurricane at 1x); repairs still pause at dusk
// v0.14.2 tunable damage: R = smash radius in tiles (village palisade is RING_R=11). pr = chance each in-range segment is hit.
// nb = blocks knocked off a segment (walls are 2–3 high, so 3 flattens a cell). cap is a safety ceiling, not a target.
// VULN.DELAY = ticks the village stays exposed after the first hit before the repair rush can start (360 ticks = 36s at 1x / 0.30 day).
export const STORM_DMG = {
  tornado:   { R: 22, pr: 1.00, nb: 3, cap: 999 },
  hurricane: { R: 64, pr: 0.95, nb: 3, cap: 999 }, // v0.14.5: R 40 -> 64, a huge system (about a quarter of the map across)
  volcano:   { prNear: 1.00, prFar: 0.90, nbNear: 3, nbFar: 2, extraR: 8 },
  wreck:     { R: 24, pr: 1.00, nb: 3, cap: 999 }, // god-mode Wreck village — guaranteed full-ring smash
};
export const VULN = { DELAY: 360 };
const NAME_A = ['Ash', 'Bramble', 'Cedar', 'Dew', 'Elm', 'Fox', 'Gorse', 'Heather', 'Ivy', 'Kestrel', 'Linden', 'Maple', 'Nettle', 'Otter', 'Pine', 'Quill', 'Reed', 'Sage', 'Thistle', 'Umber', 'Vale', 'Wren', 'Yarrow', 'Moss', 'Rowan', 'Hazel'];
const NAME_B = ['brook', 'croft', 'dale', 'fold', 'gate', 'haven', 'hollow', 'hurst', 'lea', 'mere', 'moor', 'ridge', 'stead', 'thorpe', 'wick', 'wold', 'ford', 'glen', 'combe', 'den'];

export const DisasterMixin = {
  // ---------- names / events ----------
  tribeName(i) { const used = new Set(this.tribes.map(t => t.name)); if (i < this.villageNames.length && !used.has(this.villageNames[i])) return this.villageNames[i];
    for (const n of this.villageNames) if (!used.has(n)) return n; // unused names left in the shuffled pool
    for (let k = 0; k < 400; k++) { const n = NAME_A[(this.r() * NAME_A.length) | 0] + NAME_B[(this.r() * NAME_B.length) | 0]; if (!used.has(n)) return n; }
    return 'Newhaven ' + i; },
  emit(kind, text, x, z) { const ev = { kind, text, x, z, tick: this.tick }; (this.events || (this.events = [])).push(ev); if (this.events.length > 40) this.events.shift(); if (this.onEvent) this.onEvent(ev); return ev; },
  villages() { return this.tribes.filter(t => t.alive && t.members.size > 0); },
  beds(t) { return t.huts.reduce((a, h) => a + this.hutCap(h), 0); },
  dayTick(day, tod) { return (Math.floor(day) - 1) * DAYT + Math.round(tod * DAYT); },
  // ---------- settlements ----------
  settlePlan() { if (this.day < 2) return; const vil = this.villages(); if (vil.length >= MAX_VILLAGES) return;
    const ok = t => t.alive && !t.outcasts && t.evacuated == null && t.members.size >= 12;
    let donor = null, why = null;
    if (vil.length < MIN_VILLAGES) { donor = this.tribes.filter(ok).sort((a, b) => b.members.size - a.members.size)[0]; why = 'min'; }
    if (!donor && vil.length < EXTRA_CAP) { const full = this.tribes.filter(t => ok(t) && t.huts.length >= 4 && t.members.size >= this.beds(t)); if (full.length && this.r() < 0.3) { donor = full[(this.r() * full.length) | 0]; why = 'full'; } } // a village with every bed taken sometimes buds off a new one
    if (donor) this.foundSettlement(donor, why === 'min' ? 5 : 6, why); },
  settleSite() { for (let k = 0; k < 6; k++) { const s = this.findSite(null, 999); if (!s) continue; if (this.erupt && dist(s.x, s.z, this.erupt.x, this.erupt.z) < this.erupt.R) continue; return s; } return null; },
  foundSettlement(from, n, why) { const site = this.settleSite(); if (!site) return null;
    const go = this.members(from).filter(e => e.kind === 't' && !e.bcu && !e.trade && !e.evac && !e.held && e.guardOf == null && e.id !== from.chief && e.hp > 60).sort((a, b) => b.traits.bravery - a.traits.bravery).slice(0, n);
    if (go.length < 3) return null;
    const tr = this.foundTribe(site.x, site.z, null); tr.settledFrom = from.id;
    for (const k of ['food', 'wood', 'stone']) { const g = Math.max(0, Math.min(Math.floor(from.stock[k] * 0.3), k === 'food' ? 14 : 10)); from.stock[k] -= g; tr.stock[k] += g; }
    for (const e of go) { if (e.inHut) this.leaveHut(e); if (e.hidden) this.leaveSpot(e); e.home = null; e.act = null; e.path = null; this.join(e, tr); }
    tr.chief = go[0].id; this.assignHomes(from); this.assignHomes(tr); this.stats.settlements = (this.stats.settlements || 0) + 1;
    this.log(`🏕 ${go.map(e => e.name).join(', ')} left ${from.name}${why === 'full' ? ', which had run out of room,' : ''} and founded a new village, ${tr.name}, in ${this.w.regionAt(site.x, site.z)}.`, 'tribe');
    this.emit('settle', `🏕 New settlement: ${tr.name}`, tr.cx, tr.cz); return tr; },
  // ---------- scheduler ----------
  disasterTick() {
    if (this.nextEruption == null) { this.nextEruption = this.dayTick(3 + Math.floor(this.r() * 3), 0.3 + this.r() * 0.12); this.nextStorm = this.tick + 140 + Math.floor(this.r() * 100); if (Math.abs(this.nextStorm - this.nextEruption) < DAYT * 0.6) this.nextStorm += DAYT; }
    if (!this.erupt && this.tick >= this.nextEruption) { if (this.wx || this.tod > 0.5) this.nextEruption = this.dayTick(this.day + 1, 0.3 + this.r() * 0.12); else this.startEruption(); } // daytime only, so the evacuation is readable
    if (!this.wx && !this.stormArmed && this.tick >= this.nextStorm) { /* v0.15.0: never start a natural storm while the player is aiming one */ if (this.erupt || this.tod > 0.5) this.nextStorm = this.dayTick(this.day + 1, 0.24 + this.r() * 0.1); else this.startStorm(); }
    if (this.erupt) this.eruptTick();
    if (this.wx) this.stormTick();
    this.repairDueTick(); },
  // ---------- volcano ----------
  hostFor(x, z, E, not) { const vs = this.villages().filter(t => t !== not && t.evacuated == null && dist(t.cx, t.cz, E.x, E.z) > E.R + 6);
    if (!vs.length) return null; return vs.sort((a, b) => (dist(a.cx, a.cz, x, z) - (a.wall && a.wall.done ? 45 : 0)) - (dist(b.cx, b.cz, x, z) - (b.wall && b.wall.done ? 45 : 0)))[0]; },
  startEruption() { const V = this.w.volcano, vil = this.villages(); const near = vil.map(t => dist(t.cx, t.cz, V.x, V.z)).sort((a, b) => a - b)[0] ?? 140;
    const R = Math.round(Math.max(110, Math.min(175, near + 12)));
    const E = this.erupt = { phase: 'warn', start: this.tick, R, x: V.x, z: V.z, evac: [], n: 0 }; this.stats.eruptions = (this.stats.eruptions || 0) + 1; this.volcanoWarn = true;
    this.log(`⚠ The ground shakes under Mount Cinderwrath and its smoke turns black. Everyone in its shadow must leave — now!`, 'disaster');
    this.emit('erupt-warn', '⚠ Mount Cinderwrath is rumbling — villages nearby are evacuating', V.x, V.z);
    for (const tr of vil) if (dist(tr.cx, tr.cz, V.x, V.z) < R) { const h = this.hostFor(tr.cx, tr.cz, E, tr); tr.evacuated = h ? h.id : -1; E.evac.push(tr.id);
      this.log(`🎒 ${tr.name} packs up and flees Mount Cinderwrath${h ? ` for the safety of ${h.name}` : ''}.`, 'disaster'); }
    for (const e of this.thronglets()) { if (e.bcu || e.held) continue; const tr = e.tribe != null ? this.tribes[e.tribe] : null;
      const mine = tr && E.evac.includes(tr.id), inZone = dist(e.x, e.z, V.x, V.z) < R; if (!mine && !inZone) continue;
      const host = mine && tr.evacuated >= 0 ? this.tribes[tr.evacuated] : this.hostFor(e.x, e.z, E, tr); if (!host) continue;
      if (e.inHut) this.leaveHut(e); if (e.hidden) this.leaveSpot(e);
      if (e.trade) { const T = e.trade, A = this.tribes[T.from], c = T.leg === 'go' ? T.give : T.get; if (A && c && c.n) A.stock[c.k] = (A.stock[c.k] || 0) + c.n; e.trade = null; }
      e.evac = { host: host.id, a: this.r() * 6.283, r: 3 + this.r() * 5, since: this.tick }; e.act = null; e.path = null; E.n++; this.stats.evacuations = (this.stats.evacuations || 0) + 1; } },
  eruptTick() { const E = this.erupt, el = this.tick - E.start;
    if (E.phase === 'warn' && el >= ERUPT.WARN) { E.phase = 'erupt'; this.volcanoErupt = true; this.volcanoWarn = false;
      this.log(`🌋 Mount Cinderwrath ERUPTS! Lava bombs and ash rain down on everything in its shadow.`, 'disaster'); this.emit('erupt', '🌋 Mount Cinderwrath is erupting!', E.x, E.z);
      for (const id of E.evac) { const tr = this.tribes[id]; if (!tr || !tr.alive) continue; for (const f of tr.farms) if (f.stage >= 0) { f.stage = -1; f.timer = 0; this.setCrop(f); }
        }
      const Vcfg = STORM_DMG.volcano;
      for (const tr of this.villages()) { const d = dist(tr.cx, tr.cz, E.x, E.z), R = E.R + Vcfg.extraR; if (d > R) continue;
        const pr = d <= E.R ? Vcfg.prNear : Vcfg.prFar * Math.max(0, 1 - (d - E.R) / Vcfg.extraR), nb = d <= E.R ? Vcfg.nbNear : Vcfg.nbFar;
        const n = this.smashWalls(tr, 'lava bombs', tr.cx, tr.cz, RING_R + 4, pr, nb);
        const b = this.smashBuildings(tr, 'lava bombs', tr.cx, tr.cz, RING_R + 4, pr);
        if (n || b) this.log(`Lava bombs smashed ${n ? n + ' gap' + (n > 1 ? 's' : '') + ' in the walls' : ''}${n && b ? ' and ' : ''}${b ? 'flattened ' + b + ' hut' + (b > 1 ? 's' : '') : ''} of ${tr.name}${E.evac.includes(tr.id) ? ' and buried its fields in ash' : ''}.`, 'disaster'); } }
    if (E.phase === 'erupt') { this.volcanoErupt = true;
      if (this.tick % 5 === 0) for (const e of this.thronglets()) { if (e.evac || e.inHut || e.held || e.bcu) continue; if (dist(e.x, e.z, E.x, E.z) < E.R * 0.45) { e.fear = 100; e.hp -= 1.2; if (e.hp <= 0) this.die(e, `${e.name}${this.ofV(e)} was buried in ash on the slopes of Mount Cinderwrath.`); } }
      if (el >= ERUPT.WARN + ERUPT.ERUPT) { E.phase = 'clear'; this.volcanoErupt = false; this.log(`The eruption is dying down. Ash drifts over the ${E.evac.length ? 'empty villages' : 'slopes'} as the lava cools.`, 'disaster'); } }
    if (E.phase === 'clear' && el >= ERUPT.WARN + ERUPT.ERUPT + ERUPT.CLEAR) this.endEruption(); },
  endEruption() { const E = this.erupt; if (!E) return; let n = 0;
    for (const e of this.ents) if (e.evac) { e.evac = null; e.pack = false; e.act = null; e.path = null; n++; }
    const names = []; for (const id of E.evac) { const tr = this.tribes[id]; if (!tr) continue; tr.evacuated = null; if (tr.alive && tr.members.size) { names.push(tr.name); if (tr.dmgCause && (tr.vulnerableUntil || 0) <= this.tick) this.queueRepair(tr, tr.dmgCause); } }
    if (names.length || n) { this.log(`🏠 The ash has settled. ${names.length ? names.join(' and ') + ' head' + (names.length > 1 ? '' : 's') + ' home' : n + ' evacuees head home'} to rebuild.`, 'disaster'); this.emit('erupt-end', `🏠 The ash has settled — ${names.length ? names.join(', ') : 'evacuees'} going home`, E.x, E.z); }
    if (E.god) (this.godCool || (this.godCool = {})).volcano = this.tick + GOD_COOL;
    this.erupt = null; this.volcanoErupt = false; this.volcanoWarn = false;
    this.nextEruption = this.dayTick(this.day + 6 + Math.floor(this.r() * 4), 0.3 + this.r() * 0.12); },
  updateEvac(e) { const H = this.tribes[e.evac.host]; if (!this.erupt || !H || !H.alive) { e.evac = null; e.pack = false; return false; }
    if (e.hunger > 55) { if (this.invFood(e) > 0) { this.takeFood(e); e.hunger = Math.max(0, e.hunger - 40); } else if (H.stock.food > 0 && dist(e.x, e.z, H.cx, H.cz) < RING_R + 2) { H.stock.food--; e.hunger = Math.max(0, e.hunger - 40); } }
    const there = dist(e.x, e.z, H.cx, H.cz) < RING_R - 1.5, tx = H.cx + Math.cos(e.evac.a) * e.evac.r, tz = H.cz + Math.sin(e.evac.a) * e.evac.r;
    if (there && !e.evac.arrived) { e.evac.arrived = this.tick; if (!this.huntLogged.has('ev' + H.id + ':' + e.tribe)) { this.huntLogged.add('ev' + H.id + ':' + e.tribe); this.log(`${e.name}${this.ofV(e)} reached ${H.name} with a pack on ${e.id % 2 ? 'her' : 'his'} back. ${H.name} opens its gates to the refugees.`, 'tribe'); } }
    e.pack = !there; e.state = there ? `sheltering in ${H.name} (evacuated)` : `evacuating to ${H.name}`; e.fear = there ? 0 : 25;
    if (dist(e.x, e.z, tx, tz) > 1.4) this.moveTo(e, tx, tz, there ? 0.16 : 0.3, 1.2);
    return true; },
  // ---------- storms ----------
  coastDist(x, z) { const w = this.w; for (let r = 4; r < 160; r += 4) for (let a = 0; a < 24; a++) { const X = Math.round(x + Math.cos(a / 24 * 6.283) * r), Y = Math.round(z + Math.sin(a / 24 * 6.283) * r); if (X < 0 || Y < 0 || X >= W || Y >= D || w.region[Y * W + X] === RG.SEA) return r; } return 160; },
  startStorm(kind, targetId) { const vil = this.villages().filter(t => t.evacuated == null && t.wall && t.wall.done); const all = vil.length ? vil : this.villages(); if (!all.length) { this.nextStorm = this.tick + DAYT; return; }
    for (const t of all) if (t.coastD == null) t.coastD = this.coastDist(t.cx, t.cz);
    kind = kind || (this.lastStorm === 'tornado' ? (this.r() < 0.7 ? 'hurricane' : 'tornado') : this.lastStorm === 'hurricane' ? (this.r() < 0.7 ? 'tornado' : 'hurricane') : (this.r() < 0.5 ? 'tornado' : 'hurricane'));
    let T = targetId != null ? this.tribes[targetId] : null;
    if (!T) { const srt = all.slice().sort(kind === 'hurricane' ? (a, b) => a.coastD - b.coastD : (a, b) => dist(a.cx, a.cz, 256, 256) - dist(b.cx, b.cz, 256, 256)); T = srt[(this.r() * Math.min(kind === 'hurricane' ? 2 : 3, srt.length)) | 0]; }
    let S;
    if (kind === 'tornado') { let sx = T.cx, sz = T.cz; for (let k = 0; k < 40; k++) { const a = this.r() * 6.283, x = T.cx + Math.cos(a) * 75, z = T.cz + Math.sin(a) * 75; if (x > 10 && z > 10 && x < W - 10 && z < D - 10 && !this.w.water[(z | 0) * W + (x | 0)] && this.w.region[(z | 0) * W + (x | 0)] !== RG.SEA) { sx = x; sz = z; break; } }
      S = { kind, phase: 'warn', start: this.tick, R: STORM_DMG.tornado.R, sx, sz, x: sx, z: sz, tx: T.cx, tz: T.cz, target: T.id, dur: STORM.tornado, hit: {}, seed: this.r() * 100, qmax: 2 }; }
    else { const a = Math.atan2(T.cz - 256, T.cx - 256), rad = dist(T.cx, T.cz, 256, 256) + 14, sg = this.r() < 0.5 ? 1 : -1;
      S = { kind, phase: 'warn', start: this.tick, R: STORM_DMG.hurricane.R, rad, a0: a - 0.42 * sg, a1: a + 0.42 * sg, target: T.id, dur: STORM.hurricane, hit: {}, seed: this.r() * 100 }; S.x = 256 + Math.cos(S.a0) * (rad + 30); S.z = 256 + Math.sin(S.a0) * (rad + 30); }
    this.wx = S; this.lastStorm = kind; this.stats.bigStorms = (this.stats.bigStorms || 0) + 1;
    const where = kind === 'hurricane' ? `the coast near ${T.name}` : T.name;
    this.log(kind === 'tornado' ? `⚠ The sky over ${T.name} turns green-black and starts to spin. A tornado is forming!` : `⚠ Dark spiral clouds gather out at sea. A hurricane is heading for ${where}!`, 'disaster');
    this.emit(kind + '-warn', kind === 'tornado' ? `🌪 Tornado warning near ${T.name}!` : `🌀 Hurricane approaching ${where}!`, S.x, S.z); return S; },
  stormTick() { const S = this.wx, el = this.tick - S.start;
    if (S.phase === 'warn') { if (el < (S.warn ?? STORM.WARN)) return; S.phase = 'active'; const T = this.tribes[S.target];
      this.log(S.kind === 'tornado' ? `🌪 A tornado touches down and churns toward ${T ? T.name : 'the villages'}!` : `🌀 The hurricane slams into the coast${T ? ' near ' + T.name : ''}!`, 'disaster');
      this.emit(S.kind, S.kind === 'tornado' ? `🌪 Tornado touching down near ${T ? T.name : 'a village'}!` : `🌀 Hurricane hits the coast${T ? ' near ' + T.name : ''}!`, S.x, S.z); }
    const p = Math.max(0, (el - (S.warn ?? STORM.WARN)) / S.dur);
    if (S.lin) { S.x = S.sx + (S.tx - S.sx) * p + Math.sin(p * 9 + S.seed) * (S.kind === 'tornado' ? 5 : 3) * Math.min(1, p * 4); S.z = S.sz + (S.tz - S.sz) * p + Math.cos(p * 7 + S.seed) * (S.kind === 'tornado' ? 5 : 3) * Math.min(1, p * 4); } // v0.14.5 placed storms drift in a straight-ish line from where you dropped them
    else if (S.kind === 'tornado') { const q = p * (S.qmax || 2.5), dx = S.tx - S.sx, dz = S.tz - S.sz, L = Math.hypot(dx, dz) || 1, wob = Math.sin(p * 11 + S.seed) * 6; S.x = S.sx + dx * q - dz / L * wob; S.z = S.sz + dz * q + dx / L * wob; }
    else { const a = S.a0 + (S.a1 - S.a0) * p, rr = S.rad + 30 * Math.max(0, 1 - p * 3) + 4 * Math.sin(p * 7 + S.seed); S.x = 256 + Math.cos(a) * rr; S.z = 256 + Math.sin(a) * rr; }
    S.x = Math.max(4, Math.min(W - 4, S.x)); S.z = Math.max(4, Math.min(D - 4, S.z));
    const cfg = STORM_DMG[S.wreck ? 'wreck' : S.kind] || STORM_DMG.tornado;
    if (cfg.R && S.R !== cfg.R && S.wreck) S.R = cfg.R;
    // v0.14.2: when the storm covers the target palisade, smash the whole ring from the village centre (god-mode and natural storms share this path)
    const T = this.tribes[S.target];
    if (S.phase === 'active' && !S.struck && T && dist(T.cx, T.cz, S.x, S.z) <= Math.max(3, S.R - RING_R + 1)) {
      const n = this.smashWalls(T, S.kind, T.cx, T.cz, S.R, cfg.pr, cfg.nb);
      const b = this.smashBuildings(T, S.kind, T.cx, T.cz, S.R, cfg.pr);
      if (n || b) { S.struck = true; S.hit[T.id] = (S.hit[T.id] || 0) + n; (S.hitBld || (S.hitBld = {}))[T.id] = b; this.log(`${S.kind === 'tornado' ? 'The tornado' : 'Hurricane winds'} ${S.kind === 'tornado' ? 'rips through' : 'batter'} the walls and huts of ${T.name}!`, 'disaster'); } }
    if (this.tick % 4 === 0) { const cap = cfg.cap, pr = cfg.pr, nb = cfg.nb;
      for (const tr of this.tribes) { if (!tr.alive || dist(tr.cx, tr.cz, S.x, S.z) > S.R + RING_R + 1) continue;
        if (tr.wall && tr.wall.done) { const h = S.hit[tr.id] || 0; if (h < cap) { let n = h;
          for (const c of tr.wall.cells) { if (n >= cap) break; const d = dist(c.x + 0.5, c.z + 0.5, S.x, S.z); if (d > S.R) continue; if (this.r() < pr * (1 - 0.2 * d / S.R) && this.hitWall(tr, c, nb)) n++; }
          if (n > h) { if (!h) this.log(`${S.kind === 'tornado' ? 'The tornado' : 'Hurricane winds'} ${S.kind === 'tornado' ? 'rips through' : 'batter'} the walls of ${tr.name}!`, 'disaster'); S.hit[tr.id] = n; if (n) this.markVulnerable(tr, S.kind); } } }
        if (!(S.hitBld && S.hitBld[tr.id])) { const b = this.smashBuildings(tr, S.kind, S.x, S.z, S.R, pr); if (b) (S.hitBld || (S.hitBld = {}))[tr.id] = b; } }
      // repairs wait for the vulnerable window (repairDueTick); don't start them the moment the storm drifts off
      for (const e of this.ents) { if (!e.alive || e.held || e.inHut || e.inMansion || e.hideout || e.kind === 'p' || e.kind === 'm') continue; const d = dist(e.x, e.z, S.x, S.z); if (d > (S.kind === 'hurricane' ? 42 : S.R + 2)) continue; // v0.14.5: the bigger hurricane keeps the same lethal radius as before (40)
        if (e.kind === 't') { e.fear = 100; if (!e.evac && (!e.act || e.act.type !== 'flee')) { const a = Math.atan2(e.z - S.z, e.x - S.x); e.act = { type: 'flee', x: e.x + Math.cos(a) * 12, z: e.z + Math.sin(a) * 12, t: 30 }; }
          e.hp -= S.kind === 'tornado' ? 1.4 : 0.4; if (e.hp <= 0) this.die(e, `${e.name}${this.ofV(e)} was swept away by the ${S.kind}.`); } } }
    if (p >= 1) this.endStorm(); },
  endStorm() { const S = this.wx; if (!S) return; const hit = Object.keys(S.hit).map(id => this.tribes[+id]).filter(t => t && t.alive && t.members.size);
    this.log(S.kind === 'tornado' ? `The tornado ropes out and vanishes${hit.length ? `, leaving holes in the walls of ${hit.map(t => t.name).join(' and ')}` : ''}.` : `The hurricane blows itself out at sea${hit.length ? `. ${hit.map(t => t.name).join(' and ')} ${hit.length > 1 ? 'count' : 'counts'} the damage` : ''}.`, 'disaster');
    for (const tr of hit) { if (tr.evacuated != null) { tr.dmgCause = tr.dmgCause || S.kind; continue; } if (!tr.dmgCause) tr.dmgCause = S.kind; }
    this.emit(S.kind + '-end', hit.length ? `⚠ ${hit.map(t => t.name).join(', ')} left with walls down after the ${S.kind}` : `The ${S.kind} has passed`, S.x, S.z);
    if (S.god) (this.godCool || (this.godCool = {})).storm = this.tick + GOD_COOL;
    this.wx = null; this.nextStorm = this.dayTick(this.day + 1 + Math.floor(this.r() * 2), 0.2 + this.r() * 0.18); // v0.14.5: a natural storm every 1-2 days (was 3-5)
    if (this.erupt) this.nextStorm += DAYT; },
  // knock up to n blocks off the top of a wall cell; the debris is salvaged into the village stock so the repair can start straight away
  hitWall(tr, c, n) { const w = this.w, g = w.ground[c.z * W + c.x]; let did = 0;
    for (let y = g + 3; y >= g && did < n; y--) { const b = w.get(c.x, y, c.z); if (!b || b === B.TORCH) continue; w.set(c.x, y, c.z, 0); did++; if (b === B.COBBLE) tr.stock.stone += 1; else tr.stock.wood += 1; }
    if (did) { this.stats.stormDamage = (this.stats.stormDamage || 0) + did; if (w.stack[c.z * W + c.x] <= 1) { if (!tr.wall.breached) this.stats.stormBreaches = (this.stats.stormBreaches || 0) + 1; tr.wall.breached = true; } (this.fx || (this.fx = [])).push({ k: 'debris', x: c.x + 0.5, z: c.z + 0.5, tick: this.tick }); }
    return did > 0; },
  queueRepair(tr, cause) { tr.dmgCause = null; if (!tr.wall || !tr.wall.done) return; const w = this.w, miss = [], want = tr.wall.level >= 2 ? 3 : 2;
    for (const c of tr.wall.cells) { const g = w.ground[c.z * W + c.x]; for (let y = 0; y < want; y++) if (w.get(c.x, g + y, c.z) === 0) miss.push({ x: c.x, y: g + y, z: c.z, b: y === 2 ? B.COBBLE : c.gate ? B.GATE : B.LOG, cost: y === 2 ? 'stone' : 'wood', gate: c.gate && y === 0 ? true : undefined }); }
    if (!miss.length) return; miss.sort((a, b) => a.y - b.y);
    tr.jobs = tr.jobs.filter(j => j.type !== 'repair'); tr.jobs.unshift({ type: 'repair', blocks: miss, idx: 0, label: 'storm repair', urgent: true, cause, total: miss.length });
    tr.repairing = { since: this.tick, total: miss.length, cause }; this.stats.repairJobs = (this.stats.repairJobs || 0) + 1;
    this.log(`🔨 ${tr.name} rushes to repair its walls after the ${cause} — ${miss.length} gap${miss.length > 1 ? 's' : ''} to fill${this.isNight() || this.tod >= REPAIR_DUSK ? ' at first light' : ' before dusk'}.`, 'build'); },
  // v0.14.2: smash every in-range wall segment (scaled by pr/distance) and leave the village vulnerable until VULN.DELAY elapses
  smashWalls(tr, cause, sx, sz, R, pr, nb) { if (!tr || !tr.wall || !tr.wall.done) return 0; let n = 0;
    for (const c of tr.wall.cells) { const d = dist(c.x + 0.5, c.z + 0.5, sx, sz); if (R != null && d > R) continue; const fall = R ? (1 - 0.2 * d / R) : 1; if (this.r() < pr * fall && this.hitWall(tr, c, nb)) n++; }
    if (n) this.markVulnerable(tr, cause); return n; },
  // v0.14.4: flatten in-range village huts (plank/thatch/stone), evict anyone inside, leave rubble. Same pr/radius as the wall smash.
  smashBuildings(tr, cause, sx, sz, R, pr) { if (!tr || !tr.huts || !tr.huts.length) return 0; let n = 0; const kept = [];
    for (const h of tr.huts) { const d = dist(h.x + 0.5, h.z + 0.5, sx, sz); if (R != null && d > R) { kept.push(h); continue; } const fall = R ? (1 - 0.2 * d / R) : 1; if (this.r() >= pr * fall) { kept.push(h); continue; } this.wreckHut(tr, h); n++; }
    if (n) { tr.huts = kept; this.assignHomes(tr); this.stats.stormHuts = (this.stats.stormHuts || 0) + n; } return n; },
  wreckHut(tr, h) {
    for (const id of [...(h.occ || [])]) { const e = this.byId.get(id); if (e && e.alive) this.leaveHut(e, true); }
    for (const e of this.ents) { if (e.home === h) e.home = null; if (e.act && e.act.h === h) { if (e.inHut === h) this.leaveHut(e, true); else e.act = { type: 'flee', x: e.x + this.rnd(-8, 8), z: e.z + this.rnd(-8, 8), t: 24 }; } }
    tr.jobs = (tr.jobs || []).filter(j => !(j.hut === h && (j.type === 'upgrade' || j.type === 'hut')));
    const w = this.w, HUT_B = new Set([B.PLANK, B.COBBLE, B.THATCH, B.TORCH]);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const x = h.x + dx, z = h.z + dz; if (!w.inb(x, z)) continue; const g = w.ground[z * W + x];
      for (let y = 0; y < 8; y++) { const b = w.get(x, g + y, z); if (!HUT_B.has(b)) continue; w.set(x, g + y, z, 0); if (b === B.COBBLE) tr.stock.stone += 1; else if (b === B.THATCH) tr.stock.reed += 1; else tr.stock.wood += 1; }
      if (w.rubble) w.rubble[z * W + x] = 1; (this.fx || (this.fx = [])).push({ k: 'debris', x: x + 0.5, z: z + 0.5, tick: this.tick }); }
    if (h.doorDir) { const tx = h.x + h.doorDir[0] * 2 + (h.doorDir[1] || 0), tz = h.z + h.doorDir[1] * 2 + (h.doorDir[0] || 0); if (w.inb(tx, tz) && w.get(tx, w.ground[tz * W + tx], tz) === B.TORCH) { w.set(tx, w.ground[tz * W + tx], tz, 0); tr.stock.wood += 1; } }
  },
  hutHurt(tr) { if (!tr) return { huts: 0 }; return { huts: (tr.huts || []).length }; },
  markVulnerable(tr, cause) { if (tr.wall) tr.wall.breached = true; tr.dmgCause = cause; tr.vulnerableUntil = Math.max(tr.vulnerableUntil || 0, this.tick + VULN.DELAY); },
  isVulnerable(tr) { return !!(tr.wall && tr.wall.breached && (tr.vulnerableUntil || 0) > this.tick); },
  // test/debug: count missing wall blocks and flattened segments
  wallHurt(tr) { if (!tr || !tr.wall) return { cells: 0, missing: 0, broken: 0, breached: false, vulnerable: false };
    const w = this.w, want = tr.wall.level >= 2 ? 3 : 2; let missing = 0, broken = 0;
    for (const c of tr.wall.cells) { const g = w.ground[c.z * W + c.x]; let miss = 0; for (let y = 0; y < want; y++) if (w.get(c.x, g + y, c.z) === 0) miss++; missing += miss; if (miss > 0) broken++; }
    return { cells: tr.wall.cells.length, missing, broken, breached: !!tr.wall.breached, vulnerable: (tr.vulnerableUntil || 0) > this.tick, vulnerableUntil: tr.vulnerableUntil || 0, repairing: !!tr.repairing, want }; },
  repairDueTick() { for (const tr of this.tribes) { if (!tr.alive || !tr.dmgCause || tr.repairing || tr.evacuated != null) continue; if ((tr.vulnerableUntil || 0) > this.tick) continue;
      const S = this.wx; if (S && (S.hit[tr.id] || S.target === tr.id) && dist(tr.cx, tr.cz, S.x, S.z) < S.R + RING_R + 4) continue;
      this.queueRepair(tr, tr.dmgCause); this.emit('repair', `🔨 ${tr.name} rushes out to repair its walls`, tr.cx, tr.cz); } },
  godWreckTarget(prefId, ax, az) { const vil = this.villages().filter(t => t.evacuated == null); if (!vil.length) return null;
    const pref = prefId != null ? this.tribes[prefId] : null; if (pref && vil.includes(pref)) return pref;
    const walled = vil.filter(t => t.wall && t.wall.done), pool = walled.length ? walled : vil;
    if (ax != null && az != null) return pool.slice().sort((a, b) => dist(a.cx, a.cz, ax, az) - dist(b.cx, b.cz, ax, az))[0];
    return pool[0]; },
  // ---------- v0.14.1 / v0.14.2: God-menu triggers (volcano, hurricane, tornado, Wreck village) ----------
  // Guarded: one eruption and one storm at a time, plus a short cooldown after each start/end, so tapping repeatedly can't stack or break them.
  godDisasterState(kind) { const gc = this.godCool || (this.godCool = {}), key = kind === 'volcano' ? 'volcano' : 'storm';
    if (kind === 'volcano' && this.erupt) return { ready: false, why: `Mount Cinderwrath is already ${this.erupt.phase === 'warn' ? 'rumbling' : this.erupt.phase === 'erupt' ? 'erupting' : 'cooling'}` };
    if (kind !== 'volcano' && this.wx) return { ready: false, why: `A ${this.wx.kind} is already raging` };
    if (!this.villages().length) return { ready: false, why: 'No villages left to hit' };
    const wait = (gc[key] || 0) - this.tick; if (wait > 0) return { ready: false, why: `Recharging (${Math.ceil(wait / 10)}s)`, wait };
    return { ready: true }; },
  godStormTarget(kind, prefId) { const vil = this.villages().filter(t => t.evacuated == null); for (const t of vil) if (t.coastD == null) t.coastD = this.coastDist(t.cx, t.cz);
    const fits = t => kind === 'hurricane' ? t.coastD <= COAST_MAX : t.coastD >= INLAND_MIN;
    const pref = prefId != null ? this.tribes[prefId] : null; if (pref && vil.includes(pref) && fits(pref)) return pref; // the village you have selected, if it suits this storm
    const walled = vil.filter(t => t.wall && t.wall.done), pool0 = (walled.length ? walled : vil), pool = pool0.filter(fits).length ? pool0.filter(fits) : pool0;
    const srt = pool.slice().sort(kind === 'hurricane' ? (a, b) => a.coastD - b.coastD : (a, b) => b.coastD - a.coastD);
    return srt[(this.r() * Math.min(3, srt.length)) | 0] || null; },
  godDisaster(kind, prefId, aim) { const st = this.godDisasterState(kind); if (!st.ready) return { ok: false, why: st.why }; const gc = this.godCool;
    if (kind === 'volcano') { this.startEruption(); gc.volcano = this.tick + GOD_COOL; this.erupt.god = true; this.stats.godDisasters = (this.stats.godDisasters || 0) + 1;
      this.log(`🌋 A god's hand woke Mount Cinderwrath.`, 'god'); return { ok: true, x: this.erupt.x, z: this.erupt.z, R: this.erupt.R, evac: this.erupt.evac.length }; }
    if (kind === 'wreck') { const T = this.godWreckTarget(prefId, aim && aim.x, aim && aim.z); if (!T) return { ok: false, why: 'No village to wreck' };
      if (T.coastD == null) T.coastD = this.coastDist(T.cx, T.cz);
      const sk = T.coastD <= COAST_MAX ? 'hurricane' : 'tornado'; const S = this.startStorm(sk, T.id); if (!S) return { ok: false, why: 'The sky would not turn' };
      S.god = true; S.wreck = true; S.R = STORM_DMG.wreck.R;
      if (S.kind === 'tornado') { S.sx = T.cx; S.sz = T.cz; S.x = T.cx; S.z = T.cz; S.tx = T.cx; S.tz = T.cz; }
      else { const a = Math.atan2(T.cz - 256, T.cx - 256); S.rad = dist(T.cx, T.cz, 256, 256) || 1; S.a0 = a - 0.12; S.a1 = a + 0.12; S.x = T.cx; S.z = T.cz; }
      gc.storm = this.tick + GOD_COOL; this.stats.godDisasters = (this.stats.godDisasters || 0) + 1;
      this.log(`💥 A god's hand sent a ${S.kind} to wreck ${T.name}.`, 'god');
      return { ok: true, target: T.name, id: T.id, x: T.cx, z: T.cz, kind: S.kind, wreck: true, coastD: T.coastD }; }
    if (kind !== 'hurricane' && kind !== 'tornado') return { ok: false, why: 'Unknown disaster' };
    const T = this.godStormTarget(kind, prefId); if (!T) return { ok: false, why: 'No village for the storm to hit' };
    const S = this.startStorm(kind, T.id); if (!S) return { ok: false, why: 'The sky would not turn' }; S.god = true; gc.storm = this.tick + GOD_COOL; this.stats.godDisasters = (this.stats.godDisasters || 0) + 1;
    this.log(kind === 'tornado' ? `🌪 A god's hand spun up a tornado over ${T.name}.` : `🌀 A god's hand stirred a hurricane off the coast near ${T.name}.`, 'god');
    return { ok: true, target: T.name, id: T.id, x: T.cx, z: T.cz, coastD: T.coastD }; },
  // v0.14.5: drop a tornado or hurricane exactly where you tap. It forms there (short warning swirl), then drifts across the map toward the nearest village (or a random way) and damages whatever it crosses.
  // v0.15.0 storm tap-spawn zones (the same rules the God buttons and natural storms use to pick villages):
  // hurricane = over the sea or the coast (within COAST_MAX tiles of open sea); tornado = inland land (at least INLAND_MIN tiles from the sea).
  stormZone(kind, x, z) { if (!(x >= 4 && z >= 4 && x <= W - 4 && z <= D - 4)) return { ok: false, why: 'Tap a spot on the island map' };
    const sea = this.w.region[(z | 0) * W + (x | 0)] === RG.SEA;
    if (kind === 'hurricane') { if (sea || this.coastDist(x, z) <= COAST_MAX) return { ok: true }; return { ok: false, why: 'Hurricanes only form over the sea or the coast. Tap nearer the shore' }; }
    if (sea) return { ok: false, why: 'Tornadoes only touch down on land. Tap inland' };
    if (this.coastDist(x, z) < INLAND_MIN) return { ok: false, why: 'Tornadoes only touch down inland. Tap further from the sea' };
    return { ok: true }; },
  godPlaceStorm(kind, x, z) { if (kind !== 'hurricane' && kind !== 'tornado') return { ok: false, why: 'Unknown disaster' };
    const st = this.godDisasterState(kind); if (!st.ready) return { ok: false, why: st.why };
    const zone = this.stormZone(kind, x, z); if (!zone.ok) return { ok: false, why: zone.why, zone: true }; // v0.15.0: a tap outside the weather's zone spawns nothing
    const vil = this.villages().filter(t => t.evacuated == null).sort((a, b) => dist(a.cx, a.cz, x, z) - dist(b.cx, b.cz, x, z)), near = vil[0];
    const reach = kind === 'hurricane' ? 190 : 110; let a = this.r() * 6.283; if (near && dist(near.cx, near.cz, x, z) < 170) a = Math.atan2(near.cz - z, near.cx - x) + (this.r() - 0.5) * 0.5; // aim roughly at the closest village so the drop does something
    const L = reach, tx = Math.max(6, Math.min(W - 6, x + Math.cos(a) * L)), tz = Math.max(6, Math.min(D - 6, z + Math.sin(a) * L));
    const S = { kind, phase: 'warn', start: this.tick, warn: 40, lin: true, placed: true, god: true, R: STORM_DMG[kind].R, sx: x, sz: z, x, z, tx, tz, target: null, dur: kind === 'hurricane' ? STORM.hurricane : STORM.tornado, hit: {}, seed: this.r() * 100 };
    this.wx = S; this.lastStorm = kind; this.stats.bigStorms = (this.stats.bigStorms || 0) + 1; this.stats.godDisasters = (this.stats.godDisasters || 0) + 1; this.godCool = this.godCool || {}; this.godCool.storm = this.tick + GOD_COOL;
    this.log(kind === 'tornado' ? `🌪 A god's hand dropped a tornado onto the land.` : `🌀 A god's hand dropped a hurricane onto the map.`, 'god');
    this.emit(kind + '-warn', kind === 'tornado' ? '🌪 A tornado is forming where you dropped it!' : '🌀 A hurricane is forming where you dropped it!', x, z);
    return { ok: true, kind, x, z, tx, tz }; },
  // debug / test hooks (used by the headless tests and handy from the console)
  forceEruption() { if (this.erupt) return this.erupt; if (this.wx) this.wx = null; this.startEruption(); return this.erupt; },
  forceStorm(kind, targetId) { if (this.wx) return this.wx; this.startStorm(kind, targetId); return this.wx; },
  forceSettlement(fromId) { const from = fromId != null ? this.tribes[fromId] : this.villages().sort((a, b) => b.members.size - a.members.size)[0]; return from ? this.foundSettlement(from, 5, 'full') : null; },
};
