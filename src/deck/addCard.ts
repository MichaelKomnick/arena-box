import { Alert } from 'react-native';
import { useStore } from '../store/useStore';
import { listName } from '../components/ui';
import { MAX_COPIES } from './validate';
import { LIMITED_TRIGGERS, TRIGGER_LIMIT, triggerCounts } from './rules';

/**
 * Add (or remove) copies of a card in a deck from any screen. The store never goes past 4 copies
 * of a card number (every printing counts); if a + was refused, this says why. If the add takes
 * the deck past 4 Color, Final or Special trigger cards, it warns that the deck isn't legal
 * (building goes on; the deck screen keeps showing the warning). Returns copies changed.
 */
export function addCardToDeck(deckId: string, cardId: string, delta: number) {
  const s = useStore.getState();
  const deck = s.decks.find((d) => d.id === deckId);
  if (!deck) return 0;
  const name = listName(s.cardCache[cardId]?.name ?? 'This card');
  const before = triggerCounts(deck.cards, s.cardCache);
  const changed = s.addToDeck(deckId, cardId, delta);
  if (delta > 0 && changed < delta) {
    Alert.alert(`${MAX_COPIES} copies already`, `${name}: a deck can have at most ${MAX_COPIES} copies of a card, counting every printing of it.`);
  }
  if (changed > 0) {
    const after = triggerCounts(useStore.getState().decks.find((d) => d.id === deckId)?.cards ?? {}, s.cardCache);
    const over = LIMITED_TRIGGERS.find((t) => before[t] <= TRIGGER_LIMIT && after[t] > TRIGGER_LIMIT);
    if (over) {
      Alert.alert(
        `Too many ${over} triggers`,
        `"${deck.name}" now has ${after[over]} cards with the ${over} trigger. A deck can have at most ${TRIGGER_LIMIT}, so it isn't legal until you take one out.`
      );
    }
  }
  return changed;
}
