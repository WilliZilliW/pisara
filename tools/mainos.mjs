// Builds the playable ad (HTML5 asset) for the Google Ads App campaigns from pisara.html: two levels of the real game,
// played and controlled as in the game (tilt, or touch), with the game's own result screens. After the second level,
// "Next level" brings an end card whose button opens the Play Store page through Google's ExitApi. Tilt works when the
// page around the ad lets its frame read the sensor; touch always works.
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
// after this many losses on one level the end card comes instead of another try
const MAX_TRIES = 3;

const TEXTS = {
  fi: {
    level: 'Taso {k}/{n}',
    hint1: 'Paina lehteä sormella', hint1sub: 'Pisarat valuvat sinne. Yhdistä ne yhdeksi.',
    tilt1: 'Kallista puhelinta', tilt1sub: 'Pisarat valuvat alamäkeen. Yhdistä ne yhdeksi.',
    hint2: 'Varo reikää', hint2sub: 'Reikää pienempi pisara putoaa läpi, isompi vierii yli.',
    next: 'Seuraava taso', retry: 'Uudelleen', tryAgain: 'Yritä uudelleen',
    endWon: 'Hienoa!', endLost: 'Melkein!',
    endText: `Pisarassa kallistat puhelinta ja ohjaat vesipisarat yhteen. ${STORE_LEVELS} tasoa, joissa on reikiä, paahtavaa aurinkoa, värejä ja hunajaa. Ilmainen.`,
    cta: 'Pelaa ilmaiseksi', again: 'Pelaa uudelleen', pill: 'Asenna',
  },
  en: {
    level: 'Level {k}/{n}',
    hint1: 'Press the leaf', hint1sub: 'The drops roll that way. Merge them into one.',
    tilt1: 'Tilt your phone', tilt1sub: 'The drops roll downhill. Merge them into one.',
    hint2: 'Mind the hole', hint2sub: 'A drop smaller than the hole falls through, a bigger one rolls over.',
    next: 'Next level', retry: 'Retry', tryAgain: 'Try again',
    endWon: 'Well done!', endLost: 'So close!',
    endText: `In Pisara you tilt your phone to guide water drops together. ${STORE_LEVELS} levels with holes, scorching sun, colours and honey. Free to play.`,
    cta: 'Play free', again: 'Play again', pill: 'Install',
  },
};

const AD_CSS = `<style>
/* playable ad: no menu, skips or settings; a small install button in the bar, a hint and an end card */
#btn-menu, #btn-skip, #symbols-hud, #tilt-toggle, #menu, #toast { display: none !important; }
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
/* when the tilt sensor works: a phone rocking from side to side */
.ad-phone {
  position: absolute; left: 50%; top: 52%; width: 44px; height: 76px; margin: -38px 0 0 -22px; box-sizing: border-box;
  border: 4px solid rgba(255, 255, 255, 0.75); border-radius: 10px; background: rgba(255, 255, 255, 0.12);
  animation: ad-rock 2.4s ease-in-out infinite;
}
@keyframes ad-rock {
  0%, 100% { transform: rotate(-22deg); }
  50% { transform: rotate(22deg); }
}
@media (prefers-reduced-motion: reduce) {
  .ad-finger { animation: none; transform: translate(-24vmin, 30vmin); }
  .ad-phone { animation: none; transform: rotate(-22deg); }
}
.ad-hint-text {
  position: absolute; left: 50%; bottom: calc(env(safe-area-inset-bottom, 0px) + 22px); transform: translateX(-50%);
  width: max-content; max-width: calc(100% - 32px); box-sizing: border-box; margin: 0;
  background: var(--panel); border: 1px solid var(--line); border-radius: 16px; padding: 12px 16px; text-align: center;
}
.ad-hint-text b { display: block; font: 600 20px var(--display); }
.ad-hint-text span { display: block; color: var(--muted); font-size: 14px; line-height: 1.4; margin-top: 2px; }
.ad-end .panel { text-align: center; }
.ad-end .brand { font-size: 64px; }
.ad-end .btn.primary { font-size: 18px; padding: 16px; }
</style>`;

const AD_MARKUP = `
<div class="ad-hint" id="ad-hint" hidden>
  <div class="ad-finger" id="ad-finger"></div>
  <div class="ad-phone" id="ad-phone" hidden></div>
  <p class="ad-hint-text"><b id="ad-hint-title"></b><span id="ad-hint-sub"></span></p>
</div>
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
  var LEVELS = ${JSON.stringify(AD_LEVELS)}, MAX_TRIES = ${MAX_TRIES};
  var api = null, stage = 0, tries = 0, playing = false, over = false, held = false;
  var tiltWorks = false, guiding = false;
  var lastInput = 0, firstInput = 0, hintTimer = null;
  function $(id) { return document.getElementById(id); }
  function exit() { if (window.ExitApi) window.ExitApi.exit(); }

  function hint(title, sub, ms) {
    $('ad-hint-title').textContent = title; $('ad-hint-sub').textContent = sub;
    $('ad-finger').hidden = !guiding || tiltWorks; $('ad-phone').hidden = !guiding || !tiltWorks;
    $('ad-hint').hidden = false;
    clearTimeout(hintTimer);
    if (ms) hintTimer = setTimeout(function () { $('ad-hint').hidden = true; }, ms);
  }
  // the first level's hint stays until the player moves: a rocking phone when the tilt sensor works, else a finger
  function guide() {
    guiding = true;
    if (tiltWorks) hint(T.tilt1, T.tilt1sub, 0); else hint(T.hint1, T.hint1sub, 0);
  }
  function play(k) {
    if (k !== stage) tries = 0;
    stage = k; playing = true; guiding = false;
    api.startLevel(LEVELS[k]);
    if (k === 0 && !firstInput) guide();
    else if (k === 1 && tries === 0) hint(T.hint2, T.hint2sub, 3500);
    else $('ad-hint').hidden = true;
  }
  function end(won) {
    if (over) return;
    over = true; playing = false; guiding = false;
    clearTimeout(hintTimer);
    $('ad-hint').hidden = true; $('result').hidden = true;
    $('ad-end-title').textContent = won ? T.endWon : T.endLost;
    $('ad-end').hidden = false;
  }
  // the player's first move, a touch or a tilt, starts the clock (nothing has moved yet) and hides the hint
  function input() {
    lastInput = Date.now();
    if (!firstInput) { firstInput = lastInput; if (playing && stage === 0) api.resetTime(); }
    if (guiding) { guiding = false; $('ad-hint').hidden = true; }
  }

  window.PISARA_MAINOS = {
    lang: ${JSON.stringify(lang)},
    // the game shows this in its bar and on its result screens
    label: function (i) { return T.level.replace('{k}', LEVELS.indexOf(i) + 1).replace('{n}', LEVELS.length); },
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
        $('ad-end').hidden = true; over = false; firstInput = lastInput = Date.now(); tries = 0; stage = -1; play(0);
      });
      play(0);
    },
    // the buttons on the game's result screens: the next level comes from the ad's list, the last one opens the end card
    wonActions: function () {
      playing = false;
      return [[T.next, function () { if (stage + 1 < LEVELS.length) play(stage + 1); else end(true); }, true],
              [T.retry, function () { play(stage); }]];
    },
    failedActions: function () {
      playing = false; tries++;
      if (tries >= MAX_TRIES) { setTimeout(function () { end(false); }, 900); return null; }
      return [[T.tryAgain, function () { play(stage); }, true]];
    },
  };

  window.addEventListener('pointerdown', function () { held = true; input(); }, true);
  window.addEventListener('pointerup', function () { held = false; lastInput = Date.now(); }, true);
  window.addEventListener('pointercancel', function () { held = false; lastInput = Date.now(); }, true);
  // the frame gets tilt readings only if the page around the ad allows the sensor; the hint then says to tilt
  window.addEventListener('deviceorientation', function (e) {
    if (tiltWorks || e.beta == null || e.gamma == null) return;
    tiltWorks = true;
    if (guiding) guide();
  });
  setInterval(function () {
    if (over || !api) return;
    var now = Date.now(), t = api.getTilt();
    if (Math.hypot(t.x, t.y) > 0.15) input();   // tilting the leaf (by phone or by touch) counts as playing
    // the hint comes back if the first level is left alone for a while
    if (playing && stage === 0 && !held && firstInput && now - lastInput > 6000 && $('ad-hint').hidden) guide();
  }, 200);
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
