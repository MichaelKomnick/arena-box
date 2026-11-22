import { Image } from 'expo-image';
import React, { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';
import { DETAIL_LABELS, detailText } from '../catalog/sync';
import { printingLabel } from '../scan/printings';
import { useStore } from '../store/useStore';
import { colors, formatPrice } from '../theme';
import { BackHeader } from './BackHeader';
import { tidyText } from '../textFormat';

/** Which card the full-screen viewer shows (not saved). */
const useViewer = create<{ cardId: string | null }>(() => ({ cardId: null }));

/** Open the full-screen viewer for a card (tap on any card picture). */
export const showCard = (cardId: string) => useViewer.setState({ cardId });

/**
 * Full-screen card: the high-resolution picture (pinch to zoom) with the card's details and
 * effect text below, so the text is readable even when the picture is small or offline.
 * Mounted once at the app root.
 */
export function CardViewer() {
  const cardId = useViewer((s) => s.cardId);
  const card = useStore((s) => (cardId ? s.cardCache[cardId] : undefined));
  const { width, height } = useWindowDimensions();
  // Read here (outside the Modal): a react-native Modal doesn't get safe-area insets itself.
  const insets = useSafeAreaInsets();
  const [failed, setFailed] = useState(false);
  const close = () => {
    useViewer.setState({ cardId: null });
    setFailed(false);
  };
  if (!card) return null;

  const w = Math.min(width - 32, (height * 0.62) / 1.4);
  const uri = card.imageUrl?.replace('_200w', '_in_1000x1000');
  const attrs = Object.entries(card.attributes ?? {}).filter(([k, v]) => v != null && v !== '' && k in DETAIL_LABELS);

  return (
    <Modal visible animationType="fade" onRequestClose={close} presentationStyle="fullScreen">
      <View style={[s.screen, { paddingBottom: insets.bottom }]}>
        <BackHeader title={card.name} onBack={close} insetTop={insets.top} />
        <ScrollView contentContainerStyle={{ padding: 16, alignItems: 'center', gap: 12 }}>
          {/* Pinch to zoom the picture (iOS scroll view zoom). */}
          {uri && !failed ? (
            <ScrollView maximumZoomScale={4} minimumZoomScale={1} centerContent showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false} style={{ width: w, height: w * 1.4 }}>
              <Image source={uri} style={{ width: w, height: w * 1.4, borderRadius: 10 }} contentFit="contain" transition={150} onError={() => setFailed(true)} />
            </ScrollView>
          ) : null}
          <View style={{ alignSelf: 'stretch', gap: 6 }}>
            <Text style={s.name}>{card.name}</Text>
            <Text style={s.muted}>
              {card.number} · {card.rarity ?? '—'} · {printingLabel(card)} · {formatPrice(card.marketPrice)}
            </Text>
            {failed || !uri ? <Text style={[s.muted, { color: colors.warn }]}>Picture unavailable (offline?). Card text below.</Text> : null}
            {attrs.map(([k, v]) => (
              <Text key={k} style={s.text}>
                <Text style={s.muted}>{DETAIL_LABELS[k]}: </Text>
                {tidyText(detailText(k, v))}
              </Text>
            ))}
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  name: { color: colors.text, fontSize: 20, fontWeight: '800' },
  muted: { color: colors.muted, fontSize: 13 },
  text: { color: colors.text, fontSize: 15, lineHeight: 21 },
});
