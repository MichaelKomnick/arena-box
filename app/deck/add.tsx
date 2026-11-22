import { useLocalSearchParams } from 'expo-router';
import React, { useDeferredValue, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { CardSearch } from '../../src/components/CardSearch';
import { DeckSetup } from '../../src/components/DeckSetup';
import { Chip, Button, CardRow, CardRowGroup, cardRows, Input, LayoutToggle, Stepper, styles, useCardLayout } from '../../src/components/ui';
import { DeckCardSheet } from '../../src/components/DeckCardSheet';
import { COLOR_SWATCH, DeckCard, deckCards, seriesList } from '../../src/deck/catalog';
import { DECK_SIZE, MAX_COPIES } from '../../src/deck/validate';
import { shortNumber } from '../../src/scan/parse';
import { useStore } from '../../src/store/useStore';
import { colors } from '../../src/theme';
import type { Card } from '../../src/types';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** A list row: a card shown as its regular printing; its other printings are in the card sheet. */
interface Row {
  card: Card;
  group: DeckCard;
}

/**
 * Add cards to a deck. With a set and colors chosen, it lists every card of that set in those
 * colors, one row per card (regular printing), with search and type filters. Tapping a row or its
 * picture opens the card with all its printings (alt arts, promos) to add. Without a set, it asks for one
 * first, or lets you search all cards.
 */
export default function AddToDeck() {
  const { deckId } = useLocalSearchParams<{ deckId: string }>();
  const { decks, addToDeck, cardCache, collection, setDeckSetup } = useStore();
  const deck = decks.find((d) => d.id === deckId);
  const [q, setQ] = useState('');
  const layout = useCardLayout();
  const query = useDeferredValue(q);
  const [type, setType] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [searchAll, setSearchAll] = useState(false);
  /** The card opened from the list, and which printing was tapped. */
  /** The card pop-up: which card (index in the list shown) and which printing was tapped. */
  const [open, setOpen] = useState<{ index: number; id: string } | null>(null);
  // Read outside the card sheet's Modal (a Modal doesn't get safe-area insets itself).
  const insets = useSafeAreaInsets();

  const pool = useMemo(
    () => (deck?.series && deck.colors?.length ? deckCards(cardCache, deck.series, deck.colors) : []),
    [cardCache, deck?.series, deck?.colors]
  );
  const types = useMemo(() => [...new Set(pool.map((g) => String((g.regular.attributes as any)?.type ?? '')).filter(Boolean))].sort(), [pool]);
  const shown: Row[] = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return pool
      .filter((g) => {
        const c = g.regular;
        if (type && (c.attributes as any)?.type !== type) return false;
        const hay = `${g.printings.map((p) => p.name).join(' ')} ${c.number} ${(c.attributes as any)?.text ?? ''}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      })
      .map((g) => ({ card: g.regular, group: g }));
  }, [pool, query, type]);
  // The card pop-up swipes through these, in the order shown.
  const shownGroups = useMemo(() => shown.map((r) => r.group), [shown]);

  // Copies per card number already in the deck (alt arts count toward the same number).
  const perNumber = useMemo(() => {
    const out: Record<string, number> = {};
    for (const [id, n] of Object.entries(deck?.cards ?? {})) {
      const c = cardCache[id];
      if (c) out[shortNumber(c.number)] = (out[shortNumber(c.number)] ?? 0) + n;
    }
    return out;
  }, [deck?.cards, cardCache]);
  // Copies owned per printing (card id).
  const ownedById = useMemo(() => {
    const out: Record<string, number> = {};
    for (const e of Object.values(collection)) out[e.cardId] = e.qty + e.foilQty;
    return out;
  }, [collection]);

  if (!deck) return <Text style={styles.empty}>Deck not found.</Text>;
  const total = Object.values(deck.cards).reduce((a, b) => a + b, 0);
  const hasSetup = !!deck.series && !!deck.colors?.length;
  const seriesName = deck.series ? seriesList(cardCache).find((x) => x.code === deck.series)?.name ?? deck.series : undefined;
  const setup = (
    <DeckSetup
      visible={editing}
      mode="edit"
      initial={{ name: deck.name, series: deck.series, colors: deck.colors }}
      onClose={() => setEditing(false)}
      onSubmit={(v) => {
        setDeckSetup(deck.id, v.series, v.colors);
        setEditing(false);
        setSearchAll(false);
      }}
    />
  );

  const header = (
    <Text style={[styles.text, { paddingHorizontal: 12, paddingTop: 10 }]}>
      {deck.name}: <Text style={{ fontWeight: '800', color: total === DECK_SIZE ? colors.good : colors.text }}>{total}</Text>/{DECK_SIZE}
    </Text>
  );

  if (searchAll) {
    return (
      <View style={styles.screen}>
        {header}
        <CardSearch
          onPick={(c) => addToDeck(deck.id, c.id, 1)}
          renderRight={(c) => <Stepper value={deck.cards[c.id] ?? 0} onChange={(n) => addToDeck(deck.id, c.id, n - (deck.cards[c.id] ?? 0))} />}
        />
      </View>
    );
  }

  // Older decks without a set: choose one, or search everything.
  if (!hasSetup) {
    return (
      <View style={[styles.screen, { padding: 16, gap: 12 }]}>
        {header}
        <Text style={styles.text}>Choose this deck's set and colors to see every card that fits it.</Text>
        <Button title="Choose Set And Colors" onPress={() => setEditing(true)} />
        <Button title="Search All Cards Instead" kind="ghost" onPress={() => setSearchAll(true)} />
        {setup}
      </View>
    );
  }


  const renderItem = ({ item }: { item: Row }) => {
    const { card, group } = item;
    const key = shortNumber(card.number);
    const inDeck = deck.cards[card.id] ?? 0;
    const numberTotal = perNumber[key] ?? 0;
    const owned = ownedById[card.id] ?? 0;
    const a = (group.regular.attributes ?? {}) as Record<string, unknown>;
    // − count + for this card (the 4-copy limit counts every printing of its number).
    const stepper = (
      <Stepper
        value={inDeck}
        onChange={(n) => {
          const delta = n - inDeck;
          if (delta > 0 && numberTotal >= MAX_COPIES) return; // 4 copies per card number
          addToDeck(deck.id, card.id, delta);
        }}
      />
    );
    return (
      <CardRow
        card={card}
        onPress={() => setOpen({ index: shown.indexOf(item), id: card.id })}
        gridRight={stepper}
        detail={
          <>
            {!group.colors.length ? (
              <Text style={[styles.muted, { color: colors.warn }]}>Unknown color: check the card before adding it</Text>
            ) : null}
            {group.printings.length > 1 ? (
              <Text style={[styles.muted, { color: colors.accent }]}>
                {group.printings.length - 1} alt art{group.printings.length > 2 ? 's' : ''} · tap to see
              </Text>
            ) : null}
          </>
        }
        left={
          <View style={s.colorBar}>
            {group.colors.length ? (
              group.colors.map((c) => <View key={c} style={[s.colorBarPart, { backgroundColor: COLOR_SWATCH[c] ?? colors.border }]} />)
            ) : (
              <View style={[s.colorBarPart, { backgroundColor: colors.warn }]} />
            )}
          </View>
        }
        right={
          // Under the text (List): cost, BP and owned copies on the left, − count + on the right.
          <View style={s.controls}>
            <View style={{ flex: 1 }}>
              {a.energy != null || a.bp != null ? (
                <Text style={styles.muted}>
                  {a.energy != null ? `Cost ${a.energy}` : ''}
                  {a.bp != null ? `${a.energy != null ? ' · ' : ''}${a.bp} BP` : ''}
                </Text>
              ) : null}
              <Text style={[styles.muted, { color: owned > 0 ? colors.good : colors.muted }]}>
                Own {owned}
                {numberTotal >= MAX_COPIES ? ' · max 4 in deck' : ''}
              </Text>
            </View>
            {stepper}
          </View>
        }
      />
    );
  };

  return (
    <View style={styles.screen}>
      {header}
      <FlatList
        data={cardRows(shown, layout)}
        keyExtractor={(row) => row.map((r) => r.card.id).join('|')}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item: row }) => <CardRowGroup items={row} render={(item) => renderItem({ item })} />}
        ListHeaderComponent={
          <View style={{ padding: 12, gap: 10 }}>
            <Pressable onPress={() => setEditing(true)} style={s.setup}>
              <Text style={[styles.text, { flex: 1 }]}>
                {seriesName} · {(deck.colors ?? []).join(', ')}
              </Text>
              <Text style={{ color: colors.accent, fontWeight: '700' }}>Change</Text>
            </Pressable>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <Input clearable value={q} onChangeText={setQ} placeholder="Search name, number or effect text" autoCorrect={false} autoCapitalize="none" style={{ flex: 1 }} />
              <LayoutToggle />
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              <Chip label={`All (${pool.length})`} active={!type} onPress={() => setType(null)} />
              {types.map((t) => (
                <Chip key={t} label={t} active={type === t} onPress={() => setType(type === t ? null : t)} />
              ))}
            </View>
          </View>
        }
        ListEmptyComponent={
          <Text style={styles.empty}>{pool.length ? 'No cards match the search.' : 'No cards in this set and color yet. Card data may still be downloading.'}</Text>
        }
      />
      {setup}
      <DeckCardSheet
        groups={shownGroups}
        index={open?.index ?? null}
        initialId={open?.id}
        deck={deck}
        owned={ownedById}
        insetTop={insets.top}
        onChange={(id, delta) => addToDeck(deck.id, id, delta)}
        onClose={() => setOpen(null)}
      />
    </View>
  );
}

const s = StyleSheet.create({
  setup: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.surface, borderRadius: 10, padding: 10 },
  controls: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  colorBar: { width: 5, alignSelf: 'stretch', borderRadius: 3, overflow: 'hidden', marginRight: 8 },
  colorBarPart: { flex: 1 },
});
