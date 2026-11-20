import { Image } from 'expo-image';
import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle } from 'react-native';
import { colors, formatPrice } from '../theme';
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

export function Input(props: TextInputProps) {
  return <TextInput placeholderTextColor={colors.muted} {...props} style={[styles.input, props.style]} />;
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

/** large: use TCGplayer's high-resolution image (card pages) instead of the 200 px thumbnail. */
export function CardImage({ card, width, large }: { card?: Card; width: number; large?: boolean }) {
  const height = width * 1.4;
  if (!card?.imageUrl)
    return (
      <View style={[styles.placeholder, { width, height }]}>
        <Text style={styles.muted} numberOfLines={3}>
          {card?.name ?? '?'}
        </Text>
      </View>
    );
  const uri = large ? card.imageUrl.replace('_200w', '_in_1000x1000') : card.imageUrl;
  return <Image source={uri} style={{ width, height, borderRadius: 6 }} contentFit="cover" transition={150} />;
}

export function CardRow({
  card,
  right,
  left,
  onPress,
  onLongPress,
  badge,
  selected,
}: {
  card: Card;
  right?: React.ReactNode;
  /** Shown before the image, e.g. a selection check. */
  left?: React.ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  badge?: string;
  selected?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      style={({ pressed }) => [styles.row, selected && { backgroundColor: 'rgba(255,90,54,0.12)' }, pressed && { backgroundColor: colors.surface2 }]}
    >
      {left}
      <CardImage card={card} width={46} />
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={styles.name}>
          {card.name}
        </Text>
        <Text style={styles.muted}>
          {card.number} {card.rarity ? `· ${card.rarity}` : ''}
        </Text>
        <Text style={styles.muted}>
          {card.setName ?? ''} {card.marketPrice != null ? `· ${formatPrice(card.marketPrice)}` : ''}
        </Text>
      </View>
      {badge ? (
        <View style={styles.badge}>
          <Text style={styles.badgeTxt}>{badge}</Text>
        </View>
      ) : null}
      {right}
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  // justifyContent centers the label vertically when a row of buttons is taller than this one.
  btn: { paddingVertical: 12, paddingHorizontal: 16, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  input: { backgroundColor: colors.surface, color: colors.text, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 11, fontSize: 16, borderWidth: 1, borderColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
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
