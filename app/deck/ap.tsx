import { useLocalSearchParams } from 'expo-router';
import React, { useDeferredValue, useMemo, useState } from 'react';
import { Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { CardRow, CardRowGroup, cardRows, Input, LayoutToggle, Stepper, styles, useCardLayout } from '../../src/components/ui';
import { actionPointCards, seriesCode, seriesList } from '../../src/deck/catalog';
import { compareText } from '../../src/scan/parse';
import type { Card } from '../../src/types';
import { ACTION_POINTS_PER_DECK, useStore } from '../../src/store/useStore';
import { colors } from '../../src/theme';

/**
 * Pick a deck's Action Point cards: 3 per deck, set aside (never drawn), from any set and
 * colorless. Grouped by set; tap a set to show or hide its Action Points (all open while searching).
 */
export default function AddActionPoints() {
  const { deckId } = useLocalSearchParams<{ deckId: string }>();
  const deck = useStore((s) => s.decks.find((d) => d.id === deckId));
  const cardCache = useStore((s) => s.cardCache);
  const addActionPoint = useStore((s) => s.addActionPoint);
  const [q, setQ] = useState('');
  const query = useDeferredValue(q);
  const layout = useCardLayout();

  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (key: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const all = useMemo(() => actionPointCards(cardCache), [cardCache]);
  /** Action Points grouped by set (series), set names in order. */
  const groups = useMemo(() => {
    const names = new Map(seriesList(cardCache).map((x) => [x.code, x.name]));
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const by = new Map<string, { key: string; title: string; cards: Card[] }>();
    for (const c of all) {
      const code = seriesCode(c) ?? 'Other';
      const title = names.get(code) ?? String((c.attributes as any)?.series ?? '') ?? code;
      const hay = `${c.name} ${c.number} ${c.setName ?? ''} ${title}`.toLowerCase();
      if (!words.every((w) => hay.includes(w))) continue;
      const g = by.get(code) ?? { key: code, title: title || code, cards: [] };
      g.cards.push(c);
      by.set(code, g);
    }
    // Sets in name order, with "Other" (Action Points without a recognizable set) always last.
    return [...by.values()].sort((a, b) => Number(a.key === 'Other') - Number(b.key === 'Other') || compareText(a.title, b.title));
  }, [all, cardCache, query]);
  const searching = query.trim().length > 0;
  const sections = groups.map((g) => ({ ...g, data: searching || open.has(g.key) ? cardRows(g.cards, layout) : [] }));

  if (!deck) return <Text style={styles.empty}>Deck not found.</Text>;
  const aps = deck.actionPoints ?? {};
  const total = Object.values(aps).reduce((a, b) => a + b, 0);

  return (
    <View style={styles.screen}>
      <SectionList
        sections={sections}
        keyExtractor={(row) => row.map((c) => c.id).join('|')}
        keyboardShouldPersistTaps="handled"
        stickySectionHeadersEnabled={false}
        ListHeaderComponent={
          <View style={{ padding: 12, gap: 10 }}>
            <Text style={styles.text}>
              {deck.name}: <Text style={{ fontWeight: '800', color: total === ACTION_POINTS_PER_DECK ? colors.good : colors.text }}>{total}</Text>/
              {ACTION_POINTS_PER_DECK} Action Points
            </Text>
            <Text style={styles.muted}>Action Points from any set can be used. They're set aside, not part of the 50 cards. Tap a set to show its Action Points.</Text>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <Input clearable value={q} onChangeText={setQ} placeholder="Search by set or name (e.g. Slime, AP03)" autoCorrect={false} autoCapitalize="none" style={{ flex: 1 }} />
              <LayoutToggle />
            </View>
          </View>
        }
        renderSectionHeader={({ section }) => {
          const expanded = searching || open.has(section.key);
          const chosen = section.cards.reduce((a: number, c: Card) => a + (aps[c.id] ?? 0), 0);
          return (
            <Pressable
              onPress={() => toggle(section.key)}
              disabled={searching}
              style={({ pressed }) => [s.setRow, pressed && { backgroundColor: colors.surface2 }]}
              accessibilityRole="button"
              accessibilityState={{ expanded }}
            >
              <Text style={s.arrow}>{expanded ? '▾' : '▸'}</Text>
              <Text style={[styles.name, { flex: 1 }]}>{section.title}</Text>
              <Text style={styles.muted}>
                {section.cards.length}
                {chosen ? ` · ${chosen} in deck` : ''}
              </Text>
            </Pressable>
          );
        }}
        renderItem={({ item: row }) => (
          <CardRowGroup
            items={row}
            render={(item) => {
          const n = aps[item.id] ?? 0;
          return (
            <CardRow
              card={item}
              right={
                <Stepper
                  value={n}
                  onChange={(v) => {
                    const delta = v - n;
                    if (delta > 0 && total >= ACTION_POINTS_PER_DECK) return;
                    addActionPoint(deck.id, item.id, delta);
                  }}
                />
              }
            />
          );
            }}
          />
        )}
        ListEmptyComponent={<Text style={styles.empty}>{all.length ? 'No Action Points match the search.' : 'Card data may still be downloading.'}</Text>}
      />
    </View>
  );
}

const s = StyleSheet.create({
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
});
