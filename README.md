# ArenaBox: a collection and deck app for Union Arena

A cross-platform (Android + iOS) app for Union Arena players, built with Expo / React Native.

## Features
- **Card database.** The whole Union Arena catalog (about 7,000 cards) lives on the phone, downloaded from the [ArenaBox data service](https://arena-box-data.pages.dev/v1/manifest.json) and refreshed daily with TCGplayer market prices. Search by name, number or set as you type, even offline. No account or API key needed.
- **Collection inventory.** Binders for each physical binder or box, per-binder counts, totals, collection value, filters, sorting, a series filter, multi-select to move or delete cards, and − / + on every card.
- **Deck builder.** Checks the 50-card deck size, the 4-copy limit per card number, a single series, and trigger limits where the data has them. Shows which cards you're missing from your collection and lets you share a deck list.
- **Camera scanner.** Reads the printed card number (e.g. `UA01BT/CGH-1-001`) on the device with Google ML Kit text recognition and matches it against the saved catalog. Adds cards straight into a chosen binder, or (Auto-Add off) into a review list first; flags cards whose printing (regular, box topper, promo) needs checking; keeps a scan history.
- **Backup.** Export and import your collection and decks as JSON.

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

## Project layout
```
app/(tabs)/        Search, Collection, Scan, Decks, Settings tabs (expo-router)
app/card/[id].tsx  Card detail and collection counts
app/deck/          Deck editor and add-cards modal
src/catalog/       Catalog download from the data service, and the one-time move from old tcgapi.dev card IDs
src/scan/          OCR text → card number parsing and identification
src/store/         Persisted state (zustand + AsyncStorage)
src/deck/          Deck legality rules
```

## Notes
- Card data comes from the companion `arena-box-data` repo: a daily job builds static JSON from [TCGCSV](https://tcgcsv.com) (TCGplayer data) and publishes it to Cloudflare Pages. The app checks a small manifest and downloads only the sets that changed, plus that day's prices.
- Unofficial fan project, not affiliated with Bandai or TCGplayer.
