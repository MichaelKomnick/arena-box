import { useLocalSearchParams } from 'expo-router';
import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { FlatList, Text, View } from 'react-native';
import { openCard } from '../../src/cardSequence';
import { Hideable, ListControls, useFilteredRows, useListFilter, usePrintingsHide } from '../../src/components/ListFilter';
import { CardRow, CardRowGroup, cardRows, Input, Stepper, styles, useCardLayout } from '../../src/components/ui';
import { actionPointCards, printingRows, seriesCode, seriesList } from '../../src/deck/catalog';
import type { RowAccess } from '../../src/filters';
import type { Card } from '../../src/types';
import { ACTION_POINTS_PER_DECK, useStore } from '../../src/store/useStore';
import { colors } from '../../src/theme';

type Row = { card: Card; printings: Card[] };
const ACCESS: RowAccess<Row> = { card: (r) => r.card };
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
  const { deckId } = useLocalSearchParams<{ deckId: string }>();
  const deck = useStore((s) => s.decks.find((d) => d.id === deckId));
  const cardCache = useStore((s) => s.cardCache);
  const addActionPoint = useStore((s) => s.addActionPoint);
  const [q, setQ] = useState('');
  const query = useDeferredValue(q);
  const layout = useCardLayout();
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
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return all;
    return all.filter((c) => {
      const hay = `${c.name} ${c.number} ${c.setName ?? ''} ${names.get(seriesCode(c) ?? '') ?? ''}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [all, cardCache, query]);
  const hide = usePrintingsHide('actionPoints', HIDE);
  const allPrintings = !useListFilter('actionPoints', hide).regularOnly;
  // Every printing, or one row per Action Point (its regular printing) with Regular Only on.
  const rows = useMemo(() => printingRows(typed, allPrintings), [typed, allPrintings]);
  const printingCount = useMemo(() => new Map(rows.map((r) => [r.card.id, r.printings.length])), [rows]);
  const filtered = useFilteredRows('actionPoints', rows, ACCESS, hide);
  const shown = useMemo(() => filtered.map((r) => r.card), [filtered]);
  // A card's page swipes through the Action Points in this order.
  const ids = useMemo(() => shown.map((c) => c.id), [shown]);

  if (!deck) return <Text style={styles.empty}>Deck not found.</Text>;
  const aps = deck.actionPoints ?? {};
  const total = Object.values(aps).reduce((a, b) => a + b, 0);

  return (
    <View style={styles.screen}>
      <FlatList
        data={cardRows(shown, layout)}
        keyExtractor={(row) => row.map((c) => c.id).join('|')}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={{ padding: 12, gap: 10 }}>
            <Text style={styles.text}>
              {deck.name}: <Text style={{ fontWeight: '800', color: total === ACTION_POINTS_PER_DECK ? colors.good : colors.text }}>{total}</Text>/
              {ACTION_POINTS_PER_DECK} Action Points
            </Text>
            <Text style={styles.muted}>Action Points from any set can be used. They're set aside, not part of the 50 cards.</Text>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <Input clearable value={q} onChangeText={setQ} placeholder="Search by set or name (e.g. Slime, AP03)" autoCorrect={false} autoCapitalize="none" style={{ flex: 1 }} />
              <ListControls list="actionPoints" rows={rows} access={ACCESS} hide={hide} printingsToggle />
            </View>
          </View>
        }
        renderItem={({ item: row }) => (
          <CardRowGroup
            items={row}
            render={(item) => {
              const n = aps[item.id] ?? 0;
              return (
                <CardRow
                  card={item}
                  altPrintings={allPrintings ? 0 : (printingCount.get(item.id) ?? 1) - 1}
                  onPress={() => openCard(ids, ids.indexOf(item.id))}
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
          />
        )}
        ListEmptyComponent={<Text style={styles.empty}>{all.length ? 'No Action Points match the search or filters.' : 'Card data may still be downloading.'}</Text>}
      />
    </View>
  );
}
