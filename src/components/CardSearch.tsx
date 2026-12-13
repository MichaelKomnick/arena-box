import React, { useDeferredValue, useMemo, useState } from 'react';
import { FlatList, Text, View } from 'react-native';
import { catalogComplete } from '../catalog/sync';
import { changedCount, listDefault } from '../filters';
import { ownedCount } from '../store/collection';
import { useStore } from '../store/useStore';
import { hasWords, searchWords } from '../textFormat';
import { colors } from '../theme';
import type { Card } from '../types';
import { ListControls, usePrintingRows } from './ListFilter';
import { CardRow, CardRowGroup, cardRows, Input, styles, useCardColumns, useScrollsToTop } from './ui';

/** Letters needed before a search shows results. */
const MIN_LETTERS = 2;

/**
 * Search the Union Arena catalog saved on the phone. Results update as you type:
 * every word must appear in the card's name, number or set (e.g. "rem 048", "gojo cgh").
 */
export function CardSearch({
  onPick,
  renderRight,
}: {
  onPick: (card: Card, results: Card[]) => void;
  /** Controls on each card's row (a deck's − count +). */
  renderRight?: (card: Card) => React.ReactNode;
}) {
  const cardCache = useStore((s) => s.cardCache);
  const collection = useStore((s) => s.collection);
  const syncStatus = useStore((s) => s.syncStatus);
  useStore((s) => s.catalogSourceAt); // re-render when the catalog finishes downloading
  const [q, setQ] = useState('');
  const scrollsToTop = useScrollsToTop();
  const columns = useCardColumns();
  const query = useDeferredValue(q); // keep typing smooth while thousands of cards are filtered
  const typed = query.trim().length >= MIN_LETTERS;

  // Cards the words match (every card when there are no words), before filters.
  const pool = useMemo(() => {
    const all = Object.values(cardCache);
    const words = searchWords(query);
    return typed ? all.filter((c) => hasWords(`${c.name} ${c.number} ${c.setName ?? ''}`, words)) : all;
  }, [query, typed, cardCache]);
  const { filter, shown, altCount, controls } = usePrintingRows('search', pool);
  // Anything changed in the filter sheet (a filter, Regular Only, or the sort) shows results
  // without typing; with nothing changed, Search waits for a search.
  const def = listDefault('search');
  const filtering = changedCount(filter, 'search') > 0 || filter.sort !== def.sort || filter.reverse !== def.reverse;
  const results = typed || filtering ? shown : [];

  const ready = catalogComplete();

  return (
    <View style={{ flex: 1 }}>
      <View style={{ padding: 12, gap: 8 }}>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Input clearable value={q} onChangeText={setQ} placeholder="Name or number" returnKeyType="search" autoCorrect={false} autoCapitalize="none" style={{ flex: 1 }} />
          <ListControls {...controls} />
        </View>
        {!ready ? (
          <Text style={[styles.muted, { color: colors.warn }]}>
            {syncStatus.running ? syncStatus.message ?? 'Downloading card data…' : 'Card data is still downloading. Connect to the internet to finish.'}
          </Text>
        ) : null}
        {results.length ? <Text style={styles.muted}>{results.length.toLocaleString()} {results.length === 1 ? 'match' : 'matches'}</Text> : null}
      </View>
      <FlatList
        scrollsToTop={scrollsToTop}
        data={cardRows(results, columns)}
        keyExtractor={(row) => row.map((c) => c.id).join('|')}
        renderItem={({ item: row }) => (
          <CardRowGroup columns={columns}
            items={row}
            render={(item) => {
              const n = ownedCount(collection, item.id);
              return (
                <CardRow
                  card={item}
                  onPress={() => onPick(item, results)}
                  badge={n ? `×${n}` : undefined}
                  altPrintings={altCount(item)}
                  right={renderRight?.(item)}
                />
              );
            }}
          />
        )}
        ListEmptyComponent={
          <Text style={styles.empty}>
            {typed || filtering ? 'No cards found. Try fewer words or filters.' : 'Search every Union Arena card, or use the filter button. Tap a card to see details and add it to your collection.'}
          </Text>
        }
        keyboardShouldPersistTaps="handled"
      />
    </View>
  );
}
