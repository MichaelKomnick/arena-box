import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { CardSearch } from '../../src/components/CardSearch';
import { Input, Segmented, styles } from '../../src/components/ui';
import { COLOR_SWATCH, seriesList } from '../../src/deck/catalog';
import { useStore } from '../../src/store/useStore';
import { openCard } from '../../src/cardSequence';
import { colors } from '../../src/theme';

/** Search: "Cards" searches every card; "Sets" lists sets (series) to browse a set's cards. */
export default function SearchScreen() {
  const [tab, setTab] = useState<'cards' | 'sets'>('cards');
  return (
    <View style={styles.screen}>
      {/* Same full-width switch as the Collection tab's Binders | Lists. */}
      <View style={{ paddingHorizontal: 12, paddingTop: 12 }}>
        <Segmented
          options={[
            { key: 'cards', label: 'Cards' },
            { key: 'sets', label: 'Sets' },
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>
      {tab === 'cards' ? <CardSearch onPick={(c, results) => openCard(results.map((x) => x.id), results.indexOf(c))} /> : <SetList />}
    </View>
  );
}

/** Every set (series), searchable; tap one to see all its cards. */
function SetList() {
  const cardCache = useStore((s) => s.cardCache);
  const all = useMemo(() => seriesList(cardCache), [cardCache]);
  const [q, setQ] = useState('');
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? all.filter((s) => s.name.toLowerCase().includes(t) || s.code.toLowerCase().includes(t)) : all;
  }, [all, q]);

  return (
    <FlatList
      data={shown}
      keyExtractor={(s) => s.code}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={{ padding: 12 }}>
          <Input clearable value={q} onChangeText={setQ} placeholder="Search sets (e.g. Slime, CGH)" autoCorrect={false} autoCapitalize="none" />
        </View>
      }
      renderItem={({ item }) => (
        <Pressable onPress={() => router.push(`/set/${item.code}`)} style={({ pressed }) => [styles.row, { paddingVertical: 14 }, pressed && { backgroundColor: colors.surface2 }]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{item.name}</Text>
            <Text style={styles.muted}>
              {item.code} · {item.cardCount} cards
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 4 }}>
            {item.colors.map((c) => (
              <View key={c} style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: COLOR_SWATCH[c] }} />
            ))}
          </View>
        </Pressable>
      )}
      ListEmptyComponent={<Text style={styles.empty}>{all.length ? 'No sets match the search.' : 'Card data may still be downloading.'}</Text>}
    />
  );
}
