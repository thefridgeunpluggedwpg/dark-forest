// v0.15.0 phone check (Playwright + system Chrome): portrait 390x844 and short landscape 844x390.
// Storm tap-spawn through the real touch path (valid tap lands at the tap point, invalid tap spawns nothing + toast),
// a forced Whisper door at night for a screenshot, and zero console errors.
// Usage: node tools/phone-v015.mjs http://127.0.0.1:8977/ /workspace/dark-forest-shots/v015/
import { chromium } from '/usr/local/lib/pnpm/5/.pnpm/playwright-core@1.59.1/node_modules/playwright-core/index.mjs';
const URL = process.argv[2] || 'http://127.0.0.1:8977/', OUT = process.argv[3] || '/workspace/dark-forest-shots/v015/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0; const fail = m => { console.log('FAIL:', m); fails++; }, ok = m => console.log('  ok', m);
for (const [W, H, tag] of [[390, 844, 'portrait'], [844, 390, 'landscape'], [740, 360, 'landscape-short']]) {
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p = await ctx.newPage(); const errs = [];
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', e => errs.push(String(e)));
  await p.goto(URL + '?nosw=1'); await p.waitForFunction(() => window.DF && window.DF.sim && window.DF.sim.tick > 5, null, { timeout: 60000 });
  await p.waitForTimeout(2500);
  const ver = await p.evaluate(() => window.DF.version); ver === '0.15.0' ? ok(tag + ' version ' + ver) : fail('version ' + ver);
  const sel = await p.evaluate(() => getComputedStyle(document.body).userSelect || getComputedStyle(document.body).webkitUserSelect); sel === 'none' ? ok('text selection off') : fail('user-select ' + sel);
  await p.screenshot({ path: OUT + tag + '_01_day.png' });
  if (H > W) { // the game is landscape-only on phones: portrait shows the rotate prompt
    const rot = await p.evaluate(() => { const r = document.getElementById('rotate'); return !!(r && getComputedStyle(r).display !== 'none' && r.getBoundingClientRect().height > 100); });
    rot ? ok('portrait shows the rotate-to-landscape prompt') : fail('portrait rotate prompt missing');
    errs.length ? fail(tag + ' console errors: ' + errs.slice(0, 5).join(' | ')) : ok(tag + ' no console errors'); await ctx.close(); continue; }
  // ---- storm tap-spawn: valid tornado tap ----
  const spots = await p.evaluate(() => { const s = window.DF.sim; s.nextStorm = 1e9; const f = (k, want, sea) => { for (let z = 40; z < 480; z += 9) for (let x = 40; x < 480; x += 9) { const zz = s.stormZone(k, x, z).ok, isSea = s.w.region[z * 512 + x] === 0; if (zz === want && (sea == null || sea === isSea)) return [x, z]; } };
    return { tIn: f('tornado', true), tSea: f('tornado', false, true), hIn: f('hurricane', true, false), hOut: f('hurricane', false) }; });
  const tapCase = async (kind, spot, expectOk, label) => {
    // pick a screen point that is really the map canvas (not a panel), then aim the camera so that point sits on the sample spot
    const pt = await p.evaluate(([W, H]) => { const cv = document.querySelector('canvas'); for (const [fx, fy] of [[0.5, 0.42], [0.5, 0.3], [0.35, 0.35], [0.65, 0.3], [0.5, 0.55], [0.3, 0.6]]) { const x = Math.round(W * fx), y = Math.round(H * fy), el = document.elementFromPoint(x, y); if (el && el.tagName === 'CANVAS') return [x, y]; } return [Math.round(W / 2), Math.round(H / 3)]; }, [W, H]);
    await p.evaluate(([kind, x, z, px, py]) => { const s = window.DF.sim; if (s.wx) s.endStorm(); s.wx = null; s.godCool = { volcano: 0, storm: 0 }; const c = window.DF.cam; c.follow = null; if (c.dist) c.dist = 60; c.tx = x; c.tz = z;
      const w0 = window.DF.toWorld(px, py); c.tx += x - w0.x; c.tz += z - w0.z;
      const b = document.querySelector('#godDis [data-dis="' + kind + '"]'); b.disabled = false; b.click(); }, [kind, spot[0], spot[1], pt[0], pt[1]]);
    await p.waitForTimeout(400);
    const armed = await p.evaluate(() => window.DF.mode); if (!armed.startsWith('storm:')) { fail(label + ': tool not armed (' + armed + ')'); return; }
    const [tx, ty] = pt; const want = await p.evaluate(([a, c]) => window.DF.toWorld(a, c), [tx, ty]);
    await p.touchscreen.tap(tx, ty); await p.waitForTimeout(500);
    const r = await p.evaluate(() => { const s = window.DF.sim, t = document.getElementById('dfToast'); return { wx: s.wx ? { sx: s.wx.sx, sz: s.wx.sz, kind: s.wx.kind } : null, toast: t && !t.classList.contains('hidden') ? t.textContent : null, last: window.DF_lastStorm, mode: window.DF.mode }; });
    if (expectOk) { const d = r.wx ? Math.hypot(r.wx.sx - want.x, r.wx.sz - want.z) : 99; r.wx && r.wx.kind === kind && d < 1.5 ? ok(tag + ' ' + label + ': ' + kind + ' formed ' + d.toFixed(2) + ' tiles from the tap') : fail(label + ' ' + JSON.stringify(r) + ' want ' + JSON.stringify(want)); }
    else { !r.wx && r.toast ? ok(tag + ' ' + label + ': nothing spawned, toast "' + r.toast + '", tool still armed=' + r.mode) : fail(label + ' ' + JSON.stringify(r)); }
    return r;
  };
  await tapCase('tornado', spots.tIn, true, 'valid tornado tap');
  await p.waitForTimeout(1500); await p.screenshot({ path: OUT + tag + '_02_tornado_at_tap.png' });
  await tapCase('tornado', spots.tSea, false, 'tornado tap on the sea'); await p.screenshot({ path: OUT + tag + '_03_invalid_toast.png' });
  await p.evaluate(() => { if (window.DF.mode.startsWith('storm:')) document.querySelector('#godDis [data-dis="tornado"]').click(); });
  await tapCase('hurricane', spots.hIn, true, 'valid hurricane tap (coast)');
  await tapCase('hurricane', spots.hOut, false, 'hurricane tap deep inland');
  await p.evaluate(() => { const s = window.DF.sim; if (s.wx) s.endStorm(); s.wx = null; if (window.DF.mode.startsWith('storm:')) document.querySelector('#godDis [data-dis="hurricane"]').click(); });
  // ---- The Whisper at night: force a charmed member to unbar a door, frame it, screenshot ----
  if (tag === 'landscape') {
    const info = await p.evaluate(() => { const s = window.DF.sim; s.nextStorm = 1e9; let n = 0; while (!(s.tod > 0.84 && s.tod < 0.86) && n++ < 2400) s.step();
      const tr = s.villages().find(t => t.members.size >= 4 && t.huts.length); const e = s.members(tr).find(o => o.home && o.guardOf == null && o.id !== tr.chief) || s.members(tr).find(o => o.home);
      tr.guards = []; e.charmed = s.nightKey(); s.wstats = s.wstats || { whispers: 0, charmed: 0, opened: 0, caught: 0, cast: 0, kills: 0, guarded: 0 };
      tr.whisper = { e: e.id, v: (s.vamps()[0] || {}).id, t: s.tick, state: 'wait' }; s.step(); s.step();
      const h = e.home; const c = window.DF.cam; c.follow = null; c.tx = h.door.x + 0.5; c.tz = h.door.z; if (c.dist) c.dist = 16; return { tribe: tr.name, e: e.name, unbarred: !!h.unbarred, state: tr.whisper && tr.whisper.state, tod: s.tod }; });
    info.unbarred ? ok('night door unbarred by ' + info.e + ' in ' + info.tribe + ' (tod ' + info.tod.toFixed(2) + ')') : fail('door not unbarred ' + JSON.stringify(info));
    await p.evaluate(() => window.DF.setSpeed && window.DF.setSpeed(0)); await p.waitForTimeout(1500);
    await p.screenshot({ path: OUT + tag + '_04_night_whisper_open_door.png' });
    const log = await p.evaluate(() => [...document.querySelectorAll('#logList div')].slice(0, 6).map(d => d.className + ' ' + d.textContent));
    log.some(l => /unbarred a door/.test(l)) ? ok('event log shows the door line: ' + log.find(l => /unbarred/.test(l))) : fail('no door line in the log');
    const banner = await p.evaluate(() => { const b = document.getElementById('eventBanner'); return b && b.textContent; }); /unbarred/.test(banner || '') ? ok('banner: ' + banner) : fail('no door banner');
  }
  errs.length ? fail(tag + ' console errors: ' + errs.slice(0, 5).join(' | ')) : ok(tag + ' no console errors');
  await ctx.close();
}
await b.close(); console.log(fails ? 'PHONE CHECK FAILED (' + fails + ')' : 'phone check passed'); process.exitCode = fails ? 1 : 0;
