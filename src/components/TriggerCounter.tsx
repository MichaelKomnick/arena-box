import React from 'react';
import { Text, View } from 'react-native';
import { LIMITED_TRIGGERS, TRIGGER_LIMIT, triggerCounts } from '../deck/rules';
import { useStore } from '../store/useStore';
import { colors } from '../theme';
import { styles } from './ui';

/**
 * "Triggers: Color 2/4 · Final 4/4 · Special 5/4" for a deck's cards. A deck may have at most
 * 4 of each; a count over that shows in red.
 */
export function TriggerCounter({ cards }: { cards: Record<string, number> }) {
  const cardCache = useStore((s) => s.cardCache);
  const counts = triggerCounts(cards, cardCache);
  return (
    <Text style={styles.muted}>
      Triggers:{' '}
      {LIMITED_TRIGGERS.map((t, i) => (
        <Text key={t} style={counts[t] > TRIGGER_LIMIT ? { color: colors.bad, fontWeight: '800' } : counts[t] === TRIGGER_LIMIT ? { color: colors.good } : undefined}>
          {i ? ' · ' : ''}
          {t} {counts[t]}/{TRIGGER_LIMIT}
        </Text>
      ))}
    </Text>
  );
}

/**
 * The same counts as chips with a label, for the top of a deck: "Triggers [Color 4/4] [Final 0/4]".
 * A full one is green, one over the limit red.
 */
export function TriggerChips({ cards }: { cards: Record<string, number> }) {
  const cardCache = useStore((s) => s.cardCache);
  const counts = triggerCounts(cards, cardCache);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
      <Text style={[styles.muted, { fontSize: 13, marginRight: 2 }]}>Triggers</Text>
      {LIMITED_TRIGGERS.map((t) => {
        const tone = counts[t] > TRIGGER_LIMIT ? colors.bad : counts[t] === TRIGGER_LIMIT ? colors.good : null;
        return (
          <View key={t} style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: tone ?? colors.border }}>
            <Text style={{ color: tone ?? colors.text, fontWeight: tone === colors.bad ? '800' : '600', fontSize: 13 }}>
              {t} {counts[t]}/{TRIGGER_LIMIT}
            </Text>
          </View>
        );
      })}
    </View>
  );
}
