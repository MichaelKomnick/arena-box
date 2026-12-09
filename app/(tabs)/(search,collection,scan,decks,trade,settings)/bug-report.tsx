/**
 * Report A Bug. Nothing is sent by the app itself: it writes a report file and opens Mail with it
 * attached, so the person sees everything before sending.
 */
import Constants from 'expo-constants';
import * as FileSystem from 'expo-file-system';
import * as MailComposer from 'expo-mail-composer';
import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import React, { useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { deviceName } from '../../../src/cloud/icloud';
import { showMenu } from '../../../src/components/AppMenu';
import { Button, styles } from '../../../src/components/ui';
import { log, logText, previousLogText } from '../../../src/log';
import { copies } from '../../../src/store/collection';
import { useStore } from '../../../src/store/useStore';
import { colors } from '../../../src/theme';

/** Where bug reports go. */
const SUPPORT_EMAIL = 'arenabox@michaelkomnick.me';

/** "0.1.0 (1)" */
const appVersion = () => {
  const c = Constants.expoConfig;
  return `${c?.version ?? '?'}${c?.ios?.buildNumber ? ` (${c.ios.buildNumber})` : ''}`;
};

/** Counts only (no card lists or names), so the report shows the size of what the app works with. */
function dataSummary(): string {
  const s = useStore.getState();
  const owned = Object.values(s.collection).reduce((a, e) => a + copies(e), 0);
  return [
    `Collection: ${Object.keys(s.collection).length} different cards, ${owned} copies`,
    `Binders: ${s.binders.length} · Decks: ${s.decks.length} · Lists: ${s.lists.length}`,
    `Scanned Cards waiting: ${s.scanQueue.length}`,
    `Card data: ${Object.keys(s.cardCache).length} cards, ${Object.keys(s.catalogSets).length} sets, from ${s.catalogSourceAt ?? 'never'}`,
  ].join('\n');
}

/** Everything in the report: what's attached to the email, and what Show What's Sent shows. */
async function reportText(description: string): Promise<string> {
  const previous = await previousLogText();
  return [
    'ArenaBox bug report',
    `Created: ${new Date().toISOString()}`,
    `App version: ${appVersion()}`,
    `System: ${Platform.OS} ${Platform.Version}`,
    '',
    'What happened:',
    description.trim() || '(not described)',
    '',
    dataSummary(),
    '',
    '--- Log since the app last opened ---',
    logText(),
    '',
    '--- Log from the time before (it may have ended in a crash) ---',
    previous || '(none)',
  ].join('\n');
}

/** A long text in pieces of some lines each. */
function pieces(text: string): string[] {
  const lines = text.split('\n');
  const out: string[] = [];
  for (let i = 0; i < lines.length; i += 20) out.push(lines.slice(i, i + 20).join('\n'));
  return out;
}

/** The report as a file, to attach. */
async function writeReport(description: string): Promise<string> {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const uri = `${FileSystem.cacheDirectory}ArenaBox-report-${stamp}.txt`;
  await FileSystem.writeAsStringAsync(uri, await reportText(description));
  return uri;
}

/**
 * Report A Bug (from Settings): describe what happened, then Send Report opens Mail with the
 * description and the app's log attached, addressed to SUPPORT_EMAIL. Without a Mail account the
 * report can be shared another way.
 */
export default function BugReportScreen() {
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  /** The report, while Show What's Sent has it on screen. */
  const [shown, setShown] = useState('');
  // Kept up to date with the description as it's typed.
  const showing = !!shown;
  useEffect(() => {
    if (!showing) return;
    let current = true;
    void reportText(description).then((text) => current && setShown(text));
    return () => {
      current = false;
    };
  }, [description, showing]);

  /** Write the report and open Mail (or, without a Mail account, offer to share the file). */
  async function send() {
    setBusy(true);
    try {
      log('report', 'sending bug report');
      const file = await writeReport(description);
      if (await MailComposer.isAvailableAsync()) {
        const result = await MailComposer.composeAsync({
          recipients: [SUPPORT_EMAIL],
          subject: `ArenaBox bug report (${appVersion()})`,
          body: `${description.trim()}\n\n(The app's log is attached.)`,
          attachments: [file],
        });
        if (result.status === MailComposer.MailComposerStatus.SENT) {
          showMenu('Thank You', 'Your report was sent.', [{ text: 'OK', onPress: () => router.back() }]);
        }
      } else {
        showMenu('No Mail Account', `Mail isn't set up on this ${deviceName}. Share the report file another way, and send it to ${SUPPORT_EMAIL}.`, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Share Report', onPress: () => void Sharing.shareAsync(file, { mimeType: 'text/plain', dialogTitle: 'ArenaBox bug report' }) },
        ]);
      }
    } catch (e) {
      showMenu("Couldn't Make The Report", String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      <Text style={styles.text}>What happened? What did you do just before, and what did you expect instead?</Text>
      <TextInput
        value={description}
        onChangeText={setDescription}
        multiline
        placeholder="e.g. I tapped Add To Binder in Scanned Cards and the screen went blank."
        placeholderTextColor={colors.muted}
        style={[styles.input, { minHeight: 140, textAlignVertical: 'top' }]}
      />
      <View style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 12, gap: 4 }}>
        <Text style={[styles.text, { fontWeight: '700' }]}>What's sent</Text>
        <Text style={styles.muted}>
          Your description, the app and {Platform.OS === 'ios' ? 'iOS' : 'Android'} version, how many cards, binders, decks and lists you have (counts only), and the app's log: recent screens, errors, the numbers of cards you scanned lately, and a rough grid of colors from scans compared with card art. No names you gave things, and no photos.
        </Text>
        <Text style={styles.muted}>It goes by email to {SUPPORT_EMAIL}; you'll see the email before it's sent.</Text>
        <Pressable onPress={async () => setShown(showing ? '' : await reportText(description))} hitSlop={8} accessibilityRole="button" accessibilityState={{ expanded: showing }}>
          <Text style={{ color: colors.accent, fontWeight: '600', fontSize: 15, marginTop: 4 }}>{showing ? "Hide What's Sent" : "Show What's Sent"}</Text>
        </Pressable>
      </View>
      <Button title={busy ? 'Preparing' : 'Send Report'} onPress={send} disabled={busy} />
      {/* In pieces: iOS draws a single text this long as blank. */}
      {showing ? (
        <View style={styles.box}>
          <Text style={[styles.text, { fontWeight: '700' }]}>The attached report</Text>
          <View>
            {pieces(shown).map((piece, i) => (
              <Text key={i} style={[styles.muted, { fontSize: 11 }]}>
                {piece}
              </Text>
            ))}
          </View>
        </View>
      ) : null}
    </ScrollView>
  );
}
