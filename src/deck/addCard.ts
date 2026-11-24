import { showMenu } from '../components/AppMenu';
import { listName } from '../scan/printings';
import { useStore } from '../store/useStore';
import { deckMisfit, isActionPoint } from './catalog';
import { deckCount } from './copies';
import { ACTION_POINTS_PER_DECK, addBlockedBy, MAX_COPIES, TRIGGER_LIMIT, triggerCounts } from './rules';

/**
 * Add (or remove, delta < 0) copies of a card in a deck, from any screen. Action Points go to the
 * deck's Action Points, everything else to its 50 cards.
 *
 * Refused, with a message saying why: a card of another set or color, a 4th Action Point, a 5th
 * copy of a card number (every printing counts), or a 5th card with the same Color, Final or
 * Special trigger.
 */
export function addCardToDeck(deckId: string, cardId: string, delta: number) {
  const s = useStore.getState();
  const deck = s.decks.find((d) => d.id === deckId);
  const card = s.cardCache[cardId];
  if (!deck) return;
  const name = listName(card?.name ?? 'This card');
  const misfit = delta > 0 && card ? deckMisfit(card, deck, s.cardCache) : undefined;
  if (misfit) return showMenu("Doesn't Fit This Deck", `${name} can't go in "${deck.name}": ${misfit}.`);

  // How many the deck wanted before, to see whether the store let the change through.
  const before = deckCount(deck, cardId);
  if (card && isActionPoint(card)) s.addActionPoint(deckId, cardId, delta);
  else s.addToDeck(deckId, cardId, delta);
  const after = useStore.getState().decks.find((d) => d.id === deckId) ?? deck;
  if (delta <= 0 || deckCount(after, cardId) - before >= delta) return;

  const why = card && isActionPoint(card) ? 'ap' : addBlockedBy(after.cards, s.cardCache, cardId);
  if (why === 'ap') {
    showMenu(`${ACTION_POINTS_PER_DECK} Action Points Already`, `A deck has ${ACTION_POINTS_PER_DECK} Action Points. To add ${name}, remove one of "${deck.name}"'s first.`);
  } else if (why === 'copies') {
    showMenu(`${MAX_COPIES} copies already`, `${name}: a deck can have at most ${MAX_COPIES} copies of a card, counting every printing of it.`);
  } else if (why) {
    showMenu(
      `${TRIGGER_LIMIT} ${why} triggers already`,
      `A deck can have at most ${TRIGGER_LIMIT} cards with the ${why} trigger, and "${deck.name}" has ${triggerCounts(after.cards, s.cardCache)[why]}. To add ${name}, remove one of the deck's other ${why} trigger cards first.`
    );
  }
}
