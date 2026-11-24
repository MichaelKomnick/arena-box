/** The header bar on every screen (see BackHeader). */
import type { BottomTabHeaderProps } from '@react-navigation/bottom-tabs';
import type { NativeStackHeaderProps } from '@react-navigation/native-stack';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, themed } from '../theme';

/**
 * The app's header, on every screen and full-screen pop-up: a dark bar below the status bar with
 * a back arrow ‹ on the left (when there's somewhere to go back to), the title in the middle
 * (wrapping rather than cut off), and the screen's buttons on the right (gear, History…).
 * The app draws it itself, so there are no system "glass bubbles" around the buttons.
 *
 * insetTop: pass the safe-area top inset read OUTSIDE a pop-up's Modal (a react-native Modal
 * doesn't get insets itself); defaults to reading it here.
 */
export function BackHeader({ title, onBack, insetTop, right }: { title: string; onBack?: () => void; insetTop?: number; right?: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.header, { paddingTop: insetTop ?? insets.top }]}>
      <View style={s.row}>
        {onBack ? (
          <Pressable onPress={onBack} hitSlop={12} style={s.side} accessibilityRole="button" accessibilityLabel="Back">
            <Text style={s.chevron}>‹</Text>
          </Pressable>
        ) : (
          <View style={s.side} />
        )}
        <Text style={s.title} accessibilityRole="header">
          {title}
        </Text>
        <View style={[s.side, { justifyContent: 'flex-end', gap: 16 }]}>{right}</View>
      </View>
    </View>
  );
}

/** The header for screens in the app's navigation (set as `header` in the Stack's screenOptions). */
export function StackHeader({ navigation, route, options, back }: NativeStackHeaderProps) {
  const title = typeof options.headerTitle === 'string' ? options.headerTitle : options.title ?? route.name;
  return <BackHeader title={title} onBack={back ? navigation.goBack : undefined} right={options.headerRight?.({ tintColor: colors.accent, canGoBack: !!back })} />;
}

/** The header for the tabs (Search, Collection, Decks, Settings), same look, no back arrow. */
export function TabHeader({ route, options }: BottomTabHeaderProps) {
  const title = typeof options.headerTitle === 'string' ? options.headerTitle : options.title ?? route.name;
  return <BackHeader title={title} right={options.headerRight?.({ tintColor: colors.accent, canGoBack: false })} />;
}

const s = themed(() => StyleSheet.create({
  header: { backgroundColor: colors.surface },
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 4 },
  side: { flexDirection: 'row', alignItems: 'center', minWidth: 72 },
  chevron: { color: colors.text, fontSize: 32, lineHeight: 34, marginRight: 4, marginTop: -2 },
  title: { flex: 1, textAlign: 'center', color: colors.text, fontSize: 17, fontWeight: '600' },
}));
