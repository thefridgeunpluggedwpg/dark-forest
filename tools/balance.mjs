// v0.15.0 balance harness: seeded headless games at default settings or with the coven summoned to the cap on night 1.
// Outcome: the coven WINS if the island falls (24 or fewer Thronglets left) within N nights (default 40);
// the Thronglets WIN if they hold out for all N nights. Game length = nights played.
// Usage: node tools/balance.mjs <seed> [nights=40] [default|max]   (env DF_FPV / DF_PPV / DF_FMIN / DF_TD / DF_SOFT override the scaling knobs)
for (const k of ['DF_FPV', 'DF_PPV', 'DF_FMIN', 'DF_TD', 'DF_SOFT']) if (process.env[k] != null) globalThis[k] = +process.env[k];
const { World } = await import('../js/world.js'); const { Sim, DAY, VAMP_CAP } = await import('../js/sim.js');
const seed = +process.argv[2] || 42, days = +process.argv[3] || 40, mode = process.argv[4] || 'default';
const s = new Sim(new World(seed), seed); const L = []; s.onLog = l => L.push(l.text);
const founders = s.thronglets().length;
if (mode === 'max') { let n = 0; while (s.vamps().length < VAMP_CAP && n++ < 200) if (!s.godVampire(null, null)) break; }
const pops = []; let ended = 0, vmax = 0;
for (let d = 0; d < days; d++) { for (let i = 0; i < DAY; i++) s.step(); const n = s.thronglets().length; pops.push(n); vmax = Math.max(vmax, s.vamps().length); if (n <= 24) { ended = d + 1; break; } }
const c = re => L.filter(t => re.test(t)).length;
console.log(JSON.stringify({ seed, mode, nights: pops.length, founders, end: pops[pops.length - 1], peak: Math.max(...pops), min: Math.min(...pops), vampCap: VAMP_CAP, vampsPeak: vmax, kills: s.stats.kills, turned: s.stats.turned, perished: c(/tribe has perished/), fell: !!ended, thrWin: !ended, ws: s.wstats || null, pops: pops.join(' ') }));
