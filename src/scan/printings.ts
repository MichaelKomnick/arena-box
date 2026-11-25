/**
 * Picking the right printing when one card number matches several products
 * (regular, box topper, promo, event prize…). The camera can't see foil shine,
 * so we default to the regular printing and say when we're unsure.
 */
import type { Card } from '../types';
import { squash, substringDistance } from './fuzzy';
import { shortNumber } from './parse';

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
/** How many stars a rarity or name shows. */
const stars = (s?: string) => (s?.match(/[★☆*]/g) ?? []).length;

/** Numbers with a promo set code ("UEPR/TSK-1-067"). */
const isPromoNumber = (c: Card) => /^[A-Z]{2}PR\b/i.test(c.number);

/**
 * The data service lists an Action Point's foil as its own printing, with the id "<id>-foil"
 * (TCGplayer lists both under one product). Other foils have product ids of their own.
 */
const FOIL_SUFFIX = '-foil';
export const isFoilPrinting = (cardId: string) => cardId.endsWith(FOIL_SUFFIX);
/**
 * Cards drawn with a holographic effect, so they're easy to tell from the plain card: foils and box
 * toppers (by name), gold for the gold ones. Rarities that are always foil (SR) have no plain
 * version to mistake them for, so they're left as they are.
 */
export const holoLook = (c: Card): 'holo' | 'gold' | null => (/\b(foil|box topper)\b/i.test(c.name) ? (/\bgold\b/i.test(c.name) ? 'gold' : 'holo') : null);
/** Whether a card comes in normal and foil (either one's id). */
export const hasFoilPrinting = (cardId: string, cardCache: Record<string, unknown>) => isFoilPrinting(cardId) || `${cardId}${FOIL_SUFFIX}` in cardCache;

/** Higher = less likely to be the plain card someone pulled from a pack. */
export function variantScore(c: Card): number {
  let score = 0;
  // Names look like "Rem (012)" or "Soei (1-021)"; anything beyond the number in brackets is a variant label.
  const labels = (c.name.match(/\([^)]*\)/g) ?? []).filter((x) => !/^\((\d{1,2}-)?\d{2,3}\)$/.test(x));
  if (labels.length) score += 2;
  if (VARIANT_RE.test(`${c.name} ${c.rarity ?? ''}`)) score += 2;
  // Promo set prefixes (UAPR/UEPR).
  if (isPromoNumber(c)) score += 1;
  // Release-event / pre-release copies of a card sold as separate products.
  if (/release event|pre-?release/i.test(c.setName ?? '')) score += 1;
  return score;
}

/**
 * The rarity printed after the card number, e.g. "REZ-1-012 C" -> { abbr: "C", stars: 0 },
 * "CGH-1-001 SR★" -> { abbr: "SR", stars: 1 }. Undefined if OCR didn't catch it.
 */
function rarityHint(text: string): { abbr: string; stars: number } | undefined {
  const m = /[0-9O]{3}\s*(UR|SR|R|U|C)\s*([★☆*]*)(?![A-Z])/.exec(text.toUpperCase());
  return m ? { abbr: m[1], stars: m[2].length } : undefined;
}

/**
 * Special-version stamps printed on a card (in gold foil), and "NOT FOR SALE" on promos.
 * Release Event "Participant/Participation" copies aren't listed: their printed text matches
 * the plain release-event copy (only the art differs), so like box toppers they can't be read.
 */
interface Stamps {
  releaseEvent: boolean;
  winner: boolean;
  judge: boolean;
  preRelease: boolean;
  notForSale: boolean;
}

/**
 * How unlikely it is to miss a stamp that's there: WINNER is printed huge; "NOT FOR SALE" is
 * plain white text by the number; the small gold "Release Event", "Judge" and "Pre-Release"
 * stamps often don't read at all.
 */
const MISSED_COST: Record<keyof Stamps, number> = { winner: 3, notForSale: 2, releaseEvent: 1, judge: 1, preRelease: 1 };

/** A stamp phrase on a short line of its own, allowing misread letters ("Felease Eent", "VONNER"). */
function stampLine(lines: string[], phrase: string, maxEdits: number) {
  return lines.some((l) => l.length <= phrase.length + 8 && substringDistance(phrase, l) <= maxEdits);
}

/**
 * Read the stamps from the scanned text. Real reads: "Release Event" came out as
 * "Felease Eent", "eless Eent", "Elesse Eyent"; "WINNER" as "NNER", "VONNER".
 */
function readStamps(ocrText: string): Stamps {
  const lines = ocrText.split('\n').map(squash).filter(Boolean);
  const all = squash(ocrText);
  return {
    releaseEvent: stampLine(lines, 'RELEASEEVENT', 3),
    winner: stampLine(lines, 'WINNER', 2),
    judge: stampLine(lines, 'JUDGE', 1),
    preRelease: stampLine(lines, 'PRERELEASE', 2),
    notForSale: substringDistance('NOTFORSALE', all) <= 2,
  };
}

/** Which stamps a printing has, from its name labels, set and number. */
function cardStamps(c: Card): Stamps {
  const labels = `${(c.name.match(/\([^)]*\)/g) ?? []).join(' ')} ${c.setName ?? ''}`.toLowerCase();
  const promo = isPromoNumber(c);
  return {
    releaseEvent: /release event/.test(labels),
    winner: /winner/.test(labels),
    judge: /judge/.test(labels),
    preRelease: /pre-?release/.test(labels),
    notForSale: promo,
  };
}

/**
 * A short, human label for which printing a card is, so printings that share a name
 * ("Shuna (057)" regular vs release event) look different in lists and pickers.
 * e.g. "Release Event Winner", "Box Topper Foil", "Judge", "Release Event", "Promo", "Regular".
 */
export function printingLabel(c: Card): string {
  const labels = (c.name.match(/\(([^)]*)\)/g) ?? [])
    .map((x) => x.slice(1, -1))
    .filter((x) => !/^(\d{1,2}-)?\d{2,3}$/.test(x)); // "012" or "1-021" is the number, not a label
  if (labels.length) return labels.join(' · ');
  const set = c.setName ?? '';
  if (/release event/i.test(set)) return 'Release Event';
  if (/pre-?release/i.test(set)) return 'Pre-Release';
  if (isPromoNumber(c)) return 'Promo';
  return 'Regular';
}

/** A printing's label with real stars, for deck lines: "Regular", "SR★★", "Box Topper Foil". */
export const printingName = (c: Card) => printingLabel(c).replace(/\*/g, '★');

/**
 * A card's name in lists: "Action Point Card (AP01)" -> "Action Point (AP01)". The card page keeps
 * the full name, as TCGplayer shows it.
 */
export const listName = (name: string) => name.replace(/^Action Point Card\b/i, 'Action Point');

/** "REZ-1-048 SR": a card's short number and rarity. */
export const numberAndRarity = (c: Card) => [shortNumber(c.number), c.rarity].filter(Boolean).join(' ');

/**
 * Order printings most-likely first and say whether more than one is still possible.
 * Only for matches of the same card number; same-name different cards are handled elsewhere.
 *
 * Evidence, strongest first: stamps read on the card (Release Event, Winner, Judge…) and
 * "NOT FOR SALE" (promos); the set code read in the number (UEPR vs UE20BT); the rarity
 * printed after the number. Without evidence, the regular printing comes first.
 */
export function pickPrinting(cards: Card[], ocrText: string): { ordered: Card[]; unsure: boolean; readable: boolean } {
  if (cards.length <= 1) return { ordered: cards, unsure: false, readable: false };
  const seen = readStamps(ocrText);
  const text = squash(ocrText);
  const hint = rarityHint(ocrText);
  const kinds = Object.keys(seen) as (keyof Stamps)[];

  const scored = cards.map((c) => {
    const has = cardStamps(c);
    let score = 0;
    // A stamp read and present agrees; read but missing disagrees. Present but not read
    // counts against a printing by how hard the stamp is to miss.
    for (const k of kinds) {
      if (seen[k] && has[k]) score += 3;
      else if (seen[k] && !has[k]) score -= 3;
      else if (!seen[k] && has[k]) score -= MISSED_COST[k];
    }
    const setCode = squash(c.number.split('/')[0] ?? '');
    if (setCode.length >= 4 && substringDistance(setCode, text) === 0) score += 2;
    if (hint && rarityAbbr(c.rarity) === hint.abbr && stars(`${c.rarity ?? ''}${c.name}`) === hint.stars) score += 1;
    return { c, score };
  });
  // Best evidence first; among equals the regular printing, then the cheaper one.
  scored.sort((a, b) => b.score - a.score || variantScore(a.c) - variantScore(b.c) || (a.c.marketPrice ?? 0) - (b.c.marketPrice ?? 0));
  const ordered = scored.map((x) => x.c);
  // Sure only when a stamp or the set code actually singled one printing out.
  const sawStamp = kinds.some((k) => seen[k]);
  const top = scored[0].score;
  const tied = scored.filter((x) => x.score === top).length > 1;
  const unsure = tied || (!sawStamp && scored.length > 1 && scored[1].score >= top - 1);
  // Can the doubt be settled by looking at the card? Yes if the possible printings differ in a
  // stamp, promo or rarity mark; no if they only differ in foil (box toppers look like regular
  // cards to the camera), which the user chose not to be asked about.
  const possible = scored.filter((x) => x.score >= top - 1).map((x) => x.c);
  const profile = (c: Card) => `${JSON.stringify(cardStamps(c))}|${c.rarity ?? ''}`;
  const readable = unsure && new Set(possible.map(profile)).size > 1;
  return { ordered, unsure, readable };
}
