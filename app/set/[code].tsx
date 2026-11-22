import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { CardRow, CardRowGroup, cardRows, LayoutToggle, styles, useCardLayout } from '../../src/components/ui';
import { COLOR_SWATCH, seriesList, setCardsByColor } from '../../src/deck/catalog';
import { useStore } from '../../src/store/useStore';
import { openCard } from '../../src/cardSequence';
import { colors } from '../../src/theme';

/**
 * All cards in a set (series), grouped by color. Every group starts open; tap a group's heading
 * to hide or show it (same headings as the Action Points picker). Cards sorted by name, then number.
 */
export default function SetScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const cardCache = useStore((s) => s.cardCache);
  const collection = useStore((s) => s.collection);
  const name = useMemo(() => seriesList(cardCache).find((s) => s.code === code)?.name ?? code, [cardCache, code]);
  const groups = useMemo(() => setCardsByColor(cardCache, code), [cardCache, code]);
  const total = groups.reduce((a, g) => a + g.data.length, 0);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const layout = useCardLayout();
  const toggle = (key: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  // Cards shown (in open groups), top to bottom: a card's page swipes through these.
  const shownIds = groups.filter((g) => !collapsed.has(g.title)).flatMap((g) => g.data.map((c) => c.id));
  const sections = groups.map((g) => ({ ...g, count: g.data.length, data: collapsed.has(g.title) ? [] : cardRows(g.data, layout) }));

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: name }} />
      <SectionList
        sections={sections}
        keyExtractor={(row) => row.map((c) => c.id).join('|')}
        stickySectionHeadersEnabled={false}
        ListHeaderComponent={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 }}>
            <Text style={[styles.muted, { flex: 1 }]}>
              {total} cards · {code} · Tap a color to hide or show it.
            </Text>
            <LayoutToggle />
          </View>
        }
        renderSectionHeader={({ section }) => {
          const expanded = !collapsed.has(section.title);
          return (
            <Pressable
              onPress={() => toggle(section.title)}
              style={({ pressed }) => [s.setRow, pressed && { backgroundColor: colors.surface2 }]}
              accessibilityRole="button"
              accessibilityState={{ expanded }}
            >
              <Text style={s.arrow}>{expanded ? '▾' : '▸'}</Text>
              {section.colors.map((c) => (
                <View key={c} style={[s.dot, { backgroundColor: COLOR_SWATCH[c] ?? colors.muted }]} />
              ))}
              <Text style={[styles.name, { flex: 1 }]}>{section.title}</Text>
              <Text style={styles.muted}>{section.count}</Text>
            </Pressable>
          );
        }}
        renderItem={({ item: row }) => (
          <CardRowGroup
            items={row}
            render={(item) => {
          const own = collection[item.id];
          const n = own ? own.qty + own.foilQty : 0;
          return <CardRow card={item} onPress={() => openCard(shownIds, shownIds.indexOf(item.id))} badge={n ? `×${n}` : undefined} />;
            }}
          />
        )}
        ListEmptyComponent={<Text style={styles.empty}>No cards found for this set. Card data may still be downloading.</Text>}
      />
    </View>
  );
}

const s = StyleSheet.create({
  // Same heading style as the Action Points picker (app/deck/ap.tsx).
  setRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  arrow: { color: colors.accent, fontSize: 18, fontWeight: '800', width: 16 },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
