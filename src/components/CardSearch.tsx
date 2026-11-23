import React, { useDeferredValue, useMemo, useState } from 'react';
import { FlatList, Text, View } from 'react-native';
import { catalogComplete } from '../catalog/sync';
import { useStore } from '../store/useStore';
import { colors } from '../theme';
import type { Card } from '../types';
import { CardRow, CardRowGroup, cardRows, Input, styles, useCardLayout } from './ui';
import { ListControls, useListFilter, usePrintingsHide } from './ListFilter';
import { printingRows } from '../deck/catalog';
import { applyFilter, changedCount, listDefault, RowAccess } from '../filters';

type Row = { card: Card; printings: Card[] };
const ACCESS: RowAccess<Row> = { card: (r) => r.card };

/** Most results shown at once; narrowing the search shows the rest. */
const MAX_RESULTS = 300;

/**
 * Search the Union Arena catalog saved on the phone. Results update as you type:
 * every word must appear in the card's name, number or set (e.g. "rem 048", "gojo cgh").
 */
export function CardSearch({
  onPick,
  renderRight,
  filterList = 'search',
}: {
  onPick: (card: Card, results: Card[]) => void;
  renderRight?: (card: Card) => React.ReactNode;
  /** Which remembered filters to use (see ListControls). */
  filterList?: string;
}) {
  const cardCache = useStore((s) => s.cardCache);
  const collection = useStore((s) => s.collection);
  const syncStatus = useStore((s) => s.syncStatus);
  useStore((s) => s.catalogSourceAt); // re-render when the catalog finishes downloading
  const [q, setQ] = useState('');
  const layout = useCardLayout();
  const query = useDeferredValue(q); // keep typing smooth while thousands of cards are filtered

  const hide = usePrintingsHide(filterList);
  const filter = useListFilter(filterList, hide);
  // Anything changed in the filter sheet (a filter, Regular Only, or the sort) shows results
  // without typing; with nothing changed, Search waits for a search.
  const def = listDefault(filterList);
  const filtering = changedCount(filter, filterList) > 0 || filter.sort !== def.sort || filter.reverse !== def.reverse;
  // Cards the words match (every card when there are no words), before filters.
  const pool = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const all = Object.values(cardCache);
    if (query.trim().length < 2) return all;
    return all.filter((c) => {
      const hay = `${c.name} ${c.number} ${c.setName ?? ''}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [query, cardCache]);
  // Every printing, or one row per card (its regular printing) with Regular Only on.
  const rows = useMemo(() => printingRows(pool, !filter.regularOnly), [pool, filter.regularOnly]);
  // How many printings each listed card has (for "N alternate printings" in Regular Only).
  const printingCount = useMemo(() => new Map(rows.map((r) => [r.card.id, r.printings.length])), [rows]);
  // Results need a search of 2+ letters or a filter; then filtered and sorted.
  const { results, total } = useMemo(() => {
    if (query.trim().length < 2 && !filtering) return { results: [] as Card[], total: 0 };
    const all = applyFilter(rows, filter, ACCESS).map((r) => r.card);
    return { results: all.slice(0, MAX_RESULTS), total: all.length };
  }, [rows, filter, filtering, query]);

  const ready = catalogComplete();

  return (
    <View style={{ flex: 1 }}>
      <View style={{ padding: 12, gap: 8 }}>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Input clearable value={q} onChangeText={setQ} placeholder="Card name or number (e.g. Gojo, CGH-1-001)" returnKeyType="search" autoCorrect={false} autoCapitalize="none" style={{ flex: 1 }} />
          <ListControls list={filterList} rows={rows} access={ACCESS} hide={hide} printingsToggle />
        </View>
        {!ready ? (
          <Text style={[styles.muted, { color: colors.warn }]}>
            {syncStatus.running ? syncStatus.message ?? 'Downloading card data…' : 'Card data is still downloading. Connect to the internet to finish.'}
          </Text>
        ) : null}
        {total > MAX_RESULTS ? (
          <Text style={styles.muted}>
            Showing {MAX_RESULTS} of {total.toLocaleString()} matches. Add a word (like a set or number) to narrow it down.
          </Text>
        ) : null}
      </View>
      <FlatList
        data={cardRows(results, layout)}
        keyExtractor={(row) => row.map((c) => c.id).join('|')}
        renderItem={({ item: row }) => (
          <CardRowGroup
            items={row}
            render={(item) => {
              const own = collection[item.id];
              const n = own ? own.qty + own.foilQty : 0;
              return (
                <CardRow
                  card={item}
                  onPress={() => onPick(item, results)}
                  badge={n ? `×${n}` : undefined}
                  altPrintings={filter.regularOnly ? (printingCount.get(item.id) ?? 1) - 1 : 0}
                  right={renderRight?.(item)}
                />
              );
            }}
          />
        )}
        ListEmptyComponent={
          <Text style={styles.empty}>
            {query.trim().length >= 2 || filtering ? 'No cards found. Try fewer words or filters.' : 'Search every Union Arena card, or use the filter button. Tap a card to see details and add it to your collection.'}
          </Text>
        }
        keyboardShouldPersistTaps="handled"
      />
    </View>
  );
}
