/**
 * Filtering and sorting in card lists: the Filter button and its sheet, and the hooks that apply
 * what's chosen. The rules themselves are in src/filters.ts.
 *
 * Each kind of list ('search', 'set', 'binders', 'addCards', 'deck'…) has its own choices, kept in
 * the store (listFilters) until the app restarts.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { printingRows, seriesList } from '../deck/catalog';
import { applyFilter, availableOptions, CardFilter, changedCount, FilterGroup, filterOptions, GROUPS, listDefault, offersSort, RowAccess, SortKey, SORTS } from '../filters';
import { useStore } from '../store/useStore';
import { plural } from '../textFormat';
import { colors, themed } from '../theme';
import type { Card } from '../types';
import { Modal } from './Modal';
import { Button, Chip, LayoutToggle, SheetHeader, styles as ui } from './ui';

/** Filter groups and sorts a list can leave out of its sheet. */
export type Hideable = FilterGroup | 'raid' | SortKey;

/** A list's remembered filters and sort (see store listFilters). */
function useListFilter(list: string, hide: Hideable[] = []): CardFilter {
  const saved = useStore((s) => s.listFilters[list]);
  return useMemo(() => {
    const f = { ...listDefault(list), ...saved };
    // A sort this list doesn't offer (e.g. Name for Action Points) falls back to its first one.
    if (hide.includes(f.sort)) f.sort = SORTS.find((x) => !hide.includes(x.key))?.key ?? 'name';
    // Groups this list doesn't show don't filter it either (e.g. a saved Art Type while showing regular printings only).
    for (const g of GROUPS) if (hide.includes(g)) f[g] = [];
    if (hide.includes('raid')) f.raid = null;
    return f;
  }, [saved, hide.join()]);
}

/** Filter and sort a list's rows with its remembered choices. hide: the same as its ListControls. */
export function useFilteredRows<T>(list: string, rows: T[], access: RowAccess<T>, hide: Hideable[] = []): T[] {
  const filter = useListFilter(list, hide);
  return useMemo(() => applyFilter(rows, filter, access), [rows, filter]);
}

/** A browsing list's row: the card shown, and every printing of it. */
interface PrintingRow {
  card: Card;
  printings: Card[];
}
/** How the filters read a browsing row. */
const PRINTING_ACCESS: RowAccess<PrintingRow> = { card: (r) => r.card };

/**
 * Everything a browsing list (Search, a set, Add Action Points) needs: its rows (every printing, or
 * one per card with Regular Only on), filtered and sorted. Art Type only applies to printings, so
 * it's hidden and ignored while the list shows regular printings only.
 *
 * controls: pass on to ListControls. altCount: how many other printings to mention under a card.
 */
export function usePrintingRows(list: string, cards: Card[], hidden: Hideable[] = []) {
  const { hide, regularOnly } = usePrintingsChoice(list, hidden);
  const filter = useListFilter(list, hide);
  const rows = useMemo(() => printingRows(cards, !regularOnly), [cards, regularOnly]);
  const shown = useMemo(() => applyFilter(rows, filter, PRINTING_ACCESS).map((r) => r.card), [rows, filter]);
  const printingCount = useMemo(() => new Map(rows.map((r) => [r.card.id, r.printings.length])), [rows]);
  return {
    filter,
    rows,
    shown,
    regularOnly,
    altCount: (card: Card) => (regularOnly ? (printingCount.get(card.id) ?? 1) - 1 : 0),
    controls: { list, rows, access: PRINTING_ACCESS, hide, printingsToggle: true },
  };
}

/** Whether a list shows regular printings only, and what that leaves out of its sheet. */
export function usePrintingsChoice(list: string, hidden: Hideable[] = []) {
  const regularOnly = useStore((s) => s.listFilters[list]?.regularOnly ?? listDefault(list).regularOnly);
  const hide = useMemo((): Hideable[] => (regularOnly ? [...hidden, 'art'] : hidden), [regularOnly, hidden.join()]);
  return { regularOnly, hide };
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
        accessibilityLabel={n ? `Filter and sort, ${plural(n, 'filter')} on` : 'Filter and sort'}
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

/** The sheet itself: printings, sort, then each group of options. Changes apply right away. */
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
  const flip = (key: FilterGroup, value: string) => {
    const cur = filter[key];
    set({ [key]: cur.includes(value) ? cur.filter((x) => x !== value) : [...cur, value] });
  };
  /** A group's heading and options (nothing when it has none or this list hides it). */
  const group = (title: string, key: FilterGroup, values: string[], label: (v: string) => string = (v) => v) =>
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

  const sorts = SORTS.filter((x) => !hide.includes(x.key) && offersSort(x.key, access));
  const sort = sorts.find((x) => x.key === filter.sort) ?? sorts[0];
  // The sort's two directions, in its usual order first.
  const usual = sort.desc ? sort.high : sort.low;
  const flipped = sort.desc ? sort.low : sort.high;

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={[ui.screen, { padding: 16, gap: 8 }]} edges={['top', 'bottom']}>
        <SheetHeader title="Filter And Sort" close="Done" onClose={onClose} />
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
                <Chip key={x.key} label={x.label} active={sort.key === x.key} onPress={() => set({ sort: x.key, reverse: false })} />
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
          <Button title={`Show ${plural(shownCount, 'Card')}`} onPress={onClose} style={{ flex: 1 }} />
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
