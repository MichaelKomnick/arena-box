# ArenaBox trade server

Live trade rooms for the app's Trade tab: a Cloudflare Worker with one Durable Object per trade,
named by its 6-digit code. Both phones connect over WebSockets; the room keeps the offer both
see. The messages are in `../src/trade/protocol.ts` (shared with the app).

- Only card IDs, counts and the nicknames people type are sent. Rooms are deleted 2 hours after
  the last activity, or 30 minutes after a trade ends.
- Hibernating WebSockets: an open room costs nothing while nobody is tapping, so the free plan's
  100,000 requests a day cover roughly 2,000 trades a day.
- Live at https://arenabox-trade.komnick.workers.dev (`TRADE_SERVER` in `src/trade/room.ts`).

## Work on it

```bash
npm install
npx wrangler dev --ip 0.0.0.0   # a local server; point a dev build at it with
                                # EXPO_PUBLIC_TRADE_SERVER=http://<this Mac's IP>:8787 npx expo start --dev-client
npm run check                    # type-check
npx wrangler login               # once per Mac
npm run deploy                   # publish to Cloudflare
```

Changing the messages in a way older apps can't follow: bump `PROTOCOL` in protocol.ts; older
apps are then told to update.
