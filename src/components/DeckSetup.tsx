import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, Keyboard, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLOR_SWATCH, seriesList } from '../deck/catalog';
import { useStore } from '../store/useStore';
import { colors, themed } from '../theme';
import { Modal } from './Modal';
import { searchSets, SetRow } from './SetRow';
import { Button, Input, SheetHeader, styles as ui } from './ui';

/** What the form is filled in with. */
interface DeckSetupValue {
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
  const shown = useMemo(() => searchSets(allSeries, filter), [allSeries, filter]);

  function chooseSeries(code: string) {
    // Put the keyboard away, so it can't cover the button at the bottom.
    Keyboard.dismiss();
    setSeries(code);
    // Keep only colors the new set has.
    const available = allSeries.find((s) => s.code === code)?.colors ?? [];
    setPicked((p) => p.filter((c) => available.includes(c)));
  }

  const toggleColor = (c: string) => {
    Keyboard.dismiss();
    setPicked((p) => (p.includes(c) ? p.filter((x) => x !== c) : [...p, c]));
  };
  const ready = !!series && picked.length > 0;
  const nameInput = (
    <Input value={name} onChangeText={setName} placeholder={`Deck name (e.g. Blue Rem, or Deck ${decksCount + 1})`} returnKeyType="done" />
  );

  function submit() {
    if (!ready) return;
    onSubmit({ name: name.trim() || `Deck ${decksCount + 1}`, series: series!, colors: picked });
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={[ui.screen, { paddingTop: 16, gap: 12 }]} edges={['top', 'bottom']}>
        <View style={{ paddingHorizontal: 16 }}>
          <SheetHeader title={mode === 'create' ? 'New Deck' : 'Set And Colors'} onClose={onClose} />
        </View>

        {chosen ? (
          // One scrolling form with the button right under the colors. It scrolls when it doesn't
          // fit (a small phone, an iPad held sideways, larger text), and iOS keeps it clear of the
          // keyboard wherever the sheet sits on screen.
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ padding: 16, paddingTop: 0, gap: 12 }}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            automaticallyAdjustKeyboardInsets
          >
            {mode === 'create' ? nameInput : null}
            <Text style={s.label}>Set</Text>
            <Pressable onPress={() => setSeries(undefined)} style={s.chosen} accessibilityHint="Choose a different set">
              <Text style={[ui.name, { flex: 1 }]}>{chosen.name}</Text>
              <Text style={ui.muted}>{chosen.code} · Change</Text>
            </Pressable>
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
            <View style={{ marginTop: 12, gap: 8 }}>
              <Button title={mode === 'create' ? 'Create Deck' : 'Save'} onPress={submit} disabled={!ready} />
              {/* Always takes its line, so nothing shifts once a color is picked. */}
              <Text style={[ui.muted, { textAlign: 'center' }]}>{ready ? ' ' : 'Pick at least one color.'}</Text>
            </View>
          </ScrollView>
        ) : (
          // Step one: pick a set. The button shows up with the colors once a set is chosen.
          <View style={{ flex: 1, gap: 12, paddingHorizontal: 16 }}>
            {mode === 'create' ? nameInput : null}
            <Text style={s.label}>Set</Text>
            <Input clearable value={filter} onChangeText={setFilter} placeholder="Search sets (e.g. Re:Zero, CGH)" autoCorrect={false} />
            <FlatList
              data={shown}
              keyExtractor={(x) => x.code}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              automaticallyAdjustKeyboardInsets
              renderItem={({ item }) => <SetRow set={item} onPress={() => chooseSeries(item.code)} />}
              ListEmptyComponent={<Text style={ui.empty}>No sets found. Card data may still be downloading.</Text>}
            />
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const s = themed(() => StyleSheet.create({
  label: { color: colors.text, fontWeight: '700', fontSize: 15 },
  chosen: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.surface, borderRadius: 12, padding: 14 },
  chip: { borderWidth: 2, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8 },
  chipTxt: { color: colors.text, fontWeight: '700' },
}));
