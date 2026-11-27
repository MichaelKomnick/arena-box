import { Ionicons } from '@expo/vector-icons';
import { router, useNavigation } from 'expo-router';
import React, { useLayoutEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { NamePrompt } from '../../src/components/NamePrompt';
import { useBinderSettings, useListSettings } from '../../src/components/ItemSettings';
import { ListRow, OrganizedList } from '../../src/components/OrganizedList';
import { PriceStatus } from '../../src/components/PriceStatus';
import { Button, HistoryButton, Segmented, styles } from '../../src/components/ui';
import { canMakeMore } from '../../src/iap';
import { MissingRow, missingCards, missingPrintings } from '../../src/lists/missing';
import { copies, sumCounts } from '../../src/store/collection';
import { useStore } from '../../src/store/useStore';
import { plural } from '../../src/textFormat';
import { colors, copiesValue, formatPrice } from '../../src/theme';
import type { Card } from '../../src/types';

/** What a binder (or everything) holds. */
interface Stats {
  count: number;
  unique: number;
  value: number;
}

/** Stats to start counting from. */
const empty = (): Stats => ({ count: 0, unique: 0, value: 0 });
/** Add n copies of a card to the stats. */
const tally = (stats: Stats, card: Card | undefined, n: number) => {
  stats.count += n;
  stats.unique += 1;
  stats.value += copiesValue(card, n);
};

/** A binder row's contents (or All cards, strong): icon, name, counts and market value. */
function BinderInfo({ title, stats, strong }: { title: string; stats: Stats; strong?: boolean }) {
  return (
    <>
      <Ionicons name={strong ? 'albums-outline' : 'folder-open-outline'} size={24} color={strong ? colors.accent : colors.text} style={{ marginRight: 12, width: 28, textAlign: 'center' }} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.name, strong && { fontWeight: '800' }]}>{title}</Text>
        <Text style={styles.muted}>
          {plural(stats.count, 'card')} · {stats.unique} unique
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={{ color: colors.good, fontWeight: '700' }}>{formatPrice(stats.value)}</Text>
        <Text style={[styles.muted, { fontSize: 11 }]}>market value</Text>
      </View>
    </>
  );
}

/** Collection tab: Binders (your cards, plus "All cards") or Lists (missing cards and your own lists). Opens on Binders. */
export default function CollectionScreen() {
  const { binders, collection, cardCache, createBinder } = useStore();
  const [naming, setNaming] = useState(false);
  const [view, setView] = useState<'binders' | 'lists'>('binders');
  const settings = useBinderSettings();
  const navigation = useNavigation();
  useLayoutEffect(() => {
    navigation.setOptions({ headerRight: () => <HistoryButton onPress={() => router.push('/history')} /> });
  }, [navigation]);

  const { all, byBinder } = useMemo(() => {
    const all = empty();
    const byBinder: Record<string, Stats> = {};
    for (const e of Object.values(collection)) {
      const card = cardCache[e.cardId];
      tally(all, card, copies(e));
      for (const [id, q] of Object.entries(e.binders)) tally((byBinder[id] ??= empty()), card, copies(q));
    }
    return { all, byBinder };
  }, [collection, cardCache]);

  const allIds = useMemo(() => Object.keys(collection), [collection]);

  function create(name: string) {
    const id = createBinder(name);
    setNaming(false);
    router.push(`/binder/${id}`);
  }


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
      <OrganizedList
        kind="binder"
        noun="binder"
        items={binders}
        onOpen={(b) => router.push(`/binder/${b.id}`)}
        menu={settings.open}
        fixed={
          <ListRow onPress={() => router.push('/binder/all')}>
            <BinderInfo title="All cards" stats={all} strong />
          </ListRow>
        }
        renderItem={(item) => <BinderInfo title={item.name} stats={byBinder[item.id] ?? empty()} />}
        footer={
          <Text style={[styles.muted, { padding: 16, lineHeight: 19 }]}>
            Make a binder for each physical binder or box. Choose which binder the scanner fills from the Scan tab.
          </Text>
        }
      />
      {settings.element}
    </View>
  );
}

/** A list row's contents: its glyph, name and a line about it. */
function ListInfo({ glyph, glyphColor, title, line }: { glyph: string; glyphColor?: string; title: string; line: string }) {
  return (
    <>
      {/* Text glyphs need a color on the dark background (emoji like 📋 bring their own). */}
      <Text style={{ fontSize: 22, marginRight: 12, width: 28, textAlign: 'center', color: glyphColor ?? colors.text }}>{glyph}</Text>
      <View style={{ flex: 1 }}>
        <Text style={styles.name}>{title}</Text>
        <Text style={styles.muted}>{line}</Text>
      </View>
    </>
  );
}

/**
 * Lists: a note that they don't count toward your collection, the two automatic lists (worked
 * out from your decks), and lists you make yourself.
 */
function ListsView() {
  const { decks, cardCache, collection, lists, createList } = useStore();
  const [naming, setNaming] = useState(false);
  const settings = useListSettings();
  const cards = useMemo(() => missingCards(decks, cardCache, collection), [decks, cardCache, collection]);
  const printings = useMemo(() => missingPrintings(decks, cardCache, collection), [decks, cardCache, collection]);
  /** "12 cards · 15 copies short", or that nothing is missing. */
  const summary = (rows: MissingRow[], noun: string) =>
    `${rows.length ? `${plural(rows.length, noun)} · ${plural(rows.reduce((a, r) => a + r.needed - r.have, 0), 'copy', 'copies')} short` : 'Nothing missing'} · updates with your decks`;

  const Row = ({ onPress, ...info }: React.ComponentProps<typeof ListInfo> & { onPress: () => void }) => (
    <ListRow onPress={onPress}>
      <ListInfo {...info} />
    </ListRow>
  );

  return (
    <>
      <View style={{ padding: 12 }}>
        <Button title="＋  New List" onPress={() => canMakeMore() && setNaming(true)} />
      </View>
      <OrganizedList
        kind="list"
        noun="list"
        items={lists}
        onOpen={(l) => router.push(`/list/${l.id}`)}
        menu={settings.open}
        fixed={
          <View>
            <View style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 12, marginHorizontal: 12, marginBottom: 8, borderLeftWidth: 4, borderLeftColor: colors.warn }}>
              <Text style={[styles.text, { fontWeight: '700' }]}>Lists don't count toward your collection.</Text>
              <Text style={styles.muted}>Cards on a list aren't owned, and aren't in your binders, totals or market value.</Text>
            </View>
            <Row
              glyph="⚠"
              glyphColor={colors.bad}
              title="Missing Cards"
              line={summary(cards, 'card')}
              onPress={() => router.push('/list/missing-cards')}
            />
            <Row
              glyph="★"
              glyphColor={colors.warn}
              title="Missing Alternate Printings"
              line={summary(printings, 'printing')}
              onPress={() => router.push('/list/missing-printings')}
            />
          </View>
        }
        renderItem={(item) => <ListInfo glyph="📋" title={item.name} line={plural(sumCounts(item.cards), 'card')} />}
        footer={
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
            {settings.element}
          </>
        }
      />
    </>
  );
}
