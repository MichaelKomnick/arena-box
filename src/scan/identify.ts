import { useStore } from '../store/useStore';
import type { Card } from '../types';
import { baseName, candidateNameLines, readCardNumbers, textShowsNumber } from './parse';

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

  for (const num of numbers) {
    const found = findCachedByNumber(num);
    if (found.length) return { number: num, matches: found, source: 'cache' };
  }
  if (!numbers.length) {
    for (const line of candidateNameLines(text).slice(0, 2)) {
      const want = baseName(line);
      const found = Object.values(cardCache).filter((c) => baseName(c.name) === want);
      if (!found.length) continue;
      // Many cards share a name (e.g. Rem in each energy color) and differ only by number.
      const hinted = found.filter((c) => textShowsNumber(text, c.number));
      if (hinted.length) return { matches: hinted, source: 'hint' };
      return { matches: found.slice(0, 24), source: 'name' };
    }
  }
  return { number: numbers[0], matches: [], source: 'none' };
}
