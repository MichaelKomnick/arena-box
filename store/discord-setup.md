# Setting up the ArenaBox Discord

This guide sets up a small server where people can get build news, report bugs, and request features. Bug reports and feature requests use **forum channels**: each one becomes its own thread with tags, so they work like tickets without a bot.

The ready-to-paste text is in the boxes. Copy the text after each `>`.

---

## 1. The account

On Discord, every member can see the server owner's username. You have two options:

- **A separate ArenaBox account (recommended).**
  - Sign up at discord.com with a username like `arenabox` or `arenabox.dev` (a new account needs its own email address).
  - Then turn on two-factor authentication: **User Settings → My Account → Enable Two-Factor Auth**.
  - Switching accounts is quick (see step 9), so you don't have to keep logging in and out.
- **Your personal account.** This only makes sense if you don't mind members seeing your personal username. You can set a server nickname like "ArenaBox Dev", but people can still see your real username by tapping your name.

Use the account you choose for every step below.

## 2. Create the server

1. In the Discord app, tap **+** (Add a Server) at the bottom of the server list.
2. Choose **Create My Own**, then **For a club or community**.
3. **Server name:** `ArenaBox`
4. **Icon:** upload `assets/icon.png` from the repo, the 1024 × 1024 app icon. Discord crops it to a circle.
5. Tap **Create**.

## 3. Turn on Community

Turning on Community unlocks announcement channels, a rules screen, and safety settings.

1. Open **Server Settings → Enable Community** and tap **Get Started**.
2. **Safety checks:** set the verification level to at least Low (members need a verified email). Turn on the explicit media content filter for all members.
3. **Basics:** when it asks for a rules channel and a community updates channel, choose **Create one for me**. You'll rename the rules channel in step 4. The community updates channel is not an announcements channel: only moderators see it, and Discord posts its own notices there. You make `#announcements` yourself in step 4.
4. Agree to the guidelines and finish.

## 4. Channels

First delete the channels Discord created that aren't listed here, like **voice** channels you won't use. For each channel below, tap **+** next to a category (or long-press the server name → **Create Channel**) and pick the type shown.

**Category: START HERE**

| Channel | Type | Who can post |
|---|---|---|
| `#welcome` | Text (rename the rules channel Discord created) | Only you |
| `#announcements` | Announcement | Only you |

To make `#announcements`, tap **+** next to START HERE and choose **Announcement** as the channel type. That type only appears once Community is on. If you already made it as a text channel, open **Edit Channel → Overview** and turn on **Announcement Channel** instead.

For both, open **Edit Channel → Permissions → @everyone** and turn **Send Messages** off. You keep posting rights as the owner.

**Category: FEEDBACK**

| Channel | Type | Who can post |
|---|---|---|
| `#bug-reports` | Forum | Everyone |
| `#feature-requests` | Forum | Everyone |

**Category: COMMUNITY**

| Channel | Type | Who can post |
|---|---|---|
| `#general` | Text | Everyone |

Keep the community updates channel Discord created (it may be named `#moderator-only`). Community servers have to have one, so Discord won't let you delete it. Only you and moderators can see it, and Discord sends its own notices there. Drag it to the bottom of the list so it's out of the way.

Delete the **General** voice channel, and drag the existing `#general` text channel into COMMUNITY.

## 5. Set up the forums

### #bug-reports

**Edit Channel → Overview:**

- **Post Guidelines:**

> Found a bug? Start a post with one bug per post, and fill in:
> - **App version:** the build number shown for ArenaBox in the TestFlight app (for example, Build 22)
> - **Device:** iPhone or iPad, and its iOS version
> - **What happened:**
> - **What you expected:**
> - **Steps to make it happen again:**
> - A screenshot or screen recording, if you can
>
> If the app crashed or something looks wrong with your data, also send a report from Settings → Report A Bug. It attaches the app's log, which helps a lot.

- **Tags:** turn on **Require people to select tags when posting**, then add:
  - `Bug` (people choose this one)
  - `Crash` (people choose this one)
  - `Confirmed` (moderator only)
  - `Fixed In Next Build` (moderator only)
  - `Can't Reproduce` (moderator only)
  - `Not A Bug` (moderator only)
- **Default Sort Order:** Recently Active

### #feature-requests

- **Post Guidelines:**

> Want ArenaBox to do something new? Start a post with one idea per post. Say what you want to do and why it would help you.
>
> Search first: if someone already asked, add a 👍 to their post instead. 👍 counts help decide what gets built next.

- **Tags:** turn on **Require people to select tags when posting**, then add:
  - `Collection`, `Decks`, `Scanning`, `Trading`, and `Other` (people choose these)
  - `Planned`, `Added`, and `Not Planned` (moderator only)
- **Default Reaction:** 👍
- **Default Sort Order:** Recently Active

To make a tag moderator only, edit the tag and turn on **Only allow moderators to apply this tag**.

### Post the first request

To start #feature-requests, post the request a tester has already made:

> **Title:** Record the serial number of serialized cards
>
> **Tag:** Collection
>
> A tester asked to record which number of a serialized card they own (for example, 023/100).

## 6. Fill in the info channels

### #welcome

Post this, then pin it (long-press it → **Pin Message**):

> **Welcome to the ArenaBox Discord!**
>
> ArenaBox is an iPhone and iPad app for your Union Arena collection, decks, and trades. It's made by one developer, so thanks for helping make it better.
>
> **Where to go**
> - **#announcements:** new builds and what changed
> - **#bug-reports:** something broken? Start a post (the template is in the post guidelines)
> - **#feature-requests:** ideas for new features. Add a 👍 to the ones you want
> - **#general:** anything else about ArenaBox or Union Arena
>
> **Rules**
> 1. Be kind. No harassment, hate speech, or personal attacks.
> 2. No spam, ads, or self-promotion.
> 3. No selling, buying, or trading cards for money here.
> 4. Keep it safe for everyone: no NSFW content.
> 5. Don't share personal information, yours or anyone else's.
>
> I check in a few times a week, so replies can take a day or two.
>
> **Links**
> - Website, help, and privacy policy: https://arenabox.michaelkomnick.me
> - Join the beta: https://arenabox.michaelkomnick.me/#beta
> - In the app: Settings → Report A Bug sends a report with the app's log

### #announcements

When there's a new build, post it like this:

> **Build 22 is on TestFlight**
> - Deck Stats now shows the odds of drawing each card, what your life cards hold, and what taking damage turns up
> - Each deck card now has one **Copies** button. **Change Owned Printing** fixes copies you marked with the wrong printing
> - Deck counts are red when copies are missing, yellow with stand-ins, and green when complete
>
> Update from the TestFlight app.

## 7. Safety

- **Server Settings → AutoMod:** turn on **Block Mention Spam** and **Block Suspected Spam Content**. Optionally, turn on **Block Commonly Flagged Words**.
- **Server Settings → Safety Setup:** keep **DM spam filtering** on, and turn on **Hide links in DMs from suspected spammers**.

## 8. The invite link

1. Long-press the server name → **Invite People**.
2. Tap **Edit invite link** and set **Expire After: Never** and **Max Number of Uses: No limit**.
3. Copy the link (for example, `https://discord.gg/abc123`).

Give the link to Claude. Claude then:
- adds a **Join The Discord** button to the website and to the app's Settings, next to Open The Website;
- posts nothing on your behalf. You share the link in the Facebook group.

## 9. Using two accounts on one device

The Discord app can stay signed in to several accounts and switch between them without logging out:

- **iPhone or iPad:** tap your profile picture (the **You** tab), then tap your name at the top, then **Switch Accounts → Add an Account**. Sign in with the other account once. After that, switching is two taps.
- **Mac or PC:** click your profile picture at the bottom left, then **Switch Accounts → Add an Account**.

After that, both accounts stay signed in. Discord's own help pages cover the details, including how notifications work for the account you aren't using.
