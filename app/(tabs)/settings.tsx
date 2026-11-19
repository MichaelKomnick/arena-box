import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { catalogProgress, syncCatalog } from '../../src/catalog/sync';
import { Button, Input, styles } from '../../src/components/ui';
import { timeAgo } from '../../src/time';
import { requestsLeft, useStore } from '../../src/store/useStore';
import { colors } from '../../src/theme';

export default function SettingsScreen() {
  const { apiKey, setApiKey, cardCache, importData, openTutorial } = useStore();
  const dailyRemaining = useStore((s) => requestsLeft(s));
  const [key, setKey] = useState(apiKey);
  // Keep the field in sync when the tutorial saves a key.
  useEffect(() => setKey(apiKey), [apiKey]);
  const syncStatus = useStore((s) => s.syncStatus);
  const catalogCheckedAt = useStore((s) => s.catalogCheckedAt);
  useStore((s) => s.catalogSets); // re-render as sets finish downloading
  const progress = catalogProgress();

  async function exportBackup() {
    const { collection, binders, decks, cardCache } = useStore.getState();
    const path = `${FileSystem.cacheDirectory}arenabox-backup-${new Date().toISOString().slice(0, 10)}.json`;
    await FileSystem.writeAsStringAsync(path, JSON.stringify({ version: 2, collection, binders, decks, cardCache }));
    await Sharing.shareAsync(path, { mimeType: 'application/json' });
  }

  async function importBackup() {
    const res = await DocumentPicker.getDocumentAsync({ type: 'application/json', copyToCacheDirectory: true });
    if (res.canceled) return;
    try {
      importData(await FileSystem.readAsStringAsync(res.assets[0].uri));
      Alert.alert('Imported', 'Collection, binders and decks restored from backup.');
    } catch (e) {
      Alert.alert('Import failed', String(e));
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 48 }}>
      <Text style={styles.h2}>Card database</Text>
      <Text style={styles.muted}>
        Card data and prices come from tcgapi.dev. Create a free key there (100 requests/day) and paste it below. Your key is stored only on this device.
      </Text>
      <Pressable onPress={openTutorial}>
        <Text style={{ color: colors.accent, fontWeight: '700' }}>{apiKey ? 'Show the API key setup guide →' : 'How do I get a free key? →'}</Text>
      </Pressable>
      <Input value={key} onChangeText={setKey} placeholder="tcg_live_…" autoCapitalize="none" autoCorrect={false} secureTextEntry />
      <Button title="Save key" onPress={() => (setApiKey(key), Alert.alert('Saved'))} />
      <Text style={[styles.h2, { marginTop: 16 }]}>Card catalog</Text>
      <Text style={styles.muted}>
        ArenaBox keeps the whole Union Arena catalog on this phone, so scanning and search don't use requests. Each time you open the app it checks for new cards
        (1 request) and refreshes prices for one set you own.
      </Text>
      <View style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 14, gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {syncStatus.running ? <ActivityIndicator color={colors.accent} /> : null}
          <Text style={[styles.text, { flex: 1, fontWeight: '600' }]}>
            {!apiKey
              ? 'Add a key above to download the catalog.'
              : progress.total
                ? progress.complete
                  ? `All ${progress.total} sets downloaded`
                  : `${progress.done} of ${progress.total} sets downloaded`
                : 'Not downloaded yet'}
          </Text>
        </View>
        {syncStatus.message ? <Text style={styles.muted}>{syncStatus.message}</Text> : null}
        <Text style={styles.muted}>
          {Object.keys(cardCache).length} cards saved
          {catalogCheckedAt ? ` · checked ${timeAgo(catalogCheckedAt)}` : ''}
          {dailyRemaining != null ? ` · ${dailyRemaining} requests left today` : ''}
        </Text>
      </View>
      <Button
        title={syncStatus.running ? 'Syncing…' : 'Check for new cards now'}
        kind="ghost"
        disabled={!apiKey || syncStatus.running}
        onPress={() => void syncCatalog(true)}
      />

      <Text style={[styles.h2, { marginTop: 16 }]}>Backup</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title="Export" kind="ghost" onPress={exportBackup} style={{ flex: 1 }} />
        <Button title="Import" kind="ghost" onPress={importBackup} style={{ flex: 1 }} />
      </View>

      <Text style={[styles.muted, { marginTop: 24, fontSize: 11 }]}>
        ArenaBox is an unofficial fan app and is not affiliated with or endorsed by Bandai. Union Arena and all card names and images are property of their respective owners.
      </Text>
    </ScrollView>
  );
}
