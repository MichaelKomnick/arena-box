import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../theme';
import { Modal } from './Modal';
import { styles } from './ui';

/**
 * Space under a bottom sheet's last row: the home bar's safe area plus extra room, so the last
 * row (Cancel, OK) isn't where an upward swipe switches apps. The same for every sheet.
 */
export const sheetBottom = (safeBottom: number) => Math.max(safeBottom, 12) + 20;

/** A menu choice: same shape as react-native's Alert buttons. */
export interface MenuButton {
  text?: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
}

/** A menu on screen. */
interface Menu {
  title: string;
  /** The title is the name of what the menu is for (holding a deck): drawn in the accent color. */
  named?: boolean;
  message?: string;
  buttons: MenuButton[];
}

/** Mounted hosts, newest last: a menu opens in the newest (e.g. inside an open sheet). */
let hosts: ((m: Menu | null) => void)[] = [];

/**
 * The app's menus and dialogs, in its own theme (used instead of iOS's Alert everywhere, same
 * arguments): a sheet from the bottom with the title (none if ''), the message, a row per
 * choice in white (destructive ones in red), and Cancel on its own row at the bottom; tapping
 * outside does the same as Cancel. With no buttons it shows a single OK.
 */
export function showMenu(title: string, message?: string, buttons?: MenuButton[], options?: { named?: boolean }) {
  const host = hosts[hosts.length - 1];
  // No host mounted (shouldn't happen): fall back to the system alert so nothing is lost.
  if (!host) return Alert.alert(title, message, buttons);
  host({ title, message, buttons: buttons?.length ? buttons : [{ text: 'OK' }], named: options?.named });
}

/**
 * Where menus appear. One sits at the app's root; a full-screen sheet that shows menus while it's
 * open (e.g. Scanned Cards) has its own inside it, since iOS shows only one sheet at a time.
 */
export function AppMenuHost() {
  const [menu, setMenu] = useState<Menu | null>(null);
  // Read here, outside the Modal: inside it iOS can report 0 at first, so the bottom row jumped.
  const insets = useSafeAreaInsets();
  // A choice runs after the menu has closed, so it can open another sheet or menu (iOS won't
  // show a new sheet while one is still closing).
  const pending = useRef<(() => void) | null>(null);
  useEffect(() => {
    hosts.push(setMenu);
    return () => {
      hosts = hosts.filter((h) => h !== setMenu);
    };
  }, []);

  const runPending = () => {
    const run = pending.current;
    pending.current = null;
    run?.();
  };
  const choose = (b?: MenuButton) => {
    pending.current = b?.onPress ?? null;
    setMenu(null);
    // onDismiss runs it on iOS; this covers platforms or cases where onDismiss doesn't fire.
    setTimeout(() => pending.current && runPending(), 450);
  };

  const cancel = menu?.buttons.find((b) => b.style === 'cancel');
  const choices = menu?.buttons.filter((b) => b !== cancel) ?? [];
  // A note with one plain button (OK) or only a cancel: that button is the dismiss row at the
  // bottom, centered like Cancel, rather than a choice.
  const single = menu?.buttons.length === 1 && menu.buttons[0].style !== 'destructive' ? menu.buttons[0] : undefined;
  const rows = single ? [] : choices.length ? choices : cancel ? [cancel] : [];
  const dismiss = single ?? (cancel && choices.length ? cancel : undefined);

  return (
    <Modal visible={!!menu} animationType="slide" transparent onRequestClose={() => choose(cancel ?? single)} onDismiss={runPending}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' }} onPress={() => choose(cancel ?? single)} accessibilityLabel="Close" />
      <View style={{ backgroundColor: colors.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16, maxHeight: '80%', paddingBottom: sheetBottom(insets.bottom) }}>
        {/* No title for menus about the screen behind them (a deck's settings: its name is already in the header). */}
        {menu?.title ? (
          <Text style={[styles.h2, { paddingHorizontal: 16, paddingTop: 16, paddingBottom: menu.message ? 4 : 8 }, menu.named && { color: colors.accent, fontWeight: '800' }]} accessibilityRole="header">
            {menu.title}
          </Text>
        ) : null}
        {menu?.message ? <Text style={[styles.muted, { paddingHorizontal: 16, paddingTop: menu.title ? 0 : 16, paddingBottom: 8, lineHeight: 19 }]}>{menu.message}</Text> : null}
        <ScrollView style={!menu?.title && !menu?.message ? { paddingTop: 6 } : undefined}>
          {rows.map((b, i) => (
            <Pressable
              key={`${b.text}-${i}`}
              onPress={() => choose(b)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.row, { paddingVertical: 15 }, pressed && { backgroundColor: colors.surface2 }]}
            >
              <Text style={{ color: b.style === 'destructive' ? colors.bad : colors.text, fontWeight: '600', fontSize: 16 }}>{b.text ?? 'OK'}</Text>
            </Pressable>
          ))}
          {/* Cancel (or a note's OK) last, centered on its own row (tapping outside does the same). */}
          {dismiss ? (
            <Pressable
              onPress={() => choose(dismiss)}
              accessibilityRole="button"
              style={({ pressed }) => [{ alignItems: 'center', paddingVertical: 15 }, pressed && { backgroundColor: colors.surface2 }]}
            >
              <Text style={{ color: colors.muted, fontWeight: '600', fontSize: 16 }}>{dismiss.text ?? (single ? 'OK' : 'Cancel')}</Text>
            </Pressable>
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}
