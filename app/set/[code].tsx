import { Stack, useLocalSearchParams } from 'expo-router';
import React, { useMemo } from 'react';
import { FlatList, Text, View } from 'react-native';
import { openCard } from '../../src/cardSequence';
import { CardRow, CardRowGroup, cardRows, LayoutToggle, styles, useCardLayout } from '../../src/components/ui';
import { seriesCode, seriesList } from '../../src/deck/catalog';
import { compareCards } from '../../src/scan/parse';
import { useStore } from '../../src/store/useStore';

/** Every card in a set (series), every printing, sorted by name then number like other card lists. */
export default function SetScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const cardCache = useStore((s) => s.cardCache);
  const collection = useStore((s) => s.collection);
  const layout = useCardLayout();
  const name = useMemo(() => seriesList(cardCache).find((s) => s.code === code)?.name ?? code, [cardCache, code]);
  const cards = useMemo(() => Object.values(cardCache).filter((c) => seriesCode(c) === code).sort(compareCards), [cardCache, code]);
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
              {cards.length} cards · {code}
            </Text>
            <LayoutToggle />
          </View>
        }
        renderItem={({ item: row }) => (
          <CardRowGroup
            items={row}
            render={(item) => {
              const own = collection[item.id];
              const n = own ? own.qty + own.foilQty : 0;
              return <CardRow card={item} onPress={() => openCard(ids, ids.indexOf(item.id))} badge={n ? `×${n}` : undefined} />;
            }}
          />
        )}
        ListEmptyComponent={<Text style={styles.empty}>No cards found for this set. Card data may still be downloading.</Text>}
      />
    </View>
  );
}
