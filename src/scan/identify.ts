import { useStore } from '../store/useStore';
import type { Card } from '../types';
import { fuzzyNameMatch, fuzzyNumberMatch, pickByCardText } from './fuzzy';
import { baseName, candidateNameLines, readCardNumbers, shortNumber, textShowsNumber } from './parse';

export interface ScanResult {
  number?: string;
  matches: Card[];
  /** cache: by card number; hint: by name, narrowed by a partly-read number; name: by name only. */
  source: 'cache' | 'name' | 'hint' | 'none';
}

/**
 * Turn OCR text into card candidates from the catalog saved on the phone:
 * by card number first, then by a name-like line narrowed by any part of the
 * number OCR caught. No network: the whole catalog is downloaded ahead of time.
 */
export async function identifyFromText(text: string): Promise<ScanResult> {
  const { findCachedByNumber, cardCache } = useStore.getState();
  const numbers = readCardNumbers(text);

  // 1. A cleanly read number.
  for (const num of numbers) {
    const found = findCachedByNumber(num);
    if (found.length) return { number: num, matches: found, source: 'cache' };
  }
  // 2. A garbled number ("UE24BWREZ)-O62") that is clearly closest to one real card number,
  //    unless the name on the card says otherwise (a misread number must not beat a readable name).
  const fuzzy = fuzzyNumberMatch(text, cardCache);
  if (fuzzy && (fuzzy.edits === 0 || nameAgrees(text, cardCache, fuzzy.cards))) {
    return { number: fuzzy.number, matches: fuzzy.cards, source: 'cache' };
  }

  // 3. The name, read exactly; 4. the name with a few misread letters ("K2PU Take That as a Promise").
  for (const line of candidateNameLines(text).slice(0, 2)) {
    const want = baseName(line);
    const found = Object.values(cardCache).filter((c) => baseName(c.name) === want);
    if (found.length) return byNameResult(text, found);
  }
  const byName = fuzzyNameMatch(text, cardCache);
  if (byName.length) return byNameResult(text, byName);
  return { number: numbers[0], matches: [], source: 'none' };
}

/** True unless the scan's name line clearly names a different card than `cards`. */
function nameAgrees(text: string, cardCache: Record<string, Card>, cards: Card[]): boolean {
  const lineNames = candidateNameLines(text)
    .slice(0, 2)
    .map(baseName)
    .filter((n) => Object.values(cardCache).some((c) => baseName(c.name) === n));
  const named = [...lineNames, ...fuzzyNameMatch(text, cardCache).map((c) => baseName(c.name))];
  if (!named.length) return true; // no readable name: nothing to contradict the number
  return cards.some((c) => named.includes(baseName(c.name)));
}

/**
 * Several cards share a name (e.g. Rem or Subaru in each energy color) and differ by number
 * and effect text. Narrow them by any part of the number OCR caught, then by the effect text
 * it read; if one card clearly wins, that's the match, otherwise the user picks (best first).
 */
function byNameResult(text: string, found: Card[]): ScanResult {
  const hinted = found.filter((c) => textShowsNumber(text, c.number));
  const pool = hinted.length ? hinted : found;
  const { ordered, confident } = pickByCardText(text, pool);
  if (confident) {
    const top = ordered[0];
    // The winning card in every printing/reprint; the scanner then picks the likely printing.
    return { matches: ordered.filter((c) => shortNumber(c.number) === shortNumber(top.number)), source: 'hint' };
  }
  return { matches: ordered.slice(0, 24), source: hinted.length ? 'hint' : 'name' };
}
