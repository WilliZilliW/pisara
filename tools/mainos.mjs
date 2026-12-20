// Builds the playable ad (HTML5 asset) for the Google Ads App campaigns from pisara.html: two real levels played by
// touch, then an end card whose button opens the Play Store page through Google's ExitApi.
//   node tools/mainos.mjs
// Output: kauppa/mainoskampanja/html5/{fi,en}/index.html (preview in a browser) and pisara-pelattava-{fi,en}.zip (upload).
//
// Google's rules (support.google.com/google-ads/answer/9981650): a ZIP of at most 5 MB, <!DOCTYPE html> with html and
// body tags, an ad.orientation meta tag, exitapi.js in the head, explicit end tags (<path></path>, not <path/>),
// no external files except Google Fonts, no local storage, and no sound before the player touches the ad.
import { readFileSync, writeFileSync, mkdirSync, rmSync, statSync } from 'fs';
import { execFileSync } from 'child_process';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'kauppa', 'mainoskampanja', 'html5');

// levels in the version on Google Play: change to 100 once the version with Kumpareet is out
const STORE_LEVELS = 90;
// the levels played in the ad (0-based): Neljä kulmaa (five drops, any corner gathers them) and Reikä lehdessä (a hole)
const AD_LEVELS = [2, 4];
// the end card appears at the latest this long after the first touch, and after this many losses on one level
const MAX_SECONDS = 60, MAX_TRIES = 3;

const TEXTS = {
  fi: {
    level: 'Taso {k}/{n}',
    hint1: 'Paina lehteä sormella', hint1sub: 'Pisarat valuvat sinne. Yhdistä ne yhdeksi.',
    hint2: 'Varo reikää', hint2sub: 'Reikää pienempi pisara putoaa läpi, isompi vierii yli.',
    won: 'Yksi pisara!', retry: 'Yritä uudelleen',
    endWon: 'Hienoa!', endLost: 'Melkein!',
    endText: `Pisarassa kallistat puhelinta ja ohjaat vesipisarat yhteen. ${STORE_LEVELS} tasoa, joissa on reikiä, paahtavaa aurinkoa, värejä ja hunajaa. Ilmainen.`,
    cta: 'Pelaa ilmaiseksi', again: 'Pelaa uudelleen', pill: 'Asenna',
  },
  en: {
    level: 'Level {k}/{n}',
    hint1: 'Press the leaf', hint1sub: 'The drops roll that way. Merge them into one.',
    hint2: 'Mind the hole', hint2sub: 'A drop smaller than the hole falls through, a bigger one rolls over.',
    won: 'One drop!', retry: 'Try again',
    endWon: 'Well done!', endLost: 'So close!',
    endText: `In Pisara you tilt your phone to guide water drops together. ${STORE_LEVELS} levels with holes, scorching sun, colours and honey. Free to play.`,
    cta: 'Play free', again: 'Play again', pill: 'Install',
  },
};

const AD_CSS = `<style>
/* playable ad: no menu, level buttons or tilt; a small install button in the bar, a hint, a banner and an end card */
#btn-menu, #btn-skip, #btn-restart, #symbols-hud, #tilt-toggle, #menu, #result, #toast { display: none !important; }
.ad-pill {
  flex: none; height: 40px; padding: 0 16px; border-radius: 20px; border: 0; cursor: pointer;
  background: var(--sun); color: var(--sun-ink); font: 600 15px var(--body);
}
.ad-hint { position: fixed; inset: 0; z-index: 3; pointer-events: none; }
.ad-finger {
  position: absolute; left: 50%; top: 52%; width: 46px; height: 46px; margin: -23px 0 0 -23px; border-radius: 50%;
  background: rgba(255, 255, 255, 0.55); box-shadow: 0 0 0 8px rgba(255, 255, 255, 0.18);
  animation: ad-press 1.8s ease-in-out infinite;
}
@keyframes ad-press {
  0% { transform: translate(0, 0) scale(1.25); opacity: 0; }
  15% { transform: translate(0, 0) scale(1); opacity: 1; }
  70% { transform: translate(-24vmin, 30vmin) scale(1); opacity: 1; }
  100% { transform: translate(-24vmin, 30vmin) scale(1); opacity: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .ad-finger { animation: none; transform: translate(-24vmin, 30vmin); }
}
.ad-hint-text {
  position: absolute; left: 50%; bottom: calc(env(safe-area-inset-bottom, 0px) + 22px); transform: translateX(-50%);
  width: max-content; max-width: calc(100% - 32px); box-sizing: border-box; margin: 0;
  background: var(--panel); border: 1px solid var(--line); border-radius: 16px; padding: 12px 16px; text-align: center;
}
.ad-hint-text b { display: block; font: 600 20px var(--display); }
.ad-hint-text span { display: block; color: var(--muted); font-size: 14px; line-height: 1.4; margin-top: 2px; }
.ad-banner {
  position: fixed; left: 50%; top: 42%; transform: translate(-50%, -50%); z-index: 3; pointer-events: none;
  font: 600 40px var(--display); text-align: center; text-shadow: 0 3px 18px rgba(0, 0, 0, 0.5); white-space: nowrap;
}
.ad-banner small { display: block; font-size: 32px; color: var(--sun); letter-spacing: 0.1em; }
.ad-end .panel { text-align: center; }
.ad-end .brand { font-size: 64px; }
.ad-end .btn.primary { font-size: 18px; padding: 16px; }
</style>`;

const AD_MARKUP = `
<div class="ad-hint" id="ad-hint" hidden>
  <div class="ad-finger" id="ad-finger"></div>
  <p class="ad-hint-text"><b id="ad-hint-title"></b><span id="ad-hint-sub"></span></p>
</div>
<div class="ad-banner" id="ad-banner" hidden></div>
<div class="overlay ad-end" id="ad-end" hidden>
  <div class="panel">
    <h1 class="brand">Pis<i>a</i>ra</h1>
    <h2 id="ad-end-title"></h2>
    <p class="lead" id="ad-end-text"></p>
    <div class="row"><button type="button" class="btn primary" id="ad-cta"></button></div>
    <div class="row"><button type="button" class="btn" id="ad-again"></button></div>
  </div>
</div>
`;

// runs before the game: an in-memory stand-in for local storage, and window.PISARA_MAINOS, which the game calls
const adScript = (lang) => `<script>
var adStore = { getItem: function () { return null; }, setItem: function () {} };
(function () {
  var T = ${JSON.stringify(TEXTS[lang])};
  var LEVELS = ${JSON.stringify(AD_LEVELS)}, MAX_MS = ${MAX_SECONDS * 1000}, MAX_TRIES = ${MAX_TRIES};
  var api = null, stage = 0, tries = 0, playing = false, over = false, held = false;
  var lastTouch = 0, firstTouch = 0, bannerTimer = null, nextTimer = null, hintTimer = null;
  function $(id) { return document.getElementById(id); }
  function exit() { if (window.ExitApi) window.ExitApi.exit(); }

  function hint(title, sub, finger, ms) {
    $('ad-hint-title').textContent = title; $('ad-hint-sub').textContent = sub;
    $('ad-finger').hidden = !finger; $('ad-hint').hidden = false;
    clearTimeout(hintTimer);
    if (ms) hintTimer = setTimeout(function () { $('ad-hint').hidden = true; }, ms);
  }
  function banner(text, stars) {
    var b = $('ad-banner');
    b.textContent = text;
    if (stars) { var s = document.createElement('small'); s.textContent = new Array(stars + 1).join('★'); b.appendChild(s); }
    b.hidden = false;
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(function () { b.hidden = true; }, 1500);
  }
  function play(k) {
    clearTimeout(nextTimer);
    if (k !== stage) tries = 0;
    stage = k; playing = true;
    api.startLevel(LEVELS[k]);
    $('hud-level').textContent = T.level.replace('{k}', k + 1).replace('{n}', LEVELS.length);
    if (k === 0 && !firstTouch) hint(T.hint1, T.hint1sub, true, 0);
    else if (k === 1 && tries === 0) hint(T.hint2, T.hint2sub, false, 3500);
  }
  function end(won) {
    if (over) return;
    over = true; playing = false;
    clearTimeout(nextTimer); clearTimeout(hintTimer);
    $('ad-hint').hidden = true; $('ad-banner').hidden = true;
    $('ad-end-title').textContent = won ? T.endWon : T.endLost;
    $('ad-end').hidden = false;
  }

  window.PISARA_MAINOS = {
    lang: ${JSON.stringify(lang)},
    ready: function (a) {
      api = a;
      var pill = document.createElement('button');
      pill.type = 'button'; pill.className = 'ad-pill'; pill.textContent = T.pill;
      pill.addEventListener('click', exit);
      document.querySelector('.hud-row').appendChild(pill);
      $('ad-end-text').textContent = T.endText;
      $('ad-cta').textContent = T.cta; $('ad-again').textContent = T.again;
      $('ad-cta').addEventListener('click', exit);
      $('ad-again').addEventListener('click', function () {
        $('ad-end').hidden = true; over = false; firstTouch = Date.now(); tries = 0; stage = -1; play(0);
      });
      play(0);
    },
    won: function (i, stars) {
      if (over) return;
      playing = false;
      banner(T.won, stars);
      nextTimer = setTimeout(function () { if (stage + 1 < LEVELS.length) play(stage + 1); else end(true); }, 1700);
    },
    failed: function () {
      if (over) return;
      playing = false; tries++;
      banner(T.retry, 0);
      nextTimer = setTimeout(function () { if (tries >= MAX_TRIES) end(false); else play(stage); }, 1400);
    },
  };

  window.addEventListener('pointerdown', function (e) {
    held = true; lastTouch = Date.now();
    // the clock starts at the first touch: the first level starts over then (nothing has moved yet)
    if (!firstTouch) { firstTouch = lastTouch; if (playing && stage === 0) play(0); }
    if (!$('ad-finger').hidden) $('ad-hint').hidden = true;
  }, true);
  window.addEventListener('pointerup', function () { held = false; lastTouch = Date.now(); }, true);
  window.addEventListener('pointercancel', function () { held = false; lastTouch = Date.now(); }, true);
  // the hand comes back if nobody touches the first level for a while; the end card comes after MAX_MS in any case
  setInterval(function () {
    if (over) return;
    var now = Date.now();
    if (firstTouch && now - firstTouch > MAX_MS) { end(false); return; }
    if (playing && stage === 0 && !held && firstTouch && now - lastTouch > 6000 && $('ad-hint').hidden) hint(T.hint1, T.hint1sub, true, 0);
  }, 500);
})();
</script>`;

const src = readFileSync(join(ROOT, 'pisara.html'), 'utf8');
const cut = src.indexOf('\n</style>\n') + '\n</style>\n'.length;
let head = src.slice(0, cut), body = src.slice(cut);

// Google Fonts may stay; the preconnect hints are dropped so the only external links are the font sheet and ExitApi
head = head.replace(/<link rel="preconnect"[^>]*>\n/g, '');
const fix = s => s
  .replace(/\blocalStorage\b/g, 'adStore')
  .replace(/https:\/\/willizilliw\.github\.io\/pisara\/tietosuoja\.html/g, '#')
  .replace(/<(path|rect|circle|line|polyline|polygon|ellipse)\b([^>]*?)\s*\/>/g, '<$1$2></$1>');
head = fix(head); body = fix(body);

const at = body.indexOf('\n<script>\n');
if (at < 0) throw new Error('game script not found');

for (const lang of ['fi', 'en']) {
  const html = `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="ad.orientation" content="portrait">
<script type="text/javascript" src="https://tpc.googlesyndication.com/pagead/gadgets/html5/api/exitapi.js"></script>
${head}${AD_CSS}
</head>
<body>
${body.slice(0, at)}
${AD_MARKUP}
${adScript(lang)}${body.slice(at)}
</body>
</html>
`;
  // checks for the rules above
  const urls = [...html.matchAll(/https?:\/\/[^\s"'`)]+/g)].map(m => m[0]);
  const bad = urls.filter(u => !/^https:\/\/(fonts\.googleapis\.com\/|tpc\.googlesyndication\.com\/pagead\/gadgets\/html5\/api\/exitapi\.js$)/.test(u));
  if (bad.length) throw new Error('external references: ' + bad.join(', '));
  if (/localStorage|sessionStorage|indexedDB/.test(html)) throw new Error('storage API left in the ad');
  if (/<[a-z]+\b[^>]*\/>/i.test(html)) throw new Error('self-closing tag left in the ad');

  const dir = join(OUT, lang);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), html);
  const zip = join(OUT, `pisara-pelattava-${lang}.zip`);
  rmSync(zip, { force: true });
  execFileSync('zip', ['-q', '-X', '-j', zip, join(dir, 'index.html')]);
  const kb = statSync(zip).size / 1024;
  if (kb > 5 * 1024) throw new Error('ZIP over 5 MB');
  console.log(`${lang}: ${zip.slice(ROOT.length + 1)} ${kb.toFixed(0)} kt`);
}
