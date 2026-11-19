import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { Text, View } from 'react-native';
import { CardSearch } from '../../src/components/CardSearch';
import { Stepper, styles } from '../../src/components/ui';
import { useStore } from '../../src/store/useStore';
import { colors } from '../../src/theme';

export default function AddToDeck() {
  const { deckId } = useLocalSearchParams<{ deckId: string }>();
  const { decks, addToDeck } = useStore();
  const deck = decks.find((d) => d.id === deckId);
  if (!deck) return <Text style={styles.empty}>Deck not found.</Text>;
  const total = Object.values(deck.cards).reduce((a, b) => a + b, 0);

  return (
    <View style={styles.screen}>
      <Text style={[styles.muted, { paddingHorizontal: 12, paddingTop: 10, color: colors.text }]}>
        {deck.name}: {total}/50
      </Text>
      <CardSearch
        onPick={(c) => addToDeck(deck.id, c.id, 1)}
        renderRight={(c) => <Stepper value={deck.cards[c.id] ?? 0} onChange={(n) => addToDeck(deck.id, c.id, n - (deck.cards[c.id] ?? 0))} />}
      />
    </View>
  );
}
