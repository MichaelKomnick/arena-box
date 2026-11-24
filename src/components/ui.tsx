import { Image } from 'expo-image';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, TextInputProps, useWindowDimensions, View, ViewStyle } from 'react-native';
import { colors, formatPrice, priceText, themed, withAlpha } from '../theme';
import { Ionicons } from '@expo/vector-icons';
import { useStore } from '../store/useStore';
import { tidyText } from '../textFormat';
import { shortNumber } from '../scan/parse';
import type { Card } from '../types';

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
 * Text button for the screen header's right side (e.g. a deck's "Edit"), so header buttons
 * all look alike. danger: red, for things like "Clear".
 */
export function HeaderButton({ title, onPress, danger, label }: { title: string; onPress: () => void; danger?: boolean; label?: string }) {
  return (
    <Pressable onPress={onPress} hitSlop={10} accessibilityRole="button" accessibilityLabel={label ?? title}>
      <Text style={{ color: danger ? colors.bad : colors.accent, fontWeight: '600', fontSize: 16 }}>{title}</Text>
    </Pressable>
  );
}

/** A settings gear for the header's right side (a deck's, binder's or list's settings menu). */
export function SettingsButton({ onPress, label }: { onPress: () => void; label: string }) {
  return (
    // A fixed square so the icon sits centered (the glyph alone is measured off-center).
    <Pressable onPress={onPress} hitSlop={10} accessibilityRole="button" accessibilityLabel={label} style={{ width: 30, height: 30, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name="settings-outline" size={22} color={colors.accent} style={{ lineHeight: 22, textAlign: 'center' }} />
    </Pressable>
  );
}

/** The header's "History" button (Collection tab, binders), opening the change history. */
/** History (the clock, as in the tutorial): every change, with undo. */
export const HistoryButton = ({ onPress }: { onPress: () => void }) => (
  <Pressable onPress={onPress} hitSlop={10} accessibilityRole="button" accessibilityLabel="History" style={{ width: 30, height: 30, alignItems: 'center', justifyContent: 'center' }}>
    <Ionicons name="time-outline" size={24} color={colors.accent} style={{ lineHeight: 24, textAlign: 'center' }} />
  </Pressable>
);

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

/**
 * A card picture (no tap action of its own: tapping it does what tapping its row or tile does).
 * If the picture can't load (offline, never cached), the card's name and key details show in its
 * place. large: TCGplayer's high-resolution image instead of 200 px.
 */
export function CardImage({ card, width, large }: { card?: Card; width: number; large?: boolean }) {
  const [failed, setFailed] = useState(false);
  const height = width * 1.4;
  let face: React.ReactNode;
  if (!card?.imageUrl || failed) {
    const a = (card?.attributes ?? {}) as Record<string, unknown>;
    face = (
      <View style={[styles.placeholder, { width, height, justifyContent: 'flex-start', padding: 4, gap: 2 }]}>
        <Text style={[styles.muted, { color: colors.text, fontWeight: '700', fontSize: width < 70 ? 9 : 11 }]} numberOfLines={width < 70 ? 3 : 4}>
          {card?.name ?? '?'}
        </Text>
        {width >= 70 && a.energy != null ? <Text style={[styles.muted, { fontSize: 10 }]}>Cost {String(a.energy)}{a.bp != null ? ` · ${a.bp} BP` : ''}</Text> : null}
      </View>
    );
  } else {
    const uri = large ? card.imageUrl.replace('_200w', '_in_1000x1000') : card.imageUrl;
    face = <Image source={uri} style={{ width, height, borderRadius: 6 }} contentFit="cover" transition={150} onError={() => setFailed(true)} />;
  }
  return <>{face}</>;
}

/**
 * A card's name in lists and the card page's arrows: "Action Point Card (AP01)" -> "Action Point
 * (AP01)". The card page and its details keep the full name, as TCGplayer shows it.
 */
export const listName = (name: string) => name.replace(/^Action Point Card\b/i, 'Action Point');

/** "FMA-1-099 C · $1.23" (or "· Normal $0.10 · Foil $158.22" when it also comes in foil): number, rarity and TCGplayer Market Price, on every card in a list. */
export function idAndPrice(card: Card) {
  const id = [shortNumber(card.number), card.rarity].filter(Boolean).join(' ');
  return `${id} · ${priceText(card.marketPrice, card.foilPrice)}`;
}

/**
 * Under a card in Regular Only lists: "2 alternate printings · tap to see" (count = printings
 * besides the one shown). Nothing for cards with a single printing.
 */
export function AltPrintingsNote({ count, center }: { count: number; center?: boolean }) {
  if (count < 1) return null;
  return (
    <Text style={[styles.muted, { color: colors.accent }, center && { textAlign: 'center' }]}>
      {count} alternate printing{count === 1 ? '' : 's'} · tap to see
    </Text>
  );
}

/** Card picture width in List layout. */
export const ROW_IMAGE_WIDTH = 84;
/** Space around and between cards in Grid layout. */
const GRID_PAD = 16;
const GRID_GAP = 12;

export type CardLayout = 'list' | 'grid';
/** The layout every card list uses (switched with LayoutToggle, remembered). */
export const useCardLayout = (): CardLayout => useStore((s) => s.cardLayout) ?? 'list';

/**
 * Switch between List and Grid. The icon shows the layout in use: lines for List, four
 * squares for Grid. Placed above each card list; the choice applies to every list.
 */
export function LayoutToggle() {
  const layout = useCardLayout();
  const setCardLayout = useStore((s) => s.setCardLayout);
  const grid = layout === 'grid';
  return (
    <Pressable
      onPress={() => setCardLayout(grid ? 'list' : 'grid')}
      hitSlop={8}
      style={({ pressed }) => [styles.layoutBtn, pressed && { opacity: 0.6 }]}
      accessibilityRole="button"
      accessibilityLabel={grid ? 'Grid layout. Switch to list' : 'List layout. Switch to grid'}
    >
      <Ionicons name={grid ? 'grid-outline' : 'list'} size={22} color={colors.accent} />
    </Pressable>
  );
}

/** A list's items as rows: one card per row in List, two in Grid. Use with CardRowGroup. */
export function cardRows<T>(items: T[], layout: CardLayout): T[][] {
  if (layout === 'list') return items.map((x) => [x]);
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
  return rows;
}

/** One row from cardRows: the card itself in List, two cards side by side in Grid. */
export function CardRowGroup<T>({ items, render }: { items: T[]; render: (item: T) => React.ReactNode }) {
  const layout = useCardLayout();
  if (layout === 'list') return <>{items.map((x, i) => <React.Fragment key={i}>{render(x)}</React.Fragment>)}</>;
  return (
    <View style={{ flexDirection: 'row', gap: GRID_GAP, paddingHorizontal: GRID_PAD, paddingVertical: GRID_GAP / 2 }}>
      {items.map((x, i) => (
        <View key={i} style={{ flex: 1 }}>
          {render(x)}
        </View>
      ))}
      {items.length === 1 ? <View style={{ flex: 1 }} /> : null}
    </View>
  );
}

/**
 * A card in a list, in the layout chosen with LayoutToggle (every card list uses this, so they
 * all look alike):
 * - List: small picture on the left; name, "FMA-1-099 C · $1.23", alternate printings, Effect
 *   and Trigger text, the list's lines (detail), then the list's controls (right).
 * - Grid: the picture big (two per row, see CardRowGroup), then exactly the same except the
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
  /** Extra lines under the card's details, e.g. "2 alternate printings · tap to see". */
  detail?: React.ReactNode;
  /** Controls under the details, e.g. a stepper and an owned count. */
  right?: React.ReactNode;
  /** A selection check or a color bar. */
  left?: React.ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  badge?: string;
  selected?: boolean;
}) {
  const layout = useCardLayout();
  const { width } = useWindowDimensions();
  const pressStyle = ({ pressed }: { pressed: boolean }) => [selected && { backgroundColor: withAlpha(colors.accent, 0.12) }, pressed && { backgroundColor: colors.surface2 }];

  if (layout === 'grid') {
    const imageWidth = Math.floor((width - 2 * GRID_PAD - GRID_GAP) / 2);
    return (
      <Pressable onPress={onPress} onLongPress={onLongPress} delayLongPress={350} style={(st) => [{ borderRadius: 8, paddingBottom: 4 }, pressStyle(st)]}>
        <View>
          <CardImage card={card} width={imageWidth} large />
          {left ? <View style={styles.gridLeft}>{left}</View> : null}
          {badge ? (
            <View style={[styles.badge, styles.gridBadge]}>
              <Text style={styles.badgeTxt}>{badge}</Text>
            </View>
          ) : null}
        </View>
        {/* Everything List shows except the Effect and Trigger text. */}
        <View style={{ marginTop: 6 }}>
          <Text style={styles.name}>{listName(card.name)}</Text>
          <Text style={styles.muted}>{idAndPrice(card)}</Text>
          <AltPrintingsNote count={altPrintings} />
          {detail}
        </View>
        {/* Controls centered under the card in Grid (List keeps them at the right). */}
        {right ? <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 6 }}>{right}</View> : null}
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

export const styles = themed(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  // justifyContent centers the label vertically when a row of buttons is taller than this one.
  btn: { paddingVertical: 12, paddingHorizontal: 16, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: colors.onAccent, fontWeight: '700', fontSize: 15 },
  clear: { position: 'absolute', right: 10, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  clearTxt: { color: colors.bg, fontSize: 12, fontWeight: '900' },
  input: { backgroundColor: colors.surface, color: colors.text, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 11, fontSize: 16, borderWidth: 1, borderColor: colors.border },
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
  placeholder: { backgroundColor: colors.surface2, borderRadius: 6, alignItems: 'center', justifyContent: 'center', padding: 4 },
  badge: { backgroundColor: colors.accent, borderRadius: 12, minWidth: 28, paddingHorizontal: 8, paddingVertical: 3, alignItems: 'center', marginLeft: 8 },
  badgeTxt: { color: colors.onAccent, fontWeight: '800', fontSize: 13 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  stepTxt: { color: colors.text, fontSize: 20, fontWeight: '700' },
  stepVal: { color: colors.text, fontSize: 17, fontWeight: '700', minWidth: 24, textAlign: 'center' },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 48, paddingHorizontal: 32, fontSize: 15, lineHeight: 22 },
}));
