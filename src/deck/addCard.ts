
import { useStore } from '../store/useStore';
import { listName } from '../components/ui';
import { MAX_COPIES } from './validate';
import { addBlockedBy, TRIGGER_LIMIT, triggerCounts } from './rules';
import { showMenu } from '../components/AppMenu';
import { deckMisfit } from './catalog';

/**
 * Add (or remove) copies of a card in a deck from any screen. The store refuses to go past 4
 * copies of a card number (every printing counts) or past 4 cards with the same Color, Final or
 * Special trigger; when a + is refused, this says which limit and what to remove first.
 * Returns copies changed.
 */
export function addCardToDeck(deckId: string, cardId: string, delta: number) {
  const s = useStore.getState();
  const deck = s.decks.find((d) => d.id === deckId);
  if (!deck) return 0;
  const name = listName(s.cardCache[cardId]?.name ?? 'This card');
  // Only cards of the deck's set and colors (Add Cards lists only those; this covers adding from a card's page).
  const card = s.cardCache[cardId];
  const misfit = delta > 0 && card ? deckMisfit(card, deck, s.cardCache) : undefined;
  if (misfit) {
    showMenu("Doesn't Fit This Deck", `${name} can't go in "${deck.name}": ${misfit}.`);
    return 0;
  }
  const changed = s.addToDeck(deckId, cardId, delta);
  if (delta > 0 && changed < delta) {
    const after = useStore.getState().decks.find((d) => d.id === deckId)?.cards ?? deck.cards;
    const why = addBlockedBy(after, s.cardCache, cardId);
    if (why === 'copies') {
      showMenu(`${MAX_COPIES} copies already`, `${name}: a deck can have at most ${MAX_COPIES} copies of a card, counting every printing of it.`);
    } else if (why) {
      showMenu(
        `${TRIGGER_LIMIT} ${why} triggers already`,
        `A deck can have at most ${TRIGGER_LIMIT} cards with the ${why} trigger, and "${deck.name}" has ${triggerCounts(after, s.cardCache)[why]}. To add ${name}, remove one of the deck's other ${why} trigger cards first.`
      );
    }
  }
  return changed;
}
