import React from 'react';
import { Text } from 'react-native';
import { LIMITED_TRIGGERS, TRIGGER_LIMIT, triggerCounts } from '../deck/rules';
import { useStore } from '../store/useStore';
import { colors } from '../theme';
import { styles } from './ui';

/**
 * "Triggers: Color 2/4 · Final 4/4 · Special 5/4" for a deck's cards. A deck may have at most
 * 4 of each; a count over that shows in red (the deck isn't legal).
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
