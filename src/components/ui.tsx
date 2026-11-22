import { Image } from 'expo-image';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, TextInputProps, useWindowDimensions, View, ViewStyle } from 'react-native';
import { colors, formatPrice } from '../theme';
import { showCard } from './CardViewer';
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
      <Text style={styles.btnText}>{title}</Text>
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

/** The header's "History" button (Collection tab, binders), opening the change history. */
export const HistoryButton = ({ onPress }: { onPress: () => void }) => <HeaderButton title="History" onPress={onPress} label="Change history" />;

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

/** Pill-shaped toggle used for tabs, sorts and filters (accent when active). */
export function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: active ? colors.accent : colors.surface2, marginRight: 6 }}
    >
      <Text style={{ color: '#fff', fontWeight: '600', fontSize: 13 }}>{label}</Text>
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
 * A card picture. Tap it to open the full-screen viewer (zoom: false where a tap means
 * "pick this card"). If the picture can't load (offline, never cached), the card's name and
 * key details show in its place. large: TCGplayer's high-resolution image instead of 200 px.
 */
export function CardImage({ card, width, large, zoom = true }: { card?: Card; width: number; large?: boolean; zoom?: boolean }) {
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
        {width >= 70 ? <Text style={[styles.muted, { fontSize: 10 }]}>{zoom ? 'Tap for text' : ''}</Text> : null}
      </View>
    );
  } else {
    const uri = large ? card.imageUrl.replace('_200w', '_in_1000x1000') : card.imageUrl;
    face = <Image source={uri} style={{ width, height, borderRadius: 6 }} contentFit="cover" transition={150} onError={() => setFailed(true)} />;
  }
  if (!zoom || !card) return <>{face}</>;
  return (
    <Pressable onPress={() => showCard(card.id)} hitSlop={4} accessibilityRole="imagebutton" accessibilityLabel={`Show ${card.name} full screen`}>
      {face}
    </Pressable>
  );
}

/** Card pictures in lists: nearly the screen's width (16 px each side), at most this wide on big screens. */
const MAX_LIST_IMAGE_WIDTH = 460;

/**
 * A card in a list, laid out so the card is readable: its picture nearly as wide as the screen
 * (high resolution), then its name and printing details, then the list's controls (e.g. − count +).
 * Used by every card list so they all look alike.
 *
 * left: shown before the details (a selection check, a color bar). right: the controls row under
 * the details. imageZoom: true makes tapping the picture open the zoom viewer instead of doing
 * what tapping the row does.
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
  imageZoom = false,
}: {
  card: Card;
  imageZoom?: boolean;
  /** Extra lines under the card's details, e.g. "2 alt arts · tap to see". */
  detail?: React.ReactNode;
  /** Controls under the details, e.g. a stepper and an owned count. */
  right?: React.ReactNode;
  /** Shown before the details, e.g. a selection check or a color bar. */
  left?: React.ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  badge?: string;
  selected?: boolean;
}) {
  const { width } = useWindowDimensions();
  const imageWidth = Math.min(width - 32, MAX_LIST_IMAGE_WIDTH);
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      style={({ pressed }) => [styles.tile, selected && { backgroundColor: 'rgba(255,90,54,0.12)' }, pressed && { backgroundColor: colors.surface2 }]}
    >
      <View style={{ alignItems: 'center' }}>
        <CardImage card={card} width={imageWidth} large zoom={imageZoom} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'stretch', marginTop: 10 }}>
        {left}
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{card.name}</Text>
          <Text style={styles.muted}>
            {card.number} {card.rarity ? `· ${card.rarity}` : ''}
          </Text>
          <Text style={styles.muted}>
            {card.setName ?? ''} {card.marketPrice != null ? `· ${formatPrice(card.marketPrice)}` : ''}
          </Text>
          {detail}
        </View>
        {badge ? (
          <View style={[styles.badge, { alignSelf: 'flex-start' }]}>
            <Text style={styles.badgeTxt}>{badge}</Text>
          </View>
        ) : null}
      </View>
      {right ? <View style={{ flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', marginTop: 10 }}>{right}</View> : null}
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  // justifyContent centers the label vertically when a row of buttons is taller than this one.
  btn: { paddingVertical: 12, paddingHorizontal: 16, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  clear: { position: 'absolute', right: 10, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  clearTxt: { color: colors.bg, fontSize: 12, fontWeight: '900' },
  input: { backgroundColor: colors.surface, color: colors.text, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 11, fontSize: 16, borderWidth: 1, borderColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  /** A card in a list (CardRow): picture on top, details and controls below. */
  tile: { paddingVertical: 14, paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  name: { color: colors.text, fontSize: 16, fontWeight: '600' },
  muted: { color: colors.muted, fontSize: 13 },
  h1: { color: colors.text, fontSize: 22, fontWeight: '800' },
  h2: { color: colors.text, fontSize: 17, fontWeight: '700' },
  text: { color: colors.text, fontSize: 15 },
  placeholder: { backgroundColor: colors.surface2, borderRadius: 6, alignItems: 'center', justifyContent: 'center', padding: 4 },
  badge: { backgroundColor: colors.accent, borderRadius: 12, minWidth: 28, paddingHorizontal: 8, paddingVertical: 3, alignItems: 'center', marginLeft: 8 },
  badgeTxt: { color: '#fff', fontWeight: '800', fontSize: 13 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  stepTxt: { color: colors.text, fontSize: 20, fontWeight: '700' },
  stepVal: { color: colors.text, fontSize: 17, fontWeight: '700', minWidth: 24, textAlign: 'center' },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 48, paddingHorizontal: 32, fontSize: 15, lineHeight: 22 },
});
