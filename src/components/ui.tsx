/**
 * The app's shared pieces: buttons, inputs, steppers, sheet headers, and the card rows every card
 * list is made of. Screens use these instead of their own versions, so the app looks and works the
 * same everywhere.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useNavigation } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, DimensionValue, FlatList, FlatListProps, ListRenderItem, Platform, Pressable, StyleSheet, Switch, Text, TextInput, TextInputProps, useWindowDimensions, View, ViewStyle } from 'react-native';
import { COLOR_SWATCH } from '../deck/catalog';
import { holoLook, listName, numberAndRarity } from '../scan/printings';
import { useStore } from '../store/useStore';
import { plural, tidyText } from '../textFormat';
import { colors, formatPrice, themed, withAlpha } from '../theme';
import type { Card } from '../types';

/** A filled button: primary (accent), ghost (gray) or danger (red). */
export function Button({ title, onPress, kind = 'primary', style, disabled }: { title: string; onPress: () => void; kind?: 'primary' | 'ghost' | 'danger'; style?: ViewStyle; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.btn,
        kind === 'primary' && { backgroundColor: colors.accent },
        kind === 'ghost' && { backgroundColor: colors.surface2 },
        kind === 'danger' && { backgroundColor: colors.bad },
        (pressed || disabled) && { opacity: 0.6 },
        style,
      ]}
    >
      <Text style={[styles.btnText, kind === 'ghost' && { color: colors.text }]}>{title}</Text>
    </Pressable>
  );
}

/**
 * Text button for the screen header's right side (e.g. History's "Clear"), so header buttons all
 * look alike. danger: red.
 */
export function HeaderButton({ title, onPress, danger }: { title: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} hitSlop={10} accessibilityRole="button">
      <Text style={{ color: danger ? colors.bad : colors.accent, fontWeight: '600', fontSize: 16 }}>{title}</Text>
    </Pressable>
  );
}

/** An icon for the header's right side, centered in a fixed square (an icon on its own is measured off-center). */
function HeaderIcon({ name, size, label, onPress }: { name: keyof typeof Ionicons.glyphMap; size: number; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={10} accessibilityRole="button" accessibilityLabel={label} style={{ width: 30, height: 30, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={name} size={size} color={colors.accent} style={{ lineHeight: size, textAlign: 'center' }} />
    </Pressable>
  );
}

/** A settings gear for the header's right side (a deck's, binder's or list's settings menu). */
export const SettingsButton = ({ onPress, label }: { onPress: () => void; label: string }) => <HeaderIcon name="settings-outline" size={22} label={label} onPress={onPress} />;

/** History (the clock, as in the tutorial) for the header's right side: every change, with undo. */
export const HistoryButton = ({ onPress }: { onPress: () => void }) => <HeaderIcon name="time-outline" size={24} label="History" onPress={onPress} />;

/**
 * The top of a pop-up sheet: its title, and Cancel (gray) or Done (accent) at the right to close it.
 * right: extra controls before that button.
 */
export function SheetHeader({ title, close = 'Cancel', onClose, right }: { title: string; close?: 'Cancel' | 'Done'; onClose: () => void; right?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Text style={[styles.h2, { flex: 1 }]}>{title}</Text>
      {right}
      <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button">
        <Text style={close === 'Done' ? { color: colors.accent, fontWeight: '700', fontSize: 16 } : { color: colors.muted, fontWeight: '600' }}>{close}</Text>
      </Pressable>
    </View>
  );
}

/** A day's heading in a history list: "Today", and how many entries it has. */
export function DayHeader({ title, count }: { title: string; count: string }) {
  return (
    <View style={{ backgroundColor: colors.bg, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6, flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={styles.h2}>{title}</Text>
      <Text style={styles.muted}>{count}</Text>
    </View>
  );
}

/** Dots for a set's or deck's colors. */
export function ColorDots({ names, size = 14 }: { names: string[]; size?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 4 }}>
      {names.map((c) => (
        <View key={c} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: COLOR_SWATCH[c] }} />
      ))}
    </View>
  );
}

/**
 * Text box. clearable: shows a round ✕ at the right end while there's text, which empties it
 * in one tap (used on every search field, so they all look and work the same).
 */
export function Input({ clearable, ...props }: TextInputProps & { clearable?: boolean }) {
  const field = <TextInput placeholderTextColor={colors.muted} {...props} style={[styles.input, clearable && { paddingRight: 40 }, props.style]} />;
  if (!clearable) return field;
  return (
    <View style={[{ justifyContent: 'center' }, props.style && { flex: (props.style as ViewStyle).flex }]}>
      {field}
      {props.value ? (
        <Pressable
          onPress={() => props.onChangeText?.('')}
          hitSlop={10}
          style={styles.clear}
          accessibilityRole="button"
          accessibilityLabel="Clear search"
        >
          <Text style={styles.clearTxt}>✕</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * A full-width switch between a few views, each option taking an equal share (e.g. Binders |
 * Lists on the Collection tab). The selected one is filled with the accent color.
 */
export function Segmented<K extends string>({ options, value, onChange }: { options: { key: K; label: string }[]; value: K; onChange: (key: K) => void }) {
  return (
    <View style={{ flexDirection: 'row', backgroundColor: colors.surface, borderRadius: 12, padding: 4, gap: 4 }} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            onPress={() => onChange(o.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={({ pressed }) => [{ flex: 1, paddingVertical: 10, borderRadius: 9, alignItems: 'center', backgroundColor: on ? colors.accent : 'transparent' }, pressed && !on && { backgroundColor: colors.surface2 }]}
          >
            <Text style={{ color: on ? colors.onAccent : colors.muted, fontWeight: '700', fontSize: 15 }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A setting with a switch: what it's called, what it does, and (children) anything more to say under that. */
export function SwitchRow({ title, note, value, onChange, children }: { title: string; note: string; value: boolean; onChange: (on: boolean) => void; children?: React.ReactNode }) {
  return (
    <View style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.text, { fontWeight: '600' }]}>{title}</Text>
        <Text style={styles.muted}>{note}</Text>
        {children}
      </View>
      {/* The margin: since iOS 26 a switch is drawn wider than the space React Native gives it. */}
      <Switch value={value} onValueChange={onChange} trackColor={{ true: colors.accent }} thumbColor={Platform.OS === 'android' ? '#ffffff' : undefined} accessibilityLabel={title} style={{ marginRight: 10 }} />
    </View>
  );
}

/** Pill-shaped toggle used for tabs, sorts and filters (accent when active). disabled: darker and crossed out (e.g. a filter option that would leave no cards). */
export function Chip({ label, active, onPress, disabled }: { label: string; active: boolean; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected: active, disabled }}
      style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: active ? colors.accent : colors.surface2, marginRight: 6, opacity: disabled ? 0.35 : 1 }}
    >
      <Text style={{ color: active ? colors.onAccent : colors.text, fontWeight: '600', fontSize: 13, textDecorationLine: disabled ? 'line-through' : 'none' }}>{label}</Text>
    </Pressable>
  );
}

/** − count + with plain text buttons, on rows that list copies you own or scanned. */
export function CopyStepper({ count, name, onChange }: { count: number; name: string; onChange: (delta: 1 | -1) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Pressable hitSlop={8} onPress={() => onChange(-1)} accessibilityRole="button" accessibilityLabel={`Remove a copy of ${name}`}>
        <Text style={[styles.copyStep, { color: colors.bad }]}>−</Text>
      </Pressable>
      <Text style={styles.copyCount}>{count}</Text>
      <Pressable hitSlop={8} onPress={() => onChange(1)} accessibilityRole="button" accessibilityLabel={`Add a copy of ${name}`}>
        <Text style={[styles.copyStep, { color: colors.good }]}>+</Text>
      </Pressable>
    </View>
  );
}

/** − value + with round buttons, for choosing how many (never below 0). */
export function Stepper({ value, onChange, label }: { value: number; onChange: (n: number) => void; label?: string }) {
  return (
    <View style={styles.stepper}>
      {label ? <Text style={styles.muted}>{label}</Text> : null}
      <Pressable style={styles.stepBtn} onPress={() => onChange(Math.max(0, value - 1))} hitSlop={8}>
        <Text style={styles.stepTxt}>−</Text>
      </Pressable>
      <Text style={styles.stepVal}>{value}</Text>
      <Pressable style={styles.stepBtn} onPress={() => onChange(value + 1)} hitSlop={8}>
        <Text style={styles.stepTxt}>+</Text>
      </Pressable>
    </View>
  );
}

/** The holographic overlays (made by scripts/make-holo.mjs). */
const HOLO = { holo: require('../../assets/holo.png'), gold: require('../../assets/holo-gold.png') };

/** A band of light crossing a holographic card every few seconds (not with Reduce Motion on). */
function HoloShine() {
  const [width, setWidth] = useState(0);
  const x = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!width) return;
    let loop: Animated.CompositeAnimation | undefined;
    let gone = false;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce || gone) return;
      // Moved by the system, not by JavaScript, so a screen full of them stays smooth.
      loop = Animated.loop(Animated.sequence([Animated.timing(x, { toValue: 1, duration: 1800, useNativeDriver: true }), Animated.delay(1600)]));
      loop.start();
    });
    return () => {
      gone = true;
      loop?.stop();
    };
  }, [width, x]);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width ? (
        <Animated.View
          style={{
            position: 'absolute',
            top: '-20%',
            bottom: '-20%',
            width: width * 0.22,
            backgroundColor: 'rgba(255,255,255,0.16)',
            transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [-width * 0.7, width * 1.4] }) }, { rotate: '18deg' }],
          }}
        />
      ) : null}
    </View>
  );
}

/**
 * A card picture (no tap action of its own: tapping it does what tapping its row or tile does).
 * If the picture can't load (offline, never cached), the card's name and key details show in its
 * place. Foils and box toppers get a holographic effect. width: points, or '100%' to fill the space it's in. large: TCGplayer's high-resolution
 * image instead of 200 px.
 */
export function CardImage({ card, width, large }: { card?: Card; width: number | '100%'; large?: boolean }) {
  const [failed, setFailed] = useState(false);
  const size: { width: DimensionValue; aspectRatio?: number; height?: number } = width === '100%' ? { width, aspectRatio: 1 / 1.4 } : { width, height: width * 1.4 };
  const small = width !== '100%' && width < 70;
  if (!card?.imageUrl || failed) {
    const a = (card?.attributes ?? {}) as Record<string, unknown>;
    return (
      // At least the picture's height; taller when the name needs it (text is never cut off).
      <View style={[styles.placeholder, { ...size, height: undefined, minHeight: size.height }]}>
        <Text style={[styles.muted, { color: colors.text, fontWeight: '700', fontSize: small ? 9 : 11 }]}>{card?.name ?? '?'}</Text>
        {!small && a.energy != null ? <Text style={[styles.muted, { fontSize: 10 }]}>Cost {String(a.energy)}{a.bp != null ? ` · ${a.bp} BP` : ''}</Text> : null}
      </View>
    );
  }
  const uri = large ? card.imageUrl.replace('_200w', '_in_1000x1000') : card.imageUrl;
  const image = <Image source={uri} style={{ ...size, borderRadius: 6 }} contentFit="cover" transition={150} onError={() => setFailed(true)} />;
  const holo = holoLook(card);
  if (!holo) return image;
  return (
    // The picture's own size, so a list row (which stretches its children) can't make the foil frame taller than the card.
    <View style={{ ...size, alignSelf: 'flex-start', borderRadius: 6, overflow: 'hidden' }}>
      {image}
      <Image source={HOLO[holo]} style={StyleSheet.absoluteFill} contentFit="fill" pointerEvents="none" />
      <HoloShine />
    </View>
  );
}

/** "FMA-1-099 C · $1.23": number, rarity and TCGplayer Market Price, on every card in a list. */
const idAndPrice = (card: Card) => `${numberAndRarity(card)} · ${formatPrice(card.marketPrice)}`;

/**
 * Under a card in Regular Only lists: "2 alternate printings · tap to see" (count = printings
 * besides the one shown). Nothing for cards with a single printing.
 */
function AltPrintingsNote({ count }: { count: number }) {
  if (count < 1) return null;
  return <Text style={[styles.muted, { color: colors.accent }]}>{plural(count, 'alternate printing')} · tap to see</Text>;
}

/** Card picture width in List layout. */
const ROW_IMAGE_WIDTH = 84;
/** Space around and between cards in Grid layout. */
const GRID_PAD = 16;
const GRID_GAP = 12;

/** Cards per row in Grid when it's set to Auto: as many as fit at about this width, at least two. */
const GRID_AUTO_WIDTH = 165;
/** The narrowest a card may be in Grid: just room for its − count + buttons. */
const GRID_MIN_WIDTH = 104;
/** The most cards per row, however wide the screen. */
const GRID_MAX_COLUMNS = 8;

/** How many cards at least this wide fit in a row. */
const fitting = (rowWidth: number, cardWidth: number) => Math.min(GRID_MAX_COLUMNS, Math.max(2, Math.floor((rowWidth - 2 * GRID_PAD + GRID_GAP) / (cardWidth + GRID_GAP))));

/** How card lists show cards: rows with text, or big pictures several per row. */
type CardLayout = 'list' | 'grid';
/** The layout every card list uses (switched with LayoutToggle, remembered). */
export const useCardLayout = (): CardLayout => useStore((s) => s.cardLayout) ?? 'list';

/**
 * Switch between List and Grid. The icon shows the layout in use: lines for List, four
 * squares for Grid. Placed above each card list; the choice applies to every list.
 */
export function LayoutToggle() {
  const { icon, label, toggle } = useLayoutSwitch();
  return (
    <Pressable onPress={toggle} hitSlop={8} style={({ pressed }) => [styles.layoutBtn, pressed && { opacity: 0.6 }]} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={icon} size={22} color={colors.accent} />
    </Pressable>
  );
}

/** The same switch as a plain icon, for the header's right side (where a list's own header scrolls away). */
export function LayoutHeaderButton() {
  const { icon, label, toggle } = useLayoutSwitch();
  return <HeaderIcon name={icon} size={22} label={label} onPress={toggle} />;
}

/** What the layout switch shows and does. */
function useLayoutSwitch() {
  const grid = useCardLayout() === 'grid';
  const setCardLayout = useStore((s) => s.setCardLayout);
  return {
    icon: (grid ? 'grid-outline' : 'list') as keyof typeof Ionicons.glyphMap,
    label: grid ? 'Grid layout. Switch to list' : 'List layout. Switch to grid',
    toggle: () => setCardLayout(grid ? 'list' : 'grid'),
  };
}

/** Grid's cards per row: what Auto picks for this screen, and the most that fit (Settings offers up to that). */
export function useGridChoices() {
  const { width } = useWindowDimensions();
  return { auto: fitting(width, GRID_AUTO_WIDTH), max: fitting(width, GRID_MIN_WIDTH) };
}

/**
 * Cards per row in the layout in use: one in List; in Grid, the number chosen in Settings (as many
 * of them as fit), or Auto. width: the list's width, when it isn't as wide as the screen (sheets
 * on an iPad).
 */
export function useCardColumns(width?: number): number {
  const layout = useCardLayout();
  const chosen = useStore((s) => s.gridColumns);
  const { width: screen } = useWindowDimensions();
  const w = width || screen;
  if (layout === 'list') return 1;
  return chosen ? Math.min(chosen, fitting(w, GRID_MIN_WIDTH)) : fitting(w, GRID_AUTO_WIDTH);
}

/**
 * Whether a screen's list may take iOS's scroll-to-top (pass as scrollsToTop). iOS fires one while
 * you go back to the list from a card's page, which threw you back to the top; it's off from
 * leaving the screen until just after you're back, so tapping the status bar still works otherwise.
 */
export function useScrollsToTop() {
  const navigation = useNavigation();
  const [on, setOn] = useState(true);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const subs = [
      navigation.addListener('blur', () => {
        clearTimeout(timer);
        setOn(false);
      }),
      // After the slide back in has finished (and iOS's stray scroll-to-top has come and gone).
      navigation.addListener('focus', () => {
        clearTimeout(timer);
        timer = setTimeout(() => setOn(true), 1500);
      }),
    ];
    return () => {
      clearTimeout(timer);
      subs.forEach((unsubscribe) => unsubscribe());
    };
  }, [navigation]);
  return on;
}

/** Stands for the bar among BarList's rows. */
const BAR = Symbol('bar');

/**
 * A card list whose bar (search box, Filter, List/Grid) stays at the top of the screen while the
 * cards scroll under it, so the filters are always in reach. header: anything above the bar; it
 * scrolls away. Otherwise a FlatList (empty and footer are its ListEmptyComponent and
 * ListFooterComponent).
 */
export function BarList<T>({
  bar,
  header,
  data,
  renderItem,
  keyExtractor,
  empty,
  footer,
  ...rest
}: Omit<FlatListProps<T>, 'data' | 'renderItem' | 'keyExtractor' | 'ListHeaderComponent' | 'ListEmptyComponent' | 'ListFooterComponent' | 'stickyHeaderIndices'> & {
  bar: React.ReactNode;
  header?: React.ReactElement;
  data: T[];
  renderItem: ListRenderItem<T>;
  keyExtractor: (item: T) => string;
  empty?: React.ReactElement;
  footer?: React.ReactElement;
}) {
  // The bar is the first row, made sticky (row 0 is the header when there is one).
  const rows: (T | typeof BAR)[] = [BAR, ...data];
  const scrollsToTop = useScrollsToTop();
  return (
    <FlatList<T | typeof BAR>
      scrollsToTop={scrollsToTop}
      {...(rest as Omit<FlatListProps<T | typeof BAR>, 'data' | 'renderItem'>)}
      data={rows}
      keyExtractor={(item) => (item === BAR ? 'bar' : keyExtractor(item as T))}
      ListHeaderComponent={header}
      stickyHeaderIndices={[header ? 1 : 0]}
      renderItem={(info) =>
        info.item === BAR ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.bg }}>{bar}</View>
        ) : (
          renderItem({ ...info, item: info.item as T, index: info.index - 1 })
        )
      }
      // The bar counts as a row, so FlatList never sees the list as empty: show empty here.
      ListFooterComponent={
        data.length ? footer : (
          <>
            {empty}
            {footer}
          </>
        )
      }
    />
  );
}

/** A list's items as rows of this many (from useCardColumns). Draw each with CardRowGroup. */
export function cardRows<T>(items: T[], columns: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += columns) rows.push(items.slice(i, i + columns));
  return rows;
}

/**
 * Lining up cards side by side in Grid: each card's parts (name, number, price, the list's own
 * lines) report their natural height, and every card in the row gives that part the tallest
 * one's height, so the same part starts at the same height across the row however the text
 * wraps. Nothing is cut off: shorter parts just get blank space under them.
 */
interface RowLineUp {
  /** The tallest height of a part in the row (0 until measured). */
  height: (part: string) => number;
  report: (cell: number, part: string, h: number) => void;
}
const RowLineUpContext = React.createContext<{ lineUp: RowLineUp; cell: number } | null>(null);

function useRowLineUp(): RowLineUp {
  const [heights, setHeights] = useState<Record<string, Record<number, number>>>({});
  return useMemo(
    () => ({
      height: (part) => Math.max(0, ...Object.values(heights[part] ?? {})),
      report: (cell, part, h) =>
        setHeights((prev) => {
          const r = Math.ceil(h);
          if (prev[part]?.[cell] === r) return prev;
          return { ...prev, [part]: { ...prev[part], [cell]: r } };
        }),
    }),
    [heights]
  );
}

/**
 * One part of a card that lines up with the same part of the cards beside it in Grid (see
 * RowLineUp). Render it on every card in a list even when it's empty, so the parts stay in step.
 * Outside a Grid row it's a plain View.
 */
export function LineUp({ part, children, style }: { part: string; children?: React.ReactNode; style?: ViewStyle }) {
  const ctx = React.useContext(RowLineUpContext);
  if (!ctx) return <View style={style}>{children}</View>;
  return (
    <View style={[style, { minHeight: ctx.lineUp.height(part) }]}>
      {/* The natural height is measured inside, so the min height above can grow and shrink. */}
      <View onLayout={(e) => ctx.lineUp.report(ctx.cell, part, e.nativeEvent.layout.height)}>{children}</View>
    </View>
  );
}

/** One row from cardRows: the card itself in List, cards side by side in Grid (a last row that isn't full keeps their size). */
export function CardRowGroup<T>({ items, columns, render }: { items: T[]; columns: number; render: (item: T) => React.ReactNode }) {
  const layout = useCardLayout();
  const lineUp = useRowLineUp();
  if (layout === 'list') return <>{items.map((x, i) => <React.Fragment key={i}>{render(x)}</React.Fragment>)}</>;
  return (
    <View style={{ flexDirection: 'row', gap: GRID_GAP, paddingHorizontal: GRID_PAD, paddingVertical: GRID_GAP / 2 }}>
      {items.map((x, i) => (
        <View key={i} style={{ flex: 1 }}>
          <RowLineUpContext.Provider value={{ lineUp, cell: i }}>{render(x)}</RowLineUpContext.Provider>
        </View>
      ))}
      {Array.from({ length: columns - items.length }, (_, i) => (
        <View key={`empty${i}`} style={{ flex: 1 }} />
      ))}
    </View>
  );
}

/**
 * A card in a list, in the layout chosen with LayoutToggle (every card list uses this, so they
 * all look alike):
 * - List: small picture on the left; name, "FMA-1-099 C · $1.23", alternate printings, Effect
 *   and Trigger text, the list's lines (detail), then the list's controls (right).
 * - Grid: the picture big (several per row, see CardRowGroup), then exactly the same except the
 *   Effect and Trigger text. Both layouts always offer the same info and actions.
 *
 * left: a selection check or color bar (before the text in List, over the picture's edge in Grid).
 */
export function CardRow({
  card,
  right,
  left,
  onPress,
  onLongPress,
  badge,
  selected,
  detail,
  altPrintings = 0,
}: {
  card: Card;
  /** Regular Only lists: how many other printings the card has ("2 alternate printings · tap to see", in both layouts). */
  altPrintings?: number;
  /** Extra lines under the card's details, e.g. how many are in a deck. */
  detail?: React.ReactNode;
  /** Controls under the details, e.g. a stepper and an owned count. */
  right?: React.ReactNode;
  /** A selection check or a color bar. */
  left?: React.ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  /** A small tag: copies owned ("×3"), or ⚠. */
  badge?: string;
  /** Tinted, while selecting cards. */
  selected?: boolean;
}) {
  const layout = useCardLayout();
  const pressStyle = ({ pressed }: { pressed: boolean }) => [selected && { backgroundColor: withAlpha(colors.accent, 0.12) }, pressed && { backgroundColor: colors.surface2 }];

  if (layout === 'grid') {
    return (
      // Fills its grid cell (as tall as the tallest card in the row), so cards in a row line up
      // whatever lines each one has, with their controls at the bottom.
      <Pressable onPress={onPress} onLongPress={onLongPress} delayLongPress={350} style={(st) => [{ flex: 1, borderRadius: 8, paddingBottom: 4 }, pressStyle(st)]}>
        <View>
          <CardImage card={card} width="100%" large />
          {left ? <View style={styles.gridLeft}>{left}</View> : null}
          {badge ? (
            <View style={[styles.badge, styles.gridBadge]}>
              <Text style={styles.badgeTxt}>{badge}</Text>
            </View>
          ) : null}
        </View>
        {/* Everything List shows except the Effect and Trigger text. */}
        {/* Each part lines up with the cards beside it, however its text wraps (see LineUp). */}
        <View style={{ marginTop: 6 }}>
          <LineUp part="name">
            <Text style={styles.name}>{listName(card.name)}</Text>
          </LineUp>
          <LineUp part="number">
            <Text style={styles.muted}>{numberAndRarity(card)}</Text>
          </LineUp>
          <LineUp part="price">
            <Text style={styles.muted}>{formatPrice(card.marketPrice)}</Text>
          </LineUp>
          <LineUp part="alt">
            <AltPrintingsNote count={altPrintings} />
          </LineUp>
          {detail}
        </View>
        {/* Controls centered under the card in Grid (List keeps them at the right). */}
        {right ? <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 'auto', paddingTop: 6 }}>{right}</View> : null}
      </Pressable>
    );
  }

  const a = (card.attributes ?? {}) as Record<string, unknown>;
  const effect = a.text != null && a.text !== '' ? tidyText(a.text) : '';
  const trigger = a.trigger != null && a.trigger !== '' ? tidyText(a.trigger) : '';
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} delayLongPress={350} style={(st) => [styles.tile, pressStyle(st)]}>
      <View style={{ flexDirection: 'row', alignItems: 'stretch' }}>
        {left}
        <CardImage card={card} width={ROW_IMAGE_WIDTH} />
        <View style={{ flex: 1, marginLeft: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
            <Text style={[styles.name, { flex: 1 }]}>{listName(card.name)}</Text>
            {badge ? (
              <View style={styles.badge}>
                <Text style={styles.badgeTxt}>{badge}</Text>
              </View>
            ) : null}
          </View>
          {/* The set is in the number (FMA-1-099 is Fullmetal Alchemist), so no set name line. */}
          <Text style={styles.muted}>{idAndPrice(card)}</Text>
          <AltPrintingsNote count={altPrintings} />
          {/* Labeled like the card page's details: gray label, then the text. */}
          {effect ? (
            <Text style={[styles.text, { fontSize: 13, marginTop: 4 }]}>
              <Text style={styles.muted}>Effect: </Text>
              {effect}
            </Text>
          ) : null}
          {trigger ? (
            <Text style={[styles.text, { fontSize: 13, marginTop: 2 }]}>
              <Text style={styles.muted}>Trigger: </Text>
              {trigger}
            </Text>
          ) : null}
          {detail}
          {right ? <View style={{ flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', marginTop: 8 }}>{right}</View> : null}
        </View>
      </View>
    </Pressable>
  );
}

/**
 * A printing to pick a number of in a sheet (Mark As Owned, Pull, Change Printing): its picture,
 * name and a line about it, then − count +. onChange gets the new count; the sheet decides limits.
 */
export function PickRow({ card, title, line, value, onChange }: { card: Card; title: string; line: string; value: number; onChange: (v: number) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: 12, padding: 10 }}>
      <CardImage card={card} width={56} />
      <View style={{ flex: 1 }}>
        <Text style={styles.name}>{title}</Text>
        <Text style={styles.muted}>{line}</Text>
      </View>
      <Stepper value={value} onChange={onChange} />
    </View>
  );
}

/** Styles shared by every screen. */
export const styles = themed(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  // justifyContent centers the label vertically when a row of buttons is taller than this one.
  btn: { paddingVertical: 12, paddingHorizontal: 16, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: colors.onAccent, fontWeight: '700', fontSize: 15 },
  clear: { position: 'absolute', right: 10, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  clearTxt: { color: colors.bg, fontSize: 12, fontWeight: '900' },
  // letterSpacing and textAlign set: iOS reuses text fields, and one styled differently (a code field) can pass it on.
  input: { backgroundColor: colors.surface, color: colors.text, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 11, fontSize: 16, letterSpacing: 0, textAlign: 'left', borderWidth: 1, borderColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  /** A card in List layout (CardRow). */
  tile: { paddingVertical: 10, paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  /** Grid layout: a selection check or color bar over the picture's left edge, a badge in its top-right corner. */
  gridLeft: { position: 'absolute', left: 0, top: 0, bottom: 0, flexDirection: 'row', padding: 4 },
  gridBadge: { position: 'absolute', top: 6, right: 6, marginLeft: 0 },
  layoutBtn: { width: 44, height: 44, borderRadius: 10, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  name: { color: colors.text, fontSize: 16, fontWeight: '600' },
  muted: { color: colors.muted, fontSize: 13 },
  h1: { color: colors.text, fontSize: 22, fontWeight: '800' },
  h2: { color: colors.text, fontSize: 17, fontWeight: '700' },
  text: { color: colors.text, fontSize: 15 },
  placeholder: { backgroundColor: colors.surface2, borderRadius: 6, alignItems: 'center', padding: 4, gap: 2 },
  badge: { backgroundColor: colors.accent, borderRadius: 12, minWidth: 28, paddingHorizontal: 8, paddingVertical: 3, alignItems: 'center', marginLeft: 8 },
  badgeTxt: { color: colors.onAccent, fontWeight: '800', fontSize: 13 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  stepTxt: { color: colors.text, fontSize: 20, fontWeight: '700' },
  stepVal: { color: colors.text, fontSize: 17, fontWeight: '700', minWidth: 24, textAlign: 'center' },
  /** CopyStepper. */
  copyStep: { fontWeight: '800', fontSize: 22, paddingHorizontal: 8 },
  copyCount: { color: colors.text, fontWeight: '700', fontSize: 16, minWidth: 22, textAlign: 'center' },
  /** A box on a screen (card page, settings). */
  box: { backgroundColor: colors.surface, borderRadius: 12, padding: 16, gap: 12 },
  /** A row in a box, with a line above it. */
  boxRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border },
  /** What a list says when it has nothing to show. */
  empty: { color: colors.muted, textAlign: 'center', marginTop: 48, paddingHorizontal: 32, fontSize: 15, lineHeight: 22 },
}));
