import { router } from 'expo-router';
import { canMakeMore } from '../../src/iap';
import React, { useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { DeckSetup } from '../../src/components/DeckSetup';
import { Button, styles } from '../../src/components/ui';
import { COLOR_SWATCH, seriesList } from '../../src/deck/catalog';
import { analyzeDeck, DECK_SIZE } from '../../src/deck/validate';
import { useStore } from '../../src/store/useStore';
import { colors } from '../../src/theme';

export default function DecksScreen() {
  const { decks, createDeck, cardCache, collection } = useStore();
  const [creating, setCreating] = useState(false);

  return (
    <View style={styles.screen}>
      <View style={{ padding: 12 }}>
        <Button title="＋  New Deck" onPress={() => canMakeMore() && setCreating(true)} />
      </View>
      <DeckSetup
        visible={creating}
        mode="create"
        onClose={() => setCreating(false)}
        onSubmit={(v) => {
          const id = createDeck(v.name, v.series, v.colors);
          setCreating(false);
          router.push(`/deck/${id}`);
        }}
      />
      <FlatList
        data={decks}
        keyExtractor={(d) => d.id}
        renderItem={({ item }) => {
          const r = analyzeDeck(item, cardCache, collection);
          return (
            <Pressable onPress={() => router.push(`/deck/${item.id}`)} style={({ pressed }) => [styles.row, { paddingVertical: 14 }, pressed && { backgroundColor: colors.surface2 }]}>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={[styles.name, { flexShrink: 1 }]}>{item.name}</Text>
                  {(item.colors ?? []).map((c) => (
                    <View key={c} style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: COLOR_SWATCH[c] }} />
                  ))}
                </View>
                <Text style={styles.muted}>
                  {(item.series && seriesList(cardCache).find((x) => x.code === item.series)?.name) || r.series.join(', ') || 'No set yet'} · {r.total}/{DECK_SIZE}
                </Text>
              </View>
              {/* Only says when a deck is incomplete (the app can't know about banned cards, so it never calls a deck legal). */}
              {r.total !== DECK_SIZE ? <Text style={{ color: colors.warn, fontWeight: '700' }}>Incomplete</Text> : null}
            </Pressable>
          );
        }}
        ListEmptyComponent={<Text style={styles.empty}>No decks yet. Tap New Deck to start building.</Text>}
      />
    </View>
  );
}
