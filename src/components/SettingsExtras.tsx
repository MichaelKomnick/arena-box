import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { appIconsSupported } from '../appIcon';
import { cloudAvailable, deviceName } from '../cloud/icloud';
import { deleteCloudBackup, syncNow, turnOffCloud, turnOnCloud, useCloud } from '../cloud/sync';
import { redeemBetaCode, useBetaCode } from '../betaCode';
import { offerPro, PRO_NAME, restorePurchases, useProduct } from '../iap';
import { FREE_LIMIT, useUnlocks } from '../purchases';
import { useStore } from '../store/useStore';
import { colors } from '../theme';
import { timeAgo } from '../time';
import { showMenu } from './AppMenu';
import { ACCENTS, THEMES, useTheme } from '../themes';
import { Button, styles, SwitchRow } from './ui';

/**
 * Settings → Theme: a tile per theme (its colors as a little preview) and the accent colors.
 * Dark and Light are free; locked ones show a lock and offer ArenaBox Pro when tapped.
 */
export function ThemeSection() {
  const { themeId, accent, setTheme, matchIcon, setMatchIcon } = useTheme();
  const unlocked = useUnlocks((s) => s.pro);

  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {THEMES.map((t) => {
          const on = t.id === themeId;
          const locked = t.paid && !unlocked;
          return (
            <Pressable
              key={t.id}
              onPress={() => (locked ? offerPro() : !on && setTheme(t.id, accent))}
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

      {unlocked && appIconsSupported ? (
        <SwitchRow title="Match App Icon To Theme" note="The home-screen icon changes to the theme's colors. iOS shows a short note each time it changes." value={matchIcon} onChange={setMatchIcon} />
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
              onPress={() => (!unlocked ? offerPro() : !on && setTheme(themeId, a.color))}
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

/** Settings → ArenaBox Pro: what it unlocks, its price (or that it's unlocked), and Restore Purchases. */
export function ProSection() {
  const pro = useUnlocks((s) => s.pro);
  const price = useProduct((s) => s.price);
  const betaCode = useBetaCode((s) => s.code);
  return (
    <View style={{ gap: 10 }}>
      {betaCode && !pro ? (
        <View style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 14, gap: 8, borderWidth: 1, borderColor: colors.accent }}>
          <Text style={[styles.text, { fontWeight: '600' }]}>Thanks For Testing ArenaBox!</Text>
          <Text style={styles.muted}>Here's your free {PRO_NAME} code. It works once, on your Apple Account.</Text>
          <Text selectable style={[styles.text, { fontSize: 22, fontWeight: '700', letterSpacing: 2, textAlign: 'center' }]}>
            {betaCode}
          </Text>
          <Button title="Redeem Code" onPress={() => void redeemBetaCode()} />
        </View>
      ) : null}
      <View style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[styles.text, { fontWeight: '600' }]}>{PRO_NAME}</Text>
          <Text style={[styles.text, { fontSize: 13, fontWeight: '600', color: colors.good }]}>One-time purchase. No subscription!</Text>
          <Text style={styles.muted}>Unlimited binders, decks and lists ({FREE_LIMIT} in total are free), every theme and accent color{appIconsSupported ? ', and matching app icons' : ''}.</Text>
        </View>
        {pro ? <Text style={{ color: colors.good, fontWeight: '700' }}>✓ Unlocked</Text> : <Button title={price ? `Unlock ${price}` : 'Unlock'} onPress={() => offerPro()} />}
      </View>
      <Button title="Restore Purchases" kind="ghost" onPress={() => void restorePurchases()} />
    </View>
  );
}

/** The iCloud Backup switch, and how syncing is going. In Settings and the tutorial. */
export function CloudSwitch() {
  const on = useStore((s) => !!s.cloud);
  const { syncing, problem, syncedAt } = useCloud();
  if (!cloudAvailable) return null;
  const status = syncing ? 'Syncing with iCloud' : problem ?? (syncedAt ? `Backed up and in sync, checked ${timeAgo(syncedAt)}` : 'Waiting to sync');
  return (
    <SwitchRow
      title="iCloud Backup"
      note="Backs up your collection, binders, decks and lists by itself, and keeps your iPhone and iPad the same."
      value={on}
      onChange={(v) => (v ? turnOnCloud() : turnOffCloud())}
    >
      {on ? <Text style={[styles.muted, { color: problem && !syncing ? colors.warn : colors.good, fontWeight: '600' }]}>{status}</Text> : null}
    </SwitchRow>
  );
}

/** Settings → Backup: the switch, and while it's on, syncing now and deleting the backup. */
export function CloudSection() {
  const on = useStore((s) => !!s.cloud);
  const syncing = useCloud((s) => s.syncing);
  const confirmDelete = () =>
    showMenu('Delete the iCloud backup?', `It's removed from iCloud and iCloud Backup turns off on all your devices. Everything on this ${deviceName} stays. This can't be undone.`, [
      { text: 'Delete Backup', style: 'destructive', onPress: () => void deleteCloudBackup() },
      { text: 'Cancel', style: 'cancel' },
    ]);
  return (
    <>
      <CloudSwitch />
      {on ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button title={syncing ? 'Syncing' : 'Sync Now'} kind="ghost" disabled={syncing} onPress={() => void syncNow()} style={{ flex: 1 }} />
          <Button title="Delete Backup" kind="ghost" onPress={confirmDelete} style={{ flex: 1 }} />
        </View>
      ) : null}
    </>
  );
}
