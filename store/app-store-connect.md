# App Store Connect: App Privacy and listing

Drafts for the 1.0 page. Copy the text after each `>`. Character counts are checked against
Apple's limits.

---

## Part 1: App Privacy (App Store Connect → ArenaBox → App Privacy)

Apple asks: "Do you or your third-party partners collect data from this app?" Here, "collect"
means data leaves the device **and** you can access it for longer than it takes to handle the
request in real time.

**Answer: Yes**, for two data types:

- the trade room: the trade server keeps the nickname and the traded cards for up to 2 hours,
  which is longer than "real time";
- beta tester codes: the server keeps Apple's ID for each TestFlight install, so each tester gets
  one free Pro code (see the privacy policy's "Beta tester codes").

Declaring both is the safe, honest choice, and it matches the privacy policy.

### Data type 1: the trade room

**User Content → Other User Content** (the trade nickname, and the card lists shared in a trade)

| Question | Answer |
|---|---|
| Used for | **App Functionality** only |
| Linked to the user's identity? | **No** (no accounts; the random reconnect ID isn't tied to a person) |
| Used for tracking? | **No** |

### Data type 2: beta tester codes

**Identifiers → User ID** (the appTransactionId in Apple's signed install record: an ID Apple makes
for one Apple Account's download of the app)

| Question | Answer |
|---|---|
| Used for | **App Functionality** only (one Pro code per tester) |
| Linked to the user's identity? | **Yes** (the ID stands for one person's Apple Account, even though the server never learns a name or email) |
| Used for tracking? | **No** |

It's not "optional disclosure": the check runs by itself each time the app opens. App Store
installs that were never in the beta send the ID too, but the server checks it and keeps nothing.
Once the codes are handed out and the tester list is deleted (the policy promises this), untick
User ID again.

### Everything else: not collected, and why

| Data | Why it isn't "collected" |
|---|---|
| Collection, binders, decks, lists | Stay on the device |
| iCloud Backup | Goes to the person's own private iCloud; you can't access it |
| Camera / photos | Read on the device; never sent |
| Purchases | Apple handles them; you get no purchase data of your own |
| Bug reports | Optional and sent by the person in Mail (Apple's "optional disclosure" exception: not part of the main function, the person chooses to send it, and sees what's in it) |
| Card data and price downloads | Carry nothing about the person; no logs are kept |
| Other identifiers (device ID, advertising ID), usage data, diagnostics, location, contacts | None |

**Result on the store page:** "Data Linked to You: Identifiers" and "Data Not Linked to You: User
Content". No "Data Used to Track You".

### If you'd rather declare bug reports too

Bug reports fit Apple's optional-disclosure exception (optional, infrequent, not the app's main
purpose, the person sees exactly what's sent and sends it from Mail with their own address
showing). If you'd still rather declare them, tick these as well, each **App Functionality**,
**Linked to the user** (the report arrives with their email address), **not tracking**:

- **Contact Info → Email Address** (the address the report comes from)
- **Diagnostics → Crash Data** (the log from a session that may have crashed)
- **Diagnostics → Other Diagnostic Data** (the app's log, app and system version, and counts)

The store page would then also show "Data Linked to You: Contact Info, Diagnostics".

---

## Part 2: App Store listing (App Store Connect → ArenaBox → 1.0 Prepare for Submission)

### A note on the name "Union Arena"

Union Arena is Bandai's trademark. Apple's guidelines (5.2.1 and 2.3.7) don't allow trademarks
you don't own in the **app name, subtitle, or keywords**. Naming the game in the **description**
to say what the app works with is normal, as long as the description also says the app is
unofficial. So these drafts keep "Union Arena" out of the name, subtitle, and keywords.

### App Name (max 30)

> ArenaBox

### Subtitle (max 30)

> TCG Collection & Deck Tracker

### Category

- **Primary:** Reference
- **Secondary:** Utilities

### Promotional Text (max 170, can be changed any time without a new version)

> Organize your collection in binders, build decks from the cards you own, and always know where every card is. Trade with friends online or in person. No account needed.

### Description (max 4,000)

> ArenaBox is a collection and deck tracker for players of the Union Arena trading card game. Keep track of every card you own, and build decks from your own collection.
>
> YOUR COLLECTION, ORGANIZED: Make binders that match your real binders and boxes, track how many copies you have, and see what your collection is worth. Make lists for wants and trades, and keep everything in folders in the order you like.
>
> DECKS LINKED TO YOUR COLLECTION: Build a deck, and ArenaBox shows which cards you already own and which you're missing. Pull the copies you own out of your binders and into the deck, so you always know where every card is, and they go back to the right binder when you take them out. Short on an alternate printing? Use another printing of the same card as a stand-in. ArenaBox checks deck size, copy limits, and series as you go, and Stats show your deck's energy curve, energy made, BP, triggers, Action Point costs, and card types, plus your odds of drawing each card and what your life cards hold.
>
> TRADE WITH FRIENDS: Start a trade and share the 6-digit code or QR code, so a friend can join from anywhere. Pick cards from each other's trade binders with prices side by side. When you both accept, both collections update.
>
> SEARCH EVERY CARD: The whole card list lives on your iPhone or iPad, so searching by name, number, or set works even offline. Filter by series, color, rarity, type, and more, and see each card's details and current TCGplayer market price.
>
> SCAN YOUR CARDS: Point the camera at a card, and ArenaBox recognizes it. Review scanned cards before adding them, or add them straight to a binder.
>
> SHARE AND BACK UP: Share any binder, deck, or list as an ArenaBox file with other players, or export a spreadsheet (CSV) with prices. iCloud Backup keeps your iPhone and iPad in sync.
>
> NO ACCOUNT NEEDED: No sign-up, no ads, no tracking. Your collection stays on your devices and in your own iCloud.
>
> ARENABOX PRO: The free version lets you make 5 binders, decks, and lists total (for example, 3 binders and 2 decks). Your Unsorted cards and the automatic Missing lists don't count toward the limit. ArenaBox Pro is a one-time purchase, not a subscription. It removes the limit, so you can make as many binders, decks, and lists as you like, and adds extra color themes, accent colors, and matching app icons.
>
> ArenaBox is an unofficial fan app. It is not affiliated with, endorsed by, or sponsored by Bandai or TCGplayer. Union Arena and all card names and images are the property of their respective owners. Prices are TCGplayer market prices: a rough estimate from TCGplayer's own calculations, not necessarily what a card is really worth. Check current prices yourself before buying, selling, or trading.

### Keywords (max 100, comma-separated, no spaces needed)

> trading card,card game,builder,binder,scanner,price,anime,trade,cards,value,manager,organizer,ua

### Support URL

> https://arenabox.michaelkomnick.me

### Marketing URL (optional)

> https://github.com/MichaelKomnick/arena-box

### Privacy Policy URL

> https://arenabox.michaelkomnick.me/privacy

### Copyright

> 2026 Michael Komnick

---

## Part 3: Age rating (App Information → Age Rating → Edit)

Apple's questionnaire, with the answer for each part and why.

| Section | Answer | Why |
|---|---|---|
| Parental controls / age assurance | No | ArenaBox has neither |
| Unrestricted web access | No | Links (View On TCGplayer, TCGCSV) open in Safari, not inside the app |
| User-generated content | No | Nothing people write is published; the only text shared is a trade nickname, seen only by the person you trade with |
| Messaging and chat | No | Trades have no chat |
| Advertising | No | No ads |
| Mature or suggestive themes | **Infrequent/Mild** | Some card art shows characters in underwear or revealing outfits (see below) |
| Sexual content or nudity, graphic sexual content | None | No nudity or sexual acts in the card art |
| Horror, profanity, alcohol/tobacco/drugs | None | |
| Medical or wellness | No | |
| Gambling, simulated gambling, contests, loot boxes | None / No | Prices are shown, but nothing is bought, sold, or won in the app |
| Cartoon or fantasy violence | **Infrequent** | Some card art shows fighting |
| Guns or other weapons | **Frequent** | Many characters carry weapons, mostly swords |
| Realistic violence, prolonged violence | None | |

**Suggestive card art.** Some cards show characters in underwear or with lots of cleavage, but
no nudity or sexual activity. That fits Apple's "Mature or Suggestive Themes" (mild, infrequent),
not "Sexual Content or Nudity", which is for sexual acts or nudity. Answering it this way likely
raises the rating to about 13+; App Store Connect shows the resulting rating as you answer.

**Weapons and violence.** Weapons (mostly swords) appear on many cards, so Frequent; fighting
is less common, so cartoon violence is Infrequent.

## Part 4: ArenaBox Pro (Monetization → In-App Purchases → ArenaBox Pro)

Price ($3.99) and product ID (com.arenabox.app.pro, non-consumable) are already set.

### Localization (English (U.S.))

**Display Name (max 30)**

> ArenaBox Pro

**Description (max 45)**

> Unlimited binders, decks, and lists + themes

### Review Information

**Screenshot:** the Settings tab scrolled to the ArenaBox Pro section, showing the Unlock button
(any iPhone screenshot works; it's only seen by the reviewer). I can take it from the Simulator.

**Review Notes**

> ArenaBox Pro is a one-time, non-consumable purchase. Free users can make 5 binders, decks, and lists in total; Pro removes that limit and unlocks the Black, Ocean, Forest, and Sakura themes, every accent color, and matching app icons. To find it: Settings tab → ArenaBox Pro → Unlock. It's also offered when a free user tries to make a 6th binder, deck, or list, or picks a paid theme. Restore Purchases is in the same section.

## Part 5: Submit 1.0 (App Store Connect → ArenaBox → 1.0 Prepare for Submission)

Screenshots, text, privacy, and age rating are done. Last steps on the 1.0 page:

1. **Build:** tap **Add Build** and choose **1.0.0 (23)**. It shows up about 15–30 minutes after upload, once Apple finishes processing it.
2. **In-App Purchases and Subscriptions:** tap **+** and select **ArenaBox Pro**. The first in-app purchase has to be submitted together with an app version. Before that, open ArenaBox Pro (Part 4) and upload the review screenshot `store/screenshots/review/pro-unlock.png`. Its status should say **Ready to Submit**.
3. **App Review Information:**
   - **Sign-in required:** No.
   - **Contact:** your name, phone, and email (only Apple sees these).
   - **Notes:**

> ArenaBox is an unofficial collection and deck tracker for the Union Arena trading card game. No account or sign-in is needed: open the app and it downloads the card list (a few seconds on first launch).
>
> To try the main features:
> - Search tab: type a card name (for example "Ichigo") and tap a card to add copies to your collection.
> - Collection tab: binders and lists of your cards. Decks tab: tap New Deck to build a deck, then Stats for its charts and draw odds.
> - Scan tab: point the camera at a Union Arena card. Without a card, you can use the other tabs instead.
> - Trade tab: needs two devices running ArenaBox. One taps Start A Trade, the other joins with the 6-digit code or QR code.
>
> ArenaBox Pro is a one-time, non-consumable in-app purchase: Settings → ArenaBox Pro → Unlock. It removes the limit of 5 binders, decks, and lists, and unlocks extra themes, accent colors, and app icons. Restore Purchases is in the same section.
>
> People who tested the TestFlight beta receive a free one-time offer code for ArenaBox Pro. For them only, Settings → ArenaBox Pro shows the code and a Redeem Code button, which opens Apple's offer code sheet. Other users never see this.
>
> Settings → Help links to the app's website and to the ArenaBox Discord, where users report bugs and request features.
>
> Card data and prices come from TCGplayer through the public TCGCSV service. The app is not affiliated with Bandai or TCGplayer, and says so in Settings (at the bottom).

4. **Version Release:** choose **Manually release this version**. After approval, the version waits as **Pending Developer Release** until you tap **Release This Version**.
5. Tap **Add for Review**, then **Submit to App Review**. Review usually takes 1–2 days.

## After approval, before you release

1. Create the beta testers' Pro offer codes (Monetization → In-App Purchases → ArenaBox Pro → Offer Codes), download the CSV, and give Claude its path. Don't commit it.
2. On release day, close the public TestFlight link (TestFlight → External Testing → your group → Public Link → Disable).
3. Tap **Release This Version**.
