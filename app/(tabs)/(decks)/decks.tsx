import { nav } from '../../../src/nav';
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { DeckSetup } from '../../../src/components/DeckSetup';
import { useDeckSettings } from '../../../src/components/ItemSettings';
import { OrganizedList } from '../../../src/components/OrganizedList';
import { ColorDots, styles } from '../../../src/components/ui';
import { seriesList } from '../../../src/deck/catalog';
import { DECK_SIZE } from '../../../src/deck/rules';
import { analyzeDeck } from '../../../src/deck/validate';
import { canMakeMore } from '../../../src/iap';
import { useStore } from '../../../src/store/useStore';
import { colors } from '../../../src/theme';

/** Decks tab: your decks, in folders and the order you choose (new ones first). */
export default function DecksScreen() {
  const { decks, createDeck, cardCache } = useStore();
  const [creating, setCreating] = useState(false);
  const settings = useDeckSettings();

  return (
    <View style={styles.screen}>
      <DeckSetup
        visible={creating}
        mode="create"
        onClose={() => setCreating(false)}
        onSubmit={(v) => {
          const id = createDeck(v.name, v.series, v.colors);
          setCreating(false);
          nav.push(`/deck/${id}`);
        }}
      />
      <OrganizedList
        kind="deck"
        noun="deck"
        items={decks}
        onOpen={(deck) => nav.push(`/deck/${deck.id}`)}
        menu={settings.open}
        newItem={{ label: 'New Deck', onPress: () => canMakeMore() && setCreating(true) }}
        renderItem={(item) => {
          const r = analyzeDeck(item, cardCache);
          return (
            <>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={[styles.name, { flexShrink: 1 }]}>{item.name}</Text>
                  <ColorDots names={item.colors ?? []} size={12} />
                </View>
                <Text style={styles.muted}>
                  {(item.series && seriesList(cardCache).find((x) => x.code === item.series)?.name) || r.series.join(', ') || 'No set yet'} · {r.total}/{DECK_SIZE}
                </Text>
              </View>
              {/* Only says when a deck is short or over (the app can't know about banned cards, so it never calls a deck legal). */}
              {r.total > DECK_SIZE ? (
                <Text style={{ color: colors.bad, fontWeight: '700', flexShrink: 1, textAlign: 'right' }}>Too many cards! Max of {DECK_SIZE}.</Text>
              ) : r.total < DECK_SIZE ? (
                <Text style={{ color: colors.warn, fontWeight: '700' }}>Incomplete</Text>
              ) : null}
            </>
          );
        }}
        empty={<Text style={styles.empty}>No decks yet. Tap New Deck to start building.</Text>}
      />
      {settings.element}
    </View>
  );
}
