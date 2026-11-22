import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useMemo } from 'react';
import { SectionList, StyleSheet, Text, View } from 'react-native';
import { CardRow, styles } from '../../src/components/ui';
import { COLOR_SWATCH, seriesList, setCardsByColor } from '../../src/deck/catalog';
import { useStore } from '../../src/store/useStore';
import { colors } from '../../src/theme';

/**
 * All cards in a set (series), grouped by color with a slim heading before each color; every
 * group is shown (nothing to expand). Cards sorted by name, then number.
 */
export default function SetScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const cardCache = useStore((s) => s.cardCache);
  const collection = useStore((s) => s.collection);
  const name = useMemo(() => seriesList(cardCache).find((s) => s.code === code)?.name ?? code, [cardCache, code]);
  const sections = useMemo(() => setCardsByColor(cardCache, code), [cardCache, code]);
  const total = sections.reduce((a, s) => a + s.data.length, 0);

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: name }} />
      <SectionList
        sections={sections}
        keyExtractor={(c) => c.id}
        stickySectionHeadersEnabled={false}
        ListHeaderComponent={
          <Text style={[styles.muted, { paddingHorizontal: 16, paddingTop: 12 }]}>
            {total} cards · {code}
          </Text>
        }
        renderSectionHeader={({ section }) => (
          // Subtle divider: a thin line, color dots and the color name, then the cards.
          <View style={s.divider}>
            <View style={s.line} />
            <View style={s.label}>
              {section.colors.map((c) => (
                <View key={c} style={[s.dot, { backgroundColor: COLOR_SWATCH[c] ?? colors.muted }]} />
              ))}
              <Text style={s.title}>
                {section.title} · {section.data.length}
              </Text>
            </View>
          </View>
        )}
        renderItem={({ item }) => {
          const own = collection[item.id];
          const n = own ? own.qty + own.foilQty : 0;
          return <CardRow card={item} imageZoom={false} onPress={() => router.push(`/card/${item.id}`)} badge={n ? `×${n}` : undefined} />;
        }}
        ListEmptyComponent={<Text style={styles.empty}>No cards found for this set. Card data may still be downloading.</Text>}
      />
    </View>
  );
}

const s = StyleSheet.create({
  divider: { paddingHorizontal: 16, paddingTop: 18, paddingBottom: 6, backgroundColor: colors.bg },
  line: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginBottom: 8 },
  label: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  title: { color: colors.muted, fontWeight: '700', fontSize: 13, letterSpacing: 0.3 },
});
