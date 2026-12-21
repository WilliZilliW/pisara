// renders game scenes with the game's own renderer: a phone screen (HUD hidden) or a big leaf for close-ups.
// Each scene can paint the trails the drops rolled along, and show the game's own touch marker.
import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync, writeFileSync } from 'node:fs';
const root = new URL('../..', import.meta.url).pathname.replace(/\/$/, ''), out = process.argv[2], specs = JSON.parse(readFileSync(process.argv[3], 'utf8'));
const only = process.argv[4];
const html = `<script>window.PISARA_TEST=true;window.Capacitor={isNativePlatform:()=>true,Plugins:{}};try{localStorage.setItem('pisara-symbolit','0')}catch(e){}</script>`
 + readFileSync(root + '/www/index.html', 'utf8').replace('show() { updateHud(); },', 'show() { updateHud(); }, g: () => ({ drops, view, bgx, pointer, state }),') + '<style>#toast,#menu,#result{display:none!important}</style>';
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
  const v = await pg.evaluate((spec) => {
    // a scene can stand in for a real level, so the top bar shows that level's number, world and name
    const at = spec.replace != null ? spec.replace : PISARA_LEVELS.length, o = PISARA_LEVELS[at] || {};
    PISARA_LEVELS[at] = Object.assign({ name: o.name || 'promo', maxLoss: o.maxLoss || 1, par: o.par || 1, gaps: [] }, spec.level);
    const Sm = window.pisaraSim; Sm.load(at); const G = Sm.g;
    if (spec.honeyDrops) { const o = JSON.parse(Sm.snap()); for (const i of spec.honeyDrops) o.drops[i].h = 1; Sm.restore(JSON.stringify(o)); }
    for (const [x, y, t] of spec.runs || []) Sm.run(x, y, t);
    // trail: record every drop's path while it rolls, then paint the paths on the leaf under the drops
    const paths = new Map();
    for (const [x, y, t] of spec.trail || []) {
      const n = Math.round(t / (1 / 120));
      for (let i = 0; i < n; i++) {
        Sm.run(x, y, 1 / 120);
        for (const d of G().drops) { if (!paths.has(d)) paths.set(d, []); paths.get(d).push([d.x, d.y, d.r]); }
      }
    }
    const { s, ox, oy, dpr } = G().view, bgx = G().bgx, pointer = G().pointer;
    const keep = Math.round((spec.keep || 0.5) * 120);
    // the trails go on a canvas of their own, then onto the leaf softened, like a streak of motion
    const tc = document.createElement('canvas'); tc.width = G().bgx.canvas.width; tc.height = G().bgx.canvas.height;
    const t = tc.getContext('2d'); t.setTransform(dpr * s, 0, 0, dpr * s, dpr * ox, dpr * oy); t.lineCap = 'round';
    for (const [d, p0] of paths) {
      if (d.fall) continue;
      const p = p0.slice(-keep), n = p.length;
      if (n < 3) continue;
      const rgb = d.h ? '214, 132, 26' : d.c ? { 1: '226, 72, 62', 2: '242, 200, 56', 4: '58, 123, 224', 3: '240, 138, 44', 6: '63, 174, 90', 5: '142, 90, 214', 7: '122, 90, 58' }[d.c] : null;
      for (let i = 1; i < n; i++) {
        const f = i / n, r = p[i][2];
        if (Math.hypot(p[i][0] - p[n - 1][0], p[i][1] - p[n - 1][1]) < p[n - 1][2] * 0.95) continue;   // not under the drop itself
        t.beginPath(); t.moveTo(p[i - 1][0], p[i - 1][1]); t.lineTo(p[i][0], p[i][1]);
        t.lineWidth = r * 1.5 * Math.pow(f, 0.5);
        t.strokeStyle = rgb ? `rgba(${rgb}, ${(spec.trailA || 0.5) * f * f})` : `rgba(226, 250, 214, ${(spec.trailA || 0.3) * f * f})`; t.stroke();
      }
    }
    bgx.save(); bgx.setTransform(1, 0, 0, 1, 0, 0); bgx.filter = `blur(${(spec.blur || 0.5) * dpr * s}px)`;
    bgx.drawImage(tc, 0, 0); bgx.restore();
    if (spec.pointer) { pointer.active = true; pointer.sx = ox + spec.pointer[0] * s; pointer.sy = oy + spec.pointer[1] * s; }
    Sm.show();
    return { s, ox, oy, state: G().state, n: G().drops.length };
  }, spec);
  await pg.waitForTimeout(500);
  await pg.screenshot({ path: `${out}/${name}.png` });
  writeFileSync(`${out}/${name}.json`, JSON.stringify(Object.assign({ dsf: vp.dsf }, v)));
  await pg.close();
  console.log(name, JSON.stringify(v));
}
await b.close();
