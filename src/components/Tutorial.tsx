import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { FlatList, Linking, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { SITE_URL } from '../site';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../store/useStore';
import { colors } from '../theme';
import { cloudAvailable } from '../cloud/icloud';
import { AppMenuHost, sheetBottom } from './AppMenu';
import { Modal } from './Modal';
import { CloudSwitch } from './SettingsExtras';
import { Button, styles } from './ui';

/** One page of the tour. */
interface Page {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  points: string[];
  /** Something to set right there, under the points. */
  extra?: React.ReactNode;
}

/** What the app does, one page per part. Keep it short: it's a quick tour, not a manual. */
const PAGES: Page[] = [
  {
    icon: 'albums-outline',
    title: 'Welcome To ArenaBox',
    points: [
      'Your Union Arena collection, decks and card prices, all on your phone.',
      'Every card is saved on the phone, so search and scanning work even offline. Card data and prices update once a day.',
      'Swipe to see what you can do, or tap Skip. You can open this again from Settings.',
      'Find more information, including help and the privacy policy, at arenabox.michaelkomnick.me.',
    ],
    extra: <Button title="Open The Website" kind="ghost" onPress={() => Linking.openURL(SITE_URL)} />,
  },
  {
    icon: 'scan-outline',
    title: 'Scan Cards',
    points: [
      'Hold a card inside the frame on the Scan tab. ArenaBox reads its number and name.',
      'Some cards come in look-alike printings (★). When it isn\'t sure which one you have, it asks, with its best guess first.',
      'Scans wait in Scanned Cards for you to check and add to a binder. Turn Auto-Add on to put them straight into the binder shown at the top.',
    ],
  },
  {
    icon: 'search-outline',
    title: 'Search And Filter',
    points: [
      'Search every card, or browse by set.',
      'The Filter button on any card list narrows it by set, color, costs, card type, trigger, rarity and printing, and sorts it.',
      'Switch between List and Grid with the button beside it. On a card\'s page, tap the arrows at the top or swipe left and right to go to the next or previous card.',
    ],
  },
  {
    icon: 'folder-open-outline',
    title: 'Binders And Lists',
    points: [
      'Binders hold your cards: make one for each real binder or box. All Cards shows everything you own, with its market value from TCGplayer.',
      'Lists are for cards you want or plan to trade. They don\'t count toward your collection.',
      'Missing Cards and Missing Alternate Printings fill in by themselves from your decks.',
      'Share a binder, deck or list: hold it and pick Export (or tap Share on a deck). An ArenaBox file is for friends who use ArenaBox; a CSV opens in spreadsheets, with TCGplayer prices. Tap Import on the Binders, Lists or Decks screen to add one from a file.',
    ],
  },
  {
    icon: 'layers-outline',
    title: 'Decks',
    points: [
      'Build decks from any set. ArenaBox keeps you to 4 copies of a card and 4 Color, Final or Special triggers.',
      'Track your real copies: Pull cards from your binders into the deck, use another printing as a stand-in, or Mark As Owned.',
      'Return To Collection puts a deck\'s cards back where they came from.',
      'Tap Stats on a deck for its energy curve: how many cards at each cost, the energy they make, BP, triggers and AP costs.',
      'Put decks, binders and lists in folders and in any order: tap Organize, then New Folder or drag the ≡ handles. Or hold one for its menu.',
    ],
  },
  {
    icon: 'swap-horizontal-outline',
    title: 'Trade',
    points: [
      'On the Trade tab, one of you starts a trade and the other joins by scanning its QR code or typing its 6-digit code, in person or over a call.',
      'Pick the binders open for trades. Then you both choose cards, see the TCGplayer Market Prices for each side, and both accept.',
      'Each phone updates its own collection, and History can undo it.',
      'Prices are TCGplayer\'s estimates, so they aren\'t always accurate. Trading is free, with one daily limit shared by all ArenaBox players.',
    ],
  },
  {
    icon: 'time-outline',
    title: 'Undo Anything',
    points: [
      'The clock button opens History: every change to your cards, binders, and decks, and you can undo any of them. On a binder or deck, it shows just that one\'s changes.',
      'Settings has the theme, how many cards Grid shows per row, and Report A Bug if something goes wrong.',
    ],
  },
  ...(cloudAvailable
    ? [
        {
          icon: 'cloud-outline' as const,
          title: 'Back Up And Sync',
          points: [
            'Turn on iCloud Backup and your collection, binders, decks and lists are safe if your phone is lost or broken.',
            'With it on, your iPhone and iPad stay the same: change something on one and it shows up on the other.',
            'You can turn it on or off in Settings whenever you like. You can also save a backup file yourself there, with Export.',
          ],
          extra: <CloudSwitch />,
        },
      ]
    : []),
];

/**
 * The tour: shown once when the app first opens (after the saved data loads), and from Settings
 * with Show Tutorial. Swipe between pages; Skip or Done closes it.
 */
export function Tutorial() {
  const seen = useStore((s) => s.tutorialSeen);
  const open = useStore((s) => s.tutorialOpen);
  const close = useStore((s) => s.closeTutorial);
  // Wait for the saved data, so it doesn't flash open for someone who has seen it.
  const [hydrated, setHydrated] = useState(useStore.persist.hasHydrated());
  useEffect(() => useStore.persist.onFinishHydration(() => setHydrated(true)), []);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [page, setPage] = useState(0);
  const list = useRef<FlatList<Page>>(null);
  const visible = hydrated && (open || !seen);
  const last = page === PAGES.length - 1;

  // The screen was rotated or resized: put the same page back in view (pages changed width).
  const lastWidth = useRef(width);
  useEffect(() => {
    if (lastWidth.current === width) return;
    lastWidth.current = width;
    list.current?.scrollToIndex({ index: page, animated: false });
  }, [width, page]);

  /** Scroll to a page. */
  const go = (i: number) => {
    list.current?.scrollToIndex({ index: i, animated: true });
    setPage(i);
  };
  const done = () => {
    close();
    setPage(0);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={done}>
      <View style={[styles.screen, { paddingTop: insets.top + 8, paddingBottom: sheetBottom(insets.bottom) }]}>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 16, minHeight: 32 }}>
          {!last ? (
            <Pressable onPress={done} hitSlop={12} accessibilityRole="button">
              <Text style={{ color: colors.muted, fontWeight: '600', fontSize: 16 }}>Skip</Text>
            </Pressable>
          ) : null}
        </View>
        <FlatList
          ref={list}
          data={PAGES}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          keyExtractor={(p) => p.title}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
          renderItem={({ item }) => (
            // Scrolls if it doesn't fit (large text, small screens).
            <ScrollView style={{ width }} contentContainerStyle={{ paddingHorizontal: 28, paddingVertical: 24, gap: 18 }}>
              <View style={{ alignItems: 'center', gap: 14 }}>
                <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={item.icon} size={42} color={colors.accent} />
                </View>
                <Text style={[styles.h1, { textAlign: 'center' }]} accessibilityRole="header">
                  {item.title}
                </Text>
              </View>
              {item.points.map((p) => (
                <View key={p} style={{ flexDirection: 'row', gap: 10 }}>
                  <Text style={[styles.text, { color: colors.accent }]}>•</Text>
                  <Text style={[styles.text, { flex: 1, lineHeight: 22 }]}>{p}</Text>
                </View>
              ))}
              {item.extra}
            </ScrollView>
          )}
        />
        {/* Page dots and the next / done button. */}
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8, marginBottom: 16 }}>
          {PAGES.map((p, i) => (
            <Pressable key={p.title} onPress={() => go(i)} hitSlop={6} accessibilityLabel={`Page ${i + 1} of ${PAGES.length}`}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: i === page ? colors.accent : colors.border }} />
            </Pressable>
          ))}
        </View>
        <View style={{ paddingHorizontal: 16 }}>
          <Button title={last ? 'Done' : 'Next'} onPress={() => (last ? done() : go(page + 1))} />
        </View>
      </View>
      {/* Questions about iCloud Backup appear here, over the tour. */}
      {visible ? <AppMenuHost /> : null}
    </Modal>
  );
}
