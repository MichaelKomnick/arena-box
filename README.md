# ArenaBox: a collection and deck app for Union Arena

A cross-platform (Android + iOS) app for Union Arena players, built with Expo / React Native.

## Features
- **Card database search.** Searches the online Union Arena catalog (tcgapi.dev) by name or card number and shows images, rarity, set and market price.
- **Collection inventory.** Tracks normal and foil counts per card, with totals, collection value, filters, sorting and a series filter.
- **Deck builder.** Checks the 50-card deck size, the 4-copy limit per card number, a single series, and trigger limits where the data has them. Shows which cards you're missing from your collection and lets you share a deck list.
- **Camera scanner.** Reads the printed card number (e.g. `UA01BT/CGH-1-001`) on the device with Google ML Kit text recognition. It matches the number against your offline cache first and the API second, and adds the card to your collection automatically. It also has a foil toggle, a running session list with undo, and a printing picker when one number matches several cards.
- **Offline sets.** Download a whole set once so you can search and scan instantly without using API requests.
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
4. In the app, open **Settings**, paste a free tcgapi.dev API key, and download the sets you own.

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
src/api/tcgapi.ts  tcgapi.dev client (X-API-Key auth)
src/scan/          OCR text → card number parsing and identification
src/store/         Persisted state (zustand + AsyncStorage)
src/deck/          Deck legality rules
```

## Notes
- The free API tier allows 100 requests a day. Search runs when you submit, not on every keystroke, and every fetched card is cached on the device.
- Unofficial fan project, not affiliated with Bandai.
