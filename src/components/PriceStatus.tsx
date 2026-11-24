import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { syncCatalog } from '../catalog/sync';
import { useStore } from '../store/useStore';
import { timeAgo } from '../time';
import { colors } from '../theme';
import { styles } from './ui';
import { showMenu } from './AppMenu';

/**
 * "Prices updated 3 h ago · Check For New Prices" for a group of cards (a binder or the
 * whole collection). Prices come from TCGplayer once a day with the card data; the age
 * shown is the oldest price in the group, so it never looks fresher than it is.
 */
export function PriceStatus({ cardIds }: { cardIds: string[] }) {
  const cardCache = useStore((s) => s.cardCache);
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

  /** Look for new prices now, and say how it went. */
  async function check() {
    setBusy(true);
    const before = useStore.getState().pricesHash;
    await syncCatalog(true);
    setBusy(false);
    const { pricesHash, syncStatus } = useStore.getState();
    showMenu(
      'Prices',
      pricesHash !== before
        ? 'Prices updated to the latest from TCGplayer.'
        : syncStatus.message?.startsWith("Couldn't")
          ? syncStatus.message
          : 'Prices are already up to date. New prices arrive once a day.'
    );
  }

  const label =
    oldest.at == null ? 'Market Prices not downloaded yet' : `TCGplayer Market Prices updated ${timeAgo(oldest.at)}${oldest.missing ? ' (some cards have no price)' : ''}`;

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Text style={[styles.muted, { flex: 1 }]}>{label}</Text>
      {busy ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <Pressable onPress={check} hitSlop={10} accessibilityRole="button">
          <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 13 }}>Check For New Prices</Text>
        </Pressable>
      )}
    </View>
  );
}
