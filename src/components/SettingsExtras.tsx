import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import { offerUnlock, restorePurchases, UNLOCK_NAMES, useProducts } from '../iap';
import { Unlock, useUnlocks } from '../purchases';
import { colors } from '../theme';
import { ACCENTS, THEMES, useTheme } from '../themes';
import { Button, styles } from './ui';

/**
 * Settings → Theme: a tile per theme (its colors as a little preview) and the accent colors.
 * Dark and Light are free; locked ones show a lock and offer the Themes unlock when tapped.
 */
export function ThemeSection() {
  const { themeId, accent, setTheme, matchIcon, setMatchIcon } = useTheme();
  const unlocked = useUnlocks((s) => s.themes);

  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {THEMES.map((t) => {
          const on = t.id === themeId;
          const locked = t.paid && !unlocked;
          return (
            <Pressable
              key={t.id}
              onPress={() => (locked ? offerUnlock('themes') : !on && setTheme(t.id, accent))}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${t.name} theme${locked ? ', locked' : ''}`}
              style={{ width: '31%', flexGrow: 1, borderRadius: 12, borderWidth: 2, borderColor: on ? colors.accent : colors.border, overflow: 'hidden' }}
            >
              {/* Preview: the theme's background, a card and a button in its accent. */}
              <View style={{ backgroundColor: t.palette.bg, padding: 8, gap: 5 }}>
                <View style={{ backgroundColor: t.palette.surface, borderRadius: 5, height: 16, justifyContent: 'center', paddingHorizontal: 5 }}>
                  <View style={{ backgroundColor: t.palette.text, height: 3, width: '60%', borderRadius: 2 }} />
                </View>
                <View style={{ backgroundColor: t.palette.accent, borderRadius: 5, height: 12 }} />
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 6, backgroundColor: colors.surface }}>
                {locked ? <Ionicons name="lock-closed" size={12} color={colors.muted} /> : null}
                <Text style={{ color: on ? colors.accent : colors.text, fontWeight: '700', fontSize: 13 }}>{t.name}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      {unlocked ? (
        <View style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[styles.text, { fontWeight: '600' }]}>Match App Icon To Theme</Text>
            <Text style={styles.muted}>The home-screen icon changes to the theme's colors. iOS shows a short note each time it changes.</Text>
          </View>
          <Switch value={matchIcon} onValueChange={setMatchIcon} trackColor={{ true: colors.accent }} accessibilityLabel="Match app icon to theme" />
        </View>
      ) : null}

      <Text style={[styles.text, { fontWeight: '600', marginTop: 4 }]}>Accent Color</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
        <Pressable
          onPress={() => accent !== null && setTheme(themeId, null)}
          accessibilityRole="button"
          accessibilityState={{ selected: accent === null }}
          style={{ paddingHorizontal: 12, height: 36, borderRadius: 18, justifyContent: 'center', borderWidth: 2, borderColor: accent === null ? colors.accent : colors.border }}
        >
          <Text style={{ color: colors.text, fontWeight: '600', fontSize: 13 }}>Theme's Own</Text>
        </Pressable>
        {ACCENTS.map((a) => {
          const on = accent === a.color;
          return (
            <Pressable
              key={a.color}
              onPress={() => (!unlocked ? offerUnlock('themes') : !on && setTheme(themeId, a.color))}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${a.name} accent${unlocked ? '' : ', locked'}`}
              style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: a.color, alignItems: 'center', justifyContent: 'center', borderWidth: on ? 3 : 0, borderColor: colors.text }}
            >
              {!unlocked ? <Ionicons name="lock-closed" size={13} color="#ffffff" /> : on ? <Ionicons name="checkmark" size={18} color="#ffffff" /> : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Settings → Purchases: each unlock (unlocked, or its price), Restore Purchases, and dev-only switches. */
export function PurchasesSection() {
  const unlocks = useUnlocks();
  const prices = useProducts((s) => s.prices);
  const row = (u: Unlock) => (
    <View key={u} style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Text style={[styles.text, { flex: 1, fontWeight: '600' }]}>{UNLOCK_NAMES[u]}</Text>
      {unlocks[u] ? (
        <Text style={{ color: colors.good, fontWeight: '700' }}>✓ Unlocked</Text>
      ) : (
        <Button title={prices[u] ? `Unlock ${prices[u]}` : 'Unlock'} onPress={() => offerUnlock(u)} />
      )}
    </View>
  );
  return (
    <View style={{ gap: 10 }}>
      {row('unlimited')}
      {row('themes')}
      <Button title="Restore Purchases" kind="ghost" onPress={() => void restorePurchases()} />
      {__DEV__ ? (
        // Dev builds only: try the limits and themes without the App Store.
        <View style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 14, gap: 8 }}>
          <Text style={[styles.muted, { fontWeight: '700' }]}>Dev build only: pretend these are bought</Text>
          {(['unlimited', 'themes'] as Unlock[]).map((u) => (
            <View key={u} style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={[styles.text, { flex: 1 }]}>{UNLOCK_NAMES[u]}</Text>
              <Switch value={unlocks[u]} onValueChange={(v) => unlocks.setUnlocked({ [u]: v })} trackColor={{ true: colors.accent }} />
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
