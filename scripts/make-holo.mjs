// Makes the holographic overlays drawn over foil cards (assets/holo.png and holo-gold.png): bands of
// color across the card, light streaks, and a bright edge. Needs rsvg-convert (brew install librsvg).
//   node scripts/make-holo.mjs
import { execFileSync } from 'node:child_process';

const W = 500;
const H = 700;
const LOOKS = {
  holo: { bands: ['#ff3d9a', '#ffb13d', '#f6ff5c', '#3dffa2', '#3dd6ff', '#7a5cff', '#ff3d9a'], strength: 0.17 },
  'holo-gold': { bands: ['#ffe9a3', '#d99a1c', '#fff3c4', '#c98510', '#ffe08a', '#b97408', '#ffe9a3'], strength: 0.22 },
};

for (const [name, { bands, strength }] of Object.entries(LOOKS)) {
  const stops = bands.map((c, i) => `<stop offset="${i / (bands.length - 1)}" stop-color="${c}"/>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    <linearGradient id="b" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="300" y2="260" spreadMethod="repeat">${stops}</linearGradient>
    <linearGradient id="s" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="250" y2="-150" spreadMethod="repeat">
      <stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".42" stop-color="#fff" stop-opacity="0"/>
      <stop offset=".5" stop-color="#fff" stop-opacity=".2"/><stop offset=".58" stop-color="#fff" stop-opacity="0"/>
      <stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#b)" opacity="${strength}"/>
  <rect width="${W}" height="${H}" fill="url(#s)"/>
  <rect x="3" y="3" width="${W - 6}" height="${H - 6}" rx="20" fill="none" stroke="url(#b)" stroke-width="6"/>
  <rect x="3" y="3" width="${W - 6}" height="${H - 6}" rx="20" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1.5"/>
</svg>`;
  execFileSync('rsvg-convert', ['-o', `assets/${name}.png`], { input: svg });
  console.log(`assets/${name}.png`);
}
