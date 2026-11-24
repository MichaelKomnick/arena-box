/**
 * Makes the app icons (the "card fan" design in scripts/ab-icon/make_icons.py) in the app's colors:
 * - assets/icon.png: the main icon (Dark + orange), without transparency (Apple requires that).
 * - assets/icons/<theme>_<accent>.png: the icon in every theme and accent, for the home-screen icon
 *   that follows the theme (with the Themes unlock), and android/<name>.png foregrounds for
 *   Android's adaptive icons.
 * - The icon list in app.json (expo-alternate-app-icons) and src/appIconNames.json, which the app
 *   uses to find the icon for a theme and accent.
 * Colors come from src/themes.ts. Needs python3 and rsvg-convert (brew install librsvg). Run again
 * after changing the design or the themes, then prebuild and rebuild the app:
 *   node scripts/make-icons.mjs
 *   node scripts/make-icons.mjs --preview <dir>   (only the six themes' own icons, into <dir>)
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { PNG } = require('pngjs');

const ROOT = fileURLToPath(new URL('..', import.meta.url));

// --- Colors ---
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const toHex = (c) => `#${c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;
/** a moved toward b by t (0-1). */
const mix = (a, b, t) => toHex(hex(a).map((v, i) => v + (hex(b)[i] - v) * t));
const lighten = (c, t) => mix(c, '#ffffff', t);
const darken = (c, t) => mix(c, '#000000', t);

/**
 * The design's colors for a theme and accent (see scripts/ab-icon/README.md): the theme's
 * background and surfaces make the backdrop and cards; the accent makes borders, letters and glow.
 * Light themes get light cards with darker letters and borders, so the letters stay readable.
 */
function design(t, accent) {
  if (t.light)
    return {
      bg: [lighten(t.bg, 0.6), t.bg, mix(t.bg, accent, 0.16)],
      face: [t.surface, mix(t.surface2, accent, 0.08)],
      faceBack: [mix(t.surface2, accent, 0.1), mix(t.surface2, accent, 0.24)],
      edge: [lighten(accent, 0.25), darken(accent, 0.12), lighten(accent, 0.15)],
      innerLine: accent,
      letter: [lighten(accent, 0.12), accent, darken(accent, 0.15), darken(accent, 0.35)],
      outline: darken(accent, 0.62),
      glow: lighten(accent, 0.3),
      highlight: '#ffffff',
    };
  return {
    bg: [mix(t.surface2, accent, 0.14), t.bg, darken(t.bg, 0.45)],
    face: [mix(t.surface2, accent, 0.24), mix(t.surface, accent, 0.04)],
    faceBack: [mix(t.surface, accent, 0.15), darken(t.surface, 0.3)],
    edge: [lighten(accent, 0.5), darken(accent, 0.1), lighten(accent, 0.4)],
    innerLine: lighten(accent, 0.3),
    letter: [lighten(accent, 0.8), lighten(accent, 0.38), accent, darken(accent, 0.32)],
    outline: darken(accent, 0.85),
    glow: accent,
    highlight: lighten(accent, 0.92),
  };
}

// --- Themes and accents, read from src/themes.ts ---
const src = readFileSync(join(ROOT, 'src/themes.ts'), 'utf8');
const themes = [...src.matchAll(/id: '(\w+)',[\s\S]*?light: (true|false),\s*palette: \{([^}]*)\}/g)].map((m) => ({
  id: m[1],
  light: m[2] === 'true',
  ...Object.fromEntries([...m[3].matchAll(/(\w+): '(#[0-9a-f]{6})'/g)].map((c) => [c[1], c[2]])),
}));
const accents = [...src.slice(src.indexOf('export const ACCENTS')).matchAll(/name: '(\w+)', color: '(#[0-9a-f]{6})'/g)].map((m) => ({ name: m[1].toLowerCase(), color: m[2] }));
if (themes.length < 2 || accents.length < 2 || themes.some((t) => !t.bg || !t.surface || !t.surface2 || !t.accent)) throw new Error('Could not read the themes from src/themes.ts');

// --- Rendering ---
function render(jobs) {
  const dir = mkdtempSync(join(tmpdir(), 'arenabox-icons-'));
  try {
    const file = join(dir, 'jobs.json');
    writeFileSync(file, JSON.stringify(jobs));
    execFileSync('python3', ['-B', join(ROOT, 'scripts/ab-icon/render.py'), file], { stdio: 'inherit' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  // Apple rejects icons with an alpha channel: save the iOS ones again as plain RGB.
  for (const j of jobs) {
    const png = PNG.sync.read(readFileSync(j.ios));
    writeFileSync(j.ios, PNG.sync.write(png, { colorType: 2, deflateLevel: 9 }));
  }
}

const previewAt = process.argv.indexOf('--preview');
if (previewAt > 0) {
  const dir = process.argv[previewAt + 1];
  mkdirSync(dir, { recursive: true });
  render(themes.map((t) => ({ theme: design(t, t.accent), ios: join(dir, `${t.id}.png`), android: join(dir, `${t.id}-android.png`) })));
  console.log(`Previews of ${themes.map((t) => t.id).join(', ')} in ${dir}`);
  process.exit(0);
}

const out = join(ROOT, 'assets/icons');
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'android'), { recursive: true });

const dark = themes.find((t) => t.id === 'dark');
const jobs = [{ theme: design(dark, dark.accent), ios: join(ROOT, 'assets/icon.png'), android: join(out, 'android/default.png') }];

// One icon per theme and accent; "own" is the theme's accent. Same colors -> same icon (the
// default icon is "no alternate icon", null).
const names = {};
const made = new Map();
const plugin = [];
for (const t of themes) {
  for (const choice of [{ key: 'own', color: t.accent }, ...accents.map((a) => ({ key: a.color, color: a.color }))]) {
    const lookup = `${t.id}|${choice.key}`;
    if (t.id === dark.id && choice.color === dark.accent) {
      names[lookup] = null;
      continue;
    }
    const sig = `${t.id}${choice.color}`;
    if (!made.has(sig)) {
      const name = `${t.id}_${accents.find((a) => a.color === choice.color)?.name ?? 'own'}`;
      jobs.push({ theme: design(t, choice.color), ios: join(out, `${name}.png`), android: join(out, `android/${name}.png`) });
      plugin.push({ name, ios: `./assets/icons/${name}.png`, android: { foregroundImage: `./assets/icons/android/${name}.png`, backgroundColor: t.bg } });
      made.set(sig, name);
    }
    names[lookup] = made.get(sig);
  }
}
render(jobs);
writeFileSync(join(ROOT, 'src/appIconNames.json'), `${JSON.stringify(names, null, 2)}\n`);

// app.json: the main icon, Android's adaptive icon, and the alternate icons.
const appJson = JSON.parse(readFileSync(join(ROOT, 'app.json'), 'utf8'));
const expo = appJson.expo;
expo.icon = './assets/icon.png';
expo.android = { ...expo.android, adaptiveIcon: { foregroundImage: './assets/icons/android/default.png', backgroundColor: dark.bg } };
expo.plugins = expo.plugins.filter((p) => (Array.isArray(p) ? p[0] : p) !== 'expo-alternate-app-icons');
expo.plugins.push(['expo-alternate-app-icons', plugin]);
writeFileSync(join(ROOT, 'app.json'), `${JSON.stringify(appJson, null, 2)}\n`);

console.log(`Made the main icon and ${plugin.length} theme icons (${themes.length} themes, ${accents.length} accents).`);
