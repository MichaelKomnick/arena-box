/**
 * ArenaBox trade rooms. One Durable Object per trade, named by its 6-digit code. Phones connect
 * over WebSockets and the room keeps the offer both see (see src/trade/protocol.ts in the app).
 *
 * POST /v1/rooms                   -> { code }: a new, empty room
 * GET  /v1/rooms/:code?c=&n=&p=    WebSocket: join (c: this phone's id, n: nickname, p: protocol)
 * POST /v1/beta-code {jws}         -> beta tester Pro codes (see betaCodes.ts)
 * /v1/admin/beta/(codes|close|open|list)   the same, for the developer (BETA_ADMIN_TOKEN)
 *
 * Hibernating WebSockets: an open room costs nothing while nobody is tapping. Rooms are deleted
 * after ROOM_IDLE_MS without activity, or ROOM_DONE_MS after the trade ends.
 */
import { DurableObject } from 'cloudflare:workers';
import { BetaEnv, betaAdminRequest, betaCodeRequest } from './betaCodes';
import { ClientMessage, CLOSE, CODE_LENGTH, Counts, NICKNAME_MAX, PROTOCOL, ROOM_DONE_MS, ROOM_IDLE_MS, RoomState, Seat, ServerMessage, SHARE_MAX_CARDS } from '../../src/trade/protocol';

interface Env extends BetaEnv {
  ROOMS: DurableObjectNamespace<TradeRoom>;
}

export { BetaCodes } from './betaCodes';

const SEATS: Seat[] = ['A', 'B'];
const CODE_RE = new RegExp(`^\\d{${CODE_LENGTH}}$`);
/** Messages bigger than this are refused (a 5,000-card share is about 100 KB). */
const MESSAGE_MAX = 400_000;
/** A card id from the catalog ("643077", "643077-foil"). */
const CARD_ID_RE = /^[0-9A-Za-z-]{1,24}$/;
/** Copies of one card a share or offer can name. */
const COPIES_MAX = 999;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const randomCode = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 10 ** CODE_LENGTH).padStart(CODE_LENGTH, '0');

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/v1/health') return json({ ok: true, protocol: PROTOCOL });
    if (url.pathname === '/v1/rooms' && req.method === 'POST') {
      // A code nobody is using: rooms are spread over a million codes and short-lived.
      for (let i = 0; i < 8; i++) {
        const code = randomCode();
        const res = await env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(`https://room/create?code=${code}`, { method: 'POST' });
        if (res.status === 201) return json({ code }, 201);
      }
      return json({ error: 'busy' }, 503);
    }
    if (url.pathname === '/v1/beta-code' && req.method === 'POST') return betaCodeRequest(req, env);
    const admin = /^\/v1\/admin\/beta\/(codes|close|open|list)$/.exec(url.pathname);
    if (admin) return betaAdminRequest(req, env, admin[1]);
    const m = /^\/v1\/rooms\/(\d+)$/.exec(url.pathname);
    if (m && CODE_RE.test(m[1])) return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(req);
    return json({ error: 'not found' }, 404);
  },
};

/** What the room keeps: the state both phones see, and which phone holds each seat (kept private). */
interface Saved {
  room: RoomState;
  clients: Partial<Record<Seat, string>>;
  lastActive: number;
}

export class TradeRoom extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Keep-alive pings are answered without waking the room (and without counting as requests).
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  private load = () => this.ctx.storage.get<Saved>('room');

  private async save(s: Saved) {
    s.lastActive = Date.now();
    await this.ctx.storage.put('room', s);
    await this.ctx.storage.setAlarm(Date.now() + (s.room.done || s.room.closed ? ROOM_DONE_MS : ROOM_IDLE_MS));
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/create') {
      if (await this.load()) return json({ error: 'taken' }, 409);
      const code = url.searchParams.get('code') ?? '';
      await this.save({ room: { code, people: {}, shared: {}, offer: { A: {}, B: {} }, version: 0, accepted: { A: false, B: false } }, clients: {}, lastActive: 0 });
      return json({ code }, 201);
    }
    if (req.headers.get('Upgrade') !== 'websocket') return json({ error: 'websocket expected' }, 426);

    const [client, server] = Object.values(new WebSocketPair());
    const refuse = (code: number, reason: string) => {
      server.accept();
      server.close(code, reason);
      return new Response(null, { status: 101, webSocket: client });
    };
    if (Number(url.searchParams.get('p')) < PROTOCOL) return refuse(CLOSE.OLD_APP, 'Update ArenaBox to trade');
    const saved = await this.load();
    if (!saved) return refuse(CLOSE.NOT_FOUND, 'No trade with this code');

    // The same phone gets its seat back when it reconnects; a new phone takes a free seat.
    const clientId = (url.searchParams.get('c') ?? '').slice(0, 64);
    const seat = SEATS.find((x) => saved.clients[x] === clientId) ?? SEATS.find((x) => !saved.clients[x]);
    if (!seat || !clientId) return refuse(CLOSE.FULL, 'Two people are already in this trade');
    const nickname = (url.searchParams.get('n') ?? '').trim().slice(0, NICKNAME_MAX) || (seat === 'A' ? 'Player 1' : 'Player 2');
    saved.clients[seat] = clientId;
    saved.room.people[seat] = { nickname, connected: true };

    // An older connection from the same phone (it reconnected) is replaced.
    for (const ws of this.ctx.getWebSockets(seat)) ws.close(1000, 'Replaced');
    this.ctx.acceptWebSocket(server, [seat]);
    await this.save(saved);
    this.broadcast(saved.room);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer) {
    const seat = this.ctx.getTags(ws)[0] as Seat;
    if (typeof data !== 'string' || data.length > MESSAGE_MAX) return this.send(ws, { t: 'error', message: 'Message too big' });
    let msg: ClientMessage;
    try {
      msg = JSON.parse(data);
    } catch {
      return this.send(ws, { t: 'error', message: 'Bad message' });
    }
    const saved = await this.load();
    if (!saved) return ws.close(CLOSE.NOT_FOUND, 'This trade has ended');
    const { room } = saved;
    // A finished or called-off trade can't change.
    if (room.done || room.closed) return this.send(ws, { t: 'state', you: seat, room });

    if (msg.t === 'share') {
      room.shared[seat] = cleanCounts(msg.cards, SHARE_MAX_CARDS);
      // What this person gives can't be more than they still share.
      const shared = room.shared[seat]!;
      const offer: Counts = {};
      for (const [id, n] of Object.entries(room.offer[seat])) if (Math.min(n, shared[id] ?? 0) > 0) offer[id] = Math.min(n, shared[id] ?? 0);
      if (!sameCounts(offer, room.offer[seat])) changeOffer(room, seat, offer);
    } else if (msg.t === 'set') {
      const side = msg.seat === 'A' || msg.seat === 'B' ? msg.seat : null;
      if (!side || typeof msg.cardId !== 'string' || !CARD_ID_RE.test(msg.cardId)) return this.send(ws, { t: 'error', message: 'Bad card' });
      const most = room.shared[side]?.[msg.cardId] ?? 0;
      const n = Math.max(0, Math.min(most, Math.floor(Number(msg.n) || 0)));
      const offer = { ...room.offer[side] };
      if (n) offer[msg.cardId] = n;
      else delete offer[msg.cardId];
      if (!sameCounts(offer, room.offer[side])) changeOffer(room, side, offer);
    } else if (msg.t === 'accept') {
      if (msg.version !== room.version) return this.send(ws, { t: 'state', you: seat, room }); // it changed meanwhile
      room.accepted[seat] = true;
      const something = Object.keys(room.offer.A).length + Object.keys(room.offer.B).length > 0;
      if (room.accepted.A && room.accepted.B && something) room.done = { version: room.version, at: Date.now() };
    } else if (msg.t === 'unaccept') {
      room.accepted[seat] = false;
    } else if (msg.t === 'leave') {
      room.closed = { by: seat, at: Date.now() };
      if (room.people[seat]) room.people[seat]!.connected = false;
    } else return;

    await this.save(saved);
    this.broadcast(room);
  }

  async webSocketClose(ws: WebSocket) {
    const seat = this.ctx.getTags(ws)[0] as Seat;
    const saved = await this.load();
    // Still connected on another socket (it reconnected): nothing changed.
    if (!saved || this.ctx.getWebSockets(seat).some((x) => x !== ws && x.readyState === WebSocket.OPEN)) return;
    if (saved.room.people[seat]) saved.room.people[seat]!.connected = false;
    await this.save(saved);
    this.broadcast(saved.room);
  }

  async webSocketError(ws: WebSocket) {
    await this.webSocketClose(ws);
  }

  /** Delete the room once it has been quiet long enough (or the trade ended a while ago). */
  async alarm() {
    const saved = await this.load();
    if (!saved) return;
    const wait = saved.room.done || saved.room.closed ? ROOM_DONE_MS : ROOM_IDLE_MS;
    if (Date.now() - saved.lastActive < wait) return void (await this.ctx.storage.setAlarm(saved.lastActive + wait));
    for (const ws of this.ctx.getWebSockets()) ws.close(1000, 'This trade has ended');
    await this.ctx.storage.deleteAll();
  }

  private send(ws: WebSocket, msg: ServerMessage) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // closed meanwhile
    }
  }

  private broadcast(room: RoomState) {
    for (const ws of this.ctx.getWebSockets()) this.send(ws, { t: 'state', you: this.ctx.getTags(ws)[0] as Seat, room });
  }
}

/** A change to what one person gives: a new version, and nobody has accepted it yet. */
function changeOffer(room: RoomState, seat: Seat, offer: Counts) {
  room.offer[seat] = offer;
  room.version += 1;
  room.accepted = { A: false, B: false };
}

/** Counts from a phone, checked: real-looking card ids, whole copies 1-999, at most `max` cards. */
function cleanCounts(raw: unknown, max: number): Counts {
  const out: Counts = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (Object.keys(out).length >= max) break;
    const n = Math.floor(Number(v));
    if (CARD_ID_RE.test(id) && n > 0) out[id] = Math.min(n, COPIES_MAX);
  }
  return out;
}

const sameCounts = (a: Counts, b: Counts) => Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([k, n]) => b[k] === n);
