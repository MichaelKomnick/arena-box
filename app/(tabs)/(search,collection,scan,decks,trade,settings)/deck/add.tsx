import { useLocalSearchParams } from 'expo-router';
import { useDeckSettings } from '../../../../src/components/ItemSettings';
import React, { useDeferredValue, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { openCard } from '../../../../src/cardSequence';
import { CardSearch } from '../../../../src/components/CardSearch';
import { Hideable, ListControls, useFilteredRows, usePrintingsChoice } from '../../../../src/components/ListFilter';
import { TriggerCounter } from '../../../../src/components/TriggerCounter';
import { BarList, Button, CardRow, CardRowGroup, cardRows, Input, Stepper, styles, useCardColumns } from '../../../../src/components/ui';
import { DeckCard, deckCards } from '../../../../src/deck/catalog';
import { deckCount } from '../../../../src/deck/copies';
import { DECK_SIZE, MAX_COPIES } from '../../../../src/deck/rules';
import type { RowAccess } from '../../../../src/filters';
import { ownedCount, sumCounts } from '../../../../src/store/collection';
import { useStore } from '../../../../src/store/useStore';
import { hasWords, searchWords } from '../../../../src/textFormat';
import { colors } from '../../../../src/theme';
import type { Card } from '../../../../src/types';

/** A printing, and the card it belongs to. */
interface Row {
  card: Card;
  group: DeckCard;
}
/** How the filters read a row. */
const ACCESS: RowAccess<Row> = { card: (r) => r.card };
/** The deck has one set, and cards here aren't in a binder. */
const HIDE: Hideable[] = ['sets', 'recent'];

/**
 * Add cards to a deck. With a set and colors chosen, it lists every card of that set in those
 * colors, like every other card list (search, filters, List/Grid), with − count + on each card.
 * Tapping a card opens its page (all printings, swiping). Starts on Regular Only (one row per
 * card). Without a set (chosen only in the deck's settings), it offers to search all cards.
 */
export default function AddToDeck() {
  const { deckId } = useLocalSearchParams<{ deckId: string }>();
  const { decks, cardCache, collection } = useStore();
  const deck = decks.find((d) => d.id === deckId);
  const [q, setQ] = useState('');
  const columns = useCardColumns();
  const query = useDeferredValue(q);
  const [searchAll, setSearchAll] = useState(false);
  /** Lowering a count asks where the extra copies go (see changeCount). */
  const settings = useDeckSettings();

  const pool = useMemo(
    () => (deck?.series && deck.colors?.length ? deckCards(cardCache, deck.series, deck.colors) : []),
    [cardCache, deck?.series, deck?.colors]
  );
  const { hide, regularOnly } = usePrintingsChoice('addCards', HIDE);
  // Cards the search words match (one row per printing, or one per card with Regular Only on),
  // then the remembered filters and sort (name order by default).
  const typed: Row[] = useMemo(() => {
    const words = searchWords(query);
    return pool
      .filter((g) => hasWords(`${g.printings.map((p) => p.name).join(' ')} ${g.regular.number} ${g.regular.attributes?.text ?? ''}`, words))
      .flatMap((group) => (regularOnly ? [group.regular] : group.printings).map((card) => ({ card, group })));
  }, [pool, query, regularOnly]);
  const shown = useFilteredRows('addCards', typed, ACCESS, hide);
  // A card's page swipes through these, in the order shown.
  const ids = useMemo(() => shown.map((r) => r.card.id), [shown]);

  if (!deck) return <Text style={styles.empty}>Deck not found.</Text>;
  const total = sumCounts(deck.cards);
  const hasSetup = !!deck.series && !!deck.colors?.length;

  const header = (
    <View style={{ paddingHorizontal: 12, paddingTop: 10, gap: 2 }}>
      <Text style={styles.text}>
        {deck.name}: <Text style={{ fontWeight: '800', color: total === DECK_SIZE ? colors.good : total > DECK_SIZE ? colors.bad : colors.text }}>{total}</Text>/{DECK_SIZE}
        {total > DECK_SIZE ? <Text style={{ color: colors.bad, fontWeight: '700' }}> Too many cards! Max of {DECK_SIZE}.</Text> : null}
      </Text>
      <TriggerCounter cards={deck.cards} />
      {settings.element}
    </View>
  );

  /** − count + for a card in this deck. */
  const stepper = (card: Card) => <Stepper value={deckCount(deck, card.id)} onChange={(n) => settings.changeCount(deck.id, card.id, n - deckCount(deck, card.id))} />;

  if (searchAll) {
    return (
      <View style={styles.screen}>
        {header}
        <CardSearch
          onPick={(c, results) => openCard(results.map((x) => x.id), results.indexOf(c), deck.id)}
          renderRight={stepper}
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
  const renderRow = (item: Row) => {
    const { card, group } = item;
    const owned = ownedCount(collection, card.id);
    // The 4-copy limit counts every printing of the card.
    const inDeck = group.printings.reduce((a, p) => a + deckCount(deck, p.id), 0);
    return (
      <CardRow
        card={card}
        onPress={() => openCard(ids, shown.indexOf(item), deck.id)}
        badge={owned ? `×${owned}` : undefined}
        altPrintings={regularOnly ? group.printings.length - 1 : 0}
        detail={
          <>
            {!group.colors.length ? <Text style={[styles.muted, { color: colors.warn }]}>Unknown color: check the card before adding it</Text> : null}
            {inDeck >= MAX_COPIES ? <Text style={styles.muted}>{MAX_COPIES} copies of this card are in the deck (the most allowed).</Text> : null}
          </>
        }
        right={stepper(card)}
      />
    );
  };

  return (
    <View style={styles.screen}>
      {header}
      <BarList
        data={cardRows(shown, columns)}
        keyExtractor={(row) => row.map((r) => r.card.id).join('|')}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item: row }) => <CardRowGroup columns={columns} items={row} render={renderRow} />}
        bar={
          <>
            <Input clearable value={q} onChangeText={setQ} placeholder="Name, number, effect" autoCorrect={false} autoCapitalize="none" style={{ flex: 1 }} />
            <ListControls list="addCards" rows={typed} access={ACCESS} hide={hide} printingsToggle />
          </>
        }
        empty={
          <Text style={styles.empty}>{pool.length ? 'No cards match the search.' : 'No cards in this set and color yet. Card data may still be downloading.'}</Text>
        }
      />
    </View>
  );
}

