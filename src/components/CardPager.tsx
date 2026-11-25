import React, { useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { listName, numberAndRarity } from '../scan/printings';
import { colors, themed } from '../theme';
import type { Card } from '../types';

/** "Rem (048) (SR★)" -> "Rem": a card's name without the number and printing in brackets ("Action Point Card" -> "Action Point", as in lists). */
const plainName = (name: string) => listName(name).replace(/\s*\([^)]*\)/g, '').trim() || listName(name);

/**
 * Full-width pages side by side: swipe to the previous card (on the left) or the next one (on
 * the right), in the order of the list the card was opened from. At the first or last card the
 * swipe just bounces back. Above the pages, ‹ and › arrows with the previous and next cards'
 * names and numbers ("Rem", "REZ-1-048 SR") show that swiping
 * works (tapping them goes there too); each hides at its end of the list. Used by the card page.
 */
export function CardPager<T>({
  items,
  initialIndex,
  keyOf,
  cardOf,
  renderPage,
  onIndexChange,
}: {
  items: T[];
  initialIndex: number;
  keyOf: (item: T) => string;
  /** The card, for the arrows' names and numbers. */
  cardOf: (item: T) => Card | undefined;
  renderPage: (item: T, index: number) => React.ReactNode;
  onIndexChange?: (index: number) => void;
}) {
  const { width } = useWindowDimensions();
  const list = useRef<FlatList<T>>(null);
  const start = Math.max(0, Math.min(initialIndex, items.length - 1));
  const [index, setIndex] = useState(start);
  // Pages fill the space under the arrows; it's measured once laid out.
  const [height, setHeight] = useState(0);

  // The screen was rotated or resized: put the same card back in view (pages changed width).
  const lastWidth = useRef(width);
  useEffect(() => {
    if (lastWidth.current === width) return;
    lastWidth.current = width;
    list.current?.scrollToIndex({ index, animated: false });
  }, [width, index]);

  const show = (i: number) => {
    setIndex(i);
    onIndexChange?.(i);
  };
  const go = (i: number) => {
    if (i < 0 || i >= items.length) return;
    list.current?.scrollToIndex({ index: i, animated: true });
    show(i);
  };
  const prev = index > 0 ? cardOf(items[index - 1]) : undefined;
  const next = index < items.length - 1 ? cardOf(items[index + 1]) : undefined;

  return (
    <View style={{ flex: 1 }}>
      {items.length > 1 ? (
        <View style={s.bar}>
          {/* Arrow, then the card's name and number beside it (mirrored on the right). */}
          <Pressable onPress={() => go(index - 1)} disabled={!prev} style={[s.side, { justifyContent: 'flex-start' }]} accessibilityRole="button" accessibilityLabel={prev ? `Previous card: ${plainName(prev.name)}, ${numberAndRarity(prev)}` : undefined}>
            {prev ? (
              <>
                <Text style={s.arrow}>‹</Text>
                <View style={s.details}>
                  <Text style={s.name}>{plainName(prev.name)}</Text>
                  <Text style={s.number}>{numberAndRarity(prev)}</Text>
                </View>
              </>
            ) : null}
          </Pressable>
          <Text style={s.count}>
            {index + 1} of {items.length}
          </Text>
          <Pressable onPress={() => go(index + 1)} disabled={!next} style={[s.side, { justifyContent: 'flex-end' }]} accessibilityRole="button" accessibilityLabel={next ? `Next card: ${plainName(next.name)}, ${numberAndRarity(next)}` : undefined}>
            {next ? (
              <>
                <View style={[s.details, { alignItems: 'flex-end' }]}>
                  <Text style={[s.name, { textAlign: 'right' }]}>{plainName(next.name)}</Text>
                  <Text style={[s.number, { textAlign: 'right' }]}>{numberAndRarity(next)}</Text>
                </View>
                <Text style={s.arrow}>›</Text>
              </>
            ) : null}
          </Pressable>
        </View>
      ) : null}
      <View style={{ flex: 1 }} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
        {height ? (
          <FlatList
            ref={list}
            horizontal
            pagingEnabled
            data={items}
            keyExtractor={(x, i) => `${keyOf(x)}:${i}`}
            initialScrollIndex={start}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            renderItem={({ item, index: i }) => <View style={{ width, height }}>{renderPage(item, i)}</View>}
            onMomentumScrollEnd={(e) => show(Math.round(e.nativeEvent.contentOffset.x / width))}
            showsHorizontalScrollIndicator={false}
            // Only the pages near the one shown are kept, so long lists stay light.
            initialNumToRender={1}
            maxToRenderPerBatch={2}
            windowSize={3}
            keyboardShouldPersistTaps="handled"
          />
        ) : null}
      </View>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    backgroundColor: colors.bg,
  },
  side: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
  details: { flexShrink: 1 },
  arrow: { color: colors.accent, fontSize: 26, fontWeight: '700', lineHeight: 28 },
  name: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  number: { color: colors.muted, fontSize: 11 },
  count: { color: colors.muted, fontSize: 12 },
}));
