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

/** Lines of OCR text that might be the card name (fallback when no number is read). */
export function candidateNameLines(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length >= 3 && l.length <= 40 && /[A-Za-z]{3}/.test(l) && !/\d{3}/.test(l))
    .slice(0, 4);
}
