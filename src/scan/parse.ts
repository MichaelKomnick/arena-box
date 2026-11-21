/**
 * Union Arena card numbers look like:  UA01BT/CGH-1-001,  EX02BT/JJK-2-045,
 * UA10ST/BLC-1-003, UAPR/HTR-1-012 (promos). OCR often confuses
 * O/0, I/1, S/5 and drops the slash, so matching is deliberately forgiving.
 */

const NUMBER_RE = /\b([A-Z]{2,3}\d{0,2}[A-Z]{0,3})\s*[\/|lI1]?\s*([A-Z0-9]{2,4})\s*[-–—]\s*([0-9OIlS]{1,2})\s*[-–—]\s*([0-9OIlS]{3})\b/g;

const fixDigits = (s: string) => s.replace(/[O]/g, '0').replace(/[Il]/g, '1').replace(/S/g, '5');

export function normalizeNumber(n: string) {
  return n.toUpperCase().replace(/\s+/g, '').replace(/[–—]/g, '-');
}

/** Extract candidate card numbers from raw OCR text, best guess first. */
export function extractCardNumbers(text: string): string[] {
  const upper = text.toUpperCase();
  const found = new Set<string>();
  for (const m of upper.matchAll(NUMBER_RE)) {
    const [, setCode, series, a, b] = m;
    if (!/^(UA|UE|EX|PR)/.test(setCode) && !/^UAPR/.test(setCode)) continue;
    found.add(`${setCode}/${series}-${fixDigits(a)}-${fixDigits(b)}`);
  }
  return [...found];
}

/**
 * The short form "REZ-1-012" on its own, for when OCR garbles the set prefix
 * ("JE248TREZ-1-012"). Uses the three characters before the dash: series codes are
 * three characters, starting with a letter (REZ, CGH, KJ8).
 */
const SHORT_RE = /([A-Z][A-Z0-9]{2})\s*[-–—]\s*([0-9OIlS])\s*[-–—]\s*([0-9OIlS]{3})(?![0-9])/g;

/** Extract candidate short numbers ("REZ-1-012") when the full number can't be read. */
export function extractShortNumbers(text: string): string[] {
  const found = new Set<string>();
  for (const m of text.toUpperCase().matchAll(SHORT_RE)) {
    const [, series, a, b] = m;
    found.add(`${series}-${fixDigits(a)}-${fixDigits(b)}`);
  }
  return [...found];
}

const LOOKALIKE: Record<string, string> = { '0': '[0O]', '1': '[1IL]', '5': '[5S]' };
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Does a garbled OCR read still show this card's number? Needs the series code
 * followed (within a few junk characters) by the last three digits, e.g.
 * "UE249REZO48C" shows REZ-1-048. Used to tell apart same-name cards.
 */
export function textShowsNumber(text: string, cardNumber: string): boolean {
  const m = /([A-Z0-9]+)-([0-9]+)-([0-9]{3})$/.exec(shortNumber(cardNumber));
  if (!m) return false;
  const [, series, , last3] = m;
  const digits = [...last3].map((d) => LOOKALIKE[d] ?? d).join('');
  return new RegExp(`${escapeRe(series)}(?:[^A-Z]|[IL]){0,4}?${digits}(?![0-9])`).test(text.toUpperCase());
}

/** Full numbers first, then short-form numbers whose prefix was unreadable. */
export function readCardNumbers(text: string): string[] {
  const full = extractCardNumbers(text);
  const shorts = new Set(full.map(shortNumber));
  return [...full, ...extractShortNumbers(text).filter((n) => !shorts.has(n))];
}

/** "UA01BT/CGH-1-001" -> "CGH" */
export function seriesFromNumber(number: string): string | undefined {
  const m = /\/([A-Z0-9]+)-/.exec(number.toUpperCase());
  return m?.[1];
}

/** The short form "CGH-1-001" is shared across reprints of the same card. */
export function shortNumber(number: string) {
  const n = normalizeNumber(number);
  const i = n.indexOf('/');
  return i >= 0 ? n.slice(i + 1) : n;
}

/** Words printed on every card, which are never the card's name. */
const NOT_NAMES = new Set(['character', 'event', 'field', 'site', 'trigger', 'action', 'raid', 'get', 'active', 'color', 'final', 'special', 'draw', 'impact', 'yellow', 'red', 'blue', 'green', 'purple']);

/** Lines of OCR text that might be the card name (fallback when no number is read). */
export function candidateNameLines(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(
      (l) =>
        l.length >= 3 &&
        l.length <= 40 &&
        /[A-Za-z]{3}/.test(l) &&
        !/\d{3}/.test(l) &&
        !NOT_NAMES.has(l.toLowerCase()) &&
        // all-caps fragments like "CTON" are usually cut-off frame text, not names
        !(l.length <= 5 && l === l.toUpperCase())
    )
    .slice(0, 4);
}

/** "Rem (012)" -> "rem": the database appends the number to names. */
export const baseName = (n: string) =>
  n
    .replace(/\s*\([^)]*\)/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+$/, ''); // "Asuna-" as read -> "asuna"

/**
 * Card-number order: plain character-by-character (lexicographic) comparison of the full
 * printed number, e.g. "UE24BT/REZ-1-012". localeCompare is locale-aware (it treats
 * punctuation and case specially), which reorders numbers unexpectedly.
 */
export const compareNumbers = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Plain character-by-character comparison (no locale rules), used for names too. */
export const compareText = compareNumbers;

/** Default order for card lists: by name (character by character), then card number. */
export const compareCards = (a: { name: string; number: string }, b: { name: string; number: string }) =>
  compareText(a.name, b.name) || compareNumbers(a.number, b.number);
