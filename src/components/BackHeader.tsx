import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../theme';

/**
 * The app's screen header for full-screen overlays: a dark bar below the status bar with
 * "‹ Back" on the left and a title, matching the navigation headers (e.g. Add Cards).
 *
 * insetTop: pass the safe-area top inset read OUTSIDE the overlay's Modal (a react-native
 * Modal doesn't get insets itself); defaults to reading it here.
 */
export function BackHeader({ title, onBack, insetTop }: { title: string; onBack: () => void; insetTop?: number }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.header, { paddingTop: insetTop ?? insets.top }]}>
      <View style={s.row}>
        <Pressable onPress={onBack} hitSlop={12} style={s.side} accessibilityRole="button" accessibilityLabel="Back">
          <Text style={s.chevron}>‹</Text>
          <Text style={s.backTxt}>Back</Text>
        </Pressable>
        {/* Wraps rather than being cut off. */}
        <Text style={s.title}>{title}</Text>
        <View style={s.side} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  header: { backgroundColor: colors.surface },
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 4 },
  side: { flexDirection: 'row', alignItems: 'center', minWidth: 72 },
  chevron: { color: colors.text, fontSize: 32, lineHeight: 34, marginRight: 4, marginTop: -2 },
  backTxt: { color: colors.text, fontSize: 17 },
  title: { flex: 1, textAlign: 'center', color: colors.text, fontSize: 17, fontWeight: '600' },
});
