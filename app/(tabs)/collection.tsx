import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { CardRow, Input, styles } from '../../src/components/ui';
import { useStore } from '../../src/store/useStore';
import { colors, formatPrice } from '../../src/theme';
import type { Card } from '../../src/types';

type Sort = 'name' | 'value' | 'recent' | 'number';

export default function CollectionScreen() {
  const { collection, cardCache } = useStore();
  const [filter, setFilter] = useState('');
  const [sort, setSort] = useState<Sort>('recent');
  const [series, setSeries] = useState<string | null>(null);

  const rows = useMemo(() => {
    const list = Object.values(collection)
      .map((e) => ({ e, card: cardCache[e.cardId] as Card | undefined }))
      .filter((r): r is { e: typeof r.e; card: Card } => !!r.card);
    return list;
  }, [collection, cardCache]);

  const allSeries = useMemo(() => [...new Set(rows.map((r) => r.card.series).filter(Boolean) as string[])].sort(), [rows]);

  const shown = useMemo(() => {
    const t = filter.trim().toLowerCase();
    const out = rows.filter(
      (r) => (!series || r.card.series === series) && (!t || r.card.name.toLowerCase().includes(t) || r.card.number.toLowerCase().includes(t))
    );
    const n = (r: (typeof out)[number]) => r.e.qty + r.e.foilQty;
    out.sort((a, b) => {
      if (sort === 'name') return a.card.name.localeCompare(b.card.name);
      if (sort === 'number') return a.card.number.localeCompare(b.card.number);
      if (sort === 'value') return (b.card.marketPrice ?? 0) * n(b) - (a.card.marketPrice ?? 0) * n(a);
      return b.e.addedAt - a.e.addedAt;
    });
    return out;
  }, [rows, filter, sort, series]);

  const totals = useMemo(() => {
    let count = 0;
    let value = 0;
    for (const r of rows) {
      const n = r.e.qty + r.e.foilQty;
      count += n;
      value += (r.card.marketPrice ?? 0) * n;
    }
    return { count, unique: rows.length, value };
  }, [rows]);

  const Chip = ({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) => (
    <Pressable onPress={onPress} style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: active ? colors.accent : colors.surface2, marginRight: 6 }}>
      <Text style={{ color: '#fff', fontWeight: '600', fontSize: 13 }}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={styles.screen}>
      <View style={{ padding: 12, gap: 10 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={styles.text}>
            <Text style={{ fontWeight: '800' }}>{totals.count}</Text> cards · {totals.unique} unique
          </Text>
          <Text style={[styles.text, { color: colors.good, fontWeight: '700' }]}>{formatPrice(totals.value)}</Text>
        </View>
        <Input value={filter} onChangeText={setFilter} placeholder="Filter collection" autoCorrect={false} />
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
      <FlatList
        data={shown}
        keyExtractor={(r) => r.card.id}
        renderItem={({ item }) => (
          <CardRow
            card={item.card}
            onPress={() => router.push(`/card/${item.card.id}`)}
            badge={`×${item.e.qty + item.e.foilQty}`}
            right={item.e.foilQty ? <Text style={[styles.muted, { marginLeft: 6 }]}>★{item.e.foilQty}</Text> : null}
          />
        )}
        ListEmptyComponent={<Text style={styles.empty}>Your collection is empty. Scan cards or search to add them.</Text>}
      />
    </View>
  );
}
