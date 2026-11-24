/**
 * Find the card in a photo area a bit bigger than the scanner's outline, so the artwork
 * comparison uses the card itself rather than wherever the outline was. A card held closer
 * comes out bigger than the outline, and one held off-center comes out shifted; either throws
 * the art comparison off.
 *
 * How: the card's border is a long straight edge on each side where its frame meets the table.
 * Sum the brightness changes along every column (for the left and right edges) and every row
 * (top and bottom), then take the outermost strong line on each side. The result is only used
 * when it's card-shaped and a sensible size; otherwise the caller keeps the outline.
 * Pure function over RGBA pixels, so it can be tested off the phone.
 */

/** Card width / height (63 x 88 mm). */
export const CARD_RATIO = 0.716;

/** A rectangle in image pixels. */
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * The card's box in this image's pixels, or null when no clear card-shaped box is found.
 * expect: where the outline is in this image (the card should be roughly there).
 */
export function findCardBox(data: Uint8Array, width: number, height: number, expect: Box): Box | null {
  const gray = new Float32Array(width * height);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) gray[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];

  // Edge strength per column (vertical edges) and per row (horizontal edges).
  const col = new Float32Array(width);
  const row = new Float32Array(height);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      col[x] += Math.abs(gray[i + 1] - gray[i - 1]);
      row[y] += Math.abs(gray[i + width] - gray[i - width]);
    }
  }
  const ew = expect.x1 - expect.x0;
  const eh = expect.y1 - expect.y0;
  // Each side is looked for around where the outline's side is: from well outside it to a
  // third of the way into the card (the card may be bigger, smaller or shifted).
  const left = outermost(col, Math.max(1, Math.round(expect.x0 - ew * 0.3)), Math.round(expect.x0 + ew * 0.3), 'up');
  const right = outermost(col, Math.round(expect.x1 - ew * 0.3), Math.min(width - 2, Math.round(expect.x1 + ew * 0.3)), 'down');
  const top = outermost(row, Math.max(1, Math.round(expect.y0 - eh * 0.3)), Math.round(expect.y0 + eh * 0.3), 'up');
  const bottom = outermost(row, Math.round(expect.y1 - eh * 0.3), Math.min(height - 2, Math.round(expect.y1 + eh * 0.3)), 'down');
  if (left == null || right == null || top == null || bottom == null) return null;
  const w = right - left;
  const h = bottom - top;
  if (w <= 0 || h <= 0) return null;
  // Card-shaped (allow some tilt and perspective) and not far from the outline's size.
  const ratio = w / h;
  if (ratio < CARD_RATIO * 0.85 || ratio > CARD_RATIO * 1.15) return null;
  if (w < ew * 0.6 || w > ew * 1.6) return null;
  return { x0: left, y0: top, x1: right, y1: bottom };
}

/**
 * In profile[from..to], the strong line closest to the outside: 'up' scans from `from` upward
 * (a left or top edge), 'down' from `to` downward (right or bottom). Strong = at least 60% of the
 * strongest line in the range and clearly above the range's typical value.
 */
function outermost(profile: Float32Array, from: number, to: number, dir: 'up' | 'down'): number | null {
  if (to - from < 3) return null;
  let max = 0;
  const vals: number[] = [];
  for (let i = from; i <= to; i++) {
    max = Math.max(max, profile[i]);
    vals.push(profile[i]);
  }
  vals.sort((a, b) => a - b);
  const median = vals[Math.floor(vals.length / 2)];
  if (max < median * 1.8) return null; // no line stands out
  const strong = Math.max(max * 0.6, median * 1.8);
  if (dir === 'up') {
    for (let i = from; i <= to; i++) if (profile[i] >= strong) return i;
  } else {
    for (let i = to; i >= from; i--) if (profile[i] >= strong) return i;
  }
  return null;
}
