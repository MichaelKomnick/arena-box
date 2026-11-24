/**
 * From scanned text to the card it is. Order of trust: the card number read cleanly, the number
 * read with mistakes, the name; each checked against the others so one misread doesn't win.
 */
import { useStore } from '../store/useStore';
import type { Card } from '../types';
import { fuzzyNameMatch, fuzzyNumberMatch, pickByCardText } from './fuzzy';
import { baseName, candidateNameLines, readCardNumbers, shortNumber, textShowsNumber } from './parse';

/** What a scan found. */
export interface ScanResult {
  /** The card number read, if any. */
  number?: string;
  /** Cards it could be, best first: printings of one card, or (source 'name') different cards. */
  matches: Card[];
  /** cache: by card number; hint: by name, narrowed by a partly-read number; name: by name only. */
  source: 'cache' | 'name' | 'hint' | 'none';
}

/**
 * Turn scanned text (already tidied by cleanOcrText) into card candidates from the catalog on the phone:
 * by card number first, then by a name-like line narrowed by any part of the
 * number OCR caught. No network: the whole catalog is downloaded ahead of time.
 */
export function identifyFromText(text: string): ScanResult {
  const { findCachedByNumber, cardCache } = useStore.getState();
  const numbers = readCardNumbers(text);

  // A number can be read cleanly and still be wrong, so number matches are checked twice:
  // - the name must agree when it's readable ("UEPR/TSK-1-067" is Predator, read for Shuna's -057);
  // - the effect text gets a vote against same-name cards one digit away ("UEPR/SAO-2-040"
  //   read for Asuna 041): if it clearly fits the other card, the number was misread.
  // 1. A cleanly read number.
  for (const num of numbers) {
    const found = findCachedByNumber(num);
    if (found.length && nameAgrees(text, cardCache, found)) return textChecked(text, cardCache, { number: num, matches: found, source: 'cache' });
  }
  // 2. A garbled number ("UE24BWREZ)-O62") that is clearly closest to one real card number.
  const fuzzy = fuzzyNumberMatch(text, cardCache);
  if (fuzzy && nameAgrees(text, cardCache, fuzzy.cards)) {
    return textChecked(text, cardCache, { number: fuzzy.number, matches: fuzzy.cards, source: 'cache' });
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

/**
 * Check a number match against same-name cards with other numbers. If the effect text read
 * clearly rules out the number's card (it fits a sibling far better), the number was misread:
 * use the best-fitting sibling, or let the user pick when siblings are close.
 */
function textChecked(text: string, cardCache: Record<string, Card>, result: ScanResult): ScanResult {
  const names = new Set(result.matches.map((c) => baseName(c.name)));
  const short = shortNumber(result.matches[0].number);
  const siblings = Object.values(cardCache).filter((c) => names.has(baseName(c.name)) && shortNumber(c.number) !== short);
  if (!siblings.length) return result;
  const { ordered, confident, scores } = pickByCardText(text, [...result.matches, ...siblings]);
  const top = ordered[0];
  const best = scores.get(shortNumber(top.number)) ?? 0;
  const mine = scores.get(short) ?? 0;
  if (shortNumber(top.number) === short || best - mine < CONTRADICTION) return result;
  const others = ordered.filter((c) => shortNumber(c.number) !== short);
  return confident
    ? { number: top.number, matches: others.filter((c) => shortNumber(c.number) === shortNumber(top.number)), source: 'hint' }
    : { matches: others.slice(0, 24), source: 'name' };
}

/** How many more characters of read text a sibling must explain before a number is distrusted. */
const CONTRADICTION = 10;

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
