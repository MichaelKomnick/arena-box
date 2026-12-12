/**
 * The trade room this phone is in (one at a time): starting or joining one, staying connected,
 * and what it looks like now. The server side is trade-server/; messages are in protocol.ts.
 *
 * The connection comes back by itself after a dropped signal or the app going to the background,
 * into the same seat. What this phone shares (its binders open for trades) is sent again whenever
 * the collection or that choice changes, so the other person never sees cards that are gone.
 */
import { create } from 'zustand';
import { log, logWarn } from '../log';
import { dailyResetLabel } from '../time';
import { copies } from '../store/collection';
import { useStore } from '../store/useStore';
import { ClientMessage, CLOSE, CODE_LENGTH, Counts, PROTOCOL, RoomState, Seat, ServerMessage } from './protocol';

/**
 * Where the trade server runs (trade-server/, deployed to Cloudflare). EXPO_PUBLIC_TRADE_SERVER
 * points a dev build at a test server instead (npx wrangler dev in trade-server/).
 */
export const TRADE_SERVER = process.env.EXPO_PUBLIC_TRADE_SERVER || 'https://arenabox-trade.komnick.workers.dev';

/** What the room screen shows. */
export interface TradeRoomState {
  /** idle: not in a trade; starting/joining: asking the server; open: connected; lost: reconnecting; ended: can't continue (see problem). */
  status: 'idle' | 'starting' | 'joining' | 'open' | 'lost' | 'ended';
  code?: string;
  you?: Seat;
  room?: RoomState;
  /** Why it ended or can't connect, in plain words. */
  problem?: string;
}

export const useTradeRoom = create<TradeRoomState>(() => ({ status: 'idle' }));

let socket: WebSocket | null = null;
let retry: ReturnType<typeof setTimeout> | undefined;
let ping: ReturnType<typeof setInterval> | undefined;
let attempts = 0;
/** Stops resending shares when the trade is left. */
let unwatch: (() => void) | undefined;

const set = useTradeRoom.setState;

/** The other seat. */
export const other = (s: Seat): Seat => (s === 'A' ? 'B' : 'A');

/** A code typed or scanned ("123 456", or an arenabox://trade/123456 link) as 6 digits, or null. */
export function readCode(text: string): string | null {
  const digits = text.replace(/^.*\/trade\//, '').replace(/\D/g, '');
  return digits.length === CODE_LENGTH ? digits : null;
}

/** The link in a room's QR code: the phone's camera app opens ArenaBox straight into the trade. */
export const tradeLink = (code: string) => `arenabox://trade/${code}`;

/** The cards this phone has open for trading: every copy in the binders picked for trades. */
export function sharedCards(): Counts {
  const { collection, tradeBinderIds } = useStore.getState();
  const out: Counts = {};
  for (const e of Object.values(collection)) {
    const n = tradeBinderIds.reduce((a, b) => a + copies(e.binders[b]), 0);
    if (n > 0) out[e.cardId] = n;
  }
  return out;
}

/** Start a new trade: the server makes a room, and this phone joins it. */
export async function startTrade() {
  leaveTrade(false);
  set({ status: 'starting', problem: undefined });
  try {
    const res = await fetch(`${TRADE_SERVER}/v1/rooms`, { method: 'POST' });
    if (busy(res.status)) {
      logWarn('trade', 'server busy:', res.status);
      return set({ status: 'ended', problem: busyMessage() });
    }
    if (!res.ok) throw new Error(`server said ${res.status}`);
    const { code } = (await res.json()) as { code: string };
    log('trade', 'started a room');
    connect(code);
  } catch (e) {
    logWarn('trade', 'could not start', e);
    set({ status: 'ended', problem: "Couldn't start a trade. Check your internet connection and try again." });
  }
}

/** Join a trade with its code. */
export function joinTrade(code: string) {
  leaveTrade(false);
  set({ status: 'joining', problem: undefined });
  log('trade', 'joining a room');
  connect(code);
}

/** Change what the room shows about the trade (offer counts, accepting). */
export function send(msg: ClientMessage) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg));
}

/** Leave the trade (tell the room it's called off when `tell` and it isn't done) and forget it. */
export function leaveTrade(tell = true) {
  if (tell && !useTradeRoom.getState().room?.done) send({ t: 'leave' });
  stop();
  set({ status: 'idle', code: undefined, you: undefined, room: undefined, problem: undefined });
}

function stop() {
  clearTimeout(retry);
  clearInterval(ping);
  unwatch?.();
  unwatch = undefined;
  const s = socket;
  socket = null;
  s?.close();
}

function connect(code: string) {
  const { tradeClientId, tradeNickname } = useStore.getState();
  const url = `${TRADE_SERVER.replace(/^http/, 'ws')}/v1/rooms/${code}?c=${encodeURIComponent(tradeClientId)}&n=${encodeURIComponent(tradeNickname.trim())}&p=${PROTOCOL}`;
  const ws = new WebSocket(url);
  socket = ws;
  set({ code });

  // A connection that was left or replaced can still deliver a last message: ignore it, or a
  // finished trade would come back.
  ws.onopen = () => {
    if (socket !== ws) return;
    attempts = 0;
    send({ t: 'share', cards: sharedCards() });
    clearInterval(ping);
    // Keeps phone networks from dropping a quiet connection; the server answers without waking up.
    ping = setInterval(() => ws.readyState === WebSocket.OPEN && ws.send('ping'), 25_000);
    unwatch ??= watchShares();
  };
  // A refused connection's error names the server's answer ("bad response code from server:
  // 429" on iPhone, "…but was '429 Too Many Requests'" on Android).
  let refused = false;
  ws.onerror = (e) => {
    const status = Number(/\b(429|5\d\d)\b/.exec(String((e as { message?: string }).message ?? ''))?.[1]);
    if (busy(status)) refused = true;
  };
  ws.onmessage = (e) => {
    if (socket !== ws || e.data === 'pong') return;
    let msg: ServerMessage;
    try {
      msg = JSON.parse(String(e.data));
    } catch {
      return;
    }
    if (msg.t === 'state') set({ status: 'open', you: msg.you, room: msg.room });
    else logWarn('trade', 'server:', msg.message);
  };
  ws.onclose = (e) => {
    if (socket !== ws) return; // left, or replaced by a newer connection
    clearInterval(ping);
    // Busy won't clear up in a minute (the free plan's limits reset once a day): stop trying.
    const ended = refused ? busyMessage() : endReason(e.code);
    if (ended || useTradeRoom.getState().room?.done || useTradeRoom.getState().room?.closed) {
      socket = null;
      unwatch?.();
      unwatch = undefined;
      if (ended) set({ status: 'ended', problem: ended });
      return;
    }
    // Lost the connection: try again, waiting a little longer each time.
    attempts += 1;
    set({ status: 'lost' });
    if (attempts > 8) return set({ status: 'ended', problem: 'Lost the connection to the trade. Check your internet connection and join again with the same code.' });
    retry = setTimeout(() => socket === ws && connect(code), Math.min(1000 * 2 ** (attempts - 1), 15_000));
  };
}

/**
 * The server refusing because it's over its limits: too many requests (429), or failing (5xx),
 * which is how Cloudflare's free plan answers once the day's requests or room time run out.
 */
const busy = (status: number) => status === 429 || (status >= 500 && status < 600);
/** Busy, or the daily limit all players share was reached (it resets at midnight UTC). */
const busyMessage = () =>
  `Trading is busy right now, or today's limit shared by all ArenaBox players was reached. Try again later; the limit resets at ${dailyResetLabel()} your time. Your collection is fine; nothing was traded.`;

/** What a close from the server means for the person, or null if it's worth reconnecting. */
function endReason(code: number): string | null {
  if (code === CLOSE.FULL) return 'Two people are already in this trade.';
  if (code === CLOSE.NOT_FOUND) return "There's no trade with this code. It may have ended, or the code may be wrong.";
  if (code === CLOSE.OLD_APP) return 'Update ArenaBox to trade.';
  return null;
}

/** Send the shared cards again whenever the collection or the binders open for trades change. */
function watchShares() {
  return useStore.subscribe((s, prev) => {
    if (s.collection === prev.collection && s.tradeBinderIds === prev.tradeBinderIds) return;
    if (!useTradeRoom.getState().room?.done) send({ t: 'share', cards: sharedCards() });
  });
}
