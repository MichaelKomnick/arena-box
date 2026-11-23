import { useLocalSearchParams } from 'expo-router';
import React, { useDeferredValue, useMemo, useState } from 'react';
import { FlatList, Text, View } from 'react-native';
import { CardSearch } from '../../src/components/CardSearch';
import { Button, CardRow, CardRowGroup, cardRows, Input, Stepper, styles, useCardLayout } from '../../src/components/ui';
import { Hideable, ListControls, useFilteredRows, useListFilter, usePrintingsHide } from '../../src/components/ListFilter';
import type { RowAccess } from '../../src/filters';
import { openCard } from '../../src/cardSequence';
import { addCardToDeck } from '../../src/deck/addCard';
import { TriggerCounter } from '../../src/components/TriggerCounter';
import { DeckCard, deckCards } from '../../src/deck/catalog';
import { DECK_SIZE, MAX_COPIES } from '../../src/deck/validate';
import { shortNumber } from '../../src/scan/parse';
import { useStore } from '../../src/store/useStore';
import { colors } from '../../src/theme';
import type { Card } from '../../src/types';

/** How the filters read a row. */
const ACCESS: RowAccess<Row> = { card: (r) => r.card };
const HIDE: Hideable[] = ['sets', 'recent'];

interface Row {
  card: Card;
  group: DeckCard;
}

/**
 * Add cards to a deck. With a set and colors chosen, it lists every card of that set in those
 * colors, like every other card list (search, filters, List/Grid), with − count + on each card.
 * Tapping a card opens its page (all printings, swiping). Starts on Regular Only (one row per
 * card). Without a set (chosen only in the deck's settings), it offers to search all cards.
 */
export default function AddToDeck() {
  const { deckId } = useLocalSearchParams<{ deckId: string }>();
  const { decks, addToDeck, cardCache, collection } = useStore();
  const deck = decks.find((d) => d.id === deckId);
  const [q, setQ] = useState('');
  const layout = useCardLayout();
  const query = useDeferredValue(q);
  const [searchAll, setSearchAll] = useState(false);

  const pool = useMemo(
    () => (deck?.series && deck.colors?.length ? deckCards(cardCache, deck.series, deck.colors) : []),
    [cardCache, deck?.series, deck?.colors]
  );
  const hide = usePrintingsHide('addCards', HIDE);
  const allPrintings = !useListFilter('addCards', hide).regularOnly;
  // Cards the search words match (one row per printing, or one per card with Regular Only on),
  // then the remembered filters and sort (name order by default).
  const typed: Row[] = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return pool
      .filter((g) => {
        const c = g.regular;
        const hay = `${g.printings.map((p) => p.name).join(' ')} ${c.number} ${(c.attributes as any)?.text ?? ''}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      })
      .flatMap((g) => (allPrintings ? g.printings.map((p) => ({ card: p, group: g })) : [{ card: g.regular, group: g }]));
  }, [pool, query, allPrintings]);
  const shown = useFilteredRows('addCards', typed, ACCESS, hide);
  // A card's page swipes through these, in the order shown.
  const ids = useMemo(() => shown.map((r) => r.card.id), [shown]);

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

  const header = (
    <View style={{ paddingHorizontal: 12, paddingTop: 10, gap: 2 }}>
      <Text style={styles.text}>
        {deck.name}: <Text style={{ fontWeight: '800', color: total === DECK_SIZE ? colors.good : colors.text }}>{total}</Text>/{DECK_SIZE}
      </Text>
      <TriggerCounter cards={deck.cards} />
    </View>
  );

  if (searchAll) {
    return (
      <View style={styles.screen}>
        {header}
        <CardSearch
          onPick={(c, results) => openCard(results.map((x) => x.id), results.indexOf(c), deck.id)}
          renderRight={(c) => <Stepper value={deck.cards[c.id] ?? 0} onChange={(n) => addCardToDeck(deck.id, c.id, n - (deck.cards[c.id] ?? 0))} />}
        />
      </View>
    );
  }

  // Older decks without a set: the set and colors are chosen in the deck's settings only.
  if (!hasSetup) {
    return (
      <View style={[styles.screen, { padding: 16, gap: 12 }]}>
        {header}
        <Text style={styles.text}>This deck has no set and colors yet. Go back and choose them in the deck's settings (⚙) → Change Set And Colors to see every card that fits it.</Text>
        <Button title="Search All Cards Instead" kind="ghost" onPress={() => setSearchAll(true)} />
      </View>
    );
  }


  // Same rows as every other card list: tap a card for its page (printings, swiping); − count + adds it.
  const renderItem = ({ item }: { item: Row }) => {
    const { card, group } = item;
    const inDeck = deck.cards[card.id] ?? 0;
    const numberTotal = perNumber[shortNumber(card.number)] ?? 0;
    const owned = ownedById[card.id] ?? 0;
    // − count + for this printing (the 4-copy limit counts every printing of its number).
    const stepper = (
      <Stepper
        value={inDeck}
        onChange={(n) => {
          addCardToDeck(deck.id, card.id, n - inDeck); // never past 4 of the card number
        }}
      />
    );
    return (
      <CardRow
        card={card}
        onPress={() => openCard(ids, shown.indexOf(item), deck.id)}
        badge={owned ? `×${owned}` : undefined}
        altPrintings={allPrintings ? 0 : group.printings.length - 1}
        detail={
          <>
            {!group.colors.length ? <Text style={[styles.muted, { color: colors.warn }]}>Unknown color: check the card before adding it</Text> : null}
            {numberTotal >= MAX_COPIES ? <Text style={styles.muted}>{MAX_COPIES} copies of this card are in the deck (the most allowed).</Text> : null}
          </>
        }
        right={stepper}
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
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <Input clearable value={q} onChangeText={setQ} placeholder="Search name, number or effect text" autoCorrect={false} autoCapitalize="none" style={{ flex: 1 }} />
              <ListControls list="addCards" rows={typed} access={ACCESS} hide={hide} printingsToggle />
            </View>
          </View>
        }
        ListEmptyComponent={
          <Text style={styles.empty}>{pool.length ? 'No cards match the search.' : 'No cards in this set and color yet. Card data may still be downloading.'}</Text>
        }
      />
    </View>
  );
}

