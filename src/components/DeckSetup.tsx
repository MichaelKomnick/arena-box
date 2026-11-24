import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLOR_SWATCH, seriesList } from '../deck/catalog';
import { useStore } from '../store/useStore';
import { colors, themed } from '../theme';
import { Button, Input, styles as ui } from './ui';

export interface DeckSetupValue {
  name: string;
  series: string;
  colors: string[];
}

/**
 * Form for a new deck, or for changing a deck's set and colors: a name, one set (series),
 * and any of that set's colors. One color is the usual convention, but more are allowed.
 */
export function DeckSetup({
  visible,
  mode,
  initial,
  onSubmit,
  onClose,
}: {
  visible: boolean;
  mode: 'create' | 'edit';
  initial?: Partial<DeckSetupValue>;
  onSubmit: (value: DeckSetupValue) => void;
  onClose: () => void;
}) {
  const cardCache = useStore((s) => s.cardCache);
  const decksCount = useStore((s) => s.decks.length);
  const allSeries = useMemo(() => seriesList(cardCache), [cardCache]);
  const [name, setName] = useState('');
  const [series, setSeries] = useState<string | undefined>();
  const [picked, setPicked] = useState<string[]>([]);
  const [filter, setFilter] = useState('');

  // Start from the deck's current setup each time the form opens.
  useEffect(() => {
    if (!visible) return;
    setName(initial?.name ?? '');
    setSeries(initial?.series);
    setPicked(initial?.colors ?? []);
    setFilter('');
  }, [visible]);

  const chosen = allSeries.find((s) => s.code === series);
  const shown = useMemo(() => {
    const t = filter.trim().toLowerCase();
    return t ? allSeries.filter((s) => s.name.toLowerCase().includes(t) || s.code.toLowerCase().includes(t)) : allSeries;
  }, [allSeries, filter]);

  function chooseSeries(code: string) {
    setSeries(code);
    // Keep only colors the new set has.
    const available = allSeries.find((s) => s.code === code)?.colors ?? [];
    setPicked((p) => p.filter((c) => available.includes(c)));
  }

  const toggleColor = (c: string) => setPicked((p) => (p.includes(c) ? p.filter((x) => x !== c) : [...p, c]));
  const ready = !!series && picked.length > 0;

  function submit() {
    if (!ready) return;
    onSubmit({ name: name.trim() || `Deck ${decksCount + 1}`, series: series!, colors: picked });
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={[ui.screen, { padding: 16, gap: 12 }]} edges={['top', 'bottom']}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={[ui.h2, { flex: 1 }]}>{mode === 'create' ? 'New Deck' : 'Set And Colors'}</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Text style={{ color: colors.muted, fontWeight: '600' }}>Cancel</Text>
            </Pressable>
          </View>

          {mode === 'create' ? (
            <Input value={name} onChangeText={setName} placeholder={`Deck name (e.g. Blue Rem, or Deck ${decksCount + 1})`} returnKeyType="done" />
          ) : null}

          <Text style={s.label}>Set</Text>
          {chosen ? (
            <Pressable onPress={() => setSeries(undefined)} style={s.chosen} accessibilityHint="Choose a different set">
              <Text style={[ui.name, { flex: 1 }]}>{chosen.name}</Text>
              <Text style={ui.muted}>{chosen.code} · Change</Text>
            </Pressable>
          ) : (
            <View style={{ flex: 1, gap: 8 }}>
              <Input clearable value={filter} onChangeText={setFilter} placeholder="Search sets (e.g. Re:Zero, CGH)" autoCorrect={false} />
              <FlatList
                data={shown}
                keyExtractor={(x) => x.code}
                keyboardShouldPersistTaps="handled"
                renderItem={({ item }) => (
                  <Pressable onPress={() => chooseSeries(item.code)} style={({ pressed }) => [ui.row, pressed && { backgroundColor: colors.surface2 }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={ui.name}>{item.name}</Text>
                      <Text style={ui.muted}>
                        {item.code} · {item.cardCount} cards
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 4 }}>
                      {item.colors.map((c) => (
                        <View key={c} style={[s.dot, { backgroundColor: COLOR_SWATCH[c] }]} />
                      ))}
                    </View>
                  </Pressable>
                )}
                ListEmptyComponent={<Text style={ui.empty}>No sets found. Card data may still be downloading.</Text>}
              />
            </View>
          )}

          {chosen ? (
            <>
              <Text style={s.label}>Colors</Text>
              <Text style={ui.muted}>Most decks use one color, but you can pick as many as you like.</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {chosen.colors.map((c) => {
                  const on = picked.includes(c);
                  return (
                    <Pressable
                      key={c}
                      onPress={() => toggleColor(c)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      style={[s.chip, { borderColor: COLOR_SWATCH[c] }, on && { backgroundColor: COLOR_SWATCH[c] }]}
                    >
                      <Text style={[s.chipTxt, on && { color: colors.onAccent }]}>
                        {on ? '✓ ' : ''}
                        {c}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <View style={{ flex: 1 }} />
            </>
          ) : null}

          <Button
            title={mode === 'create' ? 'Create Deck' : 'Save'}
            onPress={submit}
            disabled={!ready}
          />
          {!ready ? <Text style={[ui.muted, { textAlign: 'center' }]}>{!series ? 'Pick a set.' : 'Pick at least one color.'}</Text> : null}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const s = themed(() => StyleSheet.create({
  label: { color: colors.text, fontWeight: '700', fontSize: 15 },
  chosen: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.surface, borderRadius: 12, padding: 14 },
  dot: { width: 14, height: 14, borderRadius: 7 },
  chip: { borderWidth: 2, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8 },
  chipTxt: { color: colors.text, fontWeight: '700' },
}));
