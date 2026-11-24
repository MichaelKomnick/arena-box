/**
 * Color themes: Dark and Light are free; the others and the accent colors come with the Themes
 * unlock (src/purchases.ts). The chosen theme is saved on its own small key, read before the app
 * draws its first screen, so it opens in the right colors.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Appearance } from 'react-native';
import { create } from 'zustand';
import { syncAppIcon } from './appIcon';
import { useUnlocks } from './purchases';
import { colors, setColors } from './theme';

/** A theme's colors (text on the accent is always white). */
type Palette = Omit<typeof colors, 'onAccent'>;

/** A color theme. */
interface Theme {
  id: string;
  name: string;
  /** Part of the Themes unlock. */
  paid: boolean;
  /** Light backgrounds: dark status bar text. */
  light: boolean;
  palette: Palette;
}

/** Green, yellow and red that read well on dark and on light backgrounds. */
const DARK_STATUS = { good: '#3ccf7a', warn: '#f4b740', bad: '#ef4b5b' };
const LIGHT_STATUS = { good: '#1e9e57', warn: '#b7791f', bad: '#d92d3e' };

/** Every theme, in the order Settings shows them. */
export const THEMES: Theme[] = [
  {
    id: 'dark',
    name: 'Dark',
    paid: false,
    light: false,
    palette: { bg: '#0f1115', surface: '#191c23', surface2: '#232733', border: '#2e3342', text: '#eef0f5', muted: '#9097a8', accent: '#ff5a36', ...DARK_STATUS },
  },
  {
    id: 'light',
    name: 'Light',
    paid: false,
    light: true,
    palette: { bg: '#f2f3f7', surface: '#ffffff', surface2: '#e6e8ef', border: '#d3d7e1', text: '#15181e', muted: '#5b6273', accent: '#e8461f', ...LIGHT_STATUS },
  },
  {
    id: 'black',
    name: 'Black',
    paid: true,
    light: false,
    palette: { bg: '#000000', surface: '#0e0e11', surface2: '#1b1b21', border: '#28282f', text: '#f2f2f5', muted: '#8b8b97', accent: '#ff5a36', ...DARK_STATUS },
  },
  {
    id: 'ocean',
    name: 'Ocean',
    paid: true,
    light: false,
    palette: { bg: '#0b1320', surface: '#122034', surface2: '#1a2d46', border: '#26405f', text: '#e8f1fb', muted: '#90a7c1', accent: '#38bdf8', ...DARK_STATUS },
  },
  {
    id: 'forest',
    name: 'Forest',
    paid: true,
    light: false,
    palette: { bg: '#0d1511', surface: '#15211b', surface2: '#1e2e26', border: '#2b4035', text: '#e9f3ee', muted: '#93a99c', accent: '#e0b44c', ...DARK_STATUS },
  },
  {
    id: 'sakura',
    name: 'Sakura',
    paid: true,
    light: true,
    palette: { bg: '#fbf2f5', surface: '#ffffff', surface2: '#f3e1e7', border: '#e8ccd6', text: '#2a1c22', muted: '#7b6470', accent: '#d63c72', ...LIGHT_STATUS },
  },
];

/** Accent colors (Themes unlock); null = the theme's own accent. */
export const ACCENTS: { name: string; color: string }[] = [
  { name: 'Orange', color: '#ff5a36' },
  { name: 'Red', color: '#e5383b' },
  { name: 'Pink', color: '#e0457b' },
  { name: 'Purple', color: '#9b5de5' },
  { name: 'Blue', color: '#3b82f6' },
  { name: 'Teal', color: '#14b8a6' },
  { name: 'Green', color: '#22a55a' },
  { name: 'Gold', color: '#d4a017' },
];

/** Where the choice is saved. */
const KEY = 'arenabox-theme';
/** A theme by id (Dark if it's unknown). */
export const themeById = (id: string) => THEMES.find((t) => t.id === id) ?? THEMES[0];

/** The theme in use. */
interface ThemeState {
  themeId: string;
  accent: string | null;
  /** The home-screen icon follows the theme (with the Themes unlock); on by default. */
  matchIcon: boolean;
  setMatchIcon: (on: boolean) => void;
  /** Whether the theme or accent in use needs the Themes unlock. */
  usesPaidTheme: () => boolean;
  /** Put the home-screen icon in line with the theme, the unlock and matchIcon. */
  syncIcon: () => void;
  /** Read from storage (the app waits for it before drawing). */
  loaded: boolean;
  /** Bumped on each change: the app redraws with the new colors. */
  version: number;
  load: () => Promise<void>;
  /** Switch theme and accent (null: the theme's own): recolors, redraws, saves, and changes the icon. */
  setTheme: (themeId: string, accent: string | null) => void;
}

/** Put a theme's colors in place for the whole app. */
function apply(themeId: string, accent: string | null) {
  const t = themeById(themeId);
  setColors({ ...t.palette, accent: accent ?? t.palette.accent });
  // iOS draws its own controls (switches, the keyboard) light or dark to match.
  Appearance.setColorScheme(t.light ? 'light' : 'dark');
}

/** Save the choice. */
const save = (s: { themeId: string; accent: string | null; matchIcon: boolean }) =>
  AsyncStorage.setItem(KEY, JSON.stringify({ themeId: s.themeId, accent: s.accent, matchIcon: s.matchIcon })).catch(() => {});

/** The theme in use, for the whole app. */
export const useTheme = create<ThemeState>()((set, get) => ({
  themeId: 'dark',
  accent: null,
  matchIcon: true,
  setMatchIcon: (matchIcon) => {
    set({ matchIcon });
    save(get());
    get().syncIcon();
  },
  usesPaidTheme: () => themeById(get().themeId).paid || get().accent !== null,
  syncIcon: () => {
    const { themeId, accent, matchIcon } = get();
    void syncAppIcon(themeId, accent, matchIcon && useUnlocks.getState().themes);
  },
  loaded: false,
  version: 0,
  load: async () => {
    try {
      const saved = JSON.parse((await AsyncStorage.getItem(KEY)) ?? 'null');
      if (saved?.themeId) {
        apply(saved.themeId, saved.accent ?? null);
        set({ themeId: saved.themeId, accent: saved.accent ?? null, matchIcon: saved.matchIcon ?? true });
      }
    } catch {
      // Unreadable: keep Dark.
    }
    set({ loaded: true });
  },
  setTheme: (themeId, accent) => {
    apply(themeId, accent);
    set({ themeId, accent, version: get().version + 1 });
    save(get());
    get().syncIcon();
  },
}));
