import { router } from 'expo-router';
import React, { useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { Button, Input, styles } from '../../src/components/ui';
import { analyzeDeck, DECK_SIZE } from '../../src/deck/validate';
import { useStore } from '../../src/store/useStore';
import { colors } from '../../src/theme';

export default function DecksScreen() {
  const { decks, createDeck, cardCache, collection } = useStore();
  const [name, setName] = useState('');

  function create() {
    const id = createDeck(name.trim() || `Deck ${decks.length + 1}`);
    setName('');
    router.push(`/deck/${id}`);
  }

  return (
    <View style={styles.screen}>
      <View style={{ flexDirection: 'row', padding: 12, gap: 8 }}>
        <Input value={name} onChangeText={setName} placeholder="New deck name" style={{ flex: 1 }} onSubmitEditing={create} />
        <Button title="Create" onPress={create} />
      </View>
      <FlatList
        data={decks}
        keyExtractor={(d) => d.id}
        renderItem={({ item }) => {
          const r = analyzeDeck(item, cardCache, collection);
          const ok = r.problems.length === 0;
          return (
            <Pressable onPress={() => router.push(`/deck/${item.id}`)} style={({ pressed }) => [styles.row, { paddingVertical: 14 }, pressed && { backgroundColor: colors.surface2 }]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{item.name}</Text>
                <Text style={styles.muted}>
                  {r.series.join(', ') || 'No series yet'} · {r.total}/{DECK_SIZE}
                  {r.missing.length ? ` · missing ${r.missing.reduce((a, m) => a + m.need, 0)}` : ''}
                </Text>
              </View>
              <Text style={{ color: ok ? colors.good : colors.warn, fontWeight: '700' }}>{ok ? 'Legal' : 'Incomplete'}</Text>
            </Pressable>
          );
        }}
        ListEmptyComponent={<Text style={styles.empty}>No decks yet. Name one above to start building.</Text>}
      />
    </View>
  );
}
