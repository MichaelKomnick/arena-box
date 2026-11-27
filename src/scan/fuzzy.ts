/**
 * Fuzzy matching of OCR text against the saved catalog, for when the text recognizer
 * reads a card but garbles it. Real reads of "UE24BT/REZ-1-062" include
 * "UE24BWREZ)-O62", "UE24BTAEZI-062" and "ÜE24BTREZFO62"; "I'll Take That as a Promise"
 * comes out as "K2PU Take That as a Promise". Each is a few characters from the real
 * card and far from every other one, so we pick the clearly closest card.
 */
import { stripAccents } from '../textFormat';
import type { Card } from '../types';
import { baseName, nameLineOrder, shortNumber } from './parse';

/** Uppercase letters and digits only; Ü→U and similar. */
export const squash = (s: string) => stripAccents(s).toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Characters the recognizer confuses on cards; a swap between them costs nothing. */
const LOOKALIKE: Record<string, string> = { O: '0', D: '0', Q: '0', I: '1', L: '1', J: '1', S: '5', B: '8', Z: '2', G: '6', T: '7' };
/** A character with its lookalikes treated as one. */
const canon = (ch: string) => LOOKALIKE[ch] ?? ch;

/**
 * Smallest edit distance between `pattern` and any substring of `text` (Sellers'
 * algorithm: insertions, deletions and substitutions cost 1; lookalike swaps cost 0).
 * atEnd: the substring must end where `text` ends.
 */
export function substringDistance(pattern: string, text: string, atEnd = false): number {
  const p = [...pattern].map(canon);
  const t = [...text].map(canon);
  let prev = new Array(t.length + 1).fill(0); // a match may start anywhere in text
  for (let i = 1; i <= p.length; i++) {
    const cur = new Array(t.length + 1);
    cur[0] = i;
    for (let j = 1; j <= t.length; j++) {
      const sub = prev[j - 1] + (p[i - 1] === t[j - 1] ? 0 : 1);
      cur[j] = Math.min(sub, prev[j] + 1, cur[j - 1] + 1);
    }
    prev = cur;
  }
  return atEnd ? prev[t.length] : Math.min(...prev);
}

/**
 * Every 3-digit group in the squashed text (lookalikes fixed, e.g. "O62" -> "062"),
 * with where each one starts.
 */
function digitTriples(hay: string): Map<string, number[]> {
  const fixed = hay.replace(/[ODQ]/g, '0').replace(/[ILJ]/g, '1').replace(/S/g, '5');
  const out = new Map<string, number[]>();
  for (let i = 0; i + 3 <= fixed.length; i++) {
    const t = fixed.slice(i, i + 3);
    if (/^\d{3}$/.test(t)) out.set(t, [...(out.get(t) ?? []), i]);
  }
  return out;
}

/** The last three digits of a card number. */
const last3 = (number: string) => /(\d{3})\s*$/.exec(number)?.[1];

/** Catalog cards by the last three digits of their number, and by the words of their name. Rebuilt when the catalog changes. */
let index: { source: Record<string, Card>; byLast3: Map<string, Card[]>; byWord: Map<string, Card[]> } | null = null;
function getIndex(cardCache: Record<string, Card>) {
  if (index?.source === cardCache) return index;
  const byLast3 = new Map<string, Card[]>();
  const byWord = new Map<string, Card[]>();
  for (const c of Object.values(cardCache)) {
    const l3 = last3(c.number);
    if (l3) byLast3.set(l3, [...(byLast3.get(l3) ?? []), c]);
    for (const w of nameWords(c.name)) byWord.set(w, [...(byWord.get(w) ?? []), c]);
  }
  index = { source: cardCache, byLast3, byWord };
  return index;
}

/** Most edits allowed in the part before the last 3 digits ("UE24BTREZ1"), and how much better the winner must be. */
const MAX_NUMBER_EDITS = 3;
const NUMBER_MARGIN = 2;

/**
 * The card number that best fits the text, with all printings that share it.
 * The card's last 3 digits must be read right after its set and series code (with a few
 * misread letters allowed in that code), so digits elsewhere, like the "100" in "1000 BP",
 * can't make a match. Undefined when nothing is close enough or two numbers fit about equally.
 */
export function fuzzyNumberMatch(text: string, cardCache: Record<string, Card>): { number: string; cards: Card[] } | undefined {
  const { byLast3 } = getIndex(cardCache);
  const hay = squash(text);
  const scored = new Map<string, { cards: Card[]; edits: number }>();
  for (const [t, positions] of digitTriples(hay)) {
    for (const c of byLast3.get(t) ?? []) {
      const key = squash(c.number);
      const hit = scored.get(key);
      if (hit) {
        hit.cards.push(c);
        continue;
      }
      const prefix = key.slice(0, -3);
      // The code must end right where these digits start (a window a little longer than the code).
      const edits = Math.min(...positions.map((p) => substringDistance(prefix, hay.slice(Math.max(0, p - prefix.length - 3), p), true)));
      scored.set(key, { cards: [c], edits });
    }
  }
  const ranked = [...scored.values()].sort((a, b) => a.edits - b.edits);
  const [best, next] = ranked;
  if (!best || best.edits > MAX_NUMBER_EDITS) return undefined;
  if (next && next.edits - best.edits < NUMBER_MARGIN) return undefined;
  return { number: best.cards[0].number, cards: best.cards };
}

/** Lowercase words of a card name worth indexing ("Rem (048)" -> ["rem"]). */
function nameWords(name: string): string[] {
  return name
    .replace(/\([^)]*\)/g, ' ')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4);
}

/**
 * Cards whose name appears in one of the first lines (where names are printed), allowing
 * a few misread characters: about one per five letters. Names shorter than 6 letters must
 * match exactly (too easy to hit by accident otherwise).
 */
export function fuzzyNameMatch(text: string, cardCache: Record<string, Card>): Card[] {
  const { byWord } = getIndex(cardCache);
  // Lines just above the card-type label first, then the first lines (see nameLineOrder).
  const lines = nameLineOrder(text).slice(0, 6);
  let best: { cards: Card[]; score: number } | undefined;
  for (const line of lines) {
    const hay = squash(line);
    if (hay.length < 4) continue;
    const candidates = new Set<Card>();
    for (const w of nameWords(line)) for (const c of byWord.get(w) ?? []) candidates.add(c);
    for (const c of candidates) {
      const name = squash(c.name.replace(/\([^)]*\)/g, ''));
      if (name.length < 4) continue;
      // A name is printed on its own line: it must make up most of the line, so a short
      // name like "Switch" doesn't match inside effect text ("switch it to active").
      if (hay.length > name.length * 1.5 + 4) continue;
      const allowed = name.length < 6 ? 0 : Math.floor(name.length / 5);
      const edits = substringDistance(name, hay);
      if (edits > allowed) continue;
      // Prefer longer, closer names: "Take That as a Promise" over a short name inside it.
      const score = name.length - edits * 3;
      if (!best || score > best.score) best = { cards: [c], score };
      else if (score === best.score) best.cards.push(c);
    }
  }
  return best?.cards ?? [];
}

/** Printed labels that aren't effect text. */
const NOT_EFFECT = new Set(['CHARACTER', 'EVENT', 'FIELD', 'SITE', 'TRIGGER', 'ACTION', 'RAID']);

/**
 * Same-name cards (e.g. Subaru Natsuki 037 / 038 / 069) differ in their effect text, which
 * the recognizer usually reads even when it can't read the number. Each scanned line is
 * compared with each candidate's text, allowing misread letters and keeping word order
 * ("[When Played] Draw a card…" vs "[When Played] Look at…"); the card whose text explains
 * the most scanned characters wins. Printings and reprints share a short number ("REZ-1-038")
 * and text, so they're compared as one card (the printing is picked afterwards).
 * The candidates' names are left out of their texts: a Raid card's text names the character it
 * raids ('[Raid] "King Bradley"'), so the name read off the top of a plain King Bradley would
 * otherwise count for the Raid card. Every same-name card shares the name, so it can't tell them apart.
 * confident: the top card clearly beats the rest, so no need to ask.
 */
export function pickByCardText(
  ocrText: string,
  cards: Card[]
): { ordered: Card[]; confident: boolean; scores: Map<string, number> } {
  const groups = new Map<string, Card[]>();
  for (const c of cards) groups.set(shortNumber(c.number), [...(groups.get(shortNumber(c.number)) ?? []), c]);
  if (groups.size < 2) return { ordered: cards, confident: true, scores: new Map() };

  // Effect lines only: skip the name line and printed labels, and very short fragments.
  const lines = ocrText
    .split('\n')
    .slice(1)
    .map(squash)
    .filter((l) => l.length >= 8 && !NOT_EFFECT.has(l));
  const names = [...new Set(cards.map((c) => squash(baseName(c.name))))].filter((n) => n.length >= 3);
  const scored = [...groups.values()]
    .map((g) => {
      const a = (g[0].attributes ?? {}) as Record<string, unknown>;
      const body = names.reduce((t, n) => t.split(n).join(''), squash(`${a.text ?? ''} ${a.trigger ?? ''}`));
      // Characters of each line this card's text accounts for (misreads count against it).
      const score = body ? lines.reduce((sum, l) => sum + Math.max(0, l.length - 2 * substringDistance(l, body)), 0) : 0;
      return { cards: g, score };
    })
    .sort((a, b) => b.score - a.score);
  const [best, next] = scored;
  const confident = best.score >= 8 && best.score - (next?.score ?? 0) >= 4;
  // Score per short number, so callers can ask "does the text rule this card out?"
  const scores = new Map(scored.map((e) => [shortNumber(e.cards[0].number), e.score]));
  return { ordered: scored.flatMap((e) => e.cards), confident, scores };
}
