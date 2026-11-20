/**
 * Picking the right printing when one card number matches several products
 * (regular, box topper, promo, event prize…). The camera can't see foil shine,
 * so we default to the regular printing and say when we're unsure.
 */
import type { Card } from '../types';

/** Words in a product's name/rarity/printing that mark a special version. */
const VARIANT_RE = /topper|box|promo|event|winner|participation|parallel|alt(?:ernate)?\s*art|special|prize|championship|tournament|foil|serial|signed|stamp|★/i;

/** "Super Rare" -> "SR", "Common" -> "C". */
const rarityAbbr = (r?: string) =>
  (r ?? '')
    .replace(/[^A-Za-z ]/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase())
    .join('');
const stars = (s?: string) => (s?.match(/[★☆*]/g) ?? []).length;

/** Higher = less likely to be the plain card someone pulled from a pack. */
export function variantScore(c: Card): number {
  let score = 0;
  // Names look like "Rem (012)"; anything beyond the number in brackets is a variant label.
  const labels = (c.name.match(/\([^)]*\)/g) ?? []).filter((x) => !/^\(\d{2,3}\)$/.test(x));
  if (labels.length) score += 2;
  if (VARIANT_RE.test(`${c.name} ${c.rarity ?? ''} ${c.printing ?? ''}`)) score += 2;
  // Promo set prefixes (UAPR/UEPR).
  if (/^[A-Z]{2}PR\b|^[A-Z]{2}PR\//i.test(c.number)) score += 1;
  // Release-event / pre-release copies of a card sold as separate products.
  if (/release event|pre-?release/i.test(c.setName ?? '')) score += 1;
  return score;
}

/**
 * The rarity printed after the card number, e.g. "REZ-1-012 C" -> { abbr: "C", stars: 0 },
 * "CGH-1-001 SR★" -> { abbr: "SR", stars: 1 }. Undefined if OCR didn't catch it.
 */
export function rarityHint(text: string): { abbr: string; stars: number } | undefined {
  const m = /[0-9O]{3}\s*(UR|SR|R|U|C)\s*([★☆*]*)(?![A-Z])/.exec(text.toUpperCase());
  return m ? { abbr: m[1], stars: m[2].length } : undefined;
}

/**
 * Order printings most-likely first and say whether more than one is still possible.
 * Only for matches of the same card number; same-name different cards are handled elsewhere.
 */
export function pickPrinting(cards: Card[], ocrText: string): { ordered: Card[]; unsure: boolean } {
  if (cards.length <= 1) return { ordered: cards, unsure: false };
  const hint = rarityHint(ocrText);
  let pool = cards;
  if (hint) {
    const fit = cards.filter((c) => rarityAbbr(c.rarity) === hint.abbr && stars(`${c.rarity ?? ''}${c.name}`) === hint.stars);
    if (fit.length) pool = fit;
  }
  // Regular printing first; among equals, the cheaper one (special versions cost more).
  const ordered = [...pool].sort((a, b) => variantScore(a) - variantScore(b) || (a.marketPrice ?? 0) - (b.marketPrice ?? 0));
  const rest = cards.filter((c) => !pool.includes(c));
  return { ordered: [...ordered, ...rest], unsure: pool.length > 1 };
}
