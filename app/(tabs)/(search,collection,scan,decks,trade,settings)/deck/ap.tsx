import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useDeckSettings } from '../../../../src/components/ItemSettings';
import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { openCard } from '../../../../src/cardSequence';
import { Hideable, ListControls, usePrintingRows } from '../../../../src/components/ListFilter';
import { BarList, Button, CardRow, CardRowGroup, cardRows, Input, Stepper, styles, useCardColumns } from '../../../../src/components/ui';
import { actionPointCards, seriesCode, seriesList } from '../../../../src/deck/catalog';
import { deckCount, slotStatus, stillNeeded } from '../../../../src/deck/copies';
import { ACTION_POINTS_PER_DECK } from '../../../../src/deck/rules';
import { shortNumber } from '../../../../src/scan/parse';
import { listName } from '../../../../src/scan/printings';
import { sumCounts } from '../../../../src/store/collection';
import { useStore } from '../../../../src/store/useStore';
import { hasWords, searchWords } from '../../../../src/textFormat';
import { colors } from '../../../../src/theme';

/**
 * Action Points have no color, cost, energy, trigger or type to filter by: only set and art type.
 * They're all named "Action Point Card" and their rarity only marks special printings (that's Art
 * Type), so they sort by number (the default) or value.
 */
const HIDE: Hideable[] = ['colors', 'energy', 'generated', 'ap', 'types', 'raid', 'triggers', 'rarities', 'name', 'rarity', 'recent'];

/**
 * Pick a deck's Action Point cards: 3 per deck, set aside (never drawn), from any set and
 * colorless. One list sorted by number; the filter button narrows it by set or art type and
 * sorts by number or value.
 */
export default function AddActionPoints() {
  // standInFor: opened from Mark As Owned on an Action Point slot; pick other Action Points you
  // have in hand to stand in for it (any set), then mark them owned straight into the slot.
  const { deckId, standInFor } = useLocalSearchParams<{ deckId: string; standInFor?: string }>();
  const markOwnedInDeck = useStore((s) => s.markOwnedInDeck);
  const collection = useStore((s) => s.collection);
  /** Stand-ins: how many of each are in hand. */
  const [inHand, setInHand] = useState<Record<string, number>>({});
  const deck = useStore((s) => s.decks.find((d) => d.id === deckId));
  const cardCache = useStore((s) => s.cardCache);
  const [q, setQ] = useState('');
  const query = useDeferredValue(q);
  const columns = useCardColumns();
  /** Lowering a count asks where the extra copies go (see changeCount). */
  const settings = useDeckSettings();
  // Opening it starts on the deck's set (most players keep Action Points on theme); Settings can turn this off.
  const matchSet = useStore((s) => s.apMatchDeckSet);
  const setListFilter = useStore((s) => s.setListFilter);
  useEffect(() => {
    if (matchSet && deck?.series) setListFilter('actionPoints', { sets: [deck.series] });
  }, [deckId]);

  const all = useMemo(() => actionPointCards(cardCache), [cardCache]);
  // Action Points the search words match (name, number or set), then filters and sort.
  const typed = useMemo(() => {
    const names = new Map(seriesList(cardCache).map((x) => [x.code, x.name]));
    const words = searchWords(query);
    if (!words.length) return all;
    return all.filter((c) => hasWords(`${c.name} ${c.number} ${c.setName ?? ''} ${names.get(seriesCode(c) ?? '') ?? ''}`, words));
  }, [all, cardCache, query]);
  const { shown, altCount, controls } = usePrintingRows('actionPoints', typed, HIDE);
  // A card's page swipes through the Action Points in this order.
  const ids = useMemo(() => shown.map((c) => c.id), [shown]);

  if (!deck) return <Text style={styles.empty}>Deck not found.</Text>;
  const total = sumCounts(deck.actionPoints);
  const slot = standInFor ? slotStatus(deck, standInFor, cardCache, collection) : null;
  const slotName = slot ? listName(slot.slot.name) : '';
  const room = slot ? stillNeeded(slot) : 0;
  const picked = sumCounts(inHand);

  /** Stand-ins: put the picked ones straight into the slot. */
  function markPicked() {
    markOwnedInDeck(deck!.id, standInFor!, inHand);
    router.back();
  }

  return (
    <View style={styles.screen}>
      {slot ? <Stack.Screen options={{ title: 'Choose Stand-Ins' }} /> : null}
      <BarList
        data={cardRows(shown, columns)}
        keyExtractor={(row) => row.map((c) => c.id).join('|')}
        keyboardShouldPersistTaps="handled"
        header={
          <View style={{ padding: 12, paddingBottom: 2, gap: 10 }}>
            {slot ? (
              <>
                <Text style={styles.text}>
                  Stand-ins for <Text style={{ fontWeight: '800' }}>{slotName}</Text> ({shortNumber(slot.slot.number)})
                </Text>
                <Text style={styles.muted}>
                  Pick the Action Points you have in hand, from any set. They're added to your collection, straight into "{deck.name}" as stand-ins until you get {slotName}. The slot needs {room} more.
                </Text>
              </>
            ) : (
              <>
                <Text style={styles.text}>
                  {deck.name}: <Text style={{ fontWeight: '800', color: total === ACTION_POINTS_PER_DECK ? colors.good : colors.text }}>{total}</Text>/
                  {ACTION_POINTS_PER_DECK} Action Points
                </Text>
                <Text style={styles.muted}>Action Points from any set can be used. They're set aside, not part of the 50 cards.</Text>
              </>
            )}
          </View>
        }
        bar={
          <>
            <Input clearable value={q} onChangeText={setQ} placeholder="Set or name" autoCorrect={false} autoCapitalize="none" style={{ flex: 1 }} />
            <ListControls {...controls} />
          </>
        }
        renderItem={({ item: row }) => (
          <CardRowGroup columns={columns}
            items={row}
            render={(item) => {
              const n = deckCount(deck, item.id);
              const h = inHand[item.id] ?? 0;
              return (
                <CardRow
                  card={item}
                  altPrintings={altCount(item)}
                  onPress={() => openCard(ids, ids.indexOf(item.id))}
                  right={
                    slot ? (
                      // Stand-in mode: how many of this one you have in hand (up to what the slot needs).
                      <Stepper value={h} onChange={(v) => v >= 0 && (v <= h || picked < room) && setInHand((p) => ({ ...p, [item.id]: v }))} />
                    ) : (
                      <Stepper value={n} onChange={(v) => settings.changeCount(deck.id, item.id, v - n)} />
                    )
                  }
                />
              );
            }}
          />
        )}
        empty={<Text style={styles.empty}>{all.length ? 'No Action Points match the search or filters.' : 'Card data may still be downloading.'}</Text>}
      />
      {slot ? (
        <View style={{ padding: 12, gap: 4, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.bg }}>
          <Button title={picked ? `Mark ${picked} As Owned` : 'Mark As Owned'} disabled={!picked} onPress={markPicked} />
          <Text style={[styles.muted, { textAlign: 'center' }]}>
            {picked} of {room} chosen
          </Text>
        </View>
      ) : null}
      {settings.element}
    </View>
  );
}
