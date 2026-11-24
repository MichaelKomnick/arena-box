/**
 * One-time move from tcgapi.dev card IDs to the ArenaBox data service's IDs
 * (TCGplayer product IDs). Both name cards the TCGplayer way, e.g. "Rem (048)"
 * or "Rem (048) (Box Topper Foil)" with number "UE24BT/REZ-1-048", so cards are
 * matched by number, then exact name, then name without the number label.
 */
import { baseName, normalizeNumber, shortNumber } from '../scan/parse';
import { variantScore } from '../scan/printings';
import type { Card } from '../types';

/** Bracketed labels after the name, minus the number: "Rem (048) (Box Topper Foil)" -> "(box topper foil)". */
const variantLabels = (name: string) =>
  (name.match(/\([^)]*\)/g) ?? [])
    .filter((x) => !/^\((\d{1,2}-)?\d{2,3}\)$/.test(x))
    .join(' ')
    .toLowerCase();

/** Names compared without case or outer spaces. */
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Map each old card to its new card. Cards that can't be matched confidently are
 * left out of `map` and listed in `unmatched` (they stay in the collection as-is).
 */
export function buildIdMap(oldCards: Card[], newCards: Card[]): { map: Record<string, string>; unmatched: Card[] } {
  const byNumber = new Map<string, Card[]>();
  const byShort = new Map<string, Card[]>();
  for (const c of newCards) {
    const full = normalizeNumber(c.number);
    byNumber.set(full, [...(byNumber.get(full) ?? []), c]);
    const short = shortNumber(c.number);
    byShort.set(short, [...(byShort.get(short) ?? []), c]);
  }

  const map: Record<string, string> = {};
  const unmatched: Card[] = [];
  for (const old of oldCards) {
    // Same full number first; promos and reprints can differ only in the set prefix.
    let pool = byNumber.get(normalizeNumber(old.number)) ?? [];
    if (!pool.length) pool = byShort.get(shortNumber(old.number)) ?? [];

    // Some identical prints are separate products (starter deck vs pre-release, booster
    // vs release event); the old card's set name, then the regular product, breaks the tie.
    const best = (cands: Card[]) =>
      [...cands].sort(
        (a, b) => Number(!sameName(a.setName ?? '', old.setName ?? '')) - Number(!sameName(b.setName ?? '', old.setName ?? '')) || variantScore(a) - variantScore(b)
      )[0];
    const exact = pool.filter((c) => sameName(c.name, old.name));
    const labels = variantLabels(old.name);
    const similar = pool.filter((c) => baseName(c.name) === baseName(old.name) && variantLabels(c.name) === labels);
    const pick = exact.length ? best(exact) : similar.length ? best(similar) : pool.length === 1 ? pool[0] : undefined;

    if (pick) map[old.id] = pick.id;
    else unmatched.push(old);
  }
  return { map, unmatched };
}
