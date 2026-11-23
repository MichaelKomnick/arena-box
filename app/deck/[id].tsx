import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { DeckSetup } from '../../src/components/DeckSetup';
import { NamePrompt } from '../../src/components/NamePrompt';
import { COLOR_SWATCH, seriesList } from '../../src/deck/catalog';
import { Button, CardRow, CardRowGroup, cardRows, HeaderButton, Input, Stepper, styles, useCardLayout } from '../../src/components/ui';
import { ListControls, useFilteredRows } from '../../src/components/ListFilter';
import type { RowAccess } from '../../src/filters';
import type { Card } from '../../src/types';
import { analyzeDeck, DECK_SIZE, deckToText, ownedPerNumber } from '../../src/deck/validate';
import { compareCards, shortNumber } from '../../src/scan/parse';
import { ACTION_POINTS_PER_DECK, useStore } from '../../src/store/useStore';
import { openCard } from '../../src/cardSequence';
import { colors, formatPrice } from '../../src/theme';

/** How the filters read a deck row. */
const ACCESS: RowAccess<{ card: Card; n: number }> = { card: (r) => r.card };

export default function DeckDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { decks, cardCache, collection, addToDeck, renameDeck, deleteDeck, setDeckNotes, setDeckSetup, addActionPoint } = useStore();
  const deck = decks.find((d) => d.id === id);
  const [editingSetup, setEditingSetup] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const layout = useCardLayout();
  const seriesName = deck?.series ? seriesList(cardCache).find((x) => x.code === deck.series)?.name ?? deck.series : undefined;

  const report = useMemo(() => (deck ? analyzeDeck(deck, cardCache, collection) : null), [deck, cardCache, collection]);
  const ownedByNumber = useMemo(() => ownedPerNumber(cardCache, collection), [cardCache, collection]);
  const apRows = useMemo(
    () =>
      Object.entries(deck?.actionPoints ?? {})
        .map(([cid, n]) => ({ card: cardCache[cid], n }))
        .filter((r) => r.card)
        .sort((a, b) => compareCards(a.card, b.card)),
    [deck?.actionPoints, cardCache]
  );
  const apTotal = apRows.reduce((a, r) => a + r.n, 0);
  const allRows = useMemo(
    () =>
      deck
        ? Object.entries(deck.cards)
            .map(([cid, n]) => ({ card: cardCache[cid], n }))
            .filter((r) => r.card)
            .sort((a, b) => compareCards(a.card, b.card))
        : [],
    [deck, cardCache]
  );

  // The deck's cards with its remembered filters and sort (name order by default).
  const rows = useFilteredRows('deck', allRows, ACCESS);

  if (!deck || !report) return <Text style={styles.empty}>Deck not found.</Text>;

  // A card's page swipes through the deck's cards (or its Action Points) in the order shown.
  const rowIds = rows.map((r) => r.card.id);
  const apIds = apRows.map((r) => r.card.id);
  const missingCount = report.missing.reduce((a, m) => a + m.need, 0);

  function confirmDelete() {
    Alert.alert('Delete deck?', `${deck!.name}\n\nYou can undo this from History.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => (deleteDeck(deck!.id), router.back()) },
    ]);
  }

  /** Deck settings, behind the header's Edit button so they can't be changed by accident. */
  function openSettings() {
    Alert.alert(deck!.name, undefined, [
      { text: 'Change Name', onPress: () => setRenaming(true) },
      { text: 'Change Set And Colors', onPress: () => setEditingSetup(true) },
      { text: 'View History', onPress: () => router.push(`/history?deckId=${deck!.id}`) },
      { text: 'Delete Deck', style: 'destructive', onPress: confirmDelete },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: deck.name,
          headerRight: () => <HeaderButton title="Edit" onPress={openSettings} label="Edit deck" />,
        }}
      />
      <NamePrompt
        visible={renaming}
        title="Deck Name"
        placeholder="Deck name"
        confirmLabel="Save"
        initial={deck.name}
        onSubmit={(name) => {
          renameDeck(deck.id, name);
          setRenaming(false);
        }}
        onClose={() => setRenaming(false)}
      />
      <FlatList
        data={cardRows(rows, layout)}
        keyExtractor={(row) => row.map((r) => r.card.id).join('|')}
        ListHeaderComponent={
          <View style={{ padding: 12, gap: 10 }}>
            {/* Set and colors, shown only; change them with Edit (top right). */}
            <View style={s.setup}>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.name}>{seriesName ?? 'No set chosen'}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                  {(deck.colors ?? []).map((c) => (
                    <View key={c} style={s.colorTag}>
                      <View style={[s.dot, { backgroundColor: COLOR_SWATCH[c] }]} />
                      <Text style={styles.muted}>{c}</Text>
                    </View>
                  ))}
                  {!deck.colors?.length ? <Text style={styles.muted}>No set yet: tap Edit to choose a set and colors.</Text> : null}
                </View>
              </View>
            </View>
            <DeckSetup
              visible={editingSetup}
              mode="edit"
              initial={{ name: deck.name, series: deck.series, colors: deck.colors }}
              onClose={() => setEditingSetup(false)}
              onSubmit={(v) => {
                setDeckSetup(deck.id, v.series, v.colors);
                setEditingSetup(false);
              }}
            />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <Text style={[styles.h2, { color: report.total === DECK_SIZE ? colors.good : colors.text }]}>
                {report.total}/{DECK_SIZE} cards
              </Text>
              <Text style={[styles.text, { flex: 1, color: colors.good }]}>{formatPrice(report.value)}</Text>
              <ListControls list="deck" rows={allRows} access={ACCESS} hide={['sets', 'recent']} />
            </View>
            {rows.length !== allRows.length ? <Text style={styles.muted}>Showing {rows.length} of {allRows.length} different cards (filters on).</Text> : null}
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
              <Button title="+ Add Cards" onPress={() => router.push(`/deck/add?deckId=${deck.id}`)} style={{ flex: 1 }} />
              <Button title="Share" kind="ghost" onPress={() => Share.share({ message: deckToText(deck, cardCache) })} />
            </View>
          </View>
        }
        renderItem={({ item: row }) => (
          <CardRowGroup
            items={row}
            render={(item) => {
          // Any printing of the card counts (alt arts, promos).
          const have = ownedByNumber[shortNumber(item.card.number || item.card.name)] ?? 0;
          return (
            <CardRow
              card={item.card}
              onPress={() => openCard(rowIds, rowIds.indexOf(item.card.id))}
              gridRight={<Stepper value={item.n} onChange={(n) => addToDeck(deck.id, item.card.id, n - item.n)} />}
              right={
                // Under the text (List): owned copies on the left, − count + on the right.
                <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <Text style={[styles.muted, { flex: 1, color: have >= item.n ? colors.good : colors.bad }]}>Own {have}</Text>
                  <Stepper value={item.n} onChange={(n) => addToDeck(deck.id, item.card.id, n - item.n)} />
                </View>
              }
            />
          );
            }}
          />
        )}
        ListEmptyComponent={<Text style={styles.empty}>Tap “Add cards” to search and add cards to this deck.</Text>}
        ListFooterComponent={
          <View style={{ padding: 12, gap: 8 }}>
            {/* Action Points: 3 per deck, set aside, not part of the 50 cards. */}
            <Text style={styles.h2}>
              Action Points ({apTotal}/{ACTION_POINTS_PER_DECK})
            </Text>
            <View style={{ marginHorizontal: -12 }}>
              {cardRows(apRows, layout).map((row) => (
                <CardRowGroup
                  key={row.map((r) => r.card.id).join('|')}
                  items={row}
                  render={({ card, n }) => (
                    <CardRow card={card} onPress={() => openCard(apIds, apIds.indexOf(card.id))} right={<Stepper value={n} onChange={(v) => addActionPoint(deck.id, card.id, v - n)} />} />
                  )}
                />
              ))}
            </View>
            <Button title="＋  Add Action Points" kind="ghost" onPress={() => router.push(`/deck/ap?deckId=${deck.id}`)} />
            <Text style={[styles.muted, { marginBottom: 6, marginTop: 8 }]}>Notes</Text>
            <Input value={deck.notes ?? ''} onChangeText={(t) => setDeckNotes(deck.id, t)} multiline style={{ minHeight: 80, textAlignVertical: 'top' }} placeholder="Strategy, sideboard ideas…" />
          </View>
        }
      />
    </View>
  );
}

const s = StyleSheet.create({
  setup: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.surface, borderRadius: 12, padding: 12 },
  colorTag: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dot: { width: 12, height: 12, borderRadius: 6 },
});
