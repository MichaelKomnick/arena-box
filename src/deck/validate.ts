/** A deck checked against the construction rules, and written out as text for sharing. */
import { shortNumber } from '../scan/parse';
import { sumCounts } from '../store/collection';
import { copiesValue } from '../theme';
import type { Card, Deck } from '../types';
import { DECK_SIZE, LIMITED_TRIGGERS, MAX_COPIES, TRIGGER_LIMIT, triggerCounts } from './rules';

/** Something wrong with a deck. */
interface DeckProblem {
  text: string;
  /** Breaks a limit the app enforces, so something must come out (shown in red). */
  mustFix?: boolean;
}

/** What checking a deck found. */
interface DeckReport {
  /** Cards in the deck (not Action Points). */
  total: number;
  /** Series codes its cards come from (more than one is a problem). */
  series: string[];
  problems: DeckProblem[];
  /** Market value of the cards it lists. */
  value: number;
}

/**
 * Union Arena construction rules checked here:
 *  - exactly 50 cards
 *  - at most 4 copies of any card number (reprints and alternate printings share a number)
 *  - all cards from a single series (title)
 *  - at most 4 cards each with the Color, Final and Special triggers (see rules.ts)
 * Adding cards already refuses to break these limits; this also covers decks restored from older
 * backups.
 */
export function analyzeDeck(deck: Deck, cardCache: Record<string, Card>): DeckReport {
  const problems: DeckProblem[] = [];
  const byNumber: Record<string, number> = {};
  const series = new Set<string>();
  let value = 0;
  for (const [cardId, n] of Object.entries(deck.cards)) {
    const card = cardCache[cardId];
    if (!card) continue;
    value += copiesValue(card, n);
    const key = shortNumber(card.number || card.name);
    byNumber[key] = (byNumber[key] ?? 0) + n;
    if (card.series) series.add(card.series);
  }

  const total = sumCounts(deck.cards);
  if (total !== DECK_SIZE) problems.push({ text: `Deck has ${total}/${DECK_SIZE} cards.` });
  for (const [num, n] of Object.entries(byNumber)) if (n > MAX_COPIES) problems.push({ text: `${num}: ${n} copies (max ${MAX_COPIES}).` });
  if (series.size > 1) problems.push({ text: `Mixed series: ${[...series].join(', ')}. Decks must use one series.` });
  const triggers = triggerCounts(deck.cards, cardCache);
  for (const t of LIMITED_TRIGGERS)
    if (triggers[t] > TRIGGER_LIMIT)
      problems.push({ text: `Too many ${t} triggers: ${triggers[t]} cards. A deck can have at most ${TRIGGER_LIMIT}; remove ${triggers[t] - TRIGGER_LIMIT}.`, mustFix: true });

  return { total, series: [...series], problems, value };
}

/** The deck as text: a line per card ("4 Rem (048) (UE24BT/REZ-1-048)"), then its Action Points. */
export function deckToText(deck: Deck, cardCache: Record<string, Card>) {
  const lines = (counts: Record<string, number>) =>
    Object.entries(counts)
      .map(([id, n]) => {
        const c = cardCache[id];
        return `${n} ${c?.name ?? id}${c?.number ? ` (${c.number})` : ''}`;
      })
      .sort()
      .join('\n');
  const aps = lines(deck.actionPoints ?? {});
  return `${deck.name}\n\n${lines(deck.cards)}${aps ? `\n\nAction Points:\n${aps}` : ''}`;
}
