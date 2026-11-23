/**
 * Tell alt arts apart (SR vs SR★ vs SR★★…) by their artwork. They share a number and text,
 * and the text recognizer can't count rarity stars (★★ reads as a single "T" or "D").
 *
 * Each card's catalog image has a fingerprint: its average color in a 6 x 8 grid (made by
 * the arena-box-data daily job; not a trained model). Here we make the same grid from the
 * photo inside the scanner's card outline and compare, ignoring overall brightness and
 * contrast so lighting matters less.
 *
 * KEEP IN SYNC with arena-box-data: src/art.mjs (same grid, margins and encoding).
 */
import * as FileSystem from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import jpeg from 'jpeg-js';
import type { Card } from '../types';
import { findCardBox } from './cardBox';

const GRID_X = 6;
const GRID_Y = 8;
const MARGIN = 0.06;

/** Below this distance two fingerprints are the same art (a box topper of the same art, a reprint). */
const SAME_ART = 0.15;
/**
 * The photo must be at least this close to the best art, and clearly closer than any other art:
 * by MIN_MARGIN, or proportionally by MIN_RATIO. Tuned on real phone scans. With the card's own
 * edges used too (2026-11-23): star Rem 020 measured 0.39-0.45 to its art and 1.77-1.79 to the
 * regular; regular Rem 020 (big text box, less distinctive) 0.65-0.98 to its art and 1.40-1.90
 * to the star. Outline-only crops of a shifted or too-close card had measured up to 1.46 and
 * near-ties (1.18 vs 1.28).
 */
const MAX_DISTANCE = 1.5;
const MIN_MARGIN = 0.6;
const MIN_RATIO = 1.35;

function gridColors(data: Uint8Array, width: number, height: number): number[] {
  const x0 = Math.floor(width * MARGIN);
  const y0 = Math.floor(height * MARGIN);
  const w = width - 2 * x0;
  const h = height - 2 * y0;
  const out = new Array(GRID_X * GRID_Y * 3).fill(0);
  for (let gy = 0; gy < GRID_Y; gy++) {
    for (let gx = 0; gx < GRID_X; gx++) {
      const xa = x0 + Math.floor((gx * w) / GRID_X);
      const xb = x0 + Math.floor(((gx + 1) * w) / GRID_X);
      const ya = y0 + Math.floor((gy * h) / GRID_Y);
      const yb = y0 + Math.floor(((gy + 1) * h) / GRID_Y);
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let y = ya; y < yb; y++) {
        for (let x = xa; x < xb; x++) {
          const i = (y * width + x) * 4;
          r += data[i];
          g += data[i + 1];
          b += data[i + 2];
          n++;
        }
      }
      const k = (gy * GRID_X + gx) * 3;
      out[k] = r / n;
      out[k + 1] = g / n;
      out[k + 2] = b / n;
    }
  }
  return out;
}

const base64ToBytes = (b64: string) => {
  const std = b64.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(std + '='.repeat((4 - (std.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

function decodeFingerprint(fp: string): number[] {
  const out: number[] = [];
  for (const b of base64ToBytes(fp)) out.push((b >> 4) * 17, (b & 15) * 17);
  return out;
}

function normalize(colors: number[]): number[] {
  const out = new Array(colors.length);
  for (let ch = 0; ch < 3; ch++) {
    let sum = 0;
    let sq = 0;
    let n = 0;
    for (let i = ch; i < colors.length; i += 3) {
      sum += colors[i];
      sq += colors[i] * colors[i];
      n++;
    }
    const mean = sum / n;
    const sd = Math.sqrt(Math.max(sq / n - mean * mean, 1));
    for (let i = ch; i < colors.length; i += 3) out[i] = (colors[i] - mean) / sd;
  }
  return out;
}

/** 0 = same art; about 2 = unrelated. */
function compare(a: number[], b: number[]): number {
  const x = normalize(a);
  const y = normalize(b);
  let d = 0;
  for (let i = 0; i < x.length; i++) d += (x[i] - y[i]) ** 2;
  return d / x.length;
}

/** Whether these candidates include different artwork worth comparing (needs fingerprints). */
export function hasDifferentArt(cards: Card[]): boolean {
  const fps = cards.map((c) => c.art).filter((x): x is string => !!x);
  if (fps.length < 2) return false;
  const first = decodeFingerprint(fps[0]);
  return fps.slice(1).some((fp) => compare(first, decodeFingerprint(fp)) > SAME_ART);
}

/** The card area of a photo, in the photo's own pixels. */
export interface Crop {
  originX: number;
  originY: number;
  width: number;
  height: number;
}

/** Grid colors of a part of an (upright) photo. */
async function cropColors(uri: string, crop: Crop): Promise<number[]> {
  const small = await ImageManipulator.manipulateAsync(uri, [{ crop }, { resize: { width: 60, height: 84 } }], {
    compress: 0.9,
    format: ImageManipulator.SaveFormat.JPEG,
    base64: true,
  });
  FileSystem.deleteAsync(small.uri, { idempotent: true }).catch(() => {});
  const img = jpeg.decode(base64ToBytes(small.base64 ?? ''), { useTArray: true, formatAsRGBA: true });
  return gridColors(img.data, img.width, img.height);
}

/** Width of the image the card's edges are looked for in (small is fast and plenty). */
const EDGE_IMAGE_WIDTH = 200;

/**
 * Grid colors of the photo: inside the outline, and (when the card's edges are found) inside the
 * card itself. A card held closer or off-center doesn't fill the outline exactly; its own edges
 * fix that (see cardBox.ts). Both are returned; matching keeps whichever is closer per card.
 */
async function photoColors(uri: string, crop: (w: number, h: number) => Crop): Promise<number[][]> {
  // The first pass only reports the photo's upright size, so the crop lands in the right place.
  const upright = await ImageManipulator.manipulateAsync(uri, [], { compress: 1 });
  try {
    const outline = crop(upright.width, upright.height);
    const grids = [await cropColors(upright.uri, outline)];

    // An area 30% bigger than the outline on each side, where the card's edges are looked for.
    const padX = outline.width * 0.3;
    const padY = outline.height * 0.3;
    const area: Crop = {
      originX: Math.max(0, Math.round(outline.originX - padX)),
      originY: Math.max(0, Math.round(outline.originY - padY)),
      width: 0,
      height: 0,
    };
    area.width = Math.min(upright.width - area.originX, Math.round(outline.width + 2 * padX));
    area.height = Math.min(upright.height - area.originY, Math.round(outline.height + 2 * padY));
    const scale = EDGE_IMAGE_WIDTH / area.width;
    const small = await ImageManipulator.manipulateAsync(upright.uri, [{ crop: area }, { resize: { width: EDGE_IMAGE_WIDTH } }], {
      compress: 0.9,
      format: ImageManipulator.SaveFormat.JPEG,
      base64: true,
    });
    FileSystem.deleteAsync(small.uri, { idempotent: true }).catch(() => {});
    const img = jpeg.decode(base64ToBytes(small.base64 ?? ''), { useTArray: true, formatAsRGBA: true });
    const expect = {
      x0: (outline.originX - area.originX) * scale,
      y0: (outline.originY - area.originY) * scale,
      x1: (outline.originX - area.originX + outline.width) * scale,
      y1: (outline.originY - area.originY + outline.height) * scale,
    };
    const box = findCardBox(img.data, img.width, img.height, expect);
    if (box) {
      grids.push(
        await cropColors(upright.uri, {
          originX: Math.round(area.originX + box.x0 / scale),
          originY: Math.round(area.originY + box.y0 / scale),
          width: Math.round((box.x1 - box.x0) / scale),
          height: Math.round((box.y1 - box.y0) / scale),
        })
      );
    }
    return grids;
  } finally {
    FileSystem.deleteAsync(upright.uri, { idempotent: true }).catch(() => {});
  }
}

export interface ArtResult {
  /** Candidates ordered by how well their art matches the photo, best first. */
  ordered: Card[];
  /** The cards sharing the best-matching art, when it clearly beats every other art. */
  sure?: Card[];
  /** Distances, for tuning (card id -> distance). */
  distances: Record<string, number>;
}

/** Compare the photo with each candidate's art. Cards without a fingerprint go last. */
export async function matchArt(uri: string, crop: (w: number, h: number) => Crop, cards: Card[]): Promise<ArtResult> {
  // The outline crop and (if found) the card's own edges: keep the closer match per card.
  const photos = await photoColors(uri, crop);
  const distances: Record<string, number> = {};
  for (const c of cards) if (c.art) distances[c.id] = Math.min(...photos.map((p) => compare(p, decodeFingerprint(c.art!))));
  const ordered = [...cards].sort((a, b) => (distances[a.id] ?? 9) - (distances[b.id] ?? 9));
  const best = ordered[0];
  const bestD = distances[best.id];
  if (bestD == null) return { ordered, distances };
  // Group cards that share the winning art (e.g. an SR★ and its box topper), then make sure
  // every *other* art is clearly further away.
  const bestArt = decodeFingerprint(best.art!);
  const sameArt = ordered.filter((c) => c.art && compare(bestArt, decodeFingerprint(c.art)) <= SAME_ART);
  const otherD = ordered.filter((c) => c.art && !sameArt.includes(c)).map((c) => distances[c.id]);
  const nextD = otherD.length ? Math.min(...otherD) : 9;
  const clear = nextD - bestD >= MIN_MARGIN || nextD / Math.max(bestD, 0.05) >= MIN_RATIO;
  const sure = bestD <= MAX_DISTANCE && clear ? sameArt : undefined;
  return { ordered, sure, distances };
}
