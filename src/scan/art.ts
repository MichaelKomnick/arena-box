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

const GRID_X = 6;
const GRID_Y = 8;
const MARGIN = 0.06;

/** Below this distance two fingerprints are the same art (a box topper of the same art, a reprint). */
const SAME_ART = 0.15;
/**
 * The photo must be at least this close to the best art, and clearly closer than any other art:
 * by MIN_MARGIN, or proportionally by MIN_RATIO. Tuned on real phone scans: star versions
 * measured 0.46-1.08 to the right art and 1.72-2.94 to others; regular SRs (big text box, less
 * distinctive) 1.15-1.42 to the right art and 1.73-1.95 to the star version.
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

/** Grid colors of the photo inside the outline. */
async function photoColors(uri: string, crop: (w: number, h: number) => Crop): Promise<number[]> {
  // The first pass only reports the photo's upright size, so the crop lands in the right place.
  const upright = await ImageManipulator.manipulateAsync(uri, [], { compress: 1 });
  try {
    const small = await ImageManipulator.manipulateAsync(
      upright.uri,
      [{ crop: crop(upright.width, upright.height) }, { resize: { width: 60, height: 84 } }],
      { compress: 0.9, format: ImageManipulator.SaveFormat.JPEG, base64: true }
    );
    FileSystem.deleteAsync(small.uri, { idempotent: true }).catch(() => {});
    const img = jpeg.decode(base64ToBytes(small.base64 ?? ''), { useTArray: true, formatAsRGBA: true });
    return gridColors(img.data, img.width, img.height);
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
  const photo = await photoColors(uri, crop);
  const distances: Record<string, number> = {};
  for (const c of cards) if (c.art) distances[c.id] = compare(photo, decodeFingerprint(c.art));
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
