import * as Clipboard from 'expo-clipboard';
import * as WebBrowser from 'expo-web-browser';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { verifyApiKey } from '../api/tcgapi';
import { useStore } from '../store/useStore';
import { colors } from '../theme';
import { Button, Input, styles as ui } from './ui';

const SIGNUP_URL = 'https://tcgapi.dev/signup/';
const DASHBOARD_URL = 'https://tcgapi.dev/dashboard/';
const KEY_PREFIX = 'tcg_live_';
const KEY_RE = /tcg_live_[A-Za-z0-9_-]+/;

type Step = 'welcome' | 'signup' | 'key' | 'paste' | 'done';
const NUMBERED: Step[] = ['signup', 'key', 'paste'];

/**
 * First-launch walkthrough for getting a free tcgapi.dev key. Shown
 * automatically until finished or skipped; reopen with useStore.openTutorial().
 */
export function ApiKeyTutorial() {
  const open = useStore((s) => s.tutorialOpen);
  const close = useStore((s) => s.closeTutorial);
  const setApiKey = useStore((s) => s.setApiKey);
  const setDailyRemaining = useStore((s) => s.setDailyRemaining);

  const [step, setStep] = useState<Step>('welcome');
  const [key, setKey] = useState('');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [remaining, setRemaining] = useState<number | undefined>();

  // Start from the top each time it opens.
  useEffect(() => {
    if (open) {
      setStep('welcome');
      setKey('');
      setError(null);
    }
  }, [open]);

  // When reaching the paste step, offer what's on the clipboard if it looks like a key.
  useEffect(() => {
    if (step !== 'paste' || key) return;
    Clipboard.getStringAsync()
      .then((text) => {
        const m = KEY_RE.exec(text ?? '');
        if (m) setKey(m[0]);
      })
      .catch(() => {});
  }, [step]);

  async function pasteFromClipboard() {
    const text = (await Clipboard.getStringAsync().catch(() => '')) ?? '';
    const m = KEY_RE.exec(text);
    setKey(m ? m[0] : text.trim());
    setError(m || !text.trim() ? null : `That doesn't look like a tcgapi.dev key. Keys start with ${KEY_PREFIX}`);
  }

  async function verifyAndSave() {
    const k = key.trim();
    if (!k) return setError('Paste your key first.');
    if (!k.startsWith(KEY_PREFIX)) return setError(`tcgapi.dev keys start with ${KEY_PREFIX}. Check that you copied the whole key.`);
    setChecking(true);
    setError(null);
    const res = await verifyApiKey(k);
    setChecking(false);
    if (res.ok) {
      setApiKey(k);
      setDailyRemaining(res.dailyRemaining);
      setRemaining(res.dailyRemaining);
      setStep('done');
    } else if (res.reason === 'invalid') {
      setError('tcgapi.dev did not accept this key. Copy it again from your dashboard, or create a new key.');
    } else {
      setError(res.message);
    }
  }

  const browse = (url: string) => WebBrowser.openBrowserAsync(url, { presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET }).catch(() => {});

  const stepNo = NUMBERED.indexOf(step);

  return (
    <Modal visible={open} animationType="slide" presentationStyle="fullScreen" onRequestClose={close}>
      <SafeAreaView style={[ui.screen, { padding: 20 }]}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={s.header}>
            {stepNo >= 0 ? (
              <View style={s.dots}>
                {NUMBERED.map((st, i) => (
                  <View key={st} style={[s.dot, i <= stepNo && { backgroundColor: colors.accent }]} />
                ))}
                <Text style={[ui.muted, { marginLeft: 8 }]}>Step {stepNo + 1} of {NUMBERED.length}</Text>
              </View>
            ) : (
              <View />
            )}
            {step !== 'done' && (
              <Pressable onPress={close} hitSlop={12}>
                <Text style={[ui.muted, { fontWeight: '600' }]}>Skip for now</Text>
              </Pressable>
            )}
          </View>

          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', gap: 14 }} keyboardShouldPersistTaps="handled">
            {step === 'welcome' && (
              <>
                <Text style={s.emoji}>🗂️</Text>
                <Text style={s.title}>Welcome to ArenaBox</Text>
                <Text style={s.body}>
                  ArenaBox gets Union Arena card data and prices from <Text style={s.bold}>tcgapi.dev</Text>. To search and scan cards, you need a free tcgapi.dev key. It takes about 2 minutes.
                </Text>
                <View style={s.facts}>
                  <Fact text="Free plan: 100 card lookups per day" />
                  <Fact text="Your key is stored only on this phone" />
                  <Fact text="Downloaded sets work offline and don't use lookups" />
                </View>
              </>
            )}

            {step === 'signup' && (
              <>
                <Text style={s.title}>Create a free tcgapi.dev account</Text>
                <Text style={s.body}>Tap the button below to open the tcgapi.dev sign-up page. Enter your email and a password, then tap <Text style={s.bold}>Create account</Text>.</Text>
                <Text style={s.body}>The free plan doesn't ask for payment details. When you're signed up, tap <Text style={s.bold}>Done</Text> at the top of the page to come back here.</Text>
                <Button title="Open tcgapi.dev sign-up" onPress={() => browse(SIGNUP_URL)} />
                <Text style={[ui.muted, { textAlign: 'center' }]}>Already have an account? Skip ahead.</Text>
              </>
            )}

            {step === 'key' && (
              <>
                <Text style={s.title}>Create and copy your API key</Text>
                <Text style={s.body}>Open your tcgapi.dev dashboard and create a new API key. Name it something like <Text style={s.bold}>ArenaBox</Text>.</Text>
                <View style={s.warnBox}>
                  <Text style={[s.body, { color: colors.warn }]}>
                    <Text style={s.bold}>Copy the key right away.</Text> tcgapi.dev only shows it once. If you lose it, create a new one.
                  </Text>
                </View>
                <Text style={s.body}>
                  The key starts with <Text style={s.mono}>{KEY_PREFIX}</Text>. Copy the whole thing, then tap <Text style={s.bold}>Done</Text> to come back.
                </Text>
                <Button title="Open my dashboard" onPress={() => browse(DASHBOARD_URL)} />
              </>
            )}

            {step === 'paste' && (
              <>
                <Text style={s.title}>Paste your key</Text>
                <Text style={s.body}>Paste the key you copied. ArenaBox checks it with tcgapi.dev (that uses 1 of today's lookups).</Text>
                <Input
                  value={key}
                  onChangeText={(t) => (setKey(t), setError(null))}
                  placeholder={`${KEY_PREFIX}…`}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={s.mono}
                />
                <Button title="Paste from clipboard" kind="ghost" onPress={pasteFromClipboard} />
                {error ? <Text style={[ui.muted, { color: colors.bad }]}>{error}</Text> : null}
              </>
            )}

            {step === 'done' && (
              <>
                <Text style={s.emoji}>✅</Text>
                <Text style={s.title}>You're all set</Text>
                <Text style={s.body}>
                  Your key works{remaining != null ? `. You have ${remaining} lookups left today` : ''}. Search and the scanner can now look up any Union Arena card.
                </Text>
                <Text style={s.body}>
                  <Text style={s.bold}>Tip:</Text> in Settings, download the sets you own. Downloaded cards search and scan instantly without using lookups.
                </Text>
              </>
            )}
          </ScrollView>

          <View style={s.footer}>
            {step !== 'welcome' && step !== 'done' && (
              <Button title="Back" kind="ghost" style={{ flex: 1 }} onPress={() => setStep(step === 'paste' ? 'key' : step === 'key' ? 'signup' : 'welcome')} />
            )}
            {step === 'welcome' && <Button title="Get started" style={{ flex: 1 }} onPress={() => setStep('signup')} />}
            {step === 'signup' && <Button title="I have an account" style={{ flex: 2 }} onPress={() => setStep('key')} />}
            {step === 'key' && <Button title="I copied my key" style={{ flex: 2 }} onPress={() => setStep('paste')} />}
            {step === 'paste' &&
              (checking ? (
                <View style={{ flex: 2, alignItems: 'center', justifyContent: 'center' }}>
                  <ActivityIndicator color={colors.accent} />
                </View>
              ) : (
                <Button title="Check & save key" style={{ flex: 2 }} onPress={verifyAndSave} disabled={!key.trim()} />
              ))}
            {step === 'done' && <Button title="Start using ArenaBox" style={{ flex: 1 }} onPress={close} />}
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

function Fact({ text }: { text: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
      <Text style={{ color: colors.good, fontWeight: '800' }}>✓</Text>
      <Text style={[s.body, { flex: 1 }]}>{text}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 28 },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.surface2 },
  emoji: { fontSize: 48, textAlign: 'center' },
  title: { color: colors.text, fontSize: 24, fontWeight: '800' },
  body: { color: colors.text, fontSize: 16, lineHeight: 23 },
  bold: { fontWeight: '800' },
  mono: { fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }) },
  facts: { gap: 10, backgroundColor: colors.surface, borderRadius: 12, padding: 14, marginTop: 4 },
  warnBox: { backgroundColor: 'rgba(244,183,64,0.12)', borderColor: colors.warn, borderWidth: 1, borderRadius: 12, padding: 12 },
  footer: { flexDirection: 'row', gap: 10, paddingTop: 12 },
});
