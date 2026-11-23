import { Stack, useLocalSearchParams } from 'expo-router';
import React, { useMemo } from 'react';
import { FlatList, Text, View } from 'react-native';
import { openCard } from '../../src/cardSequence';
import { Hideable, ListControls, useFilteredRows, useListFilter, usePrintingsHide } from '../../src/components/ListFilter';
import { CardRow, CardRowGroup, cardRows, styles, useCardLayout } from '../../src/components/ui';
import { printingRows, seriesCode, seriesList } from '../../src/deck/catalog';
import type { RowAccess } from '../../src/filters';
import type { Card } from '../../src/types';
import { useStore } from '../../src/store/useStore';

type Row = { card: Card; printings: Card[] };
const ACCESS: RowAccess<Row> = { card: (r) => r.card };
const HIDE: Hideable[] = ['sets', 'recent'];

/** Every card in a set (series), every printing, sorted by name then number like other card lists. */
export default function SetScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const cardCache = useStore((s) => s.cardCache);
  const collection = useStore((s) => s.collection);
  const layout = useCardLayout();
  const name = useMemo(() => seriesList(cardCache).find((s) => s.code === code)?.name ?? code, [cardCache, code]);
  const all = useMemo(() => Object.values(cardCache).filter((c) => seriesCode(c) === code), [cardCache, code]);
  const hide = usePrintingsHide('set', HIDE);
  const allPrintings = !useListFilter('set', hide).regularOnly;
  // Every printing, or one row per card (its regular printing) with Regular Only on.
  const rows = useMemo(() => printingRows(all, allPrintings), [all, allPrintings]);
  const printingCount = useMemo(() => new Map(rows.map((r) => [r.card.id, r.printings.length])), [rows]);
  // Filtered and sorted with this list's remembered choices (name order by default).
  const cards = useFilteredRows('set', rows, ACCESS, hide).map((r) => r.card);
  // A card's page swipes through the set in this order.
  const ids = useMemo(() => cards.map((c) => c.id), [cards]);

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: name }} />
      <FlatList
        data={cardRows(cards, layout)}
        keyExtractor={(row) => row.map((c) => c.id).join('|')}
        ListHeaderComponent={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 }}>
            <Text style={[styles.muted, { flex: 1 }]}>
              {cards.length === rows.length ? `${rows.length} ${allPrintings ? 'printings' : 'cards'}` : `${cards.length} of ${rows.length} ${allPrintings ? 'printings' : 'cards'}`} · {code}
            </Text>
            <ListControls list="set" rows={rows} access={ACCESS} hide={hide} printingsToggle />
          </View>
        }
        renderItem={({ item: row }) => (
          <CardRowGroup
            items={row}
            render={(item) => {
              const own = collection[item.id];
              const n = own ? own.qty + own.foilQty : 0;
              return (
                <CardRow
                  card={item}
                  onPress={() => openCard(ids, ids.indexOf(item.id))}
                  badge={n ? `×${n}` : undefined}
                  altPrintings={allPrintings ? 0 : (printingCount.get(item.id) ?? 1) - 1}
                />
              );
            }}
          />
        )}
        ListEmptyComponent={
          <Text style={styles.empty}>{all.length ? 'No cards match the filters.' : 'No cards found for this set. Card data may still be downloading.'}</Text>
        }
      />
    </View>
  );
}
