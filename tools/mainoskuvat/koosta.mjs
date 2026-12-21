// composes the ad images: game screens and leaf close-ups on the pond, a phone in hand, the Pisara logo
import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync, writeFileSync } from 'node:fs';
const dir = process.argv[2], out = process.argv[3], only = process.argv[4];   // dir holds the screens and leaves ruutu.mjs made
const ICON = new URL('../../kauppa/play-kuvake-512.png', import.meta.url).href;
const FORMATS = { vaaka: [1200, 628], nelio: [1200, 1200], pysty: [1200, 1500], korkea: [1080, 1920] };

function ripples(w, h, seed) {
  let x = seed; const r = () => (x = (x * 16807) % 2147483647) / 2147483647;
  let s = '';
  for (let i = 0; i < 16; i++) { const cx = r() * w, cy = r() * h, rr = (40 + r() * 140) * w / 1200; s += `<ellipse cx="${cx}" cy="${cy}" rx="${rr}" ry="${rr * 0.35}" fill="none" stroke="rgba(160,220,210,0.06)" stroke-width="${2 * w / 1200}"/>`; }
  return `<svg class="full" viewBox="0 0 ${w} ${h}">${s}</svg>`;
}
function logo(x, y, icon, text, stacked) {
  return `<div class="logo${stacked ? ' stack' : ''}" style="left:${x}px;top:${y}px;--i:${icon}px;--t:${text}px"><img src="${ICON}"><b>Pis<i>a</i>ra</b></div>`;
}
// a phone tilted in 3D; everything in phone units: the phone is 100 wide
function phone({ cx, cy, w, angle, screen, tap = null, rx = 0, ry = 0 }) {
  const b = 3.6, sw = 100 - 2 * b, sh = sw * 868 / 400, H = sh + 2 * b, k = w / 100;
  let fing = '';
  if (tap) {
    // the game's own touch marker is on the screen; rings round it show the press
    const tx = b + tap[0] * sw / 400, ty = b + tap[1] * sh / 868;
    fing = `<circle cx="${tx}" cy="${ty}" r="2.2" fill="rgba(244,201,93,0.9)"/>
      <circle cx="${tx}" cy="${ty}" r="8.5" fill="none" stroke="rgba(244,201,93,0.75)" stroke-width="1.3"/>
      <circle cx="${tx}" cy="${ty}" r="14" fill="none" stroke="rgba(244,201,93,0.4)" stroke-width="1.1"/>`;
  }
  return `<div class="phone" style="left:${cx - w / 2}px;top:${cy - H * k / 2}px;width:${w}px;height:${H * k}px;transform:perspective(${w * 6}px) rotateX(${rx}deg) rotateY(${ry}deg) rotate(${angle}deg)">
    <svg viewBox="0 0 100 ${H}" style="overflow:visible;width:100%;height:100%">
      <defs>
        <linearGradient id="glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="rgba(255,255,255,0.10)"/><stop offset="0.4" stop-color="rgba(255,255,255,0)"/></linearGradient>
        <clipPath id="scr"><rect x="${b}" y="${b}" width="${sw}" height="${sh}" rx="7.5"/></clipPath>
        <filter id="sh" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="5" stdDeviation="6" flood-color="#000" flood-opacity="0.55"/></filter>
      </defs>
      <rect x="0" y="0" width="100" height="${H}" rx="11" fill="#101415" stroke="#3a4448" stroke-width="0.8" filter="url(#sh)"/>
      <image href="${screen}" x="${b}" y="${b}" width="${sw}" height="${sh}" clip-path="url(#scr)" preserveAspectRatio="xMidYMid slice"/>
      <rect x="${b}" y="${b}" width="${sw}" height="${sh}" rx="7.5" fill="url(#glass)"/>
      <circle cx="50" cy="${b + 3.4}" r="1.5" fill="#050707"/>
      ${fing}
    </svg></div>`;
}
const CSS = `
* { margin: 0; box-sizing: border-box; }
body { width: var(--w); height: var(--h); overflow: hidden; position: relative; background: radial-gradient(120% 90% at 50% 40%, #12393a 0%, #0b2427 55%, #061719 100%); font-family: Fredoka, sans-serif; }
.full { position: absolute; inset: 0; width: 100%; height: 100%; }
.logo { position: absolute; display: flex; align-items: center; gap: calc(var(--i) * 0.2); z-index: 5; }
.logo img { width: var(--i); height: var(--i); border-radius: 23%; box-shadow: 0 4px 18px rgba(0,0,0,0.45); }
.logo b { font-weight: 600; font-size: var(--t); color: #eef6e8; line-height: 1; letter-spacing: 0.01em; text-shadow: 0 3px 14px rgba(0,0,0,0.45); }
.logo b i { font-style: normal; color: #9fd8f0; }
.logo.stack { flex-direction: column; }
.phone { position: absolute; transform-origin: 50% 50%; }
.leaf { position: absolute; background-repeat: no-repeat; }
.vign { position: absolute; inset: 0; pointer-events: none; }
.l3 { position: absolute; filter: drop-shadow(0 46px 40px rgba(0,0,0,0.6)); }
.l3 img { width: 100%; height: 100%; display: block; transform-origin: 50% 50%; }
`;
const LOGO = { korkea: [80, 100, 120, 100], pysty: [72, 66, 108, 90], nelio: [80, 70, 104, 86], vaaka: [70, 56, 96, 80] };
const lg = fmt => logo(...LOGO[fmt]);
const lgSide = fmt => fmt === 'vaaka' ? logo(96, 254, 120, 104) : lg(fmt);
const PH = {
  kallistus: { korkea: [540, 1060, 600, -10], pysty: [600, 880, 490, -10], nelio: [640, 690, 430, -10], vaaka: [900, 420, 300, -10] },
  kosketus: { korkea: [520, 1040, 620, 6], pysty: [580, 860, 500, 6], nelio: [620, 680, 440, 6], vaaka: [880, 400, 300, 6] },
};
// the leaf on its own, tilted in 3D like a tray on the pond
function leaf3d({ cx, cy, w, rx, rz, img, p = 2600 }) {
  const h = w * 4142 / 2630;
  return `<div class="l3" style="left:${cx - w / 2}px;top:${cy - h / 2}px;width:${w}px;height:${h}px;perspective:${p}px">
    <img src="${img}" style="transform:rotateX(${rx}deg) rotateZ(${rz}deg)"></div>`;
}
const L3 = {
  korkea: [540, 1090, 820, 30, -8], pysty: [600, 860, 700, 30, -8], nelio: [640, 680, 540, 32, -8], vaaka: [730, 380, 470, 48, -82],
};
const PAGES = {};
for (const t of ['reiat', 'hunaja', 'varit'])
  PAGES[`lehti-${t}`] = Object.fromEntries(Object.entries(L3).map(([f, [cx, cy, w, rx, rz]]) =>
    [f, () => lg(f) + leaf3d({ cx, cy, w, rx, rz, img: `lehti-${t}-leikattu.png` })]));
for (const lang of ['fi', 'en']) {
  PAGES[`kallistus-${lang}`] = Object.fromEntries(Object.entries(PH.kallistus).map(([f, [cx, cy, w, angle]]) =>
    [f, () => lgSide(f) + phone({ cx, cy, w, angle, screen: `kallistus-${lang}.png`, rx: 10, ry: -16 })]));
  PAGES[`kosketus-${lang}`] = Object.fromEntries(Object.entries(PH.kosketus).map(([f, [cx, cy, w, angle]]) =>
    [f, () => lgSide(f) + phone({ cx, cy, w, angle, screen: `kosketus-${lang}.png`, tap: [320.4, 703.6], rx: 8, ry: 14 })]));
}
const b = await chromium.launch();
for (const [name, pages] of Object.entries(PAGES)) {
  for (const [fmt, fn] of Object.entries(pages)) {
    if (only && !only.split(',').some(o => `${name}-${fmt}`.startsWith(o))) continue;
    const [w, h] = FORMATS[fmt];
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fredoka:wght@600&display=block"><style>${CSS}</style></head>
      <body style="--w:${w}px;--h:${h}px">${ripples(w, h, name.length * 97 + w)}${fn(w, h)}</body></html>`;
    writeFileSync(`${dir}/_sivu.html`, html);
    const pg = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    await pg.goto(`file://${dir}/_sivu.html`); await pg.evaluate(() => document.fonts.ready); await pg.waitForTimeout(300);
    await pg.screenshot({ path: `${out}/${name}-${fmt}.png` });
    await pg.close();
    console.log(name, fmt);
  }
}
await b.close();
