// Renders moments of real levels with the game's own renderer and physics: a phone screen (with the game's top bar)
// or the leaf alone. A scene plays its level's three-star walkthrough (tools/ohjeet.js) in quarter moves and stops
// partway, so the drops are where a player would have them. The drops' last moves leave a faint wet trail, and a
// touch scene shows the game's own touch marker where a finger would press for that tilt.
import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync, writeFileSync } from 'node:fs';
const root = new URL('../..', import.meta.url).pathname.replace(/\/$/, ''), out = process.argv[2], specs = JSON.parse(readFileSync(process.argv[3], 'utf8'));
const only = process.argv[4];
const html = `<script>window.PISARA_TEST=true;window.Capacitor={isNativePlatform:()=>true,Plugins:{}};try{localStorage.setItem('pisara-symbolit','0')}catch(e){}</script>`
 + readFileSync(root + '/www/index.html', 'utf8').replace('show() { updateHud(); },', 'show() { updateHud(); }, g: () => ({ drops, view, bgx, pointer, state }),') + '<style>#toast,#menu,#result{display:none!important}</style>';
if (!html.includes('g: () => ({ drops')) throw new Error('www/index.html has changed: the test hook to hang on to is gone');
writeFileSync(root + '/www/_promo3.html', html + '<style>#hud{display:none!important}</style>');
writeFileSync(root + '/www/_promo3h.html', html);
const VIEW = { phone: { width: 400, height: 868, dsf: 3 }, big: { width: 1300, height: 2120, dsf: 2 } };
const b = await chromium.launch();
for (const [name, spec] of Object.entries(specs)) {
  if (only && !only.split(',').includes(name)) continue;
  const vp = VIEW[spec.view || 'big'];
  const pg = await b.newPage({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.dsf });
  pg.on('pageerror', e => console.log('ERR', e.message));
  await pg.addInitScript(l => { try { localStorage.setItem('pisara-kieli', l); } catch (e) {} }, spec.lang || 'fi');
  await pg.goto(`file://${root}/www/${spec.hud ? '_promo3h' : '_promo3'}.html`); await pg.waitForTimeout(900);
  await pg.addScriptTag({ path: root + '/tools/ohjeet.js' });
  const v = await pg.evaluate((spec) => {
    const D = Math.SQRT1_2, DIRS = { Y: [0, -1], YO: [D, -D], O: [1, 0], AO: [D, D], A: [0, 1], AV: [-D, D], V: [-1, 0], YV: [-D, -D] };
    const tiltOf = m => { if (m === '-') return [0, 0]; const h = m.endsWith('~'), [x, y] = DIRS[h ? m.slice(0, -1) : m]; return h ? [x / 2, y / 2] : [x, y]; };
    const Sm = window.pisaraSim; Sm.load(spec.level - 1); const G = Sm.g;
    const moves = PISARA_OHJEET[spec.level].split(/\s+/);
    // quarter moves: the walkthrough holds each move 0.5 s; the last `trail` quarters are recorded for the trails
    const paths = new Map(), from = spec.quarters - (spec.trail || 1);
    let tilt = [0, 0];
    for (let q = 0; q < spec.quarters; q++) {
      tilt = tiltOf(moves[Math.floor(q / 2)]);
      if (q < from) { Sm.run(tilt[0], tilt[1], 0.25); continue; }
      for (let i = 0; i < 30; i++) {
        Sm.run(tilt[0], tilt[1], 1 / 120);
        for (const d of G().drops) { if (!paths.has(d)) paths.set(d, []); paths.get(d).push([d.x, d.y, d.r]); }
      }
    }
    const { s, ox, oy, dpr } = G().view, bgx = G().bgx, pointer = G().pointer;
    // the trails go on a canvas of their own, then onto the leaf softened: a faint wet sheen where a drop glided
    const tc = document.createElement('canvas'); tc.width = bgx.canvas.width; tc.height = bgx.canvas.height;
    const t = tc.getContext('2d'); t.setTransform(dpr * s, 0, 0, dpr * s, dpr * ox, dpr * oy); t.lineCap = 'round';
    for (const [d, p] of paths) {
      const n = p.length;
      if (d.fall || n < 3) continue;
      const rgb = d.h ? '214, 132, 26' : d.c ? { 1: '226, 72, 62', 2: '242, 200, 56', 4: '58, 123, 224', 3: '240, 138, 44', 6: '63, 174, 90', 5: '142, 90, 214', 7: '122, 90, 58' }[d.c] : '226, 250, 214';
      for (let i = 1; i < n; i++) {
        const f = i / n, r = p[i][2];
        if (Math.hypot(p[i][0] - p[n - 1][0], p[i][1] - p[n - 1][1]) < p[n - 1][2] * 0.95) continue;   // not under the drop itself
        t.beginPath(); t.moveTo(p[i - 1][0], p[i - 1][1]); t.lineTo(p[i][0], p[i][1]);
        t.lineWidth = r * 0.85 * Math.pow(f, 0.5);
        t.strokeStyle = `rgba(${rgb}, ${(spec.trailA || 0.26) * f * f})`; t.stroke();
      }
    }
    bgx.save(); bgx.setTransform(1, 0, 0, 1, 0, 0); bgx.filter = `blur(${0.8 * dpr * s}px)`;
    bgx.drawImage(tc, 0, 0); bgx.restore();
    // a touch tilts the leaf towards where it presses, at the game's own reach (0.45 of the leaf's width)
    let tap = null;
    if (spec.touch) {
      const reach = Math.min(100, 160) * s * 0.45;
      tap = [ox + 50 * s + tilt[0] * reach, oy + 80 * s + tilt[1] * reach];
      pointer.active = true; pointer.sx = tap[0]; pointer.sy = tap[1];
    }
    Sm.show();
    return { s, ox, oy, tap, focus: spec.focus || null, state: G().state, drops: Sm.info().drops.map(d => d.slice(0, 3).map(x => +x.toFixed(1))) };
  }, spec);
  await pg.waitForTimeout(500);
  await pg.screenshot({ path: `${out}/${name}.png` });
  writeFileSync(`${out}/${name}.json`, JSON.stringify(Object.assign({ dsf: vp.dsf, width: vp.width }, v)));
  await pg.close();
  console.log(name, JSON.stringify(v));
}
await b.close();
