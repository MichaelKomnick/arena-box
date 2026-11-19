import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { ApiError, listSetCards, listSets } from '../../src/api/tcgapi';
import { Button, Input, styles } from '../../src/components/ui';
import { useStore } from '../../src/store/useStore';
import { colors } from '../../src/theme';
import type { CardSet } from '../../src/types';

export default function SettingsScreen() {
  const { apiKey, setApiKey, dailyRemaining, cardCache, cacheCards, setDailyRemaining, importData, openTutorial } = useStore();
  const [key, setKey] = useState(apiKey);
  // Keep the field in sync when the tutorial saves a key.
  useEffect(() => setKey(apiKey), [apiKey]);
  const [sets, setSets] = useState<CardSet[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function loadSets() {
    setBusy('sets');
    try {
      const all: CardSet[] = [];
      for (let p = 1; p < 10; p++) {
        const res = await listSets(apiKey, p);
        all.push(...res.items);
        if (!res.hasMore) break;
      }
      all.sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''));
      setSets(all);
    } catch (e) {
      Alert.alert('Could not load sets', e instanceof ApiError ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function downloadSet(set: CardSet) {
    if (!apiKey) return Alert.alert('API key required', 'Add your tcgapi.dev key first.');
    setBusy(set.id);
    try {
      let n = 0;
      for (let p = 1; p < 20; p++) {
        const res = await listSetCards(apiKey, set.id, p);
        cacheCards(res.items.map((c) => ({ ...c, setId: c.setId ?? set.id, setName: c.setName ?? set.name })));
        setDailyRemaining(res.dailyRemaining);
        n += res.items.length;
        if (!res.hasMore) break;
      }
      Alert.alert('Downloaded', `${n} cards from ${set.name} saved for offline search and scanning.`);
    } catch (e) {
      Alert.alert('Download failed', e instanceof ApiError ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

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
      <Text style={styles.muted}>
        {Object.keys(cardCache).length} cards saved offline{dailyRemaining != null ? ` · ${dailyRemaining} API requests left today` : ''}
      </Text>

      <Text style={[styles.h2, { marginTop: 16 }]}>Download sets for offline scanning</Text>
      <Text style={styles.muted}>Downloading a set lets the scanner match cards instantly without using API requests.</Text>
      {sets === null ? (
        <Button title={busy === 'sets' ? 'Loading…' : 'Show sets'} kind="ghost" onPress={loadSets} disabled={busy === 'sets'} />
      ) : (
        sets.map((set) => (
          <View key={set.id} style={[styles.row, { paddingHorizontal: 0 }]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.text}>{set.name}</Text>
              <Text style={styles.muted}>
                {set.abbreviation ?? ''} {set.releaseDate ? `· ${set.releaseDate.slice(0, 10)}` : ''} {set.cardCount ? `· ${set.cardCount} items` : ''}
              </Text>
            </View>
            {busy === set.id ? <ActivityIndicator color={colors.accent} /> : <Button title="Download" kind="ghost" onPress={() => downloadSet(set)} disabled={!!busy} />}
          </View>
        ))
      )}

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
