import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useMemo } from 'react';
import { Alert, FlatList, Share, Text, View } from 'react-native';
import { Button, CardRow, Input, Stepper, styles } from '../../src/components/ui';
import { analyzeDeck, DECK_SIZE, deckToText } from '../../src/deck/validate';
import { useStore } from '../../src/store/useStore';
import { colors, formatPrice } from '../../src/theme';

export default function DeckDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { decks, cardCache, collection, addToDeck, renameDeck, deleteDeck, setDeckNotes } = useStore();
  const deck = decks.find((d) => d.id === id);

  const report = useMemo(() => (deck ? analyzeDeck(deck, cardCache, collection) : null), [deck, cardCache, collection]);
  const rows = useMemo(
    () =>
      deck
        ? Object.entries(deck.cards)
            .map(([cid, n]) => ({ card: cardCache[cid], n }))
            .filter((r) => r.card)
            .sort((a, b) => a.card.number.localeCompare(b.card.number))
        : [],
    [deck, cardCache]
  );

  if (!deck || !report) return <Text style={styles.empty}>Deck not found.</Text>;

  const missingCount = report.missing.reduce((a, m) => a + m.need, 0);

  function confirmDelete() {
    Alert.alert('Delete deck?', deck!.name, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => (deleteDeck(deck!.id), router.back()) },
    ]);
  }

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: deck.name }} />
      <FlatList
        data={rows}
        keyExtractor={(r) => r.card.id}
        ListHeaderComponent={
          <View style={{ padding: 12, gap: 10 }}>
            <Input value={deck.name} onChangeText={(t) => renameDeck(deck.id, t)} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={[styles.h2, { color: report.total === DECK_SIZE ? colors.good : colors.text }]}>
                {report.total}/{DECK_SIZE} cards
              </Text>
              <Text style={[styles.text, { color: colors.good }]}>{formatPrice(report.value)}</Text>
            </View>
            {report.series.length ? <Text style={styles.muted}>Series: {report.series.join(', ')}</Text> : null}
            {report.problems.map((p) => (
              <Text key={p} style={{ color: colors.warn }}>
                ⚠ {p}
              </Text>
            ))}
            {report.total > 0 && (
              <Text style={{ color: missingCount ? colors.bad : colors.good }}>
                {missingCount ? `You're missing ${missingCount} card${missingCount > 1 ? 's' : ''} from your collection.` : 'You own every card in this deck.'}
              </Text>
            )}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button title="+ Add cards" onPress={() => router.push(`/deck/add?deckId=${deck.id}`)} style={{ flex: 1 }} />
              <Button title="Share" kind="ghost" onPress={() => Share.share({ message: deckToText(deck, cardCache) })} />
              <Button title="Delete" kind="danger" onPress={confirmDelete} />
            </View>
          </View>
        }
        renderItem={({ item }) => {
          const own = collection[item.card.id];
          const have = (own?.qty ?? 0) + (own?.foilQty ?? 0);
          return (
            <CardRow
              card={item.card}
              onPress={() => router.push(`/card/${item.card.id}`)}
              right={
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <Stepper value={item.n} onChange={(n) => addToDeck(deck.id, item.card.id, n - item.n)} />
                  <Text style={{ fontSize: 12, color: have >= item.n ? colors.good : colors.bad }}>own {have}</Text>
                </View>
              }
            />
          );
        }}
        ListEmptyComponent={<Text style={styles.empty}>Tap “Add cards” to search and add cards to this deck.</Text>}
        ListFooterComponent={
          <View style={{ padding: 12 }}>
            <Text style={[styles.muted, { marginBottom: 6 }]}>Notes</Text>
            <Input value={deck.notes ?? ''} onChangeText={(t) => setDeckNotes(deck.id, t)} multiline style={{ minHeight: 80, textAlignVertical: 'top' }} placeholder="Strategy, sideboard ideas…" />
          </View>
        }
      />
    </View>
  );
}
