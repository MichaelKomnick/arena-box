# ArenaBox: a collection and deck tracker for the Union Arena trading card game

An iPhone and iPad app for players of Union Arena, Bandai's trading card game, built with Expo / React Native.

## Coming Soon to the App Store

ArenaBox will be on the Apple App Store soon! Its website is [arenabox.michaelkomnick.me](https://arenabox.michaelkomnick.me).

**The beta is public:** anyone can join on TestFlight, up to 100 people, and everyone in it gets a free ArenaBox Pro code when the app launches. [Get the beta on TestFlight](https://testflight.apple.com/join/VcuyNvYm), or see [how the free Pro code works](https://arenabox.michaelkomnick.me/#beta).

## Android

ArenaBox is built with React Native, so the same code also builds for Android, and it has run on the Android emulator. There's no Android release yet: I don't have an Android device to test on, and a few hurdles remain before it could go on Google Play.

## Features
- **Card database.** The whole Union Arena catalog (about 7,000 cards) lives on the phone, downloaded from the [ArenaBox data service](https://arenabox-data.michaelkomnick.dev/v1/manifest.json) and refreshed daily with TCGplayer market prices. Search by name, number or set as you type, even offline. No account or API key needed.
- **Collection inventory.** Binders for each physical binder or box, per-binder counts, totals, collection value, filters, sorting, a series filter, multi-select to move or delete cards, and − / + on every card.
- **Deck builder.** Checks the 50-card deck size, the 4-copy limit per card number, a single series, and trigger limits where the data has them. Shows which cards you're missing from your collection, charts the deck's energy curve, energy made, BP, triggers, AP costs and card types (its Stats button), and shares it as an ArenaBox file or a CSV (its Share button).
- **Camera scanner.** Reads the printed card number (e.g. `UA01BT/CGH-1-001`) on the device with Google ML Kit text recognition and matches it against the saved catalog. Puts cards in a review list first, or (Auto-Add on) straight into a chosen binder; flags cards whose printing (regular, box topper, promo) needs checking; keeps a scan history.
- **Folders and order.** Binders, decks and lists in folders and in any order (Organize, which also holds New Folder; or hold an item for its menu).
- **Export and import.** Any binder, deck or list as an `.arenabox` file (to share with people who use ArenaBox; tapping one in AirDrop, Files or Mail opens ArenaBox) or a CSV (for spreadsheets and other services, with TCGplayer Market Prices and when they were fetched). Import (on the Binders, Lists and Decks screens) makes a new binder, deck or list from either; a CSV's cards are found by ID or by number, name and printing.
- **Trading.** Two people join a live trade room with a QR code or a 6-digit code, pick cards from each other's binders open for trades with TCGplayer prices, and both accept; each phone updates its own collection. Trading is free, with one daily limit shared by all ArenaBox players.
- **iCloud Backup.** Optional: backs up the collection, binders, decks and lists to the person's own iCloud and keeps their iPhone and iPad the same. Export and import as a file work everywhere.

## Code map

Every file starts with what it's for, and every function says what it does. A reading order for a review:

1. **`src/types.ts`**: the shapes of the data.
2. **`src/store/`**: the data and every way to change it. `useStore.ts` (state and actions), `collection.ts` (the arithmetic on copies), `arrange.ts` (order and folders), `history.ts` (change history and undo), `references.ts` (which cards your data points at), `upgrade.ts` (data saved by earlier versions).
3. **`src/deck/`**: deck rules. `rules.ts` (limits), `catalog.ts` (sets, colors, printings, what fits a deck), `copies.ts` (real copies in decks, stand-ins), `validate.ts` (checking a deck), `stats.ts` (the numbers behind Deck Stats), `addCard.ts` (adding a card from any screen).
4. **`src/filters.ts`** and **`src/lists/missing.ts`**: filters and sorts; the two automatic lists.
5. **`src/catalog/`**: downloading card data and prices.
6. **`src/scan/`**: from a photo to a card. `parse.ts` (numbers and names in text), `fuzzy.ts` (misread text), `identify.ts` (which card), `printings.ts` (which printing), `art.ts` and `cardBox.ts` (comparing artwork).
7. **`src/iap.ts`** and **`src/purchases.ts`**: the in-app purchase (ArenaBox Pro) and the free limit.
8. **`src/cloud/`**: iCloud Backup. `sync.ts` (when and how it syncs), `merge.ts` (putting two devices' changes together), `icloud.ts` (where it's kept; the native side is `modules/arena-cloud/`).
9. **`src/themes.ts`**, **`src/theme.ts`**, **`src/appIcon.ts`**: colors and the matching app icon. Icons are made by `scripts/make-icons.mjs`.
10. **`src/log.ts`**: the log sent with bug reports.
11. **`src/trade/`**: trading. `protocol.ts` (messages, shared with the server), `room.ts` (the connection); the server is **`trade-server/`** (a Cloudflare Worker, see its README).
12. **`src/share/`**: exporting and importing one binder, deck or list. `itemFile.ts` (the .arenabox and CSV formats, and matching a CSV's rows to cards), `transfer.ts` (the share sheet and file picker); `import.tsx` (with the other screens, below) is the Import screen and `app/+native-intent.tsx` sends files opened in ArenaBox there.
13. **`src/components/`**: shared pieces of screens. `ui.tsx` (buttons, card rows), `ListFilter.tsx` (filter sheet and hooks), `AppMenu.tsx` (menus), `OrganizedList.tsx` (the Binders, Decks and Lists screens' list), `ItemSettings.tsx` (their settings menus), and the sheets.
14. **`app/`**: the screens; each file is a route (expo-router). `(tabs)/` holds the six tabs, each with its own stack of screens so the tab bar stays at the bottom: `(tabs)/(search)/index.tsx`, `(tabs)/(collection)/collection.tsx`, `(tabs)/(scan)/scan.tsx` (the scanner) and so on are the tabs themselves, and `(tabs)/(search,collection,scan,decks,trade,settings)/` holds the screens opened from them (card, binder, deck, list, History, Import…), which every tab gets its own copy of. Open those with `nav.push` (`src/nav.ts`), which keeps them in the tab in front.
15. **`plugins/`**: changes to the generated native projects.
16. **`patches/`**: fixes to libraries, applied by `npm install` (patch-package). `expo-sharing` anchors the share sheet at the bottom of the screen: from iOS 26 it's a small pop-up on iPhone too, and without an anchor it ran off the right edge.

The change history, decks and scanning are pure functions wherever possible, so they can be tested without a phone.

## Setup
1. Install **Node.js 20 LTS** (https://nodejs.org).
2. Install dependencies and align versions with the Expo SDK:
   ```bash
   npm install
   npx expo install --fix
   ```
3. Run on a device or emulator. The scanner uses native ML Kit, so this needs a dev build. **Expo Go won't work.**
   ```bash
   npx expo run:android   # needs Android Studio / SDK
   npx expo run:ios       # needs a Mac with Xcode
   ```
   Or build in the cloud with EAS, no local Android Studio or Xcode needed:
   ```bash
   npm i -g eas-cli && eas build --profile development --platform android
   ```
4. Open the app with an internet connection once; it downloads the card catalog (about 0.5 MB) in the background.

## Running on an iPhone

### Option A: Mac + Xcode (free; no paid Apple account)
1. On the Mac, install **Xcode** from the App Store and open it once to accept the license and install components.
2. Install the tools:
   ```bash
   xcode-select --install
   brew install node@20 cocoapods   # Homebrew: https://brew.sh
   ```
3. Clone and install:
   ```bash
   git clone https://github.com/MichaelKomnick/arena-box.git && cd arena-box
   npm install
   ```
4. In Xcode, go to **Settings → Accounts** and sign in with your Apple ID.
5. Plug the iPhone in with a cable and tap **Trust**. On the phone, go to **Settings → Privacy & Security → Developer Mode**, turn it on, and restart.
6. Build and install:
   ```bash
   npx expo run:ios --device
   ```
   Pick your iPhone from the list. If signing fails, open `ios/ArenaBox.xcworkspace` in Xcode. Under **Signing & Capabilities**, choose your Personal Team, then run the command again. If the bundle ID `com.arenabox.app` is taken, change it in `app.json` to something unique, like `com.yourname.arenabox`.
7. The first time it launches, iOS may block the app. Go to **Settings → General → VPN & Device Management**, select your Apple ID, and tap **Trust**.

With a free Apple ID, the app stops opening after 7 days. Rerun step 6 to reinstall it. Your collection survives a reinstall.

**Daily development:** run `npx expo start --dev-client` on the Mac, with the phone on the same Wi-Fi, and open ArenaBox. Code changes reload live.

### Option B: no Mac (cloud build with EAS)
This needs the paid **Apple Developer Program** ($99/yr).
```bash
npm i -g eas-cli
eas login
eas device:create                                          # register your iPhone
eas build --profile development --platform ios            # install via the link/QR code it prints
```

### iOS Simulator on an Apple Silicon Mac
Google ML Kit, which the scanner uses, has simulator code only for Intel Macs, so on an Apple Silicon Mac Xcode won't build ArenaBox for any simulator ("doesn't match ArenaBox.app's supported platforms"). To build for the simulator, leave ML Kit out first. Everything works except the Scan tab:
```bash
scripts/simulator-mlkit.sh on       # leave ML Kit out, then build for the simulator
scripts/simulator-mlkit.sh off      # put ML Kit back before any device, TestFlight, or App Store build
scripts/simulator-mlkit.sh status   # check which state the pods are in
```
It's off by default. It only takes effect when `ARENABOX_SIM_NO_MLKIT=1` is set during `pod install` (see `react-native.config.js`). An archive built while it's on would ship without the scanner, so always turn it off when you're done.

## Notes
- Card data comes from the companion `arena-box-data` repo: a daily job builds static JSON from [TCGCSV](https://tcgcsv.com) (TCGplayer data) and publishes it to Cloudflare Pages. The app checks a small manifest and downloads only the sets that changed, plus that day's prices.
- Unofficial fan project, not affiliated with Bandai or TCGplayer.

## License

[PolyForm Noncommercial 1.0.0](LICENSE.md): you may download, use, change and share ArenaBox for personal and other non-commercial purposes. Commercial use (selling it or a copy, publishing it in an app store, using it in a business) is not allowed. Union Arena card names, images and data belong to their owners and aren't covered by this license.
