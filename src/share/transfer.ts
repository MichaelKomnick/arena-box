/**
 * Exporting a binder, deck or list (an .arenabox file or a CSV, through the share sheet), and
 * picking a file to import. The import itself is the Import screen (import.tsx, under app/(tabs)/), which also opens files sent to
 * ArenaBox from AirDrop, Files or Mail (see app/+native-intent.tsx).
 */
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { nav } from '../nav';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { showMenu } from '../components/AppMenu';
import { useStore } from '../store/useStore';
import { dayLabel, timeLabel } from '../time';
import type { Binder, CardList, Deck, FolderKind } from '../types';
import { allCards, ITEM_EXTENSION, itemToCsv, itemToFile, SharedItem } from './itemFile';

/** A file name without characters phones and computers don't allow. */
const fileName = (name: string) => name.replace(/[\\/:*?"<>|\n\r]+/g, '-').trim().slice(0, 60) || 'ArenaBox';

/**
 * Share a file through the share sheet (AirDrop, Messages, Files, Mail…). Android's share sheet
 * can't save a file on the phone, so there it first offers to save it in a folder.
 */
export async function shareFile(name: string, extension: string, text: string, mimeType: string, uti?: string) {
  const file = `${fileName(name)}.${extension}`;
  const share = async () => {
    const path = `${FileSystem.cacheDirectory}${encodeURIComponent(file)}`;
    await FileSystem.writeAsStringAsync(path, text);
    await Sharing.shareAsync(path, { mimeType, UTI: uti, dialogTitle: file });
  };
  if (Platform.OS !== 'android') return share();
  showMenu(`Export ${file}`, 'Save the file on this phone (for example in Downloads), or share it to another app.', [
    { text: 'Save To This Phone', onPress: () => void saveToPhone(file, text, mimeType) },
    { text: 'Share', onPress: () => void share() },
    { text: 'Cancel', style: 'cancel' },
  ]);
}

/** Android: save a file in a folder the person picks. */
async function saveToPhone(file: string, text: string, mimeType: string) {
  const SAF = FileSystem.StorageAccessFramework;
  try {
    const folder = await SAF.requestDirectoryPermissionsAsync(SAF.getUriForDirectoryInRoot('Download'));
    if (!folder.granted) return;
    const uri = await SAF.createFileAsync(folder.directoryUri, file.replace(/\.[^.]+$/, ''), mimeType);
    await FileSystem.writeAsStringAsync(uri, text);
    showMenu('File Saved', `${file} is in the folder you picked.`);
  } catch (e) {
    showMenu("Couldn't Save The File", e instanceof Error ? e.message : String(e));
  }
}

/** A binder's, deck's or list's cards, ready to export. A binder's are its own copies (not those pulled into decks). */
export function sharedItem(kind: FolderKind, item: Binder | Deck | CardList): SharedItem {
  if (kind === 'deck') {
    const d = item as Deck;
    return { kind, name: d.name, cards: { ...d.cards }, actionPoints: { ...d.actionPoints }, series: d.series, colors: d.colors, notes: d.notes };
  }
  if (kind === 'list') return { kind, name: item.name, cards: { ...(item as CardList).cards } };
  const cards: Record<string, number> = {};
  for (const e of Object.values(useStore.getState().collection)) {
    const n = e.binders[item.id]?.qty ?? 0;
    if (n > 0) cards[e.cardId] = n;
  }
  return { kind, name: item.name, cards };
}

/** "Mon, Nov 24, 3:05 PM" (or "today, 3:05 PM"): when the newest of these cards' prices was fetched. */
function priceTime(item: SharedItem): string | undefined {
  const { cardCache } = useStore.getState();
  const at = Math.max(0, ...Object.keys(allCards(item)).map((id) => cardCache[id]?.priceAt ?? 0));
  return at ? `${dayLabel(at).replace(/^(Today|Yesterday)/, (d) => d.toLowerCase())}, ${timeLabel(at)}` : undefined;
}

/** The Export menu: an ArenaBox file to share with people who use ArenaBox, or a CSV. */
export function exportMenu(item: SharedItem) {
  const { cardCache } = useStore.getState();
  const when = priceTime(item);
  showMenu(
    `Share "${item.name}"`,
    `An ArenaBox file is for sharing this ${item.kind} with someone who uses ArenaBox. A CSV opens in spreadsheets and other apps, with TCGplayer Market Prices${when ? ` as of ${when}` : ''}.`,
    [
      { text: 'Share ArenaBox File', onPress: () => void run(() => shareFile(item.name, ITEM_EXTENSION, itemToFile(item, cardCache), 'application/json', 'com.arenabox.item')) },
      { text: 'Export CSV', onPress: () => void run(() => shareFile(item.name, 'csv', itemToCsv(item, cardCache), 'text/csv', 'public.comma-separated-values-text')) },
      { text: 'Cancel', style: 'cancel' },
    ],
  );
}

async function run(fn: () => Promise<void>) {
  try {
    await fn();
  } catch (e) {
    showMenu("Couldn't Export", e instanceof Error ? e.message : String(e));
  }
}

/** Import: pick an .arenabox file or a CSV, then the Import screen shows what's in it. as: the screen it was picked from. */
export async function pickImport(as: FolderKind) {
  const res = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
  if (res.canceled) return;
  const a = res.assets[0];
  nav.push(`/import?uri=${encodeURIComponent(a.uri)}&name=${encodeURIComponent(a.name)}&as=${as}`);
}
