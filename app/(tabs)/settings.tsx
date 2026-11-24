import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import React from 'react';
import { ActivityIndicator, Linking, ScrollView, Switch, Text, View } from 'react-native';
import { catalogProgress, parseSourceTime, syncCatalog } from '../../src/catalog/sync';
import { showMenu } from '../../src/components/AppMenu';
import { PurchasesSection, ThemeSection } from '../../src/components/SettingsExtras';
import { Button, styles } from '../../src/components/ui';
import { referencedCardIds } from '../../src/store/references';
import { useStore } from '../../src/store/useStore';
import { colors } from '../../src/theme';
import { timeAgo } from '../../src/time';

/** Settings tab: card data, deck building, theme, purchases, help and backups. */
export default function SettingsScreen() {
  const importData = useStore((s) => s.importData);
  const cardCount = useStore((s) => Object.keys(s.cardCache).length);
  const syncStatus = useStore((s) => s.syncStatus);
  const apMatchDeckSet = useStore((s) => s.apMatchDeckSet);
  const openTutorial = useStore((s) => s.openTutorial);
  const setApMatchDeckSet = useStore((s) => s.setApMatchDeckSet);
  const catalogCheckedAt = useStore((s) => s.catalogCheckedAt);
  const catalogSourceAt = useStore((s) => s.catalogSourceAt);
  useStore((s) => s.catalogSets); // re-render as sets finish downloading
  const progress = catalogProgress();

  /** Share a file with everything you made (not the catalog, history, settings or purchases). */
  async function exportBackup() {
    const { collection, binders, decks, lists, cardCache } = useStore.getState();
    // Only the cards the backup refers to; the full catalog downloads on any phone.
    const ids = referencedCardIds({ collection, decks, lists });
    const cards = Object.fromEntries([...ids].filter((id) => cardCache[id]).map((id) => [id, cardCache[id]]));
    const path = `${FileSystem.cacheDirectory}arenabox-backup-${new Date().toISOString().slice(0, 10)}.json`;
    await FileSystem.writeAsStringAsync(path, JSON.stringify({ version: 3, collection, binders, decks, lists, cardCache: cards }));
    await Sharing.shareAsync(path, { mimeType: 'application/json' });
  }

  /** Replace the collection, binders, decks and lists with a backup's. */
  async function importBackup() {
    const res = await DocumentPicker.getDocumentAsync({ type: 'application/json', copyToCacheDirectory: true });
    if (res.canceled) return;
    try {
      importData(await FileSystem.readAsStringAsync(res.assets[0].uri));
      void syncCatalog(true); // moves an older backup's cards to the current card IDs
      showMenu('Imported', 'Collection, binders, decks and lists restored from backup.');
    } catch (e) {
      showMenu('Import failed', e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 48 }}>
      <Text style={styles.h2}>Card Data</Text>
      <Text style={styles.muted}>
        ArenaBox keeps every Union Arena card on this phone, so scanning and search work instantly, even offline. Card data and TCGplayer Market Prices (TCGplayer's estimate from recent sales) update once a day.
      </Text>
      <View style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 14, gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {syncStatus.running ? <ActivityIndicator color={colors.accent} /> : null}
          <Text style={[styles.text, { flex: 1, fontWeight: '600' }]}>
            {progress.complete ? `${cardCount.toLocaleString()} cards from ${progress.total} sets` : 'Card data not downloaded yet'}
          </Text>
        </View>
        {syncStatus.message ? <Text style={styles.muted}>{syncStatus.message}</Text> : null}
        <Text style={styles.muted}>
          {catalogSourceAt ? `Prices and cards from ${timeAgo(parseSourceTime(catalogSourceAt))}` : ''}
          {catalogCheckedAt ? `${catalogSourceAt ? ' · ' : ''}checked ${timeAgo(catalogCheckedAt)}` : ''}
        </Text>
      </View>
      <Button title={syncStatus.running ? 'Checking' : 'Check For New Cards Now'} kind="ghost" disabled={syncStatus.running} onPress={() => void syncCatalog(true)} />

      <Text style={[styles.h2, { marginTop: 16 }]}>Deck Building</Text>
      <View style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[styles.text, { fontWeight: '600' }]}>Action Points From The Deck's Set</Text>
          <Text style={styles.muted}>Add Action Points starts filtered to the deck's set, to keep them on theme. You can still pick any set in its filter.</Text>
        </View>
        <Switch value={apMatchDeckSet} onValueChange={setApMatchDeckSet} trackColor={{ true: colors.accent }} accessibilityLabel="Action Points from the deck's set" />
      </View>

      <Text style={[styles.h2, { marginTop: 16 }]}>Theme</Text>
      <ThemeSection />

      <Text style={[styles.h2, { marginTop: 16 }]}>Purchases</Text>
      <PurchasesSection />

      <Text style={[styles.h2, { marginTop: 16 }]}>Help</Text>
      <Button title="Show Tutorial" kind="ghost" onPress={openTutorial} />
      <Button title="Report A Bug" kind="ghost" onPress={() => router.push('/bug-report')} />

      <Text style={[styles.h2, { marginTop: 16 }]}>Backup</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title="Export" kind="ghost" onPress={exportBackup} style={{ flex: 1 }} />
        <Button title="Import" kind="ghost" onPress={importBackup} style={{ flex: 1 }} />
      </View>

      <Text style={[styles.muted, { marginTop: 24, fontSize: 11 }]}>
        Card data and prices from TCGplayer, made available by{' '}
        <Text style={{ color: colors.accent }} onPress={() => Linking.openURL('https://tcgcsv.com')}>
          TCGCSV
        </Text>
        . Thank you! ArenaBox is an unofficial fan app and is not affiliated with or endorsed by Bandai or TCGplayer. Union Arena and all card names and images are property of their respective owners.
      </Text>
    </ScrollView>
  );
}
