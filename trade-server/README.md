# ArenaBox trade server

Live trade rooms for the app's Trade tab: a Cloudflare Worker with one Durable Object per trade,
named by its 6-digit code. Both phones connect over WebSockets; the room keeps the offer both
see. The messages are in `../src/trade/protocol.ts` (shared with the app).

- Only card IDs, counts and the nicknames people type are sent. Rooms are deleted 2 hours after
  the last activity, or 30 minutes after a trade ends.
- Hibernating WebSockets: an open room costs nothing while nobody is tapping, so the free plan's
  100,000 requests a day cover roughly 2,000 trades a day.
- Over the free plan's limits, Cloudflare answers 429 or 5xx until the daily reset (midnight
  UTC). The app tells people trading is busy and to try again later, instead of blaming their
  internet (`busy` in `src/trade/room.ts`). Moving to the paid plan raises the limits.
- Live at https://arenabox-trade.michaelkomnick.dev (`TRADE_SERVER` in `src/trade/room.ts`). The old address, https://arenabox-trade.komnick.workers.dev, stays on for installs from before the custom domain until 1.0.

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

## Beta tester Pro codes

`src/betaCodes.ts` keeps the list of TestFlight installs (checked with Apple's signed AppTransaction, `src/appleSigned.ts`) and gives each one Pro code. The admin token is a Cloudflare secret, kept on this Mac in `.beta-admin-token` (gitignored):

```bash
T=$(cat .beta-admin-token); U=https://arenabox-trade.michaelkomnick.dev/v1/admin/beta
curl -s -H "authorization: Bearer $T" $U/list                          # testers so far
curl -s -H "authorization: Bearer $T" --data-binary @codes.csv $U/codes  # load App Store Connect's one-time codes file
curl -s -H "authorization: Bearer $T" -X POST $U/close                 # nobody new joins after this
```

Never commit the codes file. To test locally, run `wrangler dev` with `--var BETA_TEST_ROOT_SHA256:<test root's SHA-256>` (never set that on Cloudflare).
