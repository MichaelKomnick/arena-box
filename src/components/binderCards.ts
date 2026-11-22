import { Alert } from 'react-native';
import { DEFAULT_BINDER_ID } from '../store/useStore';
import type { CollectionEntry } from '../types';

/** What happens to a binder's cards when the binder goes away. */
export interface BinderCardsChoice {
  moveTo?: string;
  deleteCards?: boolean;
}

/** Cards and copies in a binder, and "12 cards (15 copies)" for prompts. */
export function binderContents(collection: Record<string, CollectionEntry>, binderId: string) {
  let cardCount = 0;
  let copyCount = 0;
  for (const e of Object.values(collection)) {
    const q = e.binders[binderId];
    if (q) {
      cardCount += 1;
      copyCount += q.qty + q.foilQty;
    }
  }
  const what = `${cardCount} card${cardCount === 1 ? '' : 's'} (${copyCount} ${copyCount === 1 ? 'copy' : 'copies'})`;
  return { cardCount, copyCount, what };
}

/**
 * The question asked whenever a binder that holds cards goes away: deleting it, or undoing its
 * creation. Same choices both times: move the cards to Unsorted, move them to another binder
 * (onPickOther opens the binder picker), or remove them too (confirmed once more).
 */
export function askAboutBinderCards({
  title,
  binderName,
  what,
  onChoose,
  onPickOther,
}: {
  title: string;
  binderName: string;
  what: string;
  onChoose: (choice: BinderCardsChoice) => void;
  onPickOther: () => void;
}) {
  Alert.alert(title, `It holds ${what}. What should happen to them?`, [
    { text: 'Move Cards To Unsorted', onPress: () => onChoose({ moveTo: DEFAULT_BINDER_ID }) },
    { text: 'Move Cards To Another Binder', onPress: onPickOther },
    {
      text: 'Delete Binder And Cards',
      style: 'destructive',
      // Removing cards is a big change, so confirm once more (it can be undone from History).
      onPress: () =>
        Alert.alert('Delete the cards too?', `${what} will be removed from your collection along with "${binderName}". You can undo this from History.`, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Delete Binder And Cards', style: 'destructive', onPress: () => onChoose({ deleteCards: true }) },
        ]),
    },
    { text: 'Cancel', style: 'cancel' },
  ]);
}
