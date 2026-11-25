/**
 * The app's log, sent with bug reports: recent screens, scans, syncs, warnings and errors.
 * Kept in memory (the last MAX_LINES) and saved to a file a few seconds after each change (at once
 * for errors), so a crash is still in the log the next time the app opens.
 *
 * Nothing personal goes in here: no names of binders or decks, no photos and no scanned text. It
 * does have the numbers of cards scanned recently, and a 6 x 8 grid of colors from scans compared
 * with card art (Report A Bug says so).
 */
import * as FileSystem from 'expo-file-system';

/** The log is kept short: the newest lines, each cut at this length. */
const MAX_LINES = 600;
const MAX_LINE_LENGTH = 600;
/** This run's log. */
const LOG_FILE = `${FileSystem.documentDirectory}app-log.txt`;
/** The log from the previous time the app ran (it may have ended in a crash). */
const PREVIOUS_LOG_FILE = `${FileSystem.documentDirectory}app-log-previous.txt`;

/** How serious a line is. */
type Level = 'info' | 'warn' | 'error';
/** This run's lines, oldest first. */
const lines: string[] = [];
/** The save that's waiting to run, and whether installLog already ran. */
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let installed = false;
/** The last run's log being set aside; saving waits for it, so it can't overwrite that log first. */
let rotated: Promise<unknown> = Promise.resolve();

/** Anything logged, as text (errors with the top of their stack). */
function stringify(v: unknown): string {
  if (v instanceof Error) return `${v.name}: ${v.message}${v.stack ? `\n${v.stack.split('\n').slice(0, 6).join('\n')}` : ''}`;
  if (typeof v === 'string') return v;
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

/** Add a line to the log. tag: the part of the app, e.g. 'scan', 'sync'. */
export function log(tag: string, ...parts: unknown[]) {
  write('info', tag, parts);
}
/** Same, for something unexpected that the app got over. */
export function logWarn(tag: string, ...parts: unknown[]) {
  write('warn', tag, parts);
}
/** Same, for something that failed. */
export function logError(tag: string, ...parts: unknown[]) {
  write('error', tag, parts);
}

/** Add a line, drop the oldest past MAX_LINES, and save soon (at once for errors). */
function write(level: Level, tag: string, parts: unknown[]) {
  const text = parts.map(stringify).join(' ').slice(0, MAX_LINE_LENGTH);
  lines.push(`${new Date().toISOString()} ${level.toUpperCase().padEnd(5)} [${tag}] ${text}`);
  if (lines.length > MAX_LINES) lines.splice(0, lines.length - MAX_LINES);
  scheduleSave(level === 'error' ? 0 : 3000);
}

/** Save after a pause (a later line restarts it). */
function scheduleSave(delay: number) {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(save, delay);
}

/** Write this run's log to its file. */
function save() {
  saveTimer = undefined;
  rotated.then(() => FileSystem.writeAsStringAsync(LOG_FILE, logText())).catch(() => {});
}

/** This run's log as text. */
export const logText = () => lines.join('\n');

/**
 * Start logging (once, as the app opens): keep the last run's log as the previous log, and record
 * warnings, errors and crashes (console.warn / console.error and uncaught errors).
 */
export function installLog() {
  if (installed) return;
  installed = true;
  rotated = FileSystem.getInfoAsync(LOG_FILE)
    .then((info) => (info.exists ? FileSystem.moveAsync({ from: LOG_FILE, to: PREVIOUS_LOG_FILE }) : undefined))
    .catch(() => {});

  const { warn, error } = console;
  console.warn = (...args: unknown[]) => {
    write('warn', 'console', args);
    warn(...args);
  };
  console.error = (...args: unknown[]) => {
    write('error', 'console', args);
    error(...args);
  };

  // Uncaught errors (a crash): log, save right away, then let React Native handle it as before.
  const g = globalThis as any;
  const previous = g.ErrorUtils?.getGlobalHandler?.();
  g.ErrorUtils?.setGlobalHandler?.((e: unknown, fatal?: boolean) => {
    write('error', fatal ? 'crash' : 'uncaught', [e]);
    save();
    previous?.(e, fatal);
  });
  log('app', 'started');
}

/** The previous run's log, or '' if there isn't one. */
export async function previousLogText(): Promise<string> {
  try {
    const info = await FileSystem.getInfoAsync(PREVIOUS_LOG_FILE);
    return info.exists ? await FileSystem.readAsStringAsync(PREVIOUS_LOG_FILE) : '';
  } catch {
    return '';
  }
}
