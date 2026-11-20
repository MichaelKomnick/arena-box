import { searchCards } from '../api/tcgapi';
import { requestsLeft, useStore } from '../store/useStore';
import type { Card } from '../types';
import { catalogComplete } from '../catalog/sync';
import { baseName, candidateNameLines, normalizeNumber, readCardNumbers, shortNumber, textShowsNumber } from './parse';

export interface ScanResult {
  number?: string;
  matches: Card[];
  /** hint: matched by name, then narrowed by a partly-read card number. */
  source: 'cache' | 'api' | 'name' | 'hint' | 'none';
}

/** Cache of API lookups during this app session, so a card held under the camera costs one request at most. */
const sessionLookups = new Map<string, Card[]>();

/**
 * Turn OCR text into card candidates. Order: local cache by number (free) →
 * API search by number → API search by name-like lines.
 */
export async function identifyFromText(text: string, opts: { onOnline?: () => void } = {}): Promise<ScanResult> {
  const { findCachedByNumber, apiKey, cacheCards, setDailyRemaining } = useStore.getState();
  const numbers = readCardNumbers(text);

  for (const num of numbers) {
    const cached = findCachedByNumber(num);
    if (cached.length) return { number: num, matches: cached, source: 'cache' };
  }
  // Name fallback from saved cards first (free), narrowed by any part of the number OCR caught.
  if (!numbers.length) {
    const { cardCache } = useStore.getState();
    for (const line of candidateNameLines(text).slice(0, 2)) {
      const want = baseName(line);
      const found = Object.values(cardCache).filter((c) => baseName(c.name) === want);
      if (!found.length) continue;
      const hinted = found.filter((c) => textShowsNumber(text, c.number));
      if (hinted.length) return { matches: hinted, source: 'hint' };
      if (catalogComplete()) return { matches: found.slice(0, 24), source: 'name' };
    }
  }
  // With the whole catalog saved, a card that isn't in it won't be online either.
  // Out of lookups today: don't make requests that are sure to fail.
  if (!apiKey || catalogComplete() || requestsLeft() === 0) return { number: numbers[0], matches: [], source: 'none' };

  for (const num of numbers) {
    const key = shortNumber(num);
    let found = sessionLookups.get(key);
    if (!found) {
      opts.onOnline?.();
      const res = await searchCards(apiKey, num);
      setDailyRemaining(res.dailyRemaining);
      cacheCards(res.items);
      found = res.items.filter((c) => normalizeNumber(c.number) === normalizeNumber(num) || shortNumber(c.number) === key);
      if (!found.length) {
        // Some catalogs index only the short number.
        const res2 = await searchCards(apiKey, key);
        cacheCards(res2.items);
        found = res2.items.filter((c) => shortNumber(c.number) === key);
      }
      sessionLookups.set(key, found);
    }
    if (found.length) return { number: num, matches: found, source: 'api' };
  }

  if (!numbers.length) {
    for (const line of candidateNameLines(text).slice(0, 2)) {
      const key = `name:${line.toLowerCase()}`;
      let found = sessionLookups.get(key);
      if (!found) {
        opts.onOnline?.();
        const res = await searchCards(apiKey, line);
        setDailyRemaining(res.dailyRemaining);
        cacheCards(res.items);
        found = res.items;
        sessionLookups.set(key, found);
      }
      if (!found.length) continue;
      // Many cards share a name (e.g. Rem in each energy color) and differ only
      // by number. Use whatever part of the number OCR caught to pick the card.
      const hinted = found.filter((c) => textShowsNumber(text, c.number));
      if (hinted.length) return { matches: hinted, source: 'hint' };
      return { matches: found.slice(0, 24), source: 'name' };
    }
  }
  return { number: numbers[0], matches: [], source: 'none' };
}
