import { Stack, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, Linking, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { getCard, getCardPrice } from '../../src/api/tcgapi';
import { Button, CardImage, Stepper, styles } from '../../src/components/ui';
import { useStore } from '../../src/store/useStore';
import { colors, formatPrice } from '../../src/theme';

export default function CardDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { width } = useWindowDimensions();
  const { apiKey, cardCache, cacheCards, collection, setCollectionQty, decks, addToDeck } = useStore();
  const card = cardCache[id];
  const own = collection[id];
  const [loading, setLoading] = useState(!card);

  // Refresh details + price once per visit (cheap: 1–2 requests).
  useEffect(() => {
    if (!apiKey) return setLoading(false);
    let cancelled = false;
    (async () => {
      try {
        const fresh = await getCard(apiKey, id);
        const price = await getCardPrice(apiKey, id).catch(() => undefined);
        if (!cancelled) cacheCards([{ ...fresh, marketPrice: price ?? fresh.marketPrice ?? card?.marketPrice }]);
      } catch {
        /* keep cached copy */
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, apiKey]);

  if (!card)
    return (
      <View style={styles.screen}>
        <Text style={styles.empty}>{loading ? 'Loading…' : 'Card not found. Add an API key in Settings.'}</Text>
      </View>
    );

  const qty = own?.qty ?? 0;
  const foil = own?.foilQty ?? 0;

  function pickDeck() {
    if (!decks.length) return Alert.alert('No decks yet', 'Create a deck in the Decks tab first.');
    Alert.alert(
      'Add to deck',
      card.name,
      [
        ...decks.slice(0, 6).map((d) => ({
          text: `${d.name} (${Object.values(d.cards).reduce((a, b) => a + b, 0)})`,
          onPress: () => addToDeck(d.id, card.id, 1),
        })),
        { text: 'Cancel', style: 'cancel' as const },
      ]
    );
  }

  const attrs = Object.entries(card.attributes ?? {}).filter(([, v]) => v != null && v !== '');

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
      <Stack.Screen options={{ title: card.name }} />
      <View style={{ alignItems: 'center' }}>
        <CardImage card={card} width={Math.min(width - 64, 340)} />
      </View>
      <Text style={[styles.h1, { marginTop: 16 }]}>{card.name}</Text>
      <Text style={styles.muted}>
        {card.number} · {card.rarity ?? '—'} {card.series ? `· ${card.series}` : ''}
      </Text>
      <Text style={styles.muted}>{card.setName}</Text>
      <Text style={[styles.h2, { color: colors.good, marginTop: 8 }]}>Market {formatPrice(card.marketPrice)}</Text>

      <View style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 16, marginTop: 16, gap: 12 }}>
        <Text style={styles.h2}>In your collection</Text>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Stepper label="Normal" value={qty} onChange={(n) => setCollectionQty(card.id, n, foil)} />
          <Stepper label="Foil" value={foil} onChange={(n) => setCollectionQty(card.id, qty, n)} />
        </View>
      </View>

      <Button title="Add to deck" kind="ghost" onPress={pickDeck} style={{ marginTop: 12 }} />
      {card.tcgplayerUrl ? <Button title="View on TCGplayer" kind="ghost" onPress={() => Linking.openURL(card.tcgplayerUrl!)} style={{ marginTop: 8 }} /> : null}

      {attrs.length ? (
        <View style={{ marginTop: 20, gap: 6 }}>
          <Text style={styles.h2}>Details</Text>
          {attrs.map(([k, v]) => (
            <Text key={k} style={styles.text}>
              <Text style={styles.muted}>{k}: </Text>
              {String(v)}
            </Text>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}
