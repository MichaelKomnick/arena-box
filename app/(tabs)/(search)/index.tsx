import { nav } from '../../../src/nav';
import React, { useMemo, useState } from 'react';
import { FlatList, Text, View } from 'react-native';
import { CardSearch } from '../../../src/components/CardSearch';
import { searchSets, SetRow } from '../../../src/components/SetRow';
import { Input, Segmented, styles, useScrollsToTop } from '../../../src/components/ui';
import { seriesList } from '../../../src/deck/catalog';
import { useStore } from '../../../src/store/useStore';
import { openCard } from '../../../src/cardSequence';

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
  const shown = useMemo(() => searchSets(all, q), [all, q]);
  const scrollsToTop = useScrollsToTop();

  return (
    <FlatList
      scrollsToTop={scrollsToTop}
      data={shown}
      keyExtractor={(s) => s.code}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={{ padding: 12 }}>
          <Input clearable value={q} onChangeText={setQ} placeholder="Search sets (e.g. Slime, CGH)" autoCorrect={false} autoCapitalize="none" />
        </View>
      }
      renderItem={({ item }) => <SetRow set={item} onPress={() => nav.push(`/set/${item.code}`)} />}
      ListEmptyComponent={<Text style={styles.empty}>{all.length ? 'No sets match the search.' : 'Card data may still be downloading.'}</Text>}
    />
  );
}
