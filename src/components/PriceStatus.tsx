import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, View } from 'react-native';
import { quotaMessage } from '../api/quota';
import { priceRefreshPlan, refreshPrices } from '../catalog/sync';
import { requestsLeft, useStore } from '../store/useStore';
import { timeAgo } from '../time';
import { colors } from '../theme';
import { styles } from './ui';

/**
 * "Prices updated 3 h ago · Update prices" for a group of cards (a binder or the
 * whole collection). The age shown is the oldest price in the group, so it never
 * looks fresher than it is.
 */
export function PriceStatus({ cardIds }: { cardIds: string[] }) {
  const cardCache = useStore((s) => s.cardCache);
  const apiKey = useStore((s) => s.apiKey);
  const [busy, setBusy] = useState(false);

  const oldest = useMemo(() => {
    let min: number | undefined;
    let missing = false;
    for (const id of cardIds) {
      const at = cardCache[id]?.priceAt;
      if (at == null) missing = true;
      else if (min == null || at < min) min = at;
    }
    return { at: min, missing };
  }, [cardIds, cardCache]);

  if (!cardIds.length) return null;

  async function update() {
    const { sets, requests } = priceRefreshPlan(cardIds);
    if (!sets.length) return Alert.alert('Nothing to update', 'These cards are missing set details. Open a card to refresh its price.');
    const left = requestsLeft();
    if (left === 0) return Alert.alert('No lookups left today', quotaMessage());
    const cost = `about ${requests} lookup${requests === 1 ? '' : 's'}`;
    const leftText = left != null ? ` You have ${left} left today.` : '';
    Alert.alert(
      'Update prices?',
      `Refreshes prices for ${sets.length} set${sets.length === 1 ? '' : 's'} (${cost}).${leftText}`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Update',
          onPress: async () => {
            setBusy(true);
            const msg = await refreshPrices(cardIds);
            setBusy(false);
            Alert.alert('Prices', msg);
          },
        },
      ]
    );
  }

  const label =
    oldest.at == null ? 'Prices not updated yet' : `Prices updated ${timeAgo(oldest.at)}${oldest.missing ? ' (some never)' : ''}`;

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Text style={[styles.muted, { flex: 1 }]} numberOfLines={1}>
        {label}
      </Text>
      {busy ? (
        <ActivityIndicator color={colors.accent} />
      ) : apiKey ? (
        <Pressable onPress={update} hitSlop={10} accessibilityRole="button">
          <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 13 }}>Update prices</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
