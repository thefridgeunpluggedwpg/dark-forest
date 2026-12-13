// v0.15.0 storm tap-spawn unit test: a god-mode drop forms exactly at the tap inside its zone; an out-of-zone tap spawns nothing.
import { World, W } from '../js/world.js'; import { Sim, DAY } from '../js/sim.js'; import { RG } from '../js/world.js';
const fail = m => { console.error('FAIL:', m); process.exitCode = 1; }, ok = m => console.log('  ok', m);
console.log('Dark Forest v0.15.0 storm tap-spawn test (seed 42)');
const s = new Sim(new World(42), 42); s.nextStorm = 1e9; s.nextEruption = 1e9; for (let i = 0; i < 200; i++) s.step();
const reset = () => { if (s.wx) s.endStorm(); s.wx = null; s.godCool = { volcano: 0, storm: 0 }; s.nextStorm = 1e9; };
// find sample points by zone
const pts = { tIn: null, tOut: null, hIn: null, hOut: null, sea: null };
for (let z = 20; z < 500 && !(pts.tIn && pts.tOut && pts.hIn && pts.hOut && pts.sea); z += 12) for (let x = 20; x < 500; x += 12) {
  const tz = s.stormZone('tornado', x, z).ok, hz = s.stormZone('hurricane', x, z).ok, sea = s.w.region[z * W + x] === RG.SEA;
  if (tz && !pts.tIn && x > 150) pts.tIn = [x, z]; if (!tz && !sea && !pts.tOut) pts.tOut = [x, z]; if (sea && !pts.sea) pts.sea = [x, z]; if (hz && !sea && !pts.hIn) pts.hIn = [x, z]; if (!hz && !pts.hOut) pts.hOut = [x, z]; }
console.log('  sample points', JSON.stringify(pts));
for (const [kind, p] of [['tornado', pts.tIn], ['hurricane', pts.hIn], ['hurricane', pts.sea]]) { reset(); const r = s.godPlaceStorm(kind, p[0] + 0.3, p[1] + 0.6);
  if (!r.ok) { fail(kind + ' valid tap refused: ' + r.why); continue; }
  const d = Math.hypot(s.wx.x - (p[0] + 0.3), s.wx.z - (p[1] + 0.6)); for (let i = 0; i < 30; i++) s.step(); const d2 = Math.hypot(s.wx.sx - (p[0] + 0.3), s.wx.sz - (p[1] + 0.6));
  d < 0.5 && d2 < 0.5 && s.wx.placed ? ok(kind + ' formed at the tap ' + p + ' (offset ' + d.toFixed(2) + ' tiles)') : fail(kind + ' offset ' + d); }
for (const [kind, p, lbl] of [['tornado', pts.sea, 'sea'], ['tornado', pts.tOut, 'coast'], ['hurricane', pts.hOut, 'deep inland']]) { reset(); const n0 = s.stats.godDisasters || 0; const r = s.godPlaceStorm(kind, p[0], p[1]);
  !r.ok && !s.wx && (s.stats.godDisasters || 0) === n0 ? ok(kind + ' tap on ' + lbl + ' spawned nothing: "' + r.why + '"') : fail(kind + ' spawned on invalid ' + lbl); }
reset(); s.stormArmed = true; s.nextStorm = s.tick + 1; for (let i = 0; i < 50; i++) s.step(); !s.wx ? ok('no natural storm starts while a storm drop is armed') : fail('natural storm started while armed'); s.stormArmed = false;
console.log(process.exitCode ? 'STORM TAP TEST FAILED' : 'storm tap test passed');
