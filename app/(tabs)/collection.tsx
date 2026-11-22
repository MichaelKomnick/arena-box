import { router, useNavigation } from 'expo-router';
import React, { useLayoutEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { NamePrompt } from '../../src/components/NamePrompt';
import { PriceStatus } from '../../src/components/PriceStatus';
import { Button, HistoryButton, styles } from '../../src/components/ui';
import { useStore } from '../../src/store/useStore';
import { colors, formatPrice } from '../../src/theme';

interface Stats {
  count: number;
  unique: number;
  value: number;
}

const empty = (): Stats => ({ count: 0, unique: 0, value: 0 });

/** Collection tab: your binders, plus an "All cards" view. */
export default function CollectionScreen() {
  const { binders, collection, cardCache, createBinder } = useStore();
  const [naming, setNaming] = useState(false);
  const navigation = useNavigation();
  useLayoutEffect(() => {
    navigation.setOptions({ headerRight: () => <HistoryButton onPress={() => router.push('/history')} /> });
  }, [navigation]);

  const { all, byBinder } = useMemo(() => {
    const all = empty();
    const byBinder: Record<string, Stats> = {};
    for (const e of Object.values(collection)) {
      const price = cardCache[e.cardId]?.marketPrice ?? 0;
      const n = e.qty + e.foilQty;
      all.count += n;
      all.unique += 1;
      all.value += price * n;
      for (const [id, b] of Object.entries(e.binders)) {
        const s = (byBinder[id] ??= empty());
        const bn = b.qty + b.foilQty;
        s.count += bn;
        s.unique += 1;
        s.value += price * bn;
      }
    }
    return { all, byBinder };
  }, [collection, cardCache]);

  const allIds = useMemo(() => Object.keys(collection), [collection]);

  function create(name: string) {
    const id = createBinder(name);
    setNaming(false);
    router.push(`/binder/${id}`);
  }

  const Row = ({ title, stats, onPress, strong }: { title: string; stats: Stats; onPress: () => void; strong?: boolean }) => (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, { paddingVertical: 14 }, pressed && { backgroundColor: colors.surface2 }]}>
      <Text style={{ fontSize: 22, marginRight: 12 }}>{strong ? '▤' : '📁'}</Text>
      <View style={{ flex: 1 }}>
        <Text style={[styles.name, strong && { fontWeight: '800' }]}>
          {title}
        </Text>
        <Text style={styles.muted}>
          {stats.count} cards · {stats.unique} unique
        </Text>
      </View>
      <Text style={{ color: colors.good, fontWeight: '700' }}>{formatPrice(stats.value)}</Text>
    </Pressable>
  );

  return (
    <View style={styles.screen}>
      <View style={{ padding: 12, gap: 10 }}>
        <Button title="＋  New Binder" onPress={() => setNaming(true)} />
        <PriceStatus cardIds={allIds} />
      </View>
      <NamePrompt visible={naming} title="New binder" placeholder="e.g. Jujutsu Kaisen binder" onSubmit={create} onClose={() => setNaming(false)} />
      <FlatList
        data={binders}
        keyExtractor={(b) => b.id}
        ListHeaderComponent={<Row title="All cards" stats={all} onPress={() => router.push('/binder/all')} strong />}
        renderItem={({ item }) => <Row title={item.name} stats={byBinder[item.id] ?? empty()} onPress={() => router.push(`/binder/${item.id}`)} />}
        ListFooterComponent={
          <Text style={[styles.muted, { padding: 16, lineHeight: 19 }]}>
            Make a binder for each physical binder or box. Choose which binder the scanner fills from the Scan tab.
          </Text>
        }
      />
    </View>
  );
}
