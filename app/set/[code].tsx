import { Stack, useLocalSearchParams } from 'expo-router';
import React, { useMemo } from 'react';
import { FlatList, Text, View } from 'react-native';
import { openCard } from '../../src/cardSequence';
import { Hideable, ListControls, usePrintingRows } from '../../src/components/ListFilter';
import { CardRow, CardRowGroup, cardRows, styles, useCardColumns } from '../../src/components/ui';
import { seriesCode, seriesList } from '../../src/deck/catalog';
import { ownedCount } from '../../src/store/collection';
import { useStore } from '../../src/store/useStore';

/** Every card here is of one set, and not in a binder. */
const HIDE: Hideable[] = ['sets', 'recent'];

/** Every card in a set (series), every printing, sorted by name then number like other card lists. */
export default function SetScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const cardCache = useStore((s) => s.cardCache);
  const collection = useStore((s) => s.collection);
  const columns = useCardColumns();
  const name = useMemo(() => seriesList(cardCache).find((s) => s.code === code)?.name ?? code, [cardCache, code]);
  const all = useMemo(() => Object.values(cardCache).filter((c) => seriesCode(c) === code), [cardCache, code]);
  const { shown: cards, rows, regularOnly, altCount, controls } = usePrintingRows('set', all, HIDE);
  const noun = regularOnly ? 'cards' : 'printings';
  // A card's page swipes through the set in this order.
  const ids = useMemo(() => cards.map((c) => c.id), [cards]);

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: name }} />
      <FlatList
        data={cardRows(cards, columns)}
        keyExtractor={(row) => row.map((c) => c.id).join('|')}
        ListHeaderComponent={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 }}>
            <Text style={[styles.muted, { flex: 1 }]}>
              {cards.length === rows.length ? rows.length : `${cards.length} of ${rows.length}`} {noun} · {code}
            </Text>
            <ListControls {...controls} />
          </View>
        }
        renderItem={({ item: row }) => (
          <CardRowGroup columns={columns}
            items={row}
            render={(item) => {
              const n = ownedCount(collection, item.id);
              return (
                <CardRow
                  card={item}
                  onPress={() => openCard(ids, ids.indexOf(item.id))}
                  badge={n ? `×${n}` : undefined}
                  altPrintings={altCount(item)}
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
