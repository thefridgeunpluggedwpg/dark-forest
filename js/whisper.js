// v0.15.0 "The Whisper" (Kyler, Dec 12 2026): testers said the Thronglets always win.
// At dusk a vampire may linger outside a village and whisper through the shutters to the member with the weakest loyalty
// (hungry or underfed, low reputation, recently adopted exile, all stacking). A well-fed, happy tribe with full stores resists.
// A charmed Thronglet (faint red eyes) slips out after the others are asleep and unbars a hut door. Up to three vampires come for it;
// the village guard still rolls at the door (GUARD_WIN, vampires only ever wounded, Stefan never fights guards). A village with
// 2+ guards keeps one watching the door from inside, who may catch the opener. A caught or discovered opener is cast out and
// becomes one of the least welcome exiles. Vampires feed at the doorway and never move into the hut (they still never enter
// any building except 83 Kingsway). No new art files: the eyes reuse the vampire eye glint, the open door is a code-drawn glow.
import { W } from './world.js';
import { SC, VAMP_CAP } from './sim.js';

export const WHISPER = {
  START_DAY: 3,      // grace period: no whispers in the first two nights
  T_WHISPER: 0.735,  // after dusk (0.72): the coven is out, the village is turning in
  T_OPEN: 0.83,      // "after the others are asleep"
  MAX_NIGHT: 3,      // at most two villages whispered to per night (keeps the log readable)
  LINGER: 0.6,      // chance a free vampire lingers at a given village (+0.35 x threat)
  BASE: 1.2,        // charm chance per unit of weakness
  WATCH_CATCH: 0.35,  // with 2+ guards, the inside watch catches the opener this often
  DISCOVER: 0.55,    // next-morning discovery chance (+0.35 if someone died in that hut)
  DOOR_T: 260,       // ticks the door stays unbarred
  FLOOR: 14,         // anti-extinction: no whispers while the island has fewer Thronglets than this
  REASON_PEN: 45,
  FEED: 3,           // sleepers each vampire drains at an unbarred door    // adoption score penalty for an opener (hoarder 30, violent 25): least welcome of all
};

const dist = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

export const WhisperMixin = {
  weakness(e, tr) {
    let w = 0;
    w += Math.max(0, e.hunger - 25) / 75 * 0.9;                          // hungry
    const r = this.rep(e); if (r < 0) w += Math.min(1, -r / 40) * 0.8;   // low reputation
    if (e.adoptedDay != null && this.day - e.adoptedDay <= 5) w += 0.7;  // recently adopted exile
    if (e.exReason) w += 0.25;                                           // was cast out once before
    if (e.drafted) w += 0.2;                                             // punishment duty breeds resentment
    w += (0.5 - (e.traits.loyalty != null ? e.traits.loyalty : 0.5)) * 0.4;
    if (e.charmedBefore) w += 0.3;                                       // still half under the spell
    const per = tr.stock.food / Math.max(1, tr.members.size); if (per < 1) w += 0.3; // thin stores: everyone is underfed
    return Math.max(0, w);
  },
  resistance(tr) { // a well-fed, happy tribe with full food stores strongly resists
    const m = this.members(tr); if (!m.length) return 0;
    const per = tr.stock.food / m.length, fed = Math.min(1, per / 4);
    const hun = m.reduce((a, o) => a + o.hunger, 0) / m.length;
    let op = 0, n = 0; for (const o of m) for (const p of m) if (o !== p) { op += o.op.get(p.id) || 0; n++; }
    const happy = Math.max(0, Math.min(1, 0.5 + (n ? op / n : 0) / 60));
    return Math.max(0, Math.min(0.85, 0.45 * fed * (1 - hun / 100) + 0.25 * happy));
  },
  whisperNight() {
    if (this.day < WHISPER.START_DAY || this.thronglets().length < WHISPER.FLOOR) return;
    const nk = this.nightKey(); const ws = this.wstats || (this.wstats = { whispers: 0, charmed: 0, opened: 0, caught: 0, cast: 0, kills: 0, guarded: 0 });
    const free = this.vamps().filter(v => v.alive && !v.batHome && !v.inMansion && v.injuredNight !== nk && v.state !== 'retreat');
    if (!free.length) return;
    const trs = this.tribes.filter(t => t.alive && !t.outcasts && !t.lowLie && t.members.size >= 4 && !t.whisper).map(t => [t, this.r()]).sort((a, b) => a[1] - b[1]).map(a => a[0]);
    let n = 0;
    for (const tr of trs) {
      if (n >= WHISPER.MAX_NIGHT) break;
      if (this.r() > WHISPER.LINGER + 0.35 * this.threat()) continue;
      const v = free.slice().sort((a, b) => dist(a.x, a.z, tr.cx, tr.cz) - dist(b.x, b.z, tr.cx, tr.cz))[0];
      const m = this.members(tr).filter(e => e.kind === 't' && e.alive && !e.bcu && e.guardOf == null && e.id !== tr.chief && e.home && !e.trade);
      if (!m.length) continue;
      let worst = null, ww = -1; for (const e of m) { const w = this.weakness(e, tr); if (w > ww) { ww = w; worst = e; } }
      n++; ws.whispers++;
      this.log(this.vampLabel(v) + ' lingered outside ' + tr.name + ' and whispered through the shutters to ' + worst.name + '.', 'vamp');
      const p = Math.min(0.85, WHISPER.BASE * ww * (1 - this.resistance(tr)));
      if (this.r() < p) {
        worst.charmed = nk; worst.charmedBefore = true; ws.charmed++;
        tr.whisper = { e: worst.id, v: v.id, t: this.tick + Math.max(20, Math.round(((WHISPER.T_OPEN - this.tod + 1) % 1) * 1200)), state: 'wait' };
        this.log(worst.name + ' of ' + tr.name + ' has been charmed: a faint red glint in the eyes tonight.', 'vamp');
      } else if (ww > 0.3) this.log(worst.name + ' of ' + tr.name + ' shut out the whispering voice.', 'tribe');
    }
  },
  vampLabel(v) { return v.name === 'Stefan' ? 'Stefan' : v.name; },
  whisperTick() {
    for (const tr of this.tribes) {
      const W0 = tr.whisper; if (!W0) continue;
      const e = this.byId.get(W0.e);
      if (!tr.alive || !e || !e.alive || e.tribe !== tr.id || e.exile) { this.endDoor(tr, e); continue; }
      if (W0.state === 'wait') {
        if (this.tick < W0.t) continue;
        if (!this.vampNight()) { this.endDoor(tr, e); continue; }
        const h = e.home; if (!h || !h.door) { this.endDoor(tr, e); continue; }
        if (e.inHut) this.leaveHut(e); e.x = h.door.x + 0.6; e.z = h.door.z + 0.4; e.px = e.x; e.pz = e.z; e.scripted = true; e.state = 'unbarring'; e.act = null;
        W0.h = h; W0.state = 'open'; W0.until = this.tick + WHISPER.DOOR_T; W0.dead = 0;
        const guards = (tr.guards || []).map(id => this.byId.get(id)).filter(g => g && g.alive);
        if (guards.length >= 2 && this.r() < WHISPER.WATCH_CATCH) {
          this.wstats.caught++;
          this.log('The inside watch of ' + tr.name + ', ' + guards[1].name + ', caught ' + e.name + ' at the door, unbarring it for the vampires!', 'fight');
          this.castOutOpener(e, tr, true); this.endDoor(tr, null); continue;
        }
        h.unbarred = this.tick; this.wstats.opened++;
        const txt = e.name + ' unbarred a door in ' + tr.name + ' while the village slept. The vampires can get in!';
        this.log(txt, 'vamp'); if (this.emit) this.emit('door', '🚪 ' + txt, h.door.x, h.door.z);
        const nk = this.nightKey();
        const vs = this.vamps().filter(v => v.alive && !v.batHome && !v.inMansion && !v.hideout && v.injuredNight !== nk && v.state !== 'retreat').sort((a, b) => (a.id === W0.v ? -1 : 0) - (b.id === W0.v ? -1 : 0) || dist(a.x, a.z, h.door.x, h.door.z) - dist(b.x, b.z, h.door.x, h.door.z)).slice(0, 3);
        for (const v of vs) v.door = { type: 'door', tr, h, e: e.id }; /* own slot: vampPlan re-plans v.assign every 10 ticks */
        continue;
      }
      if (W0.state === 'open') {
        e.x = W0.h.door.x + 0.6; e.z = W0.h.door.z + 0.4; e.fear = 0;
        const busy = this.vamps().some(v => v.door && v.door.h === W0.h);
        if (this.tick >= W0.until || !busy || !this.vampNight()) { W0.state = 'done'; W0.h.unbarred = 0; e.scripted = false; e.state = 'idle'; if (this.isNight() && W0.h.occ) this.enterHut(e, W0.h); tr.whisperLast = { e: e.id, dead: W0.dead, day: this.day }; tr.whisper = null; }
      }
    }
  },
  endDoor(tr, e) { const W0 = tr.whisper; if (W0 && W0.h) W0.h.unbarred = 0; if (e) { e.scripted = false; if (e.charmed != null && W0 && W0.state === 'wait') e.charmed = null; } tr.whisper = null; },
  // vampire AI branch (called from updateV): head for the unbarred door; the guard rolls first; then feed at the doorway
  doorVamp(v) {
    const as = v.door; const h = as.h, tr = as.tr;
    if (!h.unbarred || !tr.alive || v.batHome || v.state === 'retreat' || !this.vampNight()) { v.door = null; return false; }
    v.state = 'slipping in';
    const dx = h.door.x + 0.5, dz = h.door.z + 1.2;
    if (dist(v.x, v.z, dx, dz) > 14) { this.fly(v, dx, dz, 1.2); return true; }
    v.bat = false;
    if (!this.moveTo(v, dx, dz, 0.4, 1.4)) { as.wait = (as.wait || 0) + 1; if (as.wait > 500) { v.door = null; } return true; }
    if (!as.rolled) { as.rolled = true;
      const g = v.name === 'Stefan' ? null : (tr.guards || []).map(id => this.byId.get(id)).find(o => o && o.alive && o.guardOf === tr.id);
      if (g) { this.wstats.guarded++;
        if (g.inHut) this.leaveHut(g); g.x = dx + 0.8; g.z = dz; this.log('The ' + tr.name + ' guard ' + g.name + ' woke at the creak of the door and met ' + v.name + ' on the threshold.', 'fight');
        if (this.resolveGuard(g, [v], 0)) { v.door = null; this.enterHut(g, g.home || h); return true; } } }
    const vics = [...h.occ].map(id => this.byId.get(id)).filter(o => o && o.alive && o.id !== as.e).slice(0, WHISPER.FEED);
    for (const vic of vics) { const W0 = tr.whisper; if (W0) W0.dead++; this.wstats.kills++;
      this.die(vic, v.name + ' slipped through the unbarred door and drained ' + vic.name + ' of ' + tr.name + ' in their sleep.', v);
      if (this.r() < SC.TURN_DOOR && this.vamps().length < VAMP_CAP) { const nv = this.spawnVampire(vic.x, vic.z, vic.name + ' the Turned', true); nv.state = 'prowl'; this.stats.turned++; this.log(vic.name + ' of ' + tr.name + ' rose again with red eyes. ' + nv.name + ' now hunts with Stefan.', 'vamp'); }
      if (this.nightKills && this.nightKills.n > 0) this.nightKills.n--; /* door kills are extra: they don't use up the coven's nightly budget */ }
    v.door = null; return true;
  },
  castOutOpener(e, tr, now) {
    e.scripted = false; e.charmed = null; if (e.inHut) this.leaveHut(e);
    tr.members.delete(e.id); e.exTribe = tr.id; e.tribe = null; e.exile = true; e.banishing = true; e.home = null; e.exiledDay = this.day; e.exReason = 'opener'; e.exRep = Math.min(this.rep(e) || 0, -40); e.asked = new Set([tr.id]); e.refusedAll = false; e.act = null; e.guardOf = null;
    for (const o of this.members(tr)) this.opAdd(o, e.id, -60);
    this.stats.excoms++; this.wstats.cast++; this.assignHomes(tr);
    this.log('The ' + tr.name + ' tribe cast out ' + e.name + ' for unbarring the door to the vampires. ' + e.name + ' is driven past the gate' + (now ? ' into the night.' : ' at first light.'), 'exile');
  },
  whisperDawn() {
    for (const tr of this.tribes) { const L = tr.whisperLast; tr.whisperLast = null; if (!L || !tr.alive) continue;
      const e = this.byId.get(L.e); if (!e || !e.alive || e.tribe !== tr.id) continue;
      if (this.r() < WHISPER.DISCOVER + (L.dead ? 0.35 : 0)) { this.log(tr.name + ' woke to find a door unbarred' + (L.dead ? ' and a bed empty' : '') + '. All eyes turned to ' + e.name + '.', 'tribe'); this.castOutOpener(e, tr, false); }
      else { e.charmed = null; this.log('Nobody in ' + tr.name + ' worked out who unbarred the door last night.', 'tribe'); } }
    for (const e of this.thronglets()) if (e.charmed != null && e.charmed !== this.nightKey()) e.charmed = null;
  },
};
