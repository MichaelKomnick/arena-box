/** Small text helpers used across screens. */

/** "1 card", "3 cards"; give the plural when it isn't just an s: plural(2, 'copy', 'copies'). */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * Names in a sentence: joinWords(['A', 'B', 'C']) -> "A, B, and C" (Oxford comma);
 * joinWords(names, '&', false) -> "A, B & C", as deck names on the Missing lists read.
 */
export function joinWords(items: string[], word = 'and', oxford = true) {
  if (items.length <= 2) return items.join(` ${word} `);
  return `${items.slice(0, -1).join(', ')}${oxford ? ',' : ''} ${word} ${items[items.length - 1]}`;
}

/** A search's words, lowercase ("Rem 048 " -> ["rem", "048"]). */
export const searchWords = (query: string) => query.trim().toLowerCase().split(/\s+/).filter(Boolean);

/** Whether a text has every search word somewhere in it (no words: yes). */
export const hasWords = (text: string, words: string[]) => {
  const hay = text.toLowerCase();
  return words.every((w) => hay.includes(w));
};

/** Plain character-by-character order (no locale rules), for names, numbers and codes. */
export const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Letters without accents: "Ü" -> "U", "Á" -> "A". */
export const stripAccents = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Card text for display: trailing spaces removed, and runs of line breaks (the source data has long ones) cut to one. */
export function tidyText(value: unknown): string {
  return String(value)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}
