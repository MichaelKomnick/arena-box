/**
 * The list on the Binders, Decks and Lists screens: folders (each opens and closes in place) with
 * what's in them, then everything not in a folder (no heading for those: the indent shows it).
 * All three screens use this, so organizing works the same everywhere:
 * - The pinned row: the screen's New button, Import (an .arenabox file or a CSV: share/transfer.ts),
 *   and Organize. Organizing, the row is New Folder and Done: drag the ≡ handles to reorder, into
 *   and out of folders (a "Not In A Folder" heading shows then, below the last folder).
 *   The row stays above the list (it doesn't scroll), so reaching Done can't drag a row by accident.
 * - Holding a row: Move To Folder and Organize, then the item's own settings (Change Name, Delete…);
 *   for a folder, Rename Folder, Organize and Delete Folder.
 * The order and folders are saved in the store (see store/arrange.ts).
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, PressableProps, StyleProp, Text, View, ViewStyle } from 'react-native';
import DraggableFlatList, { RenderItemParams } from 'react-native-draggable-flatlist';
import { afterDrag, arrangementOf, layout, moveItem, ordered, Row } from '../store/arrange';
import { useStore } from '../store/useStore';
import { plural } from '../textFormat';
import { colors } from '../theme';
import type { Folder, FolderKind, Placed } from '../types';
import { MenuButton, showMenu } from './AppMenu';
import { PickerSheet } from './BinderPicker';
import { NamePrompt } from './NamePrompt';
import { pickImport } from '../share/transfer';
import { Button, styles } from './ui';

/** A binder, deck or list. */
type Item = Placed & { id: string; name: string };

/** A row as drawn: the rows arrange.ts knows, plus a note in an open, empty folder. */
type Drawn<T> = { type: 'folder'; id: string; folder: Folder; count: number; open: boolean } | { type: 'item'; id: string; folderId?: string; item: T } | { type: 'loose' } | { type: 'empty'; folderId: string };

/** Indent for what's inside a folder. */
const INDENT = 28;
/**
 * A button in the pinned row: as wide as its label on one line, growing to fill the row. When
 * they don't all fit (a small phone, larger text), the row wraps instead of breaking words.
 */
const TOOL = { flexGrow: 1, flexShrink: 0, paddingHorizontal: 12 };

/** A tappable row on these screens (also the fixed rows, like All cards), so they all look alike. */
export function ListRow({ style, children, ...props }: Omit<PressableProps, 'style' | 'children'> & { style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  return (
    <Pressable {...props} style={({ pressed }) => [styles.row, { paddingVertical: 14, backgroundColor: colors.bg }, style, pressed && { backgroundColor: colors.surface2 }]}>
      {children}
    </Pressable>
  );
}

export function OrganizedList<T extends Item>({
  kind,
  items,
  noun,
  renderItem,
  onOpen,
  menu,
  newItem,
  fixed,
  footer,
  empty,
}: {
  kind: FolderKind;
  items: T[];
  /** "deck": for "3 decks", "Move "Rem" To A Folder"… */
  noun: string;
  /** A row's contents (icon, name, details); the row itself is drawn here. */
  renderItem: (item: T) => React.ReactNode;
  onOpen: (item: T) => void;
  /** Holding an item: its settings menu (see ItemSettings), with Move To Folder and Organize first. */
  menu: (item: T, extra: MenuButton[]) => void;
  /** The screen's New button ("New Deck"), first in the pinned row with Import and Organize. */
  newItem: { label: string; onPress: () => void };
  /** What always comes first and can't be moved (All cards, the Missing lists); it scrolls with the list. */
  fixed?: React.ReactElement;
  footer?: React.ReactElement;
  /** Shown when there's nothing at all. */
  empty?: React.ReactElement;
}) {
  const folders = useStore((s) => s.folders);
  const closed = useStore((s) => s.closedFolders);
  const { arrange, createFolder, renameFolder, deleteFolder, toggleFolder } = useStore.getState();
  const [organizing, setOrganizing] = useState(false);
  /** Open dialogs: naming a new folder, renaming one, picking a folder for an item. */
  const [naming, setNaming] = useState<{ folder?: Folder } | null>(null);
  const [moving, setMoving] = useState<T | null>(null);

  const rows = useMemo(() => {
    const { folders: fs, inFolder, loose } = layout(items, folders, kind);
    const out: Drawn<T>[] = [];
    for (const f of fs) {
      const inside = inFolder.get(f.id)!;
      const open = !closed.includes(f.id);
      out.push({ type: 'folder', id: f.id, folder: f, count: inside.length, open });
      if (!open) continue;
      for (const x of inside) out.push({ type: 'item', id: x.id, folderId: f.id, item: x });
      if (!inside.length) out.push({ type: 'empty', folderId: f.id });
    }
    // The "Not In A Folder" heading only while organizing: there it's where a folder ends, so
    // dragging below it takes an item out of the folder. Otherwise the indent says it.
    if (fs.length && organizing) out.push({ type: 'loose' });
    for (const x of loose) out.push({ type: 'item', id: x.id, item: x });
    return out;
  }, [items, folders, closed, kind, organizing]);

  const kindFolders = useMemo(() => ordered(folders.filter((f) => f.kind === kind)), [folders, kind]);
  const current = () => arrangementOf(items, folders, kind);

  function onDragEnd(data: Drawn<T>[], to: number) {
    const moved = data[to];
    // The notes in empty folders aren't part of the order.
    const structural = data.filter((r) => r.type !== 'empty') as Row[];
    const at = structural.indexOf(moved as Row);
    if (at >= 0) arrange(kind, afterDrag(current(), structural, at));
  }

  const itemMenu = (item: T) =>
    menu(item, [
      { text: 'Move To Folder', onPress: () => setMoving(item) },
      { text: 'Organize', onPress: () => setOrganizing(true) },
    ]);

  function folderMenu(folder: Folder) {
    showMenu(folder.name, undefined, [
      { text: 'Rename Folder', onPress: () => setNaming({ folder }) },
      { text: 'Organize', onPress: () => setOrganizing(true) },
      {
        text: 'Delete Folder',
        style: 'destructive',
        onPress: () =>
          showMenu(`Delete "${folder.name}"?`, `Only the folder is deleted. The ${noun}s in it stay, outside any folder.`, [
            { text: 'Delete Folder', style: 'destructive', onPress: () => deleteFolder(folder.id) },
            { text: 'Cancel', style: 'cancel' },
          ]),
      },
      { text: 'Cancel', style: 'cancel' },
    ], { named: true });
  }

  /** The drag handle, while organizing. */
  const handle = (drag: () => void, label: string) => (
    <Pressable onPressIn={drag} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Drag to move ${label}`} style={{ paddingLeft: 12, paddingVertical: 6 }}>
      <Ionicons name="reorder-three" size={28} color={colors.muted} />
    </Pressable>
  );

  function renderRow({ item: row, drag, isActive }: RenderItemParams<Drawn<T>>) {
    const lifted = isActive ? { backgroundColor: colors.surface2, opacity: 0.95 } : null;
    if (row.type === 'loose')
      return (
        <View style={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6, backgroundColor: colors.bg }}>
          <Text style={[styles.muted, { fontWeight: '700' }]}>Not In A Folder</Text>
        </View>
      );
    if (row.type === 'empty')
      return (
        <Text style={[styles.muted, { paddingLeft: 16 + INDENT, paddingRight: 16, paddingVertical: 10 }]}>
          {organizing ? `Empty. Drag a ${noun} here.` : `Empty. Hold a ${noun} and pick Move To Folder, or tap Organize.`}
        </Text>
      );
    if (row.type === 'folder')
      return (
        <ListRow onPress={() => toggleFolder(row.id)} onLongPress={organizing ? drag : () => folderMenu(row.folder)} accessibilityRole="button" accessibilityState={{ expanded: row.open }} style={lifted}>
          <Ionicons name={row.open ? 'chevron-down' : 'chevron-forward'} size={18} color={colors.muted} style={{ width: 20 }} />
          <Ionicons name={row.open ? 'folder-open' : 'folder'} size={24} color={colors.accent} style={{ marginRight: 12, width: 28, textAlign: 'center' }} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.name, { fontWeight: '700' }]}>{row.folder.name}</Text>
            <Text style={styles.muted}>{plural(row.count, noun)}</Text>
          </View>
          {organizing ? handle(drag, row.folder.name) : null}
        </ListRow>
      );
    return (
      <ListRow onPress={organizing ? undefined : () => onOpen(row.item)} onLongPress={organizing ? drag : () => itemMenu(row.item)} style={[row.folderId ? { paddingLeft: 16 + INDENT } : null, lifted]}>
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>{renderItem(row.item)}</View>
        {organizing ? handle(drag, row.item.name) : null}
      </ListRow>
    );
  }

  const tools = (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 12, paddingTop: 12, paddingBottom: 8 }}>
      {/* Organizing: New Folder and Done. Otherwise: New, Import and Organize. */}
      {organizing ? (
        <Button title="New Folder" kind="ghost" onPress={() => setNaming({})} style={TOOL} />
      ) : (
        <>
          <Button title={newItem.label} kind="ghost" onPress={newItem.onPress} style={TOOL} />
          <Button title="Import" kind="ghost" onPress={() => void pickImport(kind)} style={TOOL} />
        </>
      )}
      <Button title={organizing ? 'Done' : 'Organize'} kind={organizing ? 'primary' : 'ghost'} onPress={() => setOrganizing(!organizing)} style={TOOL} />
    </View>
  );

  return (
    <>
      {/* Kept above the list, not scrolled with it: reaching Done never means dragging past rows. */}
      {tools}
      {organizing ? <Text style={[styles.muted, { paddingHorizontal: 16, paddingBottom: 8 }]}>Drag the ≡ handles to reorder. Drop a {noun} under a folder to put it in. Tap a folder to open or close it.</Text> : null}
      <DraggableFlatList
        data={rows}
        keyExtractor={(r) => (r.type === 'item' || r.type === 'folder' ? `${r.type}:${r.id}` : r.type === 'empty' ? `empty:${r.folderId}` : 'loose')}
        renderItem={renderRow}
        onDragEnd={({ data, to }) => onDragEnd(data, to)}
        containerStyle={{ flex: 1 }}
        ListHeaderComponent={fixed}
        ListFooterComponent={
          <>
            {!rows.length ? empty : null}
            {footer}
          </>
        }
      />
      <NamePrompt
        visible={!!naming}
        title={naming?.folder ? 'Rename Folder' : 'New Folder'}
        placeholder={kind === 'deck' ? 'e.g. Backpack A' : 'e.g. Fullmetal Alchemist'}
        confirmLabel={naming?.folder ? 'Save' : 'Create'}
        initial={naming?.folder?.name ?? ''}
        onSubmit={(name) => {
          if (naming?.folder) renameFolder(naming.folder.id, name);
          else createFolder(kind, name);
          setNaming(null);
        }}
        onClose={() => setNaming(null)}
      />
      <PickerSheet
        visible={!!moving}
        title={moving ? `Move "${moving.name}" To` : ''}
        items={[...kindFolders.map((f) => ({ id: f.id, name: f.name })), { id: '', name: 'Not In A Folder' }]}
        selectedId={moving ? (moving.folderId && kindFolders.some((f) => f.id === moving.folderId) ? moving.folderId : '') : undefined}
        onPick={(id) => {
          if (moving) arrange(kind, moveItem(current(), moving.id, id || undefined));
          setMoving(null);
        }}
        onClose={() => setMoving(null)}
        newLabel="Folder"
        newPlaceholder={kind === 'deck' ? 'e.g. Backpack A' : 'e.g. Fullmetal Alchemist'}
        onCreate={(name) => createFolder(kind, name)}
        unlimited
      />
    </>
  );
}
