import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { seriesList } from '../deck/catalog';
import { applyFilter, ART_TYPES, availableOptions, CardFilter, changedCount, filterOptions, GENERATED_VALUES, listDefault, RowAccess, SortKey, SORTS } from '../filters';
import { useStore } from '../store/useStore';
import { colors, themed } from '../theme';
import { Button, Chip, LayoutToggle, styles as ui } from './ui';

/** Filter groups and sorts a list can leave out of its sheet. */
export type Hideable = 'colors' | 'sets' | 'energy' | 'generated' | 'ap' | 'types' | 'raid' | 'triggers' | 'rarities' | 'art' | SortKey;
const LIST_GROUPS = ['colors', 'sets', 'energy', 'generated', 'ap', 'types', 'triggers', 'rarities', 'art'] as const;

/**
 * For browsing lists (every printing unless Regular Only is on): Art Type only applies to
 * printings, so it's hidden (and ignored) while the list shows regular printings only.
 */
export function usePrintingsHide(list: string, hide: Hideable[] = []): Hideable[] {
  const regularOnly = useStore((s) => s.listFilters[list]?.regularOnly ?? listDefault(list).regularOnly);
  return useMemo(() => (regularOnly ? [...hide, 'art'] : hide), [regularOnly, hide.join()]);
}

/** A list's remembered filters and sort (see store listFilters). */
export function useListFilter(list: string, hide: Hideable[] = []): CardFilter {
  const saved = useStore((s) => s.listFilters[list]);
  return useMemo(() => {
    const f = { ...listDefault(list), ...saved };
    // Older saves: "Alt Art ★" is now ★ / ★★ / ★★★; keep only today's art types.
    f.art = f.art.filter((v) => ART_TYPES.includes(v));
    // Older saves: Raid was on/off (true = Raid Cards Only).
    if (typeof f.raid === 'boolean') f.raid = f.raid ? 'only' : null;
    // Older saves used "+" alone for Energy Produced; keep only today's options (1, 1+, 2…).
    f.generated = f.generated.filter((v) => GENERATED_VALUES.includes(v));
    // A sort this list doesn't offer (e.g. Name for Action Points) falls back to its first one.
    if (hide.includes(f.sort)) f.sort = SORTS.find((x) => !hide.includes(x.key))?.key ?? 'name';
    // Groups this list doesn't show don't filter it either (e.g. a saved Art Type while showing regular printings only).
    for (const g of LIST_GROUPS) if (hide.includes(g)) f[g] = [];
    if (hide.includes('raid')) f.raid = null;
    return f;
  }, [saved, hide.join()]);
}

/** Filter and sort a list's rows with its remembered choices. hide: the same as its ListControls. */
export function useFilteredRows<T>(list: string, rows: T[], access: RowAccess<T>, hide: Hideable[] = []): T[] {
  const filter = useListFilter(list, hide);
  return useMemo(() => applyFilter(rows, filter, access), [rows, filter]);
}

/**
 * The buttons above a card list: Filter (with how many filters are on) and the List/Grid switch.
 * Filter opens a sheet with every filter and the sort; changes apply right away.
 *
 * rows/access: the list's cards before filtering (to offer only values they have, and count
 * results). hide: filter groups or sorts that don't fit this list (e.g. 'sets' on a set's page).
 */
export function ListControls<T>({
  list,
  rows,
  access,
  hide = [],
  printingsToggle,
}: {
  list: string;
  rows: T[];
  access: RowAccess<T>;
  hide?: Hideable[];
  /** Browsing lists: offer Regular Only / All Printings at the top of the sheet. */
  printingsToggle?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const filter = useListFilter(list, hide);
  const n = changedCount(filter, list);
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        hitSlop={8}
        style={({ pressed }) => [ui.layoutBtn, pressed && { opacity: 0.6 }]}
        accessibilityRole="button"
        accessibilityLabel={n ? `Filter and sort, ${n} filter${n === 1 ? '' : 's'} on` : 'Filter and sort'}
      >
        <Ionicons name={n ? 'funnel' : 'funnel-outline'} size={20} color={colors.accent} />
        {n ? (
          <View style={s.count}>
            <Text style={s.countTxt}>{n}</Text>
          </View>
        ) : null}
      </Pressable>
      <LayoutToggle />
      {open ? <FilterSheet list={list} rows={rows} access={access} hide={hide} printingsToggle={printingsToggle} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function FilterSheet<T>({
  list,
  rows,
  access,
  hide,
  printingsToggle,
  onClose,
}: {
  list: string;
  rows: T[];
  access: RowAccess<T>;
  hide: Hideable[];
  printingsToggle?: boolean;
  onClose: () => void;
}) {
  const filter = useListFilter(list, hide);
  const setListFilter = useStore((s) => s.setListFilter);
  const cardCache = useStore((s) => s.cardCache);
  const options = useMemo(() => filterOptions(rows, access), [rows]);
  const shownCount = useMemo(() => applyFilter(rows, filter, access).length, [rows, filter]);
  // Options that would leave no cards with the other filters as they are get grayed out.
  const available = useMemo(() => availableOptions(rows, filter, access), [rows, filter]);
  const setNames = useMemo(() => new Map(seriesList(cardCache).map((x) => [x.code, x.name])), [cardCache]);
  const set = (patch: Partial<CardFilter>) => setListFilter(list, patch);

  /** Turn one option of a group on or off. */
  const flip = (key: (typeof LIST_GROUPS)[number], value: string) => {
    const cur = filter[key];
    set({ [key]: cur.includes(value) ? cur.filter((x) => x !== value) : [...cur, value] });
  };
  const group = (title: string, key: Parameters<typeof flip>[0], values: string[], label: (v: string) => string = (v) => v) =>
    values.length && !hide.includes(key) ? (
      <View style={{ gap: 8 }}>
        <Text style={s.label}>{title}</Text>
        <View style={s.chips}>
          {values.map((v) => (
            <Chip key={v} label={label(v)} active={filter[key].includes(v)} disabled={!filter[key].includes(v) && !available[key].has(v)} onPress={() => flip(key, v)} />
          ))}
        </View>
      </View>
    ) : null;

  const sorts = SORTS.filter((x) => !hide.includes(x.key));
  const sort = sorts.find((x) => x.key === filter.sort) ?? sorts[0];
  // The sort's two directions, in its usual order first.
  const usual = sort.desc ? sort.high : sort.low;
  const flipped = sort.desc ? sort.low : sort.high;

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={[ui.screen, { padding: 16, gap: 8 }]} edges={['top', 'bottom']}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={[ui.h2, { flex: 1 }]}>Filter And Sort</Text>
          <Pressable onPress={onClose} hitSlop={10}>
            <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 16 }}>Done</Text>
          </Pressable>
        </View>
        <Text style={ui.muted}>Pick any number of options. A card needs one option from each group you use. Crossed-out options would show no cards.</Text>
        <ScrollView contentContainerStyle={{ gap: 18, paddingVertical: 12 }}>
          {printingsToggle ? (
            <View style={{ gap: 8 }}>
              <Text style={s.label}>Printings</Text>
              <Text style={ui.muted}>All Printings lists every alternate printing too (filter them with Art Type below). Regular Only lists each card once; tap a card to see its alternate printings.</Text>
              <View style={s.chips}>
                <Chip label="All Printings" active={!filter.regularOnly} onPress={() => set({ regularOnly: false })} />
                <Chip label="Regular Only" active={filter.regularOnly} onPress={() => set({ regularOnly: true, art: [] })} />
              </View>
            </View>
          ) : null}
          <View style={{ gap: 8 }}>
            <Text style={s.label}>Sort By</Text>
            <View style={s.chips}>
              {sorts.map((x) => (
                <Chip key={x.key} label={x.label} active={sort.key === x.key} onPress={() => set({ sort: x.key as SortKey, reverse: false })} />
              ))}
            </View>
            <View style={s.chips}>
              <Chip label={usual} active={!filter.reverse} onPress={() => set({ reverse: false })} />
              <Chip label={flipped} active={filter.reverse} onPress={() => set({ reverse: true })} />
            </View>
          </View>
          {group('Set', 'sets', options.sets, (v) => setNames.get(v) ?? v)}
          {group('Color', 'colors', options.colors)}
          {group('Card Type', 'types', options.types)}
          {options.raid && !hide.includes('raid') ? (
            <View style={{ gap: 8 }}>
              <Text style={s.label}>Raid</Text>
              <View style={s.chips}>
                {/* One or the other (or neither); tapping the one that's on turns it off. */}
                <Chip label="Raid Cards Only" active={filter.raid === 'only'} disabled={filter.raid !== 'only' && !available.raid} onPress={() => set({ raid: filter.raid === 'only' ? null : 'only' })} />
                <Chip label="Non-Raid Cards Only" active={filter.raid === 'none'} disabled={filter.raid !== 'none' && !available.nonRaid} onPress={() => set({ raid: filter.raid === 'none' ? null : 'none' })} />
              </View>
            </View>
          ) : null}
          {group('Trigger', 'triggers', options.triggers)}
          {group('Energy Cost', 'energy', options.energy)}
          {group('AP Cost', 'ap', options.ap)}
          {group('Energy Produced', 'generated', options.generated)}
          {group('Rarity', 'rarities', options.rarities)}
          {group('Art Type', 'art', options.art)}
        </ScrollView>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button title="Clear Filters" kind="ghost" onPress={() => setListFilter(list, null)} disabled={!changedCount(filter, list)} />
          <Button title={`Show ${shownCount} Card${shownCount === 1 ? '' : 's'}`} onPress={onClose} style={{ flex: 1 }} />
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const s = themed(() => StyleSheet.create({
  label: { color: colors.text, fontWeight: '700', fontSize: 15 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 },
  count: {
    position: 'absolute',
    top: 4,
    right: 4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countTxt: { color: colors.onAccent, fontSize: 10, fontWeight: '800' },
}));
