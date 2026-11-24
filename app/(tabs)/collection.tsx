import { Ionicons } from '@expo/vector-icons';
import { router, useNavigation } from 'expo-router';
import { canMakeMore } from '../../src/iap';
import React, { useLayoutEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { NamePrompt } from '../../src/components/NamePrompt';
import { PriceStatus } from '../../src/components/PriceStatus';
import { Button, HistoryButton, Segmented, styles } from '../../src/components/ui';
import { missingCards, missingPrintings } from '../../src/lists/missing';
import { useStore } from '../../src/store/useStore';
import { colors, copiesValue, formatPrice } from '../../src/theme';

interface Stats {
  count: number;
  unique: number;
  value: number;
}

const empty = (): Stats => ({ count: 0, unique: 0, value: 0 });

/** Collection tab: Binders (your cards, plus "All cards") or Lists (missing cards and your own lists). Opens on Binders. */
export default function CollectionScreen() {
  const { binders, collection, cardCache, createBinder } = useStore();
  const [naming, setNaming] = useState(false);
  const [view, setView] = useState<'binders' | 'lists'>('binders');
  const navigation = useNavigation();
  useLayoutEffect(() => {
    navigation.setOptions({ headerRight: () => <HistoryButton onPress={() => router.push('/history')} /> });
  }, [navigation]);

  const { all, byBinder } = useMemo(() => {
    const all = empty();
    const byBinder: Record<string, Stats> = {};
    for (const e of Object.values(collection)) {
      const card = cardCache[e.cardId];
      const n = e.qty + e.foilQty;
      all.count += n;
      all.unique += 1;
      all.value += copiesValue(card, e.qty, e.foilQty);
      for (const [id, b] of Object.entries(e.binders)) {
        const s = (byBinder[id] ??= empty());
        const bn = b.qty + b.foilQty;
        s.count += bn;
        s.unique += 1;
        s.value += copiesValue(card, b.qty, b.foilQty);
      }
    }
    return { all, byBinder };
  }, [collection, cardCache]);

  const allIds = useMemo(() => Object.keys(collection), [collection]);

  function create(name: string) {
    const id = createBinder(name);
    setNaming(false);
    router.push(`/binder/${id}`);
  }

  const Row = ({ title, stats, onPress, strong }: { title: string; stats: Stats; onPress: () => void; strong?: boolean }) => (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, { paddingVertical: 14 }, pressed && { backgroundColor: colors.surface2 }]}>
      <Ionicons name={strong ? 'albums-outline' : 'folder-open-outline'} size={24} color={strong ? colors.accent : colors.text} style={{ marginRight: 12, width: 28, textAlign: 'center' }} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.name, strong && { fontWeight: '800' }]}>
          {title}
        </Text>
        <Text style={styles.muted}>
          {stats.count} cards · {stats.unique} unique
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={{ color: colors.good, fontWeight: '700' }}>{formatPrice(stats.value)}</Text>
        <Text style={[styles.muted, { fontSize: 11 }]}>market value</Text>
      </View>
    </Pressable>
  );

  const switcher = (
    <Segmented
      options={[
        { key: 'binders', label: 'Binders' },
        { key: 'lists', label: 'Lists' },
      ]}
      value={view}
      onChange={setView}
    />
  );

  if (view === 'lists')
    return (
      <View style={styles.screen}>
        <View style={{ padding: 12, paddingBottom: 0 }}>{switcher}</View>
        <ListsView />
      </View>
    );

  return (
    <View style={styles.screen}>
      <View style={{ padding: 12, gap: 10 }}>
        {switcher}
        <Button title="＋  New Binder" onPress={() => canMakeMore() && setNaming(true)} />
        <PriceStatus cardIds={allIds} />
      </View>
      <NamePrompt visible={naming} title="New binder" placeholder="e.g. Jujutsu Kaisen binder" onSubmit={create} onClose={() => setNaming(false)} />
      <FlatList
        data={binders}
        keyExtractor={(b) => b.id}
        ListHeaderComponent={<Row title="All cards" stats={all} onPress={() => router.push('/binder/all')} strong />}
        renderItem={({ item }) => <Row title={item.name} stats={byBinder[item.id] ?? empty()} onPress={() => router.push(`/binder/${item.id}`)} />}
        ListFooterComponent={
          <Text style={[styles.muted, { padding: 16, lineHeight: 19 }]}>
            Make a binder for each physical binder or box. Choose which binder the scanner fills from the Scan tab.
          </Text>
        }
      />
    </View>
  );
}

/**
 * Lists: a note that they don't count toward your collection, the two automatic lists (worked
 * out from your decks), and lists you make yourself.
 */
function ListsView() {
  const { decks, cardCache, collection, lists, createList } = useStore();
  const [naming, setNaming] = useState(false);
  const cards = useMemo(() => missingCards(decks, cardCache, collection), [decks, cardCache, collection]);
  const printings = useMemo(() => missingPrintings(decks, cardCache, collection), [decks, cardCache, collection]);
  const short = (rows: { have: number; needed: number }[]) => rows.reduce((a, r) => a + r.needed - r.have, 0);

  const Row = ({ glyph, glyphColor, title, line, onPress }: { glyph: string; glyphColor?: string; title: string; line: string; onPress: () => void }) => (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, { paddingVertical: 14 }, pressed && { backgroundColor: colors.surface2 }]}>
      {/* Text glyphs need a color on the dark background (emoji like 📋 bring their own). */}
      <Text style={{ fontSize: 22, marginRight: 12, width: 28, textAlign: 'center', color: glyphColor ?? colors.text }}>{glyph}</Text>
      <View style={{ flex: 1 }}>
        <Text style={styles.name}>{title}</Text>
        <Text style={styles.muted}>{line}</Text>
      </View>
    </Pressable>
  );

  return (
    <FlatList
      data={lists}
      keyExtractor={(l) => l.id}
      ListHeaderComponent={
        <View>
          <View style={{ padding: 12, gap: 10 }}>
            <View style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 12, borderLeftWidth: 4, borderLeftColor: colors.warn }}>
              <Text style={[styles.text, { fontWeight: '700' }]}>Lists don't count toward your collection.</Text>
              <Text style={styles.muted}>Cards on a list aren't owned, and aren't in your binders, totals or market value.</Text>
            </View>
            <Button title="＋  New List" onPress={() => canMakeMore() && setNaming(true)} />
          </View>
          <Row
            glyph="⚠"
            glyphColor={colors.bad}
            title="Missing Cards"
            line={cards.length ? `${cards.length} card${cards.length === 1 ? '' : 's'} · ${short(cards)} copies short · updates with your decks` : 'Nothing missing · updates with your decks'}
            onPress={() => router.push('/list/missing-cards')}
          />
          <Row
            glyph="★"
            glyphColor={colors.warn}
            title="Missing Alternate Printings"
            line={printings.length ? `${printings.length} printing${printings.length === 1 ? '' : 's'} · ${short(printings)} copies short · updates with your decks` : 'Nothing missing · updates with your decks'}
            onPress={() => router.push('/list/missing-printings')}
          />
        </View>
      }
      renderItem={({ item }) => {
        const n = Object.values(item.cards).reduce((a, b) => a + b, 0);
        return <Row glyph="📋" title={item.name} line={`${n} card${n === 1 ? '' : 's'}`} onPress={() => router.push(`/list/${item.id}`)} />;
      }}
      ListFooterComponent={
        <>
          <Text style={[styles.muted, { padding: 16, lineHeight: 19 }]}>Make lists for cards you want, trades and more. Add cards from a card's page with Add To List.</Text>
          <NamePrompt
            visible={naming}
            title="New List"
            placeholder="e.g. Wishlist"
            onSubmit={(name) => {
              const id = createList(name);
              setNaming(false);
              router.push(`/list/${id}`);
            }}
            onClose={() => setNaming(false)}
          />
        </>
      }
    />
  );
}
