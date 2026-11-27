import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import React from 'react';
import { ActivityIndicator, Linking, Platform, ScrollView, Text, View } from 'react-native';
import { catalogProgress, parseSourceTime, syncCatalog } from '../../src/catalog/sync';
import { cloudAvailable, deviceName } from '../../src/cloud/icloud';
import { showMenu } from '../../src/components/AppMenu';
import { CloudSection, ProSection, ThemeSection } from '../../src/components/SettingsExtras';
import { Button, Chip, styles, SwitchRow, useGridChoices } from '../../src/components/ui';
import { referencedCardIds } from '../../src/store/references';
import { useStore } from '../../src/store/useStore';
import { colors } from '../../src/theme';
import { timeAgo } from '../../src/time';

/** Settings tab: card data, backups, deck building, the grid, theme, ArenaBox Pro and help. */
export default function SettingsScreen() {
  const importData = useStore((s) => s.importData);
  const cardCount = useStore((s) => Object.keys(s.cardCache).length);
  const syncStatus = useStore((s) => s.syncStatus);
  const apMatchDeckSet = useStore((s) => s.apMatchDeckSet);
  const openTutorial = useStore((s) => s.openTutorial);
  const setApMatchDeckSet = useStore((s) => s.setApMatchDeckSet);
  const gridColumns = useStore((s) => s.gridColumns);
  const setGridColumns = useStore((s) => s.setGridColumns);
  const grid = useGridChoices();
  const catalogCheckedAt = useStore((s) => s.catalogCheckedAt);
  const catalogSourceAt = useStore((s) => s.catalogSourceAt);
  useStore((s) => s.catalogSets); // re-render as sets finish downloading
  const progress = catalogProgress();

  /** Share a file with everything you made (not the catalog, history, settings or purchases). */
  async function exportBackup() {
    const { collection, binders, decks, lists, folders, cardCache } = useStore.getState();
    // Only the cards the backup refers to; the full catalog downloads on any phone.
    const ids = referencedCardIds({ collection, decks, lists });
    const cards = Object.fromEntries([...ids].filter((id) => cardCache[id]).map((id) => [id, cardCache[id]]));
    const name = `arenabox-backup-${new Date().toISOString().slice(0, 10)}`;
    const text = JSON.stringify({ version: 5, collection, binders, decks, lists, folders, cardCache: cards });
    const share = async () => {
      const path = `${FileSystem.cacheDirectory}${name}.json`;
      await FileSystem.writeAsStringAsync(path, text);
      await Sharing.shareAsync(path, { mimeType: 'application/json' });
    };
    // Android's share sheet has no way to save a file on the phone, so offer that first.
    if (Platform.OS !== 'android') return share();
    showMenu('Export Backup', 'Save the backup file on this phone (for example in Downloads), or share it to another app.', [
      { text: 'Save To This Phone', onPress: () => void saveToPhone(name, text) },
      { text: 'Share', onPress: () => void share() },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  /** Android: save the backup in a folder the person picks. */
  async function saveToPhone(name: string, text: string) {
    const SAF = FileSystem.StorageAccessFramework;
    try {
      const folder = await SAF.requestDirectoryPermissionsAsync(SAF.getUriForDirectoryInRoot('Download'));
      if (!folder.granted) return;
      const uri = await SAF.createFileAsync(folder.directoryUri, name, 'application/json');
      await FileSystem.writeAsStringAsync(uri, text);
      showMenu('Backup Saved', `${name}.json is in the folder you picked. Import it from Settings to restore.`);
    } catch (e) {
      showMenu("Couldn't Save The Backup", e instanceof Error ? e.message : String(e));
    }
  }

  /** Replace the collection, binders, decks and lists with a backup's. */
  async function importBackup() {
    const res = await DocumentPicker.getDocumentAsync({ type: 'application/json', copyToCacheDirectory: true });
    if (res.canceled) return;
    try {
      importData(await FileSystem.readAsStringAsync(res.assets[0].uri));
      void syncCatalog(true); // fresh data and prices for the cards it brought
      showMenu('Imported', 'Collection, binders, decks and lists restored from backup.');
    } catch (e) {
      showMenu('Import failed', e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 48 }}>
      <Text style={styles.h2}>Card Data</Text>
      <Text style={styles.muted}>
        ArenaBox keeps every Union Arena card on this {deviceName}, so scanning and search work instantly, even offline. Card data and TCGplayer Market Prices (TCGplayer's estimate from recent sales) update once a day.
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

      <Text style={[styles.h2, { marginTop: 16 }]}>Backup</Text>
      <CloudSection />
      <Text style={styles.muted}>{cloudAvailable ? 'Or save' : 'Save'} a backup file yourself, to keep anywhere you like. Importing one replaces what's on this {deviceName}.</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title="Export" kind="ghost" onPress={exportBackup} style={{ flex: 1 }} />
        <Button title="Import" kind="ghost" onPress={importBackup} style={{ flex: 1 }} />
      </View>

      <Text style={[styles.h2, { marginTop: 16 }]}>Deck Building</Text>
      <SwitchRow
        title="Action Points From The Deck's Set"
        note="Add Action Points starts filtered to the deck's set, to keep them on theme. You can still pick any set in its filter."
        value={apMatchDeckSet}
        onChange={setApMatchDeckSet}
      />

      <Text style={[styles.h2, { marginTop: 16 }]}>Card Grid</Text>
      <View style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 14, gap: 10 }}>
        <Text style={[styles.text, { fontWeight: '600' }]}>Cards Per Row</Text>
        <Text style={styles.muted}>How many cards Grid shows side by side. Auto picks what suits the screen ({grid.auto} here){Platform.OS === 'ios' ? ', and changes when an iPad is turned' : ''}. 1 shows each card as big as the screen allows.</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 }}>
          <Chip label="Auto" active={!gridColumns} onPress={() => setGridColumns(undefined)} />
          {Array.from({ length: grid.max }, (_, i) => i + 1).map((n) => (
            <Chip key={n} label={String(n)} active={!!gridColumns && Math.min(gridColumns, grid.max) === n} onPress={() => setGridColumns(n)} />
          ))}
        </View>
      </View>

      <Text style={[styles.h2, { marginTop: 16 }]}>Theme</Text>
      <ThemeSection />

      <Text style={[styles.h2, { marginTop: 16 }]}>ArenaBox Pro</Text>
      <ProSection />

      <Text style={[styles.h2, { marginTop: 16 }]}>Help</Text>
      <Button title="Show Tutorial" kind="ghost" onPress={openTutorial} />
      <Button title="Report A Bug" kind="ghost" onPress={() => router.push('/bug-report')} />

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
