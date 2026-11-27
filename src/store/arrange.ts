/**
 * The order of binders, decks and lists on their screens, and the folders they're in. Pure
 * functions, so they can be tested without the app.
 *
 * Each binder, deck, list and folder has a `pos` (lower comes first) and each binder, deck and list
 * may have a `folderId`. A screen shows its folders first (each with what's in it), then whatever
 * isn't in a folder. Data saved before ordering existed has no `pos`: it keeps its old order.
 */
import type { Folder, FolderKind, Placed } from '../types';

/** Something that can be placed: a binder, deck or list. */
type Item = Placed & { id: string };

/** Where things go: folders in order, then each item in order with its folder. */
export interface Arrangement {
  folders: string[];
  items: { id: string; folderId?: string }[];
}

/** Things in their order (by pos; without one, by where they are in the array). */
export function ordered<T extends { pos?: number }>(list: T[]): T[] {
  return list
    .map((x, i) => ({ x, key: x.pos ?? i }))
    .sort((a, b) => a.key - b.key)
    .map((e) => e.x);
}

/** A pos that puts something new before everything in the list. */
export function topPos(list: { pos?: number }[]): number {
  return list.reduce((min, x, i) => Math.min(min, x.pos ?? i), 0) - 1;
}

/** One screen's folders and items, laid out: folders in order with their items, then the rest. */
export function layout<T extends Item>(items: T[], allFolders: Folder[], kind: FolderKind) {
  const folders = ordered(allFolders.filter((f) => f.kind === kind));
  const ids = new Set(folders.map((f) => f.id));
  const inFolder = new Map<string, T[]>(folders.map((f) => [f.id, []]));
  const loose: T[] = [];
  for (const x of ordered(items)) {
    if (x.folderId && ids.has(x.folderId)) inFolder.get(x.folderId)!.push(x);
    else loose.push(x);
  }
  return { folders, inFolder, loose };
}

/** Items in the order a screen shows them (folders' items first), for pickers and menus. */
export function inScreenOrder<T extends Item>(items: T[], folders: Folder[], kind: FolderKind): T[] {
  const { folders: fs, inFolder, loose } = layout(items, folders, kind);
  return [...fs.flatMap((f) => inFolder.get(f.id)!), ...loose];
}

/** A screen's arrangement as it is now. */
export function arrangementOf(items: Item[], folders: Folder[], kind: FolderKind): Arrangement {
  const { folders: fs, inFolder, loose } = layout(items, folders, kind);
  return {
    folders: fs.map((f) => f.id),
    items: [...fs.flatMap((f) => inFolder.get(f.id)!.map((x) => ({ id: x.id, folderId: f.id }))), ...loose.map((x) => ({ id: x.id }))],
  };
}

/**
 * Move an item into a folder (undefined: out of folders), before `beforeId` (an item in that
 * folder), or at the top of the folder when beforeId is unset.
 */
export function moveItem(a: Arrangement, id: string, folderId: string | undefined, beforeId?: string): Arrangement {
  const items = a.items.filter((x) => x.id !== id);
  const at = beforeId ? items.findIndex((x) => x.id === beforeId) : items.findIndex((x) => x.folderId === folderId);
  const moved = { id, ...(folderId ? { folderId } : {}) };
  if (at < 0) items.push(moved);
  else items.splice(at, 0, moved);
  return inScreenGroups({ ...a, items });
}

/**
 * Items grouped the way the screen shows them (each folder's in folder order, then the rest),
 * keeping their order within each group. Positions then match the screen, so arranging again
 * without changes changes nothing.
 */
function inScreenGroups(a: Arrangement): Arrangement {
  const rank = new Map(a.folders.map((id, i) => [id, i]));
  const group = (x: { folderId?: string }) => (x.folderId != null && rank.has(x.folderId) ? rank.get(x.folderId)! : a.folders.length);
  return { ...a, items: a.items.map((x, i) => ({ x, i })).sort((p, q) => group(p.x) - group(q.x) || p.i - q.i).map((e) => e.x) };
}

/** What a dragged row was, and what's around where it was dropped (rows as the list shows them). */
export type Row = { type: 'folder'; id: string } | { type: 'item'; id: string; folderId?: string } | { type: 'loose' };

/**
 * The arrangement after a drag. rows: the list's rows after the drop; to: where the dragged row
 * landed. A folder only changes the folders' order. An item joins the folder it was dropped under
 * (the nearest folder heading above it; none, or the "Not In A Folder" heading: no folder), after
 * the item above it there, or first in the folder when it was dropped right under the heading.
 */
export function afterDrag(a: Arrangement, rows: Row[], to: number): Arrangement {
  const moved = rows[to];
  if (moved.type === 'folder') return inScreenGroups({ ...a, folders: rows.filter((r) => r.type === 'folder').map((r) => (r as { id: string }).id) });
  if (moved.type !== 'item') return a;
  let folderId: string | undefined;
  let after: string | undefined;
  for (let i = to - 1; i >= 0; i--) {
    const r = rows[i];
    if (r.type === 'item') {
      after ??= r.id;
      continue;
    }
    if (r.type === 'folder') folderId = r.id;
    break;
  }
  // Items between the heading and the drop: the one right above it is in the same folder.
  const without = a.items.filter((x) => x.id !== moved.id);
  const at = after ? without.findIndex((x) => x.id === after) + 1 : without.findIndex((x) => x.folderId === folderId);
  const items = [...without];
  const entry = { id: moved.id, ...(folderId ? { folderId } : {}) };
  if (at < 0) items.push(entry);
  else items.splice(at, 0, entry);
  return inScreenGroups({ ...a, items });
}

/**
 * Apply an arrangement: every folder and item gets its new pos (and items their folder). Things
 * that didn't change stay the same objects, so nothing else notices them.
 */
export function applyArrangement<T extends Item>(items: T[], folders: Folder[], a: Arrangement): { items: T[]; folders: Folder[] } {
  const fpos = new Map(a.folders.map((id, i) => [id, i]));
  const ipos = new Map(a.items.map((x, i) => [x.id, { pos: i, folderId: x.folderId }]));
  return {
    folders: folders.map((f) => (fpos.has(f.id) && f.pos !== fpos.get(f.id) ? { ...f, pos: fpos.get(f.id) } : f)),
    items: items.map((x) => {
      const p = ipos.get(x.id);
      if (!p || (x.pos === p.pos && x.folderId === p.folderId)) return x;
      const { folderId: _, ...rest } = x;
      return { ...rest, pos: p.pos, ...(p.folderId ? { folderId: p.folderId } : {}) } as T;
    }),
  };
}
