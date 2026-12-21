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
 * shown is the last download that priced these cards. A card TCGplayer stopped pricing keeps
 * its old price, so it gets its own note instead of making the whole group look stale.
 */
export function PriceStatus({ cardIds }: { cardIds: string[] }) {
  const cardCache = useStore((s) => s.cardCache);
  const [busy, setBusy] = useState(false);

  const newest = useMemo(() => {
    let max: number | undefined;
    let missing = false;
    for (const id of cardIds) {
      const at = cardCache[id]?.priceAt;
      if (at == null) missing = true;
      else if (max == null || at > max) max = at;
    }
    const older = max != null && cardIds.some((id) => (cardCache[id]?.priceAt ?? max!) < max!);
    return { at: max, missing, older };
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

  const notes = [newest.missing && 'some cards have no price', newest.older && 'some prices are older'].filter(Boolean);
  const label =
    newest.at == null
      ? 'Market Prices not downloaded yet'
      : `TCGplayer Market Prices updated ${timeAgo(newest.at)}${notes.length ? ` (${notes.join(', ')})` : ''}`;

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
