import { useLocalSearchParams } from 'expo-router';
import React, { useDeferredValue, useMemo, useState } from 'react';
import { FlatList, Text, View } from 'react-native';
import { CardRow, Input, Stepper, styles } from '../../src/components/ui';
import { actionPointCards } from '../../src/deck/catalog';
import { ACTION_POINTS_PER_DECK, useStore } from '../../src/store/useStore';
import { colors } from '../../src/theme';

/**
 * Pick a deck's Action Point cards: 3 per deck, set aside (never drawn), from any set and
 * colorless, so this searches every set's Action Points.
 */
export default function AddActionPoints() {
  const { deckId } = useLocalSearchParams<{ deckId: string }>();
  const deck = useStore((s) => s.decks.find((d) => d.id === deckId));
  const cardCache = useStore((s) => s.cardCache);
  const addActionPoint = useStore((s) => s.addActionPoint);
  const [q, setQ] = useState('');
  const query = useDeferredValue(q);

  const all = useMemo(() => actionPointCards(cardCache), [cardCache]);
  const shown = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return all.filter((c) => {
      const hay = `${c.name} ${c.number} ${c.setName ?? ''} ${(c.attributes as any)?.series ?? ''}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [all, query]);

  if (!deck) return <Text style={styles.empty}>Deck not found.</Text>;
  const aps = deck.actionPoints ?? {};
  const total = Object.values(aps).reduce((a, b) => a + b, 0);

  return (
    <View style={styles.screen}>
      <FlatList
        data={shown}
        keyExtractor={(c) => c.id}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={{ padding: 12, gap: 10 }}>
            <Text style={styles.text}>
              {deck.name}: <Text style={{ fontWeight: '800', color: total === ACTION_POINTS_PER_DECK ? colors.good : colors.text }}>{total}</Text>/
              {ACTION_POINTS_PER_DECK} Action Points
            </Text>
            <Text style={styles.muted}>Action Points from any set can be used. They're set aside, not part of the 50 cards.</Text>
            <Input value={q} onChangeText={setQ} placeholder="Search by set or name (e.g. Slime, AP03)" autoCorrect={false} autoCapitalize="none" />
          </View>
        }
        renderItem={({ item }) => {
          const n = aps[item.id] ?? 0;
          return (
            <CardRow
              card={item}
              right={
                <Stepper
                  value={n}
                  onChange={(v) => {
                    const delta = v - n;
                    if (delta > 0 && total >= ACTION_POINTS_PER_DECK) return;
                    addActionPoint(deck.id, item.id, delta);
                  }}
                />
              }
            />
          );
        }}
        ListEmptyComponent={<Text style={styles.empty}>{all.length ? 'No Action Points match the search.' : 'Card data may still be downloading.'}</Text>}
      />
    </View>
  );
}
