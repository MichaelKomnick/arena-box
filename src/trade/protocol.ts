/**
 * How the app and the trade server (trade-server/) talk. Shared by both, so it has no app or
 * server imports. One room per trade, joined with a 6-digit code; two people (seats A and B).
 *
 * Only card IDs and counts and the nicknames people type are sent. Rooms are deleted a while after
 * the trade ends or goes quiet.
 */

/** Which of the two people: A started the room, B joined it. */
export type Seat = 'A' | 'B';
/** Card ID -> copies. */
export type Counts = Record<string, number>;

/** Bump when the messages change in a way older apps can't follow. */
export const PROTOCOL = 1;
/** Room codes: this many digits. */
export const CODE_LENGTH = 6;
/** Nicknames are cut to this length. */
export const NICKNAME_MAX = 24;
/** At most this many different cards shared by one person (a big trade binder fits easily). */
export const SHARE_MAX_CARDS = 5000;
/** A room with no activity for this long is deleted. */
export const ROOM_IDLE_MS = 2 * 60 * 60 * 1000;
/** A finished trade's room stays this long, so a phone that dropped out still hears it finished. */
export const ROOM_DONE_MS = 30 * 60 * 1000;

export interface Person {
  nickname: string;
  /** Has the room open right now. */
  connected: boolean;
}

/** Everything about a trade, as both phones see it. */
export interface RoomState {
  code: string;
  people: Partial<Record<Seat, Person>>;
  /** The cards each person has open for trading (from the binders they picked). */
  shared: Partial<Record<Seat, Counts>>;
  /** What each person gives in the trade being worked out. */
  offer: Record<Seat, Counts>;
  /** Goes up with every change to the offer; accepting names the version accepted. */
  version: number;
  accepted: Record<Seat, boolean>;
  /** Both accepted this version: the trade is done and can't change. */
  done?: { version: number; at: number };
  /** Someone left before it was done: the room is closed. */
  closed?: { by: Seat; at: number };
}

/** Phone -> server. */
export type ClientMessage =
  /** The cards I'm open to trading (replaces what I shared before). */
  | { t: 'share'; cards: Counts }
  /** Set how many of a card one person gives (either person can change either side). */
  | { t: 'set'; seat: Seat; cardId: string; n: number }
  /** I accept the offer as it is at this version. */
  | { t: 'accept'; version: number }
  | { t: 'unaccept' }
  /** I'm leaving: the trade is called off (if it isn't done). */
  | { t: 'leave' };

/** Server -> phone. */
export type ServerMessage = { t: 'state'; you: Seat; room: RoomState } | { t: 'error'; message: string };

/** Close codes the server uses, with what they mean for the person. */
export const CLOSE = {
  FULL: 4001, // two people are already in this trade
  NOT_FOUND: 4004, // no trade with this code
  OLD_APP: 4005, // the app is too old for the server
} as const;

/** How many copies, in all. */
export const offerCount = (c: Counts) => Object.values(c).reduce((a, n) => a + n, 0);
