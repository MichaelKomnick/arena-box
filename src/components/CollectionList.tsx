import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { useStore } from '../store/useStore';
import { colors, formatPrice } from '../theme';
import type { Card } from '../types';
import { PriceStatus } from './PriceStatus';
import { CardRow, Input, styles } from './ui';

type Sort = 'name' | 'value' | 'recent' | 'number';

interface Row {
  card: Card;
  qty: number;
  foilQty: number;
  addedAt: number;
}

/** Cards in one binder, or the whole collection when binderId is omitted. */
export function useCollectionRows(binderId?: string): Row[] {
  const collection = useStore((s) => s.collection);
  const cardCache = useStore((s) => s.cardCache);
  return useMemo(() => {
    const out: Row[] = [];
    for (const e of Object.values(collection)) {
      const card = cardCache[e.cardId];
      if (!card) continue;
      const src = binderId ? e.binders[binderId] : e;
      if (!src || src.qty + src.foilQty <= 0) continue;
      out.push({ card, qty: src.qty, foilQty: src.foilQty, addedAt: src.addedAt });
    }
    return out;
  }, [collection, cardCache, binderId]);
}

export function totalsOf(rows: Row[]) {
  let count = 0;
  let value = 0;
  for (const r of rows) {
    const n = r.qty + r.foilQty;
    count += n;
    value += (r.card.marketPrice ?? 0) * n;
  }
  return { count, unique: rows.length, value };
}

export function CollectionList({ binderId, header, emptyText }: { binderId?: string; header?: React.ReactNode; emptyText: string }) {
  const rows = useCollectionRows(binderId);
  const [filter, setFilter] = useState('');
  const [sort, setSort] = useState<Sort>('recent');
  const [series, setSeries] = useState<string | null>(null);

  const allSeries = useMemo(() => [...new Set(rows.map((r) => r.card.series).filter(Boolean) as string[])].sort(), [rows]);

  const shown = useMemo(() => {
    const t = filter.trim().toLowerCase();
    const out = rows.filter(
      (r) => (!series || r.card.series === series) && (!t || r.card.name.toLowerCase().includes(t) || r.card.number.toLowerCase().includes(t))
    );
    const n = (r: Row) => r.qty + r.foilQty;
    out.sort((a, b) => {
      if (sort === 'name') return a.card.name.localeCompare(b.card.name);
      if (sort === 'number') return a.card.number.localeCompare(b.card.number);
      if (sort === 'value') return (b.card.marketPrice ?? 0) * n(b) - (a.card.marketPrice ?? 0) * n(a);
      return b.addedAt - a.addedAt;
    });
    return out;
  }, [rows, filter, sort, series]);

  const totals = useMemo(() => totalsOf(rows), [rows]);
  const cardIds = useMemo(() => rows.map((r) => r.card.id), [rows]);

  const Chip = ({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) => (
    <Pressable onPress={onPress} style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: active ? colors.accent : colors.surface2, marginRight: 6 }}>
      <Text style={{ color: '#fff', fontWeight: '600', fontSize: 13 }}>{label}</Text>
    </Pressable>
  );

  return (
    <FlatList
      style={styles.screen}
      data={shown}
      keyExtractor={(r) => r.card.id}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={{ padding: 12, gap: 10 }}>
          {header}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={styles.text}>
              <Text style={{ fontWeight: '800' }}>{totals.count}</Text> cards · {totals.unique} unique
            </Text>
            <Text style={[styles.text, { color: colors.good, fontWeight: '700' }]}>{formatPrice(totals.value)}</Text>
          </View>
          <PriceStatus cardIds={cardIds} />
          <Input value={filter} onChangeText={setFilter} placeholder="Filter cards" autoCorrect={false} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 6 }}>
            {(['recent', 'name', 'number', 'value'] as Sort[]).map((s) => (
              <Chip key={s} label={s[0].toUpperCase() + s.slice(1)} active={sort === s} onPress={() => setSort(s)} />
            ))}
          </View>
          {allSeries.length > 1 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 6 }}>
              <Chip label="All series" active={!series} onPress={() => setSeries(null)} />
              {allSeries.map((s) => (
                <Chip key={s} label={s} active={series === s} onPress={() => setSeries(series === s ? null : s)} />
              ))}
            </View>
          ) : null}
        </View>
      }
      renderItem={({ item }) => (
        <CardRow
          card={item.card}
          onPress={() => router.push(`/card/${item.card.id}`)}
          badge={`×${item.qty + item.foilQty}`}
          right={item.foilQty ? <Text style={[styles.muted, { marginLeft: 6 }]}>★{item.foilQty}</Text> : null}
        />
      )}
      ListEmptyComponent={<Text style={styles.empty}>{emptyText}</Text>}
    />
  );
}
