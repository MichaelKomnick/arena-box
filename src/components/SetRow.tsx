import React from 'react';
import { Pressable, Text, View } from 'react-native';
import type { SeriesInfo } from '../deck/catalog';
import { colors } from '../theme';
import { ColorDots, styles } from './ui';

/** The sets whose name or code has the search text (all of them for an empty search). */
export function searchSets(sets: SeriesInfo[], query: string) {
  const t = query.trim().toLowerCase();
  return t ? sets.filter((s) => s.name.toLowerCase().includes(t) || s.code.toLowerCase().includes(t)) : sets;
}

/** A set in a list: its name, code, card count and colors (Search's Sets, and New Deck). */
export function SetRow({ set, onPress }: { set: SeriesInfo; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, { paddingVertical: 14 }, pressed && { backgroundColor: colors.surface2 }]}>
      <View style={{ flex: 1 }}>
        <Text style={styles.name}>{set.name}</Text>
        <Text style={styles.muted}>
          {set.code} · {set.cardCount} cards
        </Text>
      </View>
      <ColorDots names={set.colors} />
    </Pressable>
  );
}
