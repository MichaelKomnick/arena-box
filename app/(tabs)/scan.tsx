import TextRecognition from '@react-native-ml-kit/text-recognition';
import { useIsFocused } from '@react-navigation/native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as FileSystem from 'expo-file-system';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, CardImage, styles as ui } from '../../src/components/ui';
import { identifyFromText, ScanResult } from '../../src/scan/identify';
import { useStore } from '../../src/store/useStore';
import { colors, formatPrice } from '../../src/theme';
import type { Card } from '../../src/types';

const SCAN_INTERVAL_MS = 1200;
const SAME_CARD_COOLDOWN_MS = 4000;

interface Scanned {
  card: Card;
  count: number;
  foil: boolean;
  at: number;
}

export default function ScanScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const focused = useIsFocused();
  const camera = useRef<CameraView>(null);
  const busy = useRef(false);
  const lastAdded = useRef<{ id: string; at: number } | null>(null);

  const addToCollection = useStore((s) => s.addToCollection);
  const [auto, setAuto] = useState(true);
  const [foil, setFoil] = useState(false);
  const [scanning, setScanning] = useState(true);
  const [status, setStatus] = useState('Point the camera at a card. Keep the card number (bottom left) in view.');
  const [pending, setPending] = useState<ScanResult | null>(null);
  const [session, setSession] = useState<Scanned[]>([]);

  const commit = useCallback(
    (card: Card) => {
      addToCollection(card.id, 1, foil);
      lastAdded.current = { id: card.id, at: Date.now() };
      setSession((prev) => {
        const i = prev.findIndex((s) => s.card.id === card.id && s.foil === foil);
        if (i >= 0) {
          const copy = [...prev];
          copy[i] = { ...copy[i], count: copy[i].count + 1, at: Date.now() };
          return [copy[i], ...copy.filter((_, j) => j !== i)];
        }
        return [{ card, count: 1, foil, at: Date.now() }, ...prev];
      });
      setPending(null);
      setStatus(`Added ${card.name}${foil ? ' (foil)' : ''}`);
    },
    [addToCollection, foil]
  );

  const scanOnce = useCallback(async () => {
    if (busy.current || !camera.current) return;
    busy.current = true;
    let uri: string | undefined;
    try {
      const photo = await camera.current.takePictureAsync({ quality: 0.5, skipProcessing: true, shutterSound: false });
      uri = photo?.uri;
      if (!uri) return;
      const ocr = await TextRecognition.recognize(uri);
      const result = await identifyFromText(ocr.text);

      if (!result.matches.length) {
        setStatus(result.number ? `Read ${result.number} but no card matched. Try again or search manually.` : 'Looking for a card number…');
        return;
      }
      const recent = lastAdded.current;
      if (result.matches.length === 1 && auto) {
        const card = result.matches[0];
        if (recent && recent.id === card.id && Date.now() - recent.at < SAME_CARD_COOLDOWN_MS) return; // same card still in frame
        commit(card);
      } else {
        setPending(result);
        setScanning(false); // pause until user picks the right printing
        setStatus(result.source === 'name' ? 'Matched by name — pick the right card:' : `${result.number}: pick the printing`);
      }
    } catch (e: any) {
      setStatus(`Scan error: ${e?.message ?? e}`);
    } finally {
      if (uri) FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
      busy.current = false;
    }
  }, [auto, commit]);

  useEffect(() => {
    if (!focused || !scanning || !permission?.granted) return;
    const t = setInterval(scanOnce, SCAN_INTERVAL_MS);
    return () => clearInterval(t);
  }, [focused, scanning, permission?.granted, scanOnce]);

  if (!permission) return <View style={ui.screen} />;
  if (!permission.granted)
    return (
      <SafeAreaView style={[ui.screen, { justifyContent: 'center', padding: 24, gap: 16 }]}>
        <Text style={[ui.h2, { textAlign: 'center' }]}>Camera access is needed to scan cards.</Text>
        <Button title="Allow camera" onPress={requestPermission} />
      </SafeAreaView>
    );

  const sessionCount = session.reduce((a, s) => a + s.count, 0);
  const sessionValue = session.reduce((a, s) => a + s.count * (s.card.marketPrice ?? 0), 0);

  return (
    <View style={ui.screen}>
      {focused && <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="back" autofocus="on" />}
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        {/* card-shaped guide */}
        <View pointerEvents="none" style={s.guideWrap}>
          <View style={s.guide} />
        </View>

        <View style={s.topBar}>
          <View style={s.toggle}>
            <Text style={s.toggleTxt}>Auto-add</Text>
            <Switch value={auto} onValueChange={setAuto} />
          </View>
          <View style={s.toggle}>
            <Text style={s.toggleTxt}>Foil</Text>
            <Switch value={foil} onValueChange={setFoil} />
          </View>
          <Pressable onPress={() => setScanning((v) => !v)} style={[s.toggle, { paddingHorizontal: 14 }]}>
            <Text style={[s.toggleTxt, { color: scanning ? colors.good : colors.warn }]}>{scanning ? '● Scanning' : '❚❚ Paused'}</Text>
          </Pressable>
        </View>

        <View style={{ flex: 1 }} />

        <View style={s.panel}>
          <Text style={s.status}>{status}</Text>

          {pending ? (
            <View style={{ gap: 8 }}>
              <FlatList
                horizontal
                data={pending.matches}
                keyExtractor={(c) => c.id}
                contentContainerStyle={{ gap: 10 }}
                renderItem={({ item }) => (
                  <Pressable onPress={() => (commit(item), setScanning(true))} style={{ width: 92 }}>
                    <CardImage card={item} width={92} />
                    <Text style={s.small} numberOfLines={2}>
                      {item.name}
                    </Text>
                    <Text style={[s.small, { color: colors.muted }]} numberOfLines={1}>
                      {item.rarity} {formatPrice(item.marketPrice)}
                    </Text>
                  </Pressable>
                )}
              />
              <Button title="None of these" kind="ghost" onPress={() => (setPending(null), setScanning(true))} />
            </View>
          ) : (
            <>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                <Text style={s.small}>This session: {sessionCount} cards</Text>
                <Text style={[s.small, { color: colors.good }]}>{formatPrice(sessionValue)}</Text>
              </View>
              <FlatList
                data={session}
                style={{ maxHeight: 170 }}
                keyExtractor={(x) => x.card.id + (x.foil ? 'f' : '')}
                renderItem={({ item }) => (
                  <View style={s.sessRow}>
                    <Pressable style={{ flex: 1 }} onPress={() => router.push(`/card/${item.card.id}`)}>
                      <Text style={s.sessName} numberOfLines={1}>
                        {item.count}× {item.card.name} {item.foil ? '★' : ''}
                      </Text>
                      <Text style={[s.small, { color: colors.muted }]}>{item.card.number}</Text>
                    </Pressable>
                    <Pressable
                      hitSlop={10}
                      onPress={() => {
                        addToCollection(item.card.id, -1, item.foil);
                        setSession((prev) => prev.map((x) => (x === item ? { ...x, count: x.count - 1 } : x)).filter((x) => x.count > 0));
                      }}
                    >
                      <Text style={{ color: colors.bad, fontWeight: '800', fontSize: 18, paddingHorizontal: 8 }}>−</Text>
                    </Pressable>
                  </View>
                )}
              />
              {!scanning && <Button title="Scan now" onPress={scanOnce} style={{ marginTop: 8 }} />}
            </>
          )}
        </View>
      </SafeAreaView>
    </View>
  );
}

const s = StyleSheet.create({
  guideWrap: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', marginBottom: 160 },
  guide: { width: '68%', aspectRatio: 0.716, borderWidth: 2, borderColor: 'rgba(255,255,255,0.7)', borderRadius: 14 },
  topBar: { flexDirection: 'row', gap: 8, padding: 12, flexWrap: 'wrap' },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 20, paddingLeft: 12, paddingRight: 4, height: 40 },
  toggleTxt: { color: '#fff', fontWeight: '600' },
  panel: { backgroundColor: 'rgba(15,17,21,0.94)', padding: 14, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  status: { color: colors.text, fontWeight: '600', marginBottom: 10 },
  small: { color: colors.text, fontSize: 12 },
  sessRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 5, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  sessName: { color: colors.text, fontWeight: '600' },
});
