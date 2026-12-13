// v0.15.0 The Whisper headless test: weakness/resistance stack correctly, a charmed member unbars a door, vampires come,
// the guard rolls, the 2-guard inside watch can catch the opener, openers are cast out with the worst adoption penalty, vampires never get v.inHut.
import { World } from '../js/world.js'; import { Sim, DAY, WHISPER } from '../js/sim.js';
const fail = m => { console.error('FAIL:', m); process.exitCode = 1; }, ok = m => console.log('  ok', m);
console.log('Dark Forest v0.15.0 whisper test');
const s = new Sim(new World(42), 42); const L = []; s.onLog = l => L.push(l);
s.nextStorm = 1e9; s.nextEruption = 1e9;
for (let i = 0; i < DAY * 3; i++) s.step();
const tr = s.villages().find(t => t.members.size >= 5); const m = s.members(tr);
// 1. weakness stacks
const e = m.find(o => o.guardOf == null && o.id !== tr.chief);
const h0 = e.hunger; e.hunger = 10; const w0 = s.weakness(e, tr); e.hunger = 95; const w1 = s.weakness(e, tr); e.adoptedDay = s.day; const w2 = s.weakness(e, tr); e.adoptedDay = null; e.hunger = h0;
(w1 > w0 && w2 > w1) ? ok('weakness stacks: fed ' + w0.toFixed(2) + ' < hungry ' + w1.toFixed(2) + ' < hungry+new adoptee ' + w2.toFixed(2)) : fail('weakness does not stack');
// 2. well-fed tribe resists more
const f0 = tr.stock.food; tr.stock.food = 0; const r0 = s.resistance(tr); tr.stock.food = 200; const r1 = s.resistance(tr); tr.stock.food = f0;
r1 > r0 + 0.1 ? ok('full stores resist more: ' + r0.toFixed(2) + ' -> ' + r1.toFixed(2)) : fail('resistance not driven by food');
// 3. force a whole night of whispers and run 12 nights; collect outcomes
let opened = 0, caught = 0, cast = 0, guarded = 0, vampInHut = 0, charmLog = 0, doorEvents = 0;
const opened0 = (s.wstats && s.wstats.opened) || 0; s.emit = (k, t) => { if (k === 'door') doorEvents++; };
const oldBase = WHISPER.BASE; WHISPER.BASE = 5; WHISPER.MAX_NIGHT = 8;
for (let i = 0; i < DAY * 12; i++) { s.step(); for (const v of s.vamps()) if (v.inHut) vampInHut++; }
WHISPER.BASE = oldBase; WHISPER.MAX_NIGHT = 3;
const ws = s.wstats; console.log('  stats', JSON.stringify(ws));
ws.whispers > 0 ? ok(ws.whispers + ' whispers logged') : fail('no whispers');
ws.charmed > 0 && L.some(l => /has been charmed/.test(l.text)) ? ok(ws.charmed + ' charmed') : fail('nobody charmed');
ws.opened > 0 && doorEvents === ws.opened - opened0 ? ok(ws.opened + ' doors unbarred, each with a banner event') : fail('door open/banner mismatch ' + ws.opened + '/' + doorEvents);
ws.caught > 0 ? ok(ws.caught + ' openers caught by the inside watch') : fail('inside watch never caught anyone');
ws.guarded > 0 ? ok(ws.guarded + ' guard rolls at the door') : fail('guard never rolled at a door');
ws.cast > 0 && s.ents.some(o => o.exReason === 'opener') ? ok(ws.cast + ' openers cast out (exReason opener)') : fail('no opener cast out');
vampInHut === 0 ? ok('vampires never inside a hut (v.inHut ticks 0)') : fail('vampire inHut ticks ' + vampInHut);
const stefanAlive = s.ents.some(v => v.name === 'Stefan' && v.alive); stefanAlive ? ok('Stefan alive (vampires never killed)') : fail('Stefan gone');
const kinds = new Set(L.filter(l => /whisper|charmed|unbarred|caught .* at the door|unbarring the door|door unbarred/.test(l.text)).map(l => l.kind));
[...kinds].every(k => ['vamp', 'fight', 'exile', 'tribe', 'death', 'social'].includes(k)) ? ok('whisper log lines use existing log styles: ' + [...kinds].join(',')) : fail('odd log kinds ' + [...kinds]);
// 4. openers are the least welcome exiles: the adoption penalty beats hoarders (30)
WHISPER.REASON_PEN > 30 ? ok('opener adoption penalty ' + WHISPER.REASON_PEN + ' > hoarder 30') : fail('opener penalty too low');
for (const t of L.filter(l => /unbarred|caught .* at the door|cast out .* unbarring/.test(l.text)).slice(0, 4)) console.log('   log:', t.text);
console.log(process.exitCode ? 'WHISPER TEST FAILED' : 'whisper test passed');
