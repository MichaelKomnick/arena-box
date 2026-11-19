import { searchCards } from '../api/tcgapi';
import { useStore } from '../store/useStore';
import type { Card } from '../types';
import { candidateNameLines, extractCardNumbers, normalizeNumber, shortNumber } from './parse';

export interface ScanResult {
  number?: string;
  matches: Card[];
  source: 'cache' | 'api' | 'name' | 'none';
}

/** Cache of API lookups during this app session, so a card held under the camera costs one request at most. */
const sessionLookups = new Map<string, Card[]>();

/**
 * Turn OCR text into card candidates. Order: local cache by number (free) →
 * API search by number → API search by name-like lines.
 */
export async function identifyFromText(text: string): Promise<ScanResult> {
  const { findCachedByNumber, apiKey, cacheCards, setDailyRemaining } = useStore.getState();
  const numbers = extractCardNumbers(text);

  for (const num of numbers) {
    const cached = findCachedByNumber(num);
    if (cached.length) return { number: num, matches: cached, source: 'cache' };
  }
  if (!apiKey) return { number: numbers[0], matches: [], source: 'none' };

  for (const num of numbers) {
    const key = shortNumber(num);
    let found = sessionLookups.get(key);
    if (!found) {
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
    for (const line of candidateNameLines(text).slice(0, 1)) {
      const key = `name:${line.toLowerCase()}`;
      let found = sessionLookups.get(key);
      if (!found) {
        const res = await searchCards(apiKey, line);
        setDailyRemaining(res.dailyRemaining);
        cacheCards(res.items);
        found = res.items.slice(0, 8);
        sessionLookups.set(key, found);
      }
      if (found.length) return { matches: found, source: 'name' };
    }
  }
  return { number: numbers[0], matches: [], source: 'none' };
}
