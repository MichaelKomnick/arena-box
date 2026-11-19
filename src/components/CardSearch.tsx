import React, { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { apiErrorMessage } from '../api/quota';
import { searchCards } from '../api/tcgapi';
import { catalogComplete } from '../catalog/sync';
import { useStore } from '../store/useStore';
import { colors } from '../theme';
import type { Card } from '../types';
import { Button, CardRow, Input, styles } from './ui';

/**
 * Search the online Union Arena catalog. Searches run on submit (not per keystroke)
 * to respect the API's daily quota; offline, it falls back to the local card cache.
 */
export function CardSearch({ onPick, renderRight }: { onPick: (card: Card) => void; renderRight?: (card: Card) => React.ReactNode }) {
  const { apiKey, cacheCards, cardCache, collection, setDailyRemaining, openTutorial } = useStore();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Card[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);

  const localMatches = useMemo(() => {
    // Every word must appear in the name or number, e.g. "rem 048" or "gojo cgh".
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (q.trim().length < 2) return [];
    return Object.values(cardCache)
      .filter((c) => {
        const hay = `${c.name} ${c.number} ${c.setName ?? ''}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      })
      .sort((a, b) => a.name.localeCompare(b.name) || a.number.localeCompare(b.number))
      .slice(0, 300);
  }, [q, cardCache]);

  async function run(p = 1) {
    const term = q.trim();
    if (term.length < 2) return;
    setSearched(true);
    // With the full catalog saved, search it on the phone: instant and free.
    if (catalogComplete()) {
      setError(null);
      setResults(localMatches);
      setHasMore(false);
      return;
    }
    if (!apiKey) {
      setError('Online search needs a free tcgapi.dev key. Showing cards saved on this device.');
      setResults(localMatches);
      setHasMore(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await searchCards(apiKey, term, p);
      cacheCards(res.items);
      setDailyRemaining(res.dailyRemaining);
      setResults((prev) => (p === 1 ? res.items : [...prev, ...res.items]));
      setHasMore(res.hasMore);
      setPage(p);
    } catch (e) {
      setError(apiErrorMessage(e, 'Showing cards saved on your phone.'));
      setResults(localMatches);
      setHasMore(false);
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={{ flex: 1 }}>
      <View style={{ padding: 12 }}>
        <Input value={q} onChangeText={setQ} placeholder="Card name or number (e.g. Gojo, CGH-1-001)" returnKeyType="search" onSubmitEditing={() => run(1)} autoCorrect={false} autoCapitalize="none" />
        {error ? <Text style={[styles.muted, { color: colors.warn, marginTop: 8 }]}>{error}</Text> : null}
        {!apiKey ? <Button title="Set Up Free Key (2 Min)" onPress={openTutorial} style={{ marginTop: 10 }} /> : null}
      </View>
      <FlatList
        data={results}
        keyExtractor={(c) => c.id}
        renderItem={({ item }) => {
          const own = collection[item.id];
          const n = own ? own.qty + own.foilQty : 0;
          return <CardRow card={item} onPress={() => onPick(item)} badge={n ? `×${n}` : undefined} right={renderRight?.(item)} />;
        }}
        ListEmptyComponent={
          loading ? null : (
            <Text style={styles.empty}>{searched ? 'No cards found.' : 'Search the Union Arena card database. Tap a card to see details and add it to your collection.'}</Text>
          )
        }
        ListFooterComponent={
          loading ? (
            <ActivityIndicator color={colors.accent} style={{ margin: 24 }} />
          ) : hasMore ? (
            <Pressable onPress={() => run(page + 1)} style={{ padding: 20, alignItems: 'center' }}>
              <Text style={{ color: colors.accent, fontWeight: '700' }}>Load more</Text>
            </Pressable>
          ) : null
        }
        keyboardShouldPersistTaps="handled"
      />
    </View>
  );
}
