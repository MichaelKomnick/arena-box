import TextRecognition from '@react-native-ml-kit/text-recognition';
import { useIsFocused } from '@react-navigation/native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as FileSystem from 'expo-file-system';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { resetLabel } from '../../src/api/quota';
import { isQuotaError } from '../../src/api/tcgapi';
import { BinderPicker } from '../../src/components/BinderPicker';
import { ScanReview } from '../../src/components/ScanReview';
import { Button, CardImage, styles as ui } from '../../src/components/ui';
import { identifyFromText, ScanResult } from '../../src/scan/identify';
import { candidateNameLines, readCardNumbers, shortNumber } from '../../src/scan/parse';
import { requestsLeft, useStore } from '../../src/store/useStore';
import { colors, formatPrice } from '../../src/theme';
import type { Card, Doubt } from '../../src/types';
import { pickPrinting } from '../../src/scan/printings';
import { CardChooser, doubtLabel } from '../../src/components/ScanReview';

const SCAN_INTERVAL_MS = 1200;
const SCAN_PICTURE_SIZE = '1920x1080';
/** What the card outline shows: its color says what the scanner is doing right now. */
type GuideKind = 'idle' | 'reading' | 'online' | 'found' | 'pick' | 'missing';
const GUIDE_COLORS: Record<GuideKind, string> = {
  idle: 'rgba(255,255,255,0.75)',
  reading: colors.warn,
  online: '#4aa8ff',
  found: colors.good,
  pick: colors.warn,
  missing: colors.bad,
};
const IDLE_GUIDE = { kind: 'idle' as GuideKind, label: 'Place a card in the frame' };

/**
 * A card counts as not found after this many attempts in a row that see a card
 * (text in view) but can't match it. A match at any point succeeds immediately.
 */
const MAX_ATTEMPTS = 6;
/** While a card is in view but not matched yet, try again this soon instead of waiting the full interval. */
const RETRY_MS = 150;

/** How long the over-camera notice stays up. */
const NOTICE_MS = 6000;
/** Width / height of a Union Arena card. */
const CARD_RATIO = 0.716;
/**
 * After a card is added (or dismissed), the scanner "holds" it: it won't add it
 * again until a different card number is read, or no card is read for this many
 * scans in a row (the card was taken away). Keeps a card left under the camera
 * from being added over and over.
 */
const RELEASE_AFTER_EMPTY_SCANS = 2;

interface Held {
  numbers: Set<string>; // short numbers, e.g. "CGH-1-001"
  ids: Set<string>;
  emptyScans: number;
}

function holdFor(cards: Card[], number?: string): Held {
  const numbers = new Set(cards.map((c) => shortNumber(c.number)).filter(Boolean));
  if (number) numbers.add(shortNumber(number));
  return { numbers, ids: new Set(cards.map((c) => c.id)), emptyScans: 0 };
}

interface Scanned {
  card: Card;
  count: number;
  foil: boolean;
  binderId: string;
  at: number;
  /** Other printings it could be, when the scan couldn't tell them apart. */
  optionIds?: string[];
  unsure?: Doubt;
}

export default function ScanScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const focused = useIsFocused();
  const camera = useRef<CameraView>(null);
  const busy = useRef(false);
  const held = useRef<Held | null>(null);

  const addToCollection = useStore((s) => s.addToCollection);
  const binderId = useStore((s) => s.scanBinderId);
  const binders = useStore((s) => s.binders);
  const setScanBinder = useStore((s) => s.setScanBinder);
  const binderName = binders.find((b) => b.id === binderId)?.name ?? 'Unsorted';
  const [pickingBinder, setPickingBinder] = useState(false);
  const auto = useStore((s) => s.scanAutoAdd);
  const setAuto = useStore((s) => s.setScanAutoAdd);
  const queueCard = useStore((s) => s.queueCard);
  // Out of online lookups: scanning still works against the saved catalog.
  const offline = useStore((s) => requestsLeft(s) === 0);
  const logScan = useStore((s) => s.logScan);
  const [scanning, setScanning] = useState(true);
  const [status, setStatus] = useState('Point the camera at a card. Keep the card number (bottom left) in view.');
  const [pending, setPending] = useState<ScanResult | null>(null);
  const [session, setSession] = useState<Scanned[]>([]);
  const [sessionOpen, setSessionOpen] = useState(false);
  /** Session row whose card/printing is being changed. */
  const [choosingRow, setChoosingRow] = useState<Scanned | null>(null);
  /** Pop-up shown over the camera, e.g. a card that can't be looked up right now. */
  const [notice, setNotice] = useState<{ title: string; body: string } | null>(null);
  const lastNotice = useRef<{ key: string; at: number } | null>(null);
  /** Attempts in a row that saw a card but couldn't match it. */
  const attempts = useRef(0);
  /** Camera focus: 'off' is continuous autofocus; 'on' focuses once (used for tap to refocus). */
  const [focusMode, setFocusMode] = useState<'on' | 'off'>('off');
  const refocus = useCallback(() => {
    setFocusMode('on');
    setTimeout(() => setFocusMode('off'), 800);
  }, []);
  const [guide, setGuideState] = useState(IDLE_GUIDE);
  const setGuide = useCallback((kind: GuideKind, label: string) => {
    setGuideState((g) => (g.kind === kind && g.label === label ? g : { kind, label }));
  }, []);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(t);
  }, [notice]);
  const [guideArea, setGuideArea] = useState<{ width: number; height: number } | null>(null);
  const guideSize = guideArea
    ? (() => {
        // Leave room under the outline for its status label.
        const width = Math.min(guideArea.width * 0.72, (guideArea.height - 56) * CARD_RATIO);
        return width > 40 ? { width, height: width / CARD_RATIO } : null;
      })()
    : null;

  const commit = useCallback(
    (card: Card, number?: string, doubt?: { optionIds: string[]; unsure: Doubt }) => {
      // Scans are added as normal copies; mark the rare special foil on its row below.
      addToCollection(card.id, 1, false, binderId);
      logScan({ cardId: card.id, binderId });
      held.current = holdFor([card], number);
      setSession((prev) => {
        const i = prev.findIndex((s) => s.card.id === card.id && !s.foil && s.binderId === binderId);
        if (i >= 0) {
          const copy = [...prev];
          copy[i] = { ...copy[i], count: copy[i].count + 1, at: Date.now(), optionIds: doubt?.optionIds ?? copy[i].optionIds, unsure: copy[i].unsure ?? doubt?.unsure };
          return [copy[i], ...copy.filter((_, j) => j !== i)];
        }
        return [{ card, count: 1, foil: false, binderId, at: Date.now(), ...doubt }, ...prev];
      });
      setPending(null);
      setStatus(
        doubt
          ? `Added ${card.name} to ${binderName}. Other printings exist; check it in Scanned Cards.`
          : `Added ${card.name} to ${binderName}. Waiting for the next card…`
      );
      setGuide('found', `✓ Added ${card.name}${doubt ? ' (check printing)' : ''} · swap in the next card`);
    },
    [addToCollection, logScan, binderId, binderName, setGuide]
  );

  /** Change which card/printing a scanned row is, moving its copies in the collection. */
  const swapRow = useCallback(
    (item: Scanned, cardId: string) => {
      const card = useStore.getState().cardCache[cardId];
      if (!card || cardId === item.card.id) return setSession((prev) => prev.map((x) => (x === item ? { ...x, unsure: undefined } : x)));
      addToCollection(item.card.id, -item.count, item.foil, item.binderId);
      addToCollection(cardId, item.count, item.foil, item.binderId);
      setSession((prev) => {
        const twin = prev.find((x) => x !== item && x.card.id === cardId && x.binderId === item.binderId && x.foil === item.foil);
        if (twin) return prev.filter((x) => x !== item).map((x) => (x === twin ? { ...x, count: x.count + item.count } : x));
        return prev.map((x) => (x === item ? { ...x, card, unsure: undefined } : x));
      });
    },
    [addToCollection]
  );

  /** Switch a scanned row between normal and foil, moving its copies in the collection. */
  const toggleFoil = useCallback(
    (item: Scanned) => {
      const toFoil = !item.foil;
      addToCollection(item.card.id, -item.count, item.foil, item.binderId);
      addToCollection(item.card.id, item.count, toFoil, item.binderId);
      setSession((prev) => {
        const twin = prev.find((x) => x !== item && x.card.id === item.card.id && x.binderId === item.binderId && x.foil === toFoil);
        if (twin) return prev.filter((x) => x !== item).map((x) => (x === twin ? { ...x, count: x.count + item.count } : x));
        return prev.map((x) => (x === item ? { ...x, foil: toFoil } : x));
      });
    },
    [addToCollection]
  );

  /** force: the user tapped "Scan now", so scan even if the same card is still held. */
  /** Returns true when a card is in view but not matched yet, so the next attempt should come right away. */
  const scanOnce = useCallback(async (force = false): Promise<boolean> => {
    if (busy.current || !camera.current) return false;
    if (force) held.current = null;
    busy.current = true;
    let uri: string | undefined;
    try {
      const photo = await camera.current.takePictureAsync({ quality: 0.7, skipProcessing: true, shutterSound: false });
      uri = photo?.uri;
      if (!uri) return false;
      const ocr = await TextRecognition.recognize(uri);
      const sawText = ocr.text.trim().length > 0;
      const numbers = readCardNumbers(ocr.text).map(shortNumber);
      const h = held.current;
      if (h) {
        // Same card still in front of the camera: skip it without any lookup.
        if (numbers.some((n) => h.numbers.has(n))) {
          h.emptyScans = 0;
          return false;
        }
        // A different card number: the user moved on.
        if (numbers.length) held.current = null;
      }

      if (!held.current) setGuide(sawText ? 'reading' : 'idle', sawText ? 'Reading… keep the card number (bottom left) in view' : IDLE_GUIDE.label);
      const result = await identifyFromText(ocr.text, { onOnline: () => setGuide('online', 'Looking it up online…') });

      if (h && held.current) {
        // No clean number read this time. A partly-read number pointing at a
        // different card means the user moved on (same name, different card).
        const otherCard = result.source === 'hint' && !result.matches.some((c) => h.ids.has(c.id));
        if (otherCard) {
          held.current = null;
        } else if (result.matches.some((c) => h.ids.has(c.id))) {
          // A name match that includes the held card: assume it's still there.
          h.emptyScans = 0;
          return false;
        } else {
          // Wait for a couple of empty scans so glare on one frame doesn't re-add the card.
          if (++h.emptyScans < RELEASE_AFTER_EMPTY_SCANS) return false;
          held.current = null;
          if (!result.matches.length) {
            setStatus('Ready for the next card.');
            setGuide('idle', IDLE_GUIDE.label);
            return false;
          }
        }
      }

      // Not found is only certain after several attempts that see a card but can't match it;
      // until then keep "Reading…" (a blurry frame often misreads, then a sharp one matches).
      if (result.matches.length || !sawText) attempts.current = 0;
      else attempts.current += 1;
      const confirmedMiss = attempts.current >= MAX_ATTEMPTS;
      if (result.matches.length) setNotice(null); // recognized after all: clear any warning

      if (confirmedMiss && offline) {
        // A card is clearly in view but isn't saved and can't be looked up: say so plainly,
        // once per card, so it doesn't look like the scanner can't see it.
        const key = result.number ? shortNumber(result.number) : candidateNameLines(ocr.text)[0] ?? 'card';
        const recent = lastNotice.current;
        if (!(recent && recent.key === key && Date.now() - recent.at < 60_000)) {
          lastNotice.current = { key, at: Date.now() };
          setNotice({
            title: "Sorry, this card isn't saved on your phone yet",
            body: `Online lookups are used up for today. Try this card again ${resetLabel()}, when they refresh.`,
          });
        }
      }
      if (!result.matches.length) {
        if (confirmedMiss) setGuide('missing', offline ? 'Not saved on your phone yet' : result.number ? `Card not found (${result.number})` : "Can't read this card");
        else setGuide(sawText ? 'reading' : 'idle', sawText ? 'Reading… keep the card number (bottom left) in view' : IDLE_GUIDE.label);
        if (!confirmedMiss) {
          setStatus(sawText ? `Reading the card… (try ${attempts.current} of ${MAX_ATTEMPTS})` : 'Point the camera at a card. Keep the card number (bottom left) in view.');
          return sawText; // a card is in view: try again right away
        }
        setStatus(
          !result.number
            ? "Couldn't read this card. Try moving closer or tapping the screen to focus."
            : offline
              ? `Read ${result.number}, but it isn't saved on your phone yet. It can be looked up once lookups return.`
              : `Read ${result.number} but no card matched. Try again or search manually.`
        );
        return false;
      }
      // Same number, several printings (regular, box topper, promo…): take the likely one
      // and flag it when the scan can't rule the others out. A name-only match with several
      // results is a different kind of doubt (they may be different cards).
      const byName = result.source === 'name' && result.matches.length > 1;
      const { ordered, unsure: printingDoubt } = byName ? { ordered: result.matches, unsure: false } : pickPrinting(result.matches, ocr.text);
      const [first] = ordered;
      const doubt: Doubt | undefined = byName ? 'name' : printingDoubt ? 'printing' : undefined;
      const optionIds = result.matches.map((c) => c.id);

      if (!auto) {
        // Review mode: collect the scan in the review list instead of a binder.
        queueCard(first.id, optionIds, doubt);
        logScan({ cardId: first.id, queued: true });
        held.current = holdFor(byName ? result.matches : printingDoubt ? ordered : [first], result.number);
        setStatus(
          doubt === 'name'
            ? `Queued ${first.name}. Several cards share this name; confirm it in Scanned Cards.`
            : doubt === 'printing'
              ? `Queued ${first.name}. Other printings exist; check it in Scanned Cards.`
              : `Queued ${first.name}. Waiting for the next card…`
        );
        setGuide('found', `✓ ${first.name}${doubt ? ' (check in Scanned Cards)' : ''} · swap in the next card`);
      } else if (!byName) {
        // Auto-add never stops for printings: add the likely one, flagged to check if needed.
        commit(first, result.number, doubt ? { optionIds, unsure: doubt } : undefined);
        if (printingDoubt) held.current = holdFor(ordered, result.number);
      } else {
        setPending(result);
        setGuide('pick', 'Pick the right card below');
        setScanning(false); // pause until user picks which card it is
        setStatus('Matched by name: pick the right card');
      }
    } catch (e: any) {
      if (isQuotaError(e)) useStore.getState().setDailyRemaining(0);
      // Don't turn red on one failed lookup; the next scans confirm whether the card is really missing.
      setGuide('reading', isQuotaError(e) ? 'Reading… checking cards saved on your phone' : 'Scan error, trying again');
      setStatus(isQuotaError(e) ? 'No online match. Try another angle, or search for this card later.' : `Scan error: ${e?.message ?? e}`);
    } finally {
      if (uri) FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
      busy.current = false;
    }
    return false;
  }, [auto, commit, queueCard, logScan, offline, setGuide]);

  // Leaving the Scan tab ends the session; past scans stay in Scan history.
  useEffect(() => {
    if (focused) return;
    setSession([]);
    held.current = null;
    setGuideState(IDLE_GUIDE);
    setStatus('Point the camera at a card. Keep the card number (bottom left) in view.');
  }, [focused]);

  // Scan loop: one attempt at a time. While a card is in view but not matched yet,
  // the next attempt starts right away; otherwise wait the normal interval.
  useEffect(() => {
    if (!focused || !scanning || !permission?.granted) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const loop = async () => {
      const retrySoon = await scanOnce();
      if (!stopped) timer = setTimeout(loop, retrySoon ? RETRY_MS : SCAN_INTERVAL_MS);
    };
    timer = setTimeout(loop, 300);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [focused, scanning, permission?.granted, scanOnce]);

  if (!permission) return <View style={ui.screen} />;
  if (!permission.granted)
    return (
      <SafeAreaView style={[ui.screen, { justifyContent: 'center', padding: 24, gap: 16 }]}>
        <Text style={[ui.h2, { textAlign: 'center' }]}>Camera access is needed to scan cards.</Text>
        <Button title="Allow camera" onPress={requestPermission} />
      </SafeAreaView>
    );

  const sessionKey = (x: Scanned) => `${x.binderId}:${x.card.id}${x.foil ? 'f' : ''}`;
  const renderSessionRow = ({ item }: { item: Scanned }) => (
    <View style={s.sessRow}>
      <Pressable style={{ flex: 1 }} onPress={() => setChoosingRow(item)} accessibilityHint="Choose a different card or printing">
        {/* Name and details wrap onto more lines rather than being cut off. */}
        <Text style={s.sessName}>
          {item.count}× {item.card.name}
        </Text>
        <Text style={[s.small, { color: item.unsure ? colors.warn : colors.muted }]}>
          {item.unsure ? doubtLabel(item.unsure) : `${item.card.number} · Change ›`}
          {item.binderId !== binderId ? ` · ${binders.find((b) => b.id === item.binderId)?.name ?? ''}` : ''}
        </Text>
      </Pressable>
      <Pressable
        onPress={() => toggleFoil(item)}
        hitSlop={6}
        accessibilityRole="switch"
        accessibilityState={{ checked: item.foil }}
        accessibilityLabel={`${item.card.name} is foil`}
        style={[s.foilPill, item.foil && s.foilPillOn]}
      >
        <Text style={[s.foilTxt, item.foil && { color: '#1a1300' }]}>★ Foil</Text>
      </Pressable>
      <Pressable
        hitSlop={10}
        accessibilityLabel={`Add another ${item.card.name}`}
        onPress={() => {
          addToCollection(item.card.id, 1, item.foil, item.binderId);
          setSession((prev) => prev.map((x) => (x === item ? { ...x, count: x.count + 1 } : x)));
        }}
      >
        <Text style={[s.step, { color: colors.good }]}>+</Text>
      </Pressable>
      <Pressable
        hitSlop={10}
        accessibilityLabel={`Remove one ${item.card.name}`}
        onPress={() => {
          addToCollection(item.card.id, -1, item.foil, item.binderId);
          setSession((prev) => prev.map((x) => (x === item ? { ...x, count: x.count - 1 } : x)).filter((x) => x.count > 0));
        }}
      >
        <Text style={[s.step, { color: colors.bad }]}>−</Text>
      </Pressable>
    </View>
  );

  const sessionCount = session.reduce((a, s) => a + s.count, 0);
  const sessionValue = session.reduce((a, s) => a + s.count * (s.card.marketPrice ?? 0), 0);

  return (
    <View style={ui.screen}>
      {/* animateShutter off: the default fades the preview to black on every capture,
          which flashes the screen each scan interval. */}
      {focused && (
        <CameraView
          ref={camera}
          style={StyleSheet.absoluteFill}
          facing="back"
          // expo-camera: 'off' = continuous autofocus; 'on' = focus once and lock (tap to refocus).
          autofocus={focusMode}
          animateShutter={false}
          // Full 12 MP photos every scan stall the preview; 1080p is plenty to read the card number.
          pictureSize={SCAN_PICTURE_SIZE}
        />
      )}
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <View style={s.topBar}>
          <Pressable
            onPress={() => setPickingBinder(true)}
            style={[s.toggle, { maxWidth: 200 }]}
            accessibilityLabel={`Scanning into ${binderName}. Change binder`}
          >
            <Text style={s.toggleTxt} numberOfLines={1}>
              📁 {binderName} ▾
            </Text>
          </Pressable>
          <Pressable onPress={() => router.push('/scan-history')} style={s.toggle} accessibilityLabel="Scan history">
            <Text style={s.toggleTxt}>🕘 History</Text>
          </Pressable>
          <Pressable onPress={() => setScanning((v) => !v)} style={s.toggle}>
            <Text style={[s.toggleTxt, { color: scanning ? colors.good : colors.warn }]}>{scanning ? '● Scanning' : '❚❚ Paused'}</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setAuto(!auto);
              setPending(null);
              setGuide('idle', IDLE_GUIDE.label);
              setStatus(auto ? 'Auto-add off: scans go to a review list first.' : `Auto-add on: scans go straight into ${binderName}.`);
            }}
            style={s.toggle}
            accessibilityRole="switch"
            accessibilityState={{ checked: auto }}
            accessibilityLabel="Auto-add scanned cards"
          >
            <Text style={s.toggleTxt}>
              Auto-add <Text style={{ color: auto ? colors.good : colors.muted }}>{auto ? 'On' : 'Off'}</Text>
            </Text>
          </Pressable>
        </View>

        {notice ? (
          // Centered over the camera so it's easy to read while scanning.
          <View pointerEvents="box-none" style={s.noticeWrap}>
            <Pressable onPress={() => setNotice(null)} style={s.notice} accessibilityRole="alert" accessibilityLiveRegion="polite">
              <Text style={s.noticeTitle}>{notice.title}</Text>
              <Text style={s.noticeBody}>{notice.body}</Text>
              <Text style={[s.noticeBody, { opacity: 0.6, marginTop: 4 }]}>Tap to dismiss</Text>
            </Pressable>
          </View>
        ) : null}
        {/* Card-shaped guide, sized to fit the space left between the controls and the panel. */}
        <Pressable style={s.guideArea} onLayout={(e) => setGuideArea(e.nativeEvent.layout)} onPress={refocus} accessibilityLabel="Tap to refocus the camera">
          {guideSize ? (
            <>
              <View style={[s.guide, guideSize, { borderColor: GUIDE_COLORS[guide.kind] }, guide.kind !== 'idle' && s.guideActive]} />
              <View style={[s.guideLabel, { borderColor: GUIDE_COLORS[guide.kind] }]}>
                <Text style={[s.guideLabelTxt, { color: GUIDE_COLORS[guide.kind] }]} numberOfLines={1}>
                  {focusMode === 'on' ? 'Focusing…' : scanning || guide.kind === 'pick' ? guide.label : 'Paused'}
                </Text>
              </View>
            </>
          ) : null}
        </Pressable>

        <View style={s.panel}>
          {offline ? (
            <View style={s.offline}>
              <Text style={s.offlineTxt}>
                📴 Offline scanning: matching against cards saved on your phone. Online lookups return {resetLabel()}.
              </Text>
            </View>
          ) : null}
          <Text style={s.status} numberOfLines={2} /* fixed 2 lines so the panel height stays put */>
            {status}
          </Text>

          {pending ? (
            <View style={{ gap: 8 }}>
              <FlatList
                horizontal
                data={pending.matches}
                keyExtractor={(c) => c.id}
                contentContainerStyle={{ gap: 10 }}
                renderItem={({ item }) => (
                  <Pressable onPress={() => (commit(item, pending.number), setScanning(true))} style={{ width: 92 }}>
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
              <Button
                title="None of these"
                kind="ghost"
                onPress={() => {
                  held.current = holdFor(pending.matches, pending.number); // don't ask again for this card
                  setPending(null);
                  setStatus('Skipped. Waiting for the next card…');
                  setGuide('idle', IDLE_GUIDE.label);
                  setScanning(true);
                }}
              />
            </View>
          ) : !auto ? (
            <ScanReview onAdded={setStatus} extra={!scanning ? <Button title="Scan now" kind="ghost" onPress={() => scanOnce(true)} /> : null} />
          ) : (
            <>
              {/* One fixed-height row, so the panel (and the card outline above it) never changes size. */}
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable onPress={() => setSessionOpen(true)} style={({ pressed }) => [s.listBtn, pressed && { opacity: 0.7 }]} accessibilityRole="button">
                  <Text style={s.listBtnTxt} numberOfLines={1}>
                    📋 Scanned Cards
                  </Text>
                  <Text style={[s.small, { color: colors.muted }]} numberOfLines={1}>
                    {sessionCount} card{sessionCount === 1 ? '' : 's'} · <Text style={{ color: colors.good }}>{formatPrice(sessionValue)}</Text>
                  </Text>
                </Pressable>
                {!scanning ? <Button title="Scan now" onPress={() => scanOnce(true)} /> : null}
              </View>
            </>
          )}
        </View>
      </SafeAreaView>
      <Modal visible={sessionOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setSessionOpen(false)}>
        <SafeAreaView style={[ui.screen, { padding: 16 }]} edges={['top', 'bottom']}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
            <Text style={[ui.h2, { flex: 1 }]}>Scanned Cards</Text>
            <Pressable onPress={() => setSessionOpen(false)} hitSlop={10}>
              <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 16 }}>Done</Text>
            </Pressable>
          </View>
          <Text style={[ui.muted, { marginBottom: 10 }]}>
            {sessionCount} cards · {formatPrice(sessionValue)} · added to your collection as you scanned. This list clears when you leave the Scan tab; past scans are in History.
          </Text>
          <FlatList
            data={session}
            keyExtractor={sessionKey}
            renderItem={renderSessionRow}
            ListEmptyComponent={<Text style={ui.empty}>Nothing scanned yet this time.</Text>}
          />
        </SafeAreaView>
        {/* Inside the session modal: iOS shows a modal over another only from within it. */}
        <CardChooser
          currentId={choosingRow?.card.id}
          optionIds={choosingRow?.optionIds}
          onPick={(id) => choosingRow && swapRow(choosingRow, id)}
          onClose={() => setChoosingRow(null)}
        />
      </Modal>
      <BinderPicker
        visible={pickingBinder}
        title="Scan cards into…"
        selectedId={binderId}
        onPick={(id) => {
          setScanBinder(id);
          setPickingBinder(false);
        }}
        onClose={() => setPickingBinder(false)}
      />
    </View>
  );
}

const s = StyleSheet.create({
  guideArea: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  guide: { borderWidth: 2, borderRadius: 14 },
  guideActive: { borderWidth: 4 },
  guideLabel: { marginTop: 8, backgroundColor: 'rgba(0,0,0,0.7)', borderRadius: 14, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 5, maxWidth: '92%' },
  guideLabelTxt: { fontWeight: '700', fontSize: 13 },
  step: { fontWeight: '800', fontSize: 18, paddingHorizontal: 8 },
  topBar: { flexDirection: 'row', gap: 8, padding: 12, flexWrap: 'wrap' },
  toggle: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 20, paddingHorizontal: 14, height: 40 },
  foilPill: { borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3, marginLeft: 8 },
  foilPillOn: { backgroundColor: colors.warn, borderColor: colors.warn },
  foilTxt: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  toggleTxt: { color: '#fff', fontWeight: '600' },
  panel: { backgroundColor: 'rgba(15,17,21,0.94)', padding: 14, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  status: { color: colors.text, fontWeight: '600', marginBottom: 10, height: 40 },
  listBtn: { flex: 1, backgroundColor: colors.surface2, borderRadius: 10, paddingHorizontal: 12, justifyContent: 'center', height: 46 },
  listBtnTxt: { color: colors.text, fontWeight: '700' },
  noticeWrap: { ...StyleSheet.absoluteFillObject, zIndex: 10, justifyContent: 'center', paddingHorizontal: 24 },
  notice: {
    backgroundColor: 'rgba(20,22,28,0.96)',
    borderColor: colors.warn,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
  },
  noticeTitle: { color: colors.warn, fontWeight: '800', fontSize: 15, marginBottom: 4 },
  noticeBody: { color: colors.text, fontSize: 13, lineHeight: 18 },
  offline: { backgroundColor: 'rgba(244,183,64,0.15)', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, marginBottom: 8 },
  offlineTxt: { color: colors.warn, fontSize: 12, fontWeight: '600' },
  small: { color: colors.text, fontSize: 12 },
  sessRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 5, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  sessName: { color: colors.text, fontWeight: '600' },
});
