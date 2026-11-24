/**
 * Makes the app icons from the logo (assets/logo-source.png: the Dark background #0f1115 and the
 * orange accent #ff5a36, with smooth edges between them):
 * - assets/icon.png: the main icon (Dark + orange), without transparency (Apple requires that).
 * - assets/icons/<theme>-<accent>.png: the logo in every theme's background and accent, for the
 *   home-screen icon that follows the theme (with the Themes unlock), and android/<name>.png
 *   foregrounds for Android's adaptive icons (logo only, shrunk into Android's safe area).
 * - The icon list in app.json (expo-alternate-app-icons) and src/appIconNames.json, which the app
 *   uses to find the icon for a theme and accent.
 * Colors come from src/themes.ts. Run again after changing the logo or the themes:
 *   node scripts/make-icons.mjs   (then prebuild and rebuild the app)
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { PNG } = require('pngjs');

const ROOT = new URL('..', import.meta.url).pathname;
const SOURCE_BG = [0x0f, 0x11, 0x15];
const SOURCE_ACCENT = [0xff, 0x5a, 0x36];
/** Android adaptive icons show the middle 66% of the foreground; keep the logo inside it. */
const ANDROID_SCALE = 0.62;

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

// Themes and accents, read from src/themes.ts.
const src = readFileSync(`${ROOT}src/themes.ts`, 'utf8');
const themes = [...src.matchAll(/id: '(\w+)',[\s\S]*?bg: '(#[0-9a-f]{6})'[\s\S]*?accent: '(#[0-9a-f]{6})'/g)].map((m) => ({ id: m[1], bg: m[2], accent: m[3] }));
const accentsBlock = src.slice(src.indexOf('export const ACCENTS'));
const accents = [...accentsBlock.matchAll(/name: '(\w+)', color: '(#[0-9a-f]{6})'/g)].map((m) => ({ name: m[1].toLowerCase(), color: m[2] }));
if (themes.length < 2 || accents.length < 2) throw new Error('Could not read the themes from src/themes.ts');

const logo = PNG.sync.read(readFileSync(`${ROOT}assets/logo-source.png`));

/** How much accent (0-1) each logo pixel has: its position between the source background and accent. */
const amount = new Float32Array(logo.width * logo.height);
{
  const d = SOURCE_ACCENT.map((a, i) => a - SOURCE_BG[i]);
  const len2 = d.reduce((a, v) => a + v * v, 0);
  for (let i = 0; i < amount.length; i++) {
    let dot = 0;
    for (let c = 0; c < 3; c++) dot += (logo.data[i * 4 + c] - SOURCE_BG[c]) * d[c];
    amount[i] = Math.min(1, Math.max(0, dot / len2));
  }
}

function iconPng(bg, accent) {
  const out = new PNG({ width: logo.width, height: logo.height, colorType: 2 }); // RGB, no alpha
  const [b, a] = [hex(bg), hex(accent)];
  for (let i = 0; i < amount.length; i++) {
    for (let c = 0; c < 3; c++) out.data[i * 4 + c] = Math.round(b[c] + (a[c] - b[c]) * amount[i]);
    out.data[i * 4 + 3] = 255;
  }
  return PNG.sync.write(out, { colorType: 2 });
}

/** Android foreground: the logo in the accent on transparent, shrunk into the safe area. */
function androidForeground(accent) {
  const W = logo.width;
  const out = new PNG({ width: W, height: W });
  const a = hex(accent);
  const off = (W * (1 - ANDROID_SCALE)) / 2;
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      const sx = Math.floor((x - off) / ANDROID_SCALE);
      const sy = Math.floor((y - off) / ANDROID_SCALE);
      const k = (y * W + x) * 4;
      const t = sx >= 0 && sy >= 0 && sx < W && sy < W ? amount[sy * W + sx] : 0;
      out.data[k] = a[0];
      out.data[k + 1] = a[1];
      out.data[k + 2] = a[2];
      out.data[k + 3] = Math.round(255 * t);
    }
  }
  return PNG.sync.write(out);
}

rmSync(`${ROOT}assets/icons`, { recursive: true, force: true });
mkdirSync(`${ROOT}assets/icons/android`, { recursive: true });

const DEFAULT = { bg: themes.find((t) => t.id === 'dark').bg, accent: themes.find((t) => t.id === 'dark').accent };
writeFileSync(`${ROOT}assets/icon.png`, iconPng(DEFAULT.bg, DEFAULT.accent));
writeFileSync(`${ROOT}assets/icons/android/default.png`, androidForeground(DEFAULT.accent));

// One icon per theme and accent; "own" is the theme's accent. Same colors -> same icon (the
// default icon is "no alternate icon", null).
const names = {};
const made = new Map();
const plugin = [];
for (const t of themes) {
  for (const choice of [{ key: 'own', color: t.accent }, ...accents.map((a) => ({ key: a.color, color: a.color }))]) {
    const lookup = `${t.id}|${choice.key}`;
    if (t.bg === DEFAULT.bg && choice.color === DEFAULT.accent) {
      names[lookup] = null;
      continue;
    }
    const sig = `${t.bg}${choice.color}`;
    if (!made.has(sig)) {
      const accentName = accents.find((a) => a.color === choice.color)?.name ?? 'own';
      const name = `${t.id}_${accentName}`;
      writeFileSync(`${ROOT}assets/icons/${name}.png`, iconPng(t.bg, choice.color));
      writeFileSync(`${ROOT}assets/icons/android/${name}.png`, androidForeground(choice.color));
      plugin.push({ name, ios: `./assets/icons/${name}.png`, android: { foregroundImage: `./assets/icons/android/${name}.png`, backgroundColor: t.bg } });
      made.set(sig, name);
    }
    names[lookup] = made.get(sig);
  }
}
writeFileSync(`${ROOT}src/appIconNames.json`, `${JSON.stringify(names, null, 2)}\n`);

// app.json: the main icon, Android's adaptive icon, and the alternate icons.
const appJson = JSON.parse(readFileSync(`${ROOT}app.json`, 'utf8'));
const expo = appJson.expo;
expo.icon = './assets/icon.png';
expo.android = { ...expo.android, adaptiveIcon: { foregroundImage: './assets/icons/android/default.png', backgroundColor: DEFAULT.bg } };
expo.plugins = expo.plugins.filter((p) => (Array.isArray(p) ? p[0] : p) !== 'expo-alternate-app-icons');
expo.plugins.push(['expo-alternate-app-icons', plugin]);
writeFileSync(`${ROOT}app.json`, `${JSON.stringify(appJson, null, 2)}\n`);

console.log(`Made the main icon and ${plugin.length} theme icons (${themes.length} themes, ${accents.length} accents).`);
