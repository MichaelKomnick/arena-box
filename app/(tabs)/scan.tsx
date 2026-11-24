import { Ionicons } from '@expo/vector-icons';
import TextRecognition from '@react-native-ml-kit/text-recognition';
import { useIsFocused } from '@react-navigation/native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as FileSystem from 'expo-file-system';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { catalogComplete } from '../../src/catalog/sync';
import { BinderPicker } from '../../src/components/BinderPicker';
import { ScanReview } from '../../src/components/ScanReview';
import { Button, CardImage, CardRow, CardRowGroup, cardRows, LayoutToggle, styles as ui, useCardLayout } from '../../src/components/ui';
import { identifyFromText, ScanResult } from '../../src/scan/identify';
import { cleanOcrText, readCardNumbers, shortNumber } from '../../src/scan/parse';
import { log, logError } from '../../src/log';
import { recordAs, useStore } from '../../src/store/useStore';
import { colors, copiesValue, formatPrice, priceText, marketValueText, themed, withAlpha } from '../../src/theme';
import type { Card, Doubt } from '../../src/types';
import { pickPrinting, printingLabel } from '../../src/scan/printings';
import { Crop, hasDifferentArt, matchArt } from '../../src/scan/art';
import { CardEditor, doubtLabel, hasFoilPrinting, ScanEdit } from '../../src/components/ScanReview';

const SCAN_INTERVAL_MS = 1200;
const SCAN_PICTURE_SIZE = '1920x1080';
/** What the card outline shows: its color says what the scanner is doing right now. */
type GuideKind = 'idle' | 'reading' | 'found' | 'pick';
/** Read when drawn (not when the file loads), so they follow the theme. */
const GUIDE_COLORS: Record<GuideKind, string> = {
  idle: 'rgba(255,255,255,0.75)',
  get reading() {
    return colors.warn;
  },
  get found() {
    return colors.good;
  },
  get pick() {
    return colors.warn;
  },
};
const IDLE_GUIDE = { kind: 'idle' as GuideKind, label: 'Place a card in the frame' };
const PAUSED_LABEL = 'Scanning is paused. Unpause it to continue scanning cards.';

/** Quick extra reads of the number before asking which same-name card it is. */
const AMBIGUOUS_RETRIES = 4;
/** While a card is in view but not matched yet, try again this soon instead of waiting the full interval. */
const RETRY_MS = 150;

/** Width / height of a Union Arena card. */
const CARD_RATIO = 0.716;
/**
 * After a card is added (or skipped), the scanner "holds" it: seeing the same card
 * again is assumed to be that card still in view (or shown again), not another copy.
 * It's released only when a *different* card is recognized; blank or blurry frames
 * don't release it. Extra copies: + in Scanned Cards.
 */
interface Held {
  numbers: Set<string>; // short numbers, e.g. "CGH-1-001"
  ids: Set<string>;
  name: string;
  /** Skipped with "None Of These", so it was never listed; still don't ask again. */
  skipped?: boolean;
}

/** Whether the held card still has a row in Scanned Cards (review list, or this session's list). */
function heldStillListed(h: Held, auto: boolean, session: Scanned[]): boolean {
  if (h.skipped) return true;
  if (auto) return session.some((x) => h.ids.has(x.scannedId) || h.ids.has(x.card.id));
  return useStore.getState().scanQueue.some((q) => h.ids.has(q.cardId) || q.optionIds.some((id) => h.ids.has(id)));
}

function holdFor(cards: Card[], number?: string): Held {
  const numbers = new Set(cards.map((c) => shortNumber(c.number)).filter(Boolean));
  if (number) numbers.add(shortNumber(number));
  return { numbers, ids: new Set(cards.map((c) => c.id)), name: cards[0]?.name ?? 'This card' };
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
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
  /** The card the scan first matched, kept if the row is changed to another printing. */
  scannedId: string;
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
  // Card data still downloading (first launch, or offline before the first download).
  const syncStatus = useStore((s) => s.syncStatus);
  useStore((s) => s.catalogSourceAt); // re-render when the catalog finishes
  const catalogReady = catalogComplete();
  const logScan = useStore((s) => s.logScan);
  const [scanning, setScanning] = useState(true);
  const layout = useCardLayout();
  const [status, setStatus] = useState('Point the camera at a card. Keep the card number (bottom left) in view.');
  const [pending, setPending] = useState<ScanResult | null>(null);
  const [session, setSession] = useState<Scanned[]>([]);
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const [sessionOpen, setSessionOpen] = useState(false);
  /** A menu from the review list (list, editor, binder picker) is open. */
  const [reviewMenu, setReviewMenu] = useState(false);
  /** Session row whose card/printing is being changed. */
  const [choosingRow, setChoosingRow] = useState<Scanned | null>(null);
  /** Reads in a row where several same-name cards matched (see AMBIGUOUS_RETRIES). */
  const ambiguousReads = useRef(0);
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
  const [guideArea, setGuideArea] = useState<{ width: number; height: number } | null>(null);
  /** Where the screen and the card outline are, in window points, to crop the photo to the outline. */
  const rootRef = useRef<View>(null);
  const guideRef = useRef<View>(null);
  const frame = useRef<{ root: Rect; guide: Rect } | null>(null);
  const measureFrame = useCallback(() => {
    rootRef.current?.measureInWindow((rx, ry, rw, rh) =>
      guideRef.current?.measureInWindow((gx, gy, gw, gh) => {
        if (rw && gw) frame.current = { root: { x: rx, y: ry, w: rw, h: rh }, guide: { x: gx, y: gy, w: gw, h: gh } };
      })
    );
  }, []);
  /**
   * The outline's area in photo pixels. The preview fills the screen ("cover"), so the photo
   * is scaled up and centered behind it; undo that to find which pixels were inside the outline.
   */
  const cropToOutline = useCallback((pw: number, ph: number): Crop => {
    const f = frame.current!;
    const scale = Math.max(f.root.w / pw, f.root.h / ph);
    const offX = (pw * scale - f.root.w) / 2;
    const offY = (ph * scale - f.root.h) / 2;
    const x = Math.max(0, (f.guide.x - f.root.x + offX) / scale);
    const y = Math.max(0, (f.guide.y - f.root.y + offY) / scale);
    return { originX: Math.round(x), originY: Math.round(y), width: Math.round(Math.min(pw - x, f.guide.w / scale)), height: Math.round(Math.min(ph - y, f.guide.h / scale)) };
  }, []);
  const guideSize = guideArea
    ? (() => {
        // Leave room under the outline for its status label.
        const width = Math.min(guideArea.width * 0.72, (guideArea.height - 80) * CARD_RATIO);
        return width > 40 ? { width, height: width / CARD_RATIO } : null;
      })()
    : null;

  const commit = useCallback(
    (card: Card, number?: string, doubt?: { optionIds: string[]; unsure: Doubt }) => {
      recordAs('scan', () => addToCollection(card.id, 1, false, binderId), `scan:${binderId}`);
      logScan({ cardId: card.id, binderId });
      held.current = holdFor([card], number);
      setSession((prev) => {
        // Only back-to-back scans of the same card share a row (see queueCard).
        const top = prev[0];
        if (top && top.card.id === card.id && !top.foil && top.binderId === binderId) {
          return [{ ...top, count: top.count + 1, at: Date.now(), optionIds: doubt?.optionIds ?? top.optionIds, unsure: top.unsure ?? doubt?.unsure }, ...prev.slice(1)];
        }
        return [{ card, count: 1, foil: false, binderId, at: Date.now(), scannedId: card.id, ...doubt }, ...prev];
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

  /**
   * Change n copies of a scanned row to another card or printing, moving them in the
   * collection. Changed copies get their own row; the rest stay as they were.
   */
  const splitRow = useCallback(
    (item: Scanned, e: ScanEdit) => {
      const card = useStore.getState().cardCache[e.cardId];
      const same = e.cardId === item.card.id && e.foil === item.foil;
      if (!card || same) return setSession((prev) => prev.map((x) => (x === item ? { ...x, unsure: undefined } : x)));
      const n = Math.min(e.n, item.count);
      recordAs(
        'scan',
        () => {
          addToCollection(item.card.id, -n, item.foil, item.binderId);
          addToCollection(card.id, n, e.foil, item.binderId);
        },
        `scan:${item.binderId}`
      );
      setSession((prev) => {
        const i = prev.indexOf(item);
        if (i < 0) return prev;
        const changed: Scanned = { ...item, card, foil: e.foil, count: n, unsure: undefined, at: Date.now() };
        const next = [...prev];
        if (n >= item.count) next[i] = changed;
        else next.splice(i, 1, { ...item, count: item.count - n }, changed);
        return next;
      });
    },
    [addToCollection]
  );

  /**
   * Add (Auto-Add on) or queue (off) a scanned card. options: the other printings it could be;
   * doubt: mark the row to check (a printing the camera can't tell apart, e.g. a box topper).
   */
  const accept = useCallback(
    (card: Card, number: string | undefined, options: Card[], doubt?: Doubt) => {
      const optionIds = options.map((c) => c.id);
      if (auto) {
        commit(card, number, doubt ? { optionIds, unsure: doubt } : undefined);
      } else {
        queueCard(card.id, optionIds, doubt);
        logScan({ cardId: card.id, queued: true });
        setStatus(doubt ? `Queued ${card.name}. Other printings exist; check it in Scanned Cards.` : `Queued ${card.name}. Waiting for the next card…`);
        setGuide('found', `✓ ${card.name}${doubt ? ' (check in Scanned Cards)' : ''} · swap in the next card`);
      }
      // Hold every printing it could be, so the same card left in view isn't added again.
      held.current = holdFor(doubt ? options : [card], number);
    },
    [auto, commit, queueCard, logScan, setGuide]
  );

  /**
   * The held card's number (or text) is in view again: is it actually a different printing, by
   * its artwork (regular Rem 020 then Rem 020 SR★)? Only when the printings' art differs and the
   * photo clearly matches one the held card isn't. On any doubt or failure: no (still held).
   */
  const otherPrintingByArt = useCallback(
    async (h: Held, printings: Card[], uri: string) => {
      if (!frame.current || !hasDifferentArt(printings)) return false;
      try {
        const art = await matchArt(uri, cropToOutline, printings);
        return !!art.sure && !art.sure.some((c) => h.ids.has(c.id));
      } catch {
        return false;
      }
    },
    [cropToOutline]
  );

  /** Returns true when a card is in view but not matched yet, so the next attempt should come right away. */
  const scanOnce = useCallback(async (): Promise<boolean> => {
    if (busy.current || !camera.current) return false;
    busy.current = true;
    let uri: string | undefined;
    try {
      const photo = await camera.current.takePictureAsync({ quality: 0.7, skipProcessing: true, shutterSound: false });
      uri = photo?.uri;
      if (!uri) return false;
      const ocr = await TextRecognition.recognize(uri);
      // Accents and the UNION ARENA logo removed (see cleanOcrText).
      const text = cleanOcrText(ocr.text);
      const sawText = ocr.text.trim().length > 0;
      const numbers = readCardNumbers(text).map(shortNumber);
      // The held card was removed from Scanned Cards: forget it, so scanning it again adds it again.
      if (held.current && !heldStillListed(held.current, auto, sessionRef.current)) held.current = null;
      const h = held.current;
      const showHeld = (hh: Held) => {
        if (hh.skipped) {
          // Skipped with "None Of These": nothing was added, so don't say it was.
          setGuide('idle', 'Skipped · lift the card off to scan it again');
          setStatus('You skipped this card. Lift it out of view to scan it again, or show the next card.');
          return;
        }
        setGuide('found', `✓ ${hh.name} already added · show the next card`);
        setStatus(`Same card as the last scan. To add another copy, use + in Scanned Cards.`);
      };
      if (h) {
        const sameNumber = numbers.find((n) => h.numbers.has(n));
        if (sameNumber) {
          // Same number as the last scan: unless the art shows a different printing, it's the held card.
          const otherPrinting = await otherPrintingByArt(h, useStore.getState().findCachedByNumber(sameNumber), uri);
          if (!otherPrinting) {
            showHeld(h);
            return false;
          }
        }
        // A different card (number, or printing by its art): the user moved on.
        if (numbers.length) held.current = null;
      }

      if (!held.current) setGuide(sawText ? 'reading' : 'idle', sawText ? 'Reading… keep the card number (bottom left) in view' : IDLE_GUIDE.label);
      const result = await identifyFromText(text);
      if (result.matches.length) log('scan', `read ${result.source}:`, [...new Set(result.matches.map((c) => c.number))].slice(0, 4).join(', '));

      if (h && held.current) {
        // No clean number read this time. A partly-read number pointing at a
        // different card means the user moved on (same name, different card).
        const otherCard = result.source === 'hint' && !result.matches.some((c) => h.ids.has(c.id));
        if (otherCard) {
          held.current = null;
        } else if (result.matches.some((c) => h.ids.has(c.id))) {
          // Matches that include the held card. If they're all the same card (one number,
          // maybe several printings), it's the held card still in view. If they're same-name
          // cards that only the number tells apart (Rem 012 vs Rem 048, identical text), this
          // could be the next card: keep reading until the number is legible.
          if (new Set(result.matches.map((c) => shortNumber(c.number))).size === 1) {
            // Same card by its text; a different printing by its art is the next card.
            if (await otherPrintingByArt(h, result.matches, uri)) {
              held.current = null;
            } else {
              showHeld(h);
              return false;
            }
          } else {
            setGuide('reading', 'Reading the card number… hold steady');
            setStatus('Several cards share this name and text; reading the number to tell which one.');
            return true;
          }
        } else if (result.matches.length) {
          // Recognized a different card: the user moved on.
          held.current = null;
        } else if (!sawText) {
          // Blank frame (card lifted, or between cards). An added card stays held, so it isn't
          // added twice; a skipped one is let go, so lifting it and putting it back retries it.
          if (h.skipped) held.current = null;
          setGuide('idle', 'Ready for the next card');
          return false;
        }
        // Otherwise text but no match yet: keep reading below; still holding the last card.
      }

      // No match yet: keep trying for as long as a card is in view (no attempt limit; the
      // catalog is on the phone, so retries cost nothing). Blurry frames often misread, then a
      // sharp one matches.
      if (!result.matches.length) {
        if (!sawText) ambiguousReads.current = 0; // card taken away
        setGuide(sawText ? 'reading' : 'idle', sawText ? 'Reading… hold steady, or tap to refocus' : IDLE_GUIDE.label);
        setStatus(
          !sawText
            ? 'Point the camera at a card. Keep the card number (bottom left) in view.'
            : !catalogReady
              ? 'Reading the card… card data is still downloading, so it may not be recognized yet.'
              : 'Reading the card… keep the whole card inside the frame.'
        );
        return sawText; // a card is in view: try again right away
      }
      // Same number, several printings (regular, box topper, promo…): take the likely one
      // and flag it when the scan can't rule the others out. A name-only match with several
      // results is a different kind of doubt (they may be different cards).
      const byName = result.source === 'name' && result.matches.length > 1;
      // Same-name cards the text can't separate: give the number a few more quick reads to
      // come into focus before asking (this isn't a give-up limit; it only delays the question).
      if (byName && ++ambiguousReads.current < AMBIGUOUS_RETRIES) {
        setGuide('reading', 'Reading the card number… hold steady');
        setStatus('Several cards share this name; reading the number to tell which one.');
        return true;
      }
      ambiguousReads.current = 0;
      // Alt arts (SR / SR★ / SR★★…) share number and text: compare the photo's artwork.
      let candidates = result.matches;
      let artOrder: Card[] | undefined;
      if (!byName && frame.current && hasDifferentArt(candidates)) {
        try {
          const art = await matchArt(uri, cropToOutline, candidates);
          if (art.sure) candidates = art.sure;
          else artOrder = art.ordered;
        } catch {
          // Art comparison is a bonus: on any failure, fall back to the printing picker.
        }
      }
      const picked = byName ? { ordered: candidates, unsure: false, readable: false } : pickPrinting(candidates, text);
      // Not sure from the art: still show the closest art first as the best guess.
      const ordered = artOrder ? [...picked.ordered].sort((a, b) => artOrder!.indexOf(a) - artOrder!.indexOf(b)) : picked.ordered;
      const { unsure: printingDoubt, readable } = picked;
      const [first] = ordered;

      // Ask right away (scanning pauses) when the doubt can be settled by looking at the card:
      // which card it is, or which promo / stamped version. Otherwise a doubt would only show up
      // in Scanned Cards, possibly hundreds of cards later. Box toppers differ only in foil, which
      // the camera can't see: those keep the regular card and just get marked. Action Points that
      // come in regular and foil ("(Foil)" printings, often worth far more) are asked, though.
      const foilChoice = !byName && printingDoubt && ordered.some((c) => c.id.endsWith('-foil'));
      if (byName || (printingDoubt && readable) || foilChoice) {
        log('scan', 'asked which', byName ? 'card' : foilChoice ? 'regular or foil' : 'printing', ordered.slice(0, 4).map((c) => `${c.number} ${c.rarity ?? ''}`).join(', '));
        setPending({ ...result, matches: ordered });
        setGuide('pick', byName ? 'Which card is this? Pick below' : foilChoice ? 'Regular or foil? Pick below' : 'Which printing is this? Pick below');
        setScanning(false);
        setStatus(
          byName
            ? 'Several cards match. Pick the right one.'
            : foilChoice
              ? 'This card comes in regular and foil. Pick the one you have.'
              : 'Several printings match. Check the stamp, then pick.'
        );
        return false;
      }
      log('scan', 'matched', first.number, first.rarity ?? '', printingDoubt ? '(printing unsure)' : '');
      accept(first, result.number, ordered, printingDoubt ? 'printing' : undefined);
    } catch (e: any) {
      setGuide('reading', 'Scan error, trying again');
      setStatus(`Scan error: ${e?.message ?? e}`);
      logError('scan', e);
    } finally {
      if (uri) FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
      busy.current = false;
    }
    return false;
  }, [accept, catalogReady, setGuide]);

  // Leaving the Scan tab ends the session; past scans stay in Scan history.
  useEffect(() => {
    if (focused) return;
    setSession([]);
    held.current = null;
    setGuideState(IDLE_GUIDE);
    setStatus('Point the camera at a card. Keep the card number (bottom left) in view.');
  }, [focused]);

  const menuOpen = sessionOpen || pickingBinder || reviewMenu || !!choosingRow;

  // Scan loop: one attempt at a time. While a card is in view but not matched yet,
  // the next attempt starts right away; otherwise wait the normal interval.
  useEffect(() => {
    // No scanning while a menu covers the camera: it would keep adding cards unseen.
    if (!focused || !scanning || !permission?.granted || menuOpen) return;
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
  }, [focused, scanning, permission?.granted, scanOnce, menuOpen]);

  if (!permission) return <View style={ui.screen} />;
  if (!permission.granted)
    return (
      <SafeAreaView style={[ui.screen, { justifyContent: 'center', padding: 24, gap: 16 }]}>
        <Text style={[ui.h2, { textAlign: 'center' }]}>Camera access is needed to scan cards.</Text>
        <Button title="Allow Camera" onPress={requestPermission} />
      </SafeAreaView>
    );

  const sessionKey = (x: Scanned) => `${x.binderId}:${x.card.id}${x.foil ? 'f' : ''}`;
  // Same layout as every card list (CardRow), like the review list's rows: tap to change the card or printing.
  const renderSessionRow = ({ item }: { item: Scanned }) => (
    <CardRow
      card={item.card}
      onPress={() => setChoosingRow(item)}
      badge={item.unsure ? '⚠' : undefined} // Grid shows no text, so flag cards to check here too
      detail={
        <Text style={[s.small, { color: item.unsure ? colors.warn : colors.accent }]}>
          {item.unsure ? doubtLabel(item.unsure, hasFoilPrinting(item.card.id, useStore.getState().cardCache)) : `${printingLabel(item.card)} · Change ›`}
          {item.binderId !== binderId ? ` · ${binders.find((b) => b.id === item.binderId)?.name ?? ''}` : ''}
        </Text>
      }
      right={
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Pressable
            hitSlop={8}
            accessibilityLabel={`Remove one ${item.card.name}`}
            onPress={() => {
              recordAs('scan', () => addToCollection(item.card.id, -1, item.foil, item.binderId), `scan:${item.binderId}`);
              setSession((prev) => prev.map((x) => (x === item ? { ...x, count: x.count - 1 } : x)).filter((x) => x.count > 0));
            }}
          >
            <Text style={[s.step, { color: colors.bad }]}>−</Text>
          </Pressable>
          <Text style={s.count}>{item.count}</Text>
          <Pressable
            hitSlop={8}
            accessibilityLabel={`Add another ${item.card.name}`}
            onPress={() => {
              recordAs('scan', () => addToCollection(item.card.id, 1, item.foil, item.binderId), `scan:${item.binderId}`);
              setSession((prev) => prev.map((x) => (x === item ? { ...x, count: x.count + 1 } : x)));
            }}
          >
            <Text style={[s.step, { color: colors.good }]}>+</Text>
          </Pressable>
        </View>
      }
    />
  );

  const sessionCount = session.reduce((a, s) => a + s.count, 0);
  const sessionValue = session.reduce((a, s) => a + (s.foil ? copiesValue(s.card, 0, s.count) : copiesValue(s.card, s.count)), 0);

  return (
    <View style={ui.screen} ref={rootRef} onLayout={measureFrame}>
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
            style={s.toggle}
            accessibilityLabel={`Scanning into ${binderName}. Change binder`}
          >
            <Ionicons name="folder-open-outline" size={16} color="#fff" style={{ marginRight: 6 }} />
            <Text style={s.toggleTxt}>{binderName} ▾</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/scan-history')} style={s.toggle} accessibilityLabel="Scan history">
            <Ionicons name="time-outline" size={16} color="#fff" style={{ marginRight: 6 }} />
            <Text style={s.toggleTxt}>History</Text>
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
              Auto-Add <Text style={{ color: auto ? colors.good : colors.muted }}>{auto ? 'On' : 'Off'}</Text>
            </Text>
          </Pressable>
        </View>

        {/* Card-shaped guide, sized to fit the space left between the controls and the panel. */}
        <Pressable style={s.guideArea} onLayout={(e) => setGuideArea(e.nativeEvent.layout)} onPress={refocus} accessibilityLabel="Tap to refocus the camera">
          {guideSize ? (
            <>
              <View
                ref={guideRef}
                onLayout={measureFrame}
                style={[s.guide, guideSize, { borderColor: GUIDE_COLORS[guide.kind] }, guide.kind !== 'idle' && s.guideActive]}
              />
              <View style={[s.guideLabel, { borderColor: GUIDE_COLORS[guide.kind] }]}>
                <Text style={[s.guideLabelTxt, { color: GUIDE_COLORS[guide.kind] }]}>
                  {/* Paused: say so here (nothing else on screen changes). A pending printing question stays. */}
                  {focusMode === 'on' ? 'Focusing…' : scanning || guide.kind === 'pick' ? guide.label : PAUSED_LABEL}
                </Text>
              </View>
            </>
          ) : null}
        </Pressable>

        <View style={s.panel}>
          {!catalogReady ? (
            <View style={s.offline}>
              <Text style={s.offlineTxt}>
                ⏳ {syncStatus.running ? syncStatus.message ?? 'Downloading card data…' : 'Card data needs to download before scanning. Connect to the internet.'}
              </Text>
            </View>
          ) : null}
          <Text style={s.status}>
            {status}
          </Text>

          {pending ? (
            <View style={{ gap: 8 }}>
              <FlatList
                horizontal
                data={pending.matches}
                keyExtractor={(c) => c.id}
                contentContainerStyle={{ gap: 10 }}
                renderItem={({ item, index }) => (
                  <Pressable onPress={() => (accept(item, pending.number, pending.matches), setPending(null), setScanning(true))} style={{ width: 92 }}>
                    <CardImage card={item} width={92} />
                    {index === 0 ? <Text style={[s.small, { color: colors.good, fontWeight: '700' }]}>Best guess</Text> : null}
                    <Text style={s.small}>{item.name}</Text>
                    <Text style={[s.small, { color: colors.warn, fontWeight: '700' }]}>{printingLabel(item)}</Text>
                    <Text style={[s.small, { color: colors.muted }]}>
                      {item.rarity} · {priceText(item.marketPrice)}
                    </Text>
                  </Pressable>
                )}
              />
              <Button
                title="None Of These"
                kind="ghost"
                onPress={() => {
                  held.current = { ...holdFor(pending.matches, pending.number), skipped: true }; // don't ask again for this card
                  setPending(null);
                  setStatus('Skipped. Waiting for the next card…');
                  setGuide('idle', IDLE_GUIDE.label);
                  setScanning(true);
                }}
              />
            </View>
          ) : !auto ? (
            <ScanReview onAdded={setStatus} onMenuChange={setReviewMenu} />
          ) : (
            <>
              {/* One fixed-height row, so the panel (and the card outline above it) never changes size. */}
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable onPress={() => setSessionOpen(true)} style={({ pressed }) => [s.listBtn, pressed && { opacity: 0.7 }]} accessibilityRole="button">
                  <Text style={s.listBtnTxt}>
                    📋 Scanned Cards
                  </Text>
                  <Text style={[s.small, { color: colors.muted }]}>
                    {sessionCount} card{sessionCount === 1 ? '' : 's'} · <Text style={{ color: colors.good }}>{marketValueText(sessionValue)}</Text>
                  </Text>
                </Pressable>
              </View>
            </>
          )}
        </View>
      </SafeAreaView>
      <Modal visible={sessionOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setSessionOpen(false)}>
        <SafeAreaView style={[ui.screen, { padding: 16 }]} edges={['top', 'bottom']}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
            <Text style={[ui.h2, { flex: 1 }]}>Scanned Cards</Text>
            <LayoutToggle />
            <Pressable onPress={() => setSessionOpen(false)} hitSlop={10} style={{ marginLeft: 12 }}>
              <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 16 }}>Done</Text>
            </Pressable>
          </View>
          <Text style={[ui.muted, { marginBottom: 10 }]}>
            {sessionCount} cards · {marketValueText(sessionValue)} · added to your collection as you scanned. This list clears when you leave the Scan tab; past scans are in History.
          </Text>
          <FlatList
            data={cardRows(session, layout)}
            keyExtractor={(row) => row.map(sessionKey).join('|')}
            renderItem={({ item: row }) => <CardRowGroup items={row} render={(item) => renderSessionRow({ item })} />}
            style={{ marginHorizontal: -16 }} // cards span the sheet's full width, like other lists
            ListEmptyComponent={<Text style={ui.empty}>Nothing scanned yet this time.</Text>}
          />
        </SafeAreaView>
        {/* Inside the session modal: iOS shows a modal over another only from within it. */}
        <CardEditor
          currentId={choosingRow?.card.id}
          optionIds={choosingRow?.optionIds}
          count={choosingRow?.count}
          foil={choosingRow?.foil}
          onApply={(e) => choosingRow && splitRow(choosingRow, e)}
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

const s = themed(() => StyleSheet.create({
  guideArea: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  guide: { borderWidth: 2, borderRadius: 14 },
  guideActive: { borderWidth: 4 },
  guideLabel: { marginTop: 8, backgroundColor: 'rgba(0,0,0,0.7)', borderRadius: 14, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 5, maxWidth: '92%' },
  guideLabelTxt: { fontWeight: '700', fontSize: 13, textAlign: 'center' },
  step: { fontWeight: '800', fontSize: 18, paddingHorizontal: 8 },
  topBar: { flexDirection: 'row', gap: 8, padding: 12, flexWrap: 'wrap' },
  toggle: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8, minHeight: 40, flexShrink: 1 },
  toggleTxt: { color: '#fff', fontWeight: '600' },
  panel: { backgroundColor: withAlpha(colors.bg, 0.94), padding: 14, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  // minHeight (not height) keeps the panel steady for short messages but lets long ones wrap.
  status: { color: colors.text, fontWeight: '600', marginBottom: 10, minHeight: 40 },
  listBtn: { flex: 1, backgroundColor: colors.surface2, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6, justifyContent: 'center', minHeight: 46 },
  listBtnTxt: { color: colors.text, fontWeight: '700' },
  offline: { backgroundColor: 'rgba(244,183,64,0.15)', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, marginBottom: 8 },
  offlineTxt: { color: colors.warn, fontSize: 12, fontWeight: '600' },
  small: { color: colors.text, fontSize: 12 },
  count: { color: colors.text, fontWeight: '700', minWidth: 18, textAlign: 'center' },
}));
