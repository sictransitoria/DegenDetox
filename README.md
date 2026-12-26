# Degen Detox

A personal website blocker for Brave, Chrome, and Edge.

Degen Detox blocks the sites that offer easy dopamine, the quick hits that eat an evening and give nothing back. It focuses on three categories: **gambling** (including prediction markets and sweepstakes casinos), **adult content (pornography)**, and **social media**. You can also add any other site yourself.

When a site is blocked, you don't get a generic "access denied" screen. You see **your own reason** for doing this, in your own words, and you're asked to take three slow breaths before you can leave. The point isn't to punish you. It's to remind you, right when it counts, of the decision you already made.

---

## Features

- **Three built-in categories: Gambling, Adult, and Social media.** Each one has a starter list of well-known sites and an iOS-style on/off switch. All three are **on** by default. See [Categories](#categories).
- **Keyword blocking.** New or unknown sites are caught when their web address contains words like "casino" or "porn", with care taken to avoid false alarms. You can also add your own **Extra keywords** under each category, including Social media.
- **My sites.** Add any other site yourself. It's blocked immediately, with no restart, and stays blocked even if a category is turned off. Any tabs you already have open on that site are sent to the block page right away. In the popup, **Block this site** sits at the top and adds the site you're looking at in one click (it hides itself on browser pages like `brave://` and on the block page, and shows **Already blocked** when the site is already covered).
- **Always allow.** A list of sites that skip the category and keyword blocks (for example, a news site that happens to have "poker" in its name). Your own **My sites** blocks still win, so a site that My sites already covers cannot be added here. Removing a site from this list also sends open tabs to the block page if a block applies again.
- **Test a site.** Paste any address in the popup or full page to see, in plain English, whether it would be blocked and why (your lists, a category, a keyword, or a category that's currently off). Text that isn't a website address is rejected with a short message.
- **4-digit code lock.** On the full page you can set a 4-digit code. While it's on, anything that weakens your blocking asks for it first, then the usual wait and confirm. Only a salted hash is saved, never the code itself. After 5 wrong tries, further tries are blocked for 1 minute. If you forget it, a 24-hour reset will turn the lock off. The lock protects your settings; it can't stop someone from removing the extension on the browser's extensions page.
- **Address clean-up.** Whatever you paste is trimmed to the bare domain. `https://www.Example.com/page?x=1` becomes `example.com`. Text that isn't a real web address is rejected with a short message.
- **Subdomains are covered.** Blocking `reddit.com` also blocks `old.reddit.com` and every other subdomain. This applies everywhere: categories, My sites, and Always allow.
- **Embedded content is blocked too.** A blocked site can't sneak in through a frame on another page.
- **Deliberate undo.** Anything that weakens your blocking takes a 5-second wait and a second click: removing one of your sites, turning a category off, removing an extra keyword, or adding a site to Always allow. If a 4-digit code lock is on, you'll be asked for the code before that wait starts. Things that make blocking stronger (adding a site or keyword, turning a category on, removing from Always allow) are instant, including any tabs you already have open.
- **My why.** Your reason, written once, shown as the headline on every block page.
- **Breathing pause.** The block page walks you through **3 slow breaths** before you can leave (about 36 seconds). See [The block page](#the-block-page).
- **Reflection box.** An optional "What are you actually looking for right now?" box on the block page. Your last 50 answers are saved and readable in the popup.
- **Streak tracker.** Days since your last block, your best streak, a progress bar toward your next milestone, and badges at 1, 3, 7, 30, and 90 days. Earned badges have a gentle glow. The first time you earn one, the next time you open the popup or full page it celebrates with a short confetti burst, a pop on the badge, and a message like "3-day badge earned!".
- **Weekly stats.** A chart of blocks per day for the last 7 days (colored by category), your hardest hours, your top blocked sites, and a per-category breakdown.
- **Site icons.** Sites show their own icon (from your browser's local cache) in your lists, the stats, and the block page. If there isn't one, a colored letter badge is shown instead.
- **Light and dark mode.** The frosted-glass design follows your system theme.
- **Full-page view.** Use **Open as full page** at the bottom of the popup for a bigger version of the same screen with every section expanded.

---

## Categories

The lists live in `categories.js`. Every domain also covers its subdomains.

| Category | What it covers | Built-in sites | Built-in keywords |
| --- | --- | --- | --- |
| **Gambling** | Sportsbooks, online casinos, poker, daily fantasy and pick'em apps, sweepstakes casinos, crypto casinos, prediction markets | 80 (e.g. DraftKings, FanDuel, BetMGM, Caesars Sportsbook, bet365, PrizePicks, Underdog, Fliff, Bovada, PokerStars, Stake, Chumba, McLuck, High 5, Kalshi, Polymarket, PredictIt, plus more sportsbooks, sweepstakes casinos, and prediction markets) | Yes (16) |
| **Adult** | Porn tube sites, cam sites, creator platforms, hentai and image boards, and clearly NSFW AI chat/companion sites | 120 (e.g. Pornhub, XVideos, XNXX, xHamster, OnlyFans, Chaturbate, plus many more tube, cam, creator, hentai, and NSFW AI sites) | Yes (46) |
| **Social media** | Feeds and endless scrolling | 13 (Facebook, Instagram, TikTok, X/Twitter, Reddit, Snapchat, Threads, Tumblr, Pinterest) | None built in; you can add your own |

### Keyword blocking

A site is also blocked if its **address** (the part before the first `/`) contains a keyword for an enabled category. The popup and full page keep the built-in keywords (read-only) behind a **Built-in keywords** header you can expand, and let you add **Extra keywords** of your own. Extra keywords stay visible.

Built-in highlights:

- **Gambling:** casino, sportsbook, sportsbet, betting, gambl (gamble/gambling), poker, roulette, blackjack, slots, bingo, sweepstake, wager, lotto, lottery, bookie, parlay
- **Adult:** porn, porno, xxx, nsfw, hentai, camgirl, nude/nudes, plus distinctive names and compounds like xnxx, xvideo, onlyfans, camsex, sexcam, adultcam, erotic, fetish, escort, rule34, and others listed in the extension
- **Social media:** no built-in keywords, but you can add your own under that category

To add a keyword, type it under the category and click Add. It takes effect immediately, including any tabs you already have open. A keyword must be at least 3 characters and can only use letters, numbers, and dashes. If it would also block a well-known normal site (for example, adding "sex" would catch Essex), you'll see a warning and can choose Add anyway. Removing an extra keyword takes a 5-second wait and a confirm.

To avoid blocking normal sites by accident:

- Only the site's address is checked, not the page path. A news article at `news.com/casino-article` is **not** blocked.
- Short words that hide inside ordinary names are left out of the built-in lists on purpose. "bet" is not used (it's in "alphabet" and "betterhelp"), and "sex" is not used (it's in "Essex", "Middlesex", and "Sussex").
- If a normal site still gets caught, add it to **Always allow**.

Keyword blocking turns off along with its category. Your extra keywords are saved and included in Export/Import.

### Which rule wins

1. **My sites** (your own blocks) always win.
2. **Always allow** comes next. It overrides category and keyword blocks.
3. **Categories and keywords** apply to everything else.

So a site that is in both My sites and Always allow stays **blocked**.

### Changing the built-in lists

Edit the `domains` or `keywords` list for a category in `categories.js`, then reload the extension (see below). For a one-off site, use **My sites** or **Always allow** in the popup. For a word you keep seeing in new site addresses, add it as an **Extra keyword** under that category.

---

## The block page

When a blocked site tries to load, you see:

1. **The site's name and icon**, with a tag for its category (Gambling, Adult, Social media) when a category caught it.
2. **Your why**, in large type. If you haven't written one yet, a short default message is shown.
3. **The block count and streak.** For example: "Gambling block #3 · Streak before this: 4 days · Best: 9 days."
4. **One breathing pause.** A glowing circle guides you through 3 breaths:
   - **Breathe in** for 4 seconds while the circle grows (counting 4, 3, 2, 1),
   - **Breathe out** for 8 seconds while it shrinks (counting 8 down to 1),
   - shown as "Breath 1 of 3", "Breath 2 of 3", "Breath 3 of 3".
   That breathing pause is the wait before you can leave. The **Go back** and **Close tab** buttons unlock only after the third exhale, about 36 seconds in total.
5. **"What are you actually looking for right now?"** An optional box. Type an answer and click **Save**, or just leave; anything you typed is saved when you click Go back or Close tab. Only you ever see it.

A simple page refresh doesn't count as a new block, and it keeps the block count and the remaining pause. Blocked content inside a frame on another page shows the reminder only, without the pause.

---

## Streaks and stats

Open the popup (or the full page) to see:

- **Current streak:** days (and hours) since your last block. Before your first block, it counts from when you installed the extension.
- **Best streak:** your longest stretch without a block.
- **Progress bar:** a horizontal glass bar that fills from left to right toward your next badge, with labels like "14h / 1 day" and "Next: 3-day badge". Each badge starts a fresh bar (for example, from 3 days to 7 days). After 90 days it stays full and reads "All badges earned".
- **Milestone badges: 1, 3, 7, 30, 90 days.** Badges you've reached in the current streak light up gold with a soft glow. Badges you reached in a past streak have a dashed outline. The first time you earn a badge, the next time you open the popup or full page you'll get a short celebration (confetti, a pop on the badge, and a message like "3-day badge earned!"). Each celebration plays once for that streak; if the streak resets and you earn the badge again, it celebrates again. If you prefer reduced motion, you get a static highlight instead of motion.
- **Last 7 days:** a bar chart of blocks per day, each bar split by category color (orange = Gambling, pink = Adult, blue = Social media, gray = My sites). Today is in bold.
- **Hardest hours:** a 24-hour strip and your top 3 hours for blocks this week.
- **Top sites:** the 5 sites you were blocked from most this week.
- **Recent blocks:** each recent block this week, with the rule that caused it (My sites, a category list entry, or a category keyword).
- **By category:** blocks per category this week and all time. Keyword blocks count under their category.
- **What I was looking for:** your last 50 answers from the block page, newest first, with the date, site, and category.

Every block is logged with its time, site, category, and the rule that caused it. The log keeps about 90 days, then older entries drop off automatically.

---

## First run

Right after installing, a short welcome page opens in a new tab:

1. **What it does:** blocking, your reminder, and privacy in three lines.
2. **Pick categories:** Gambling, Adult, and Social media start on. Switching one off here is instant (outside setup it takes the 5-second confirm).
3. **Write your why:** with a few optional example prompts to start from.
4. **How it works when you're tempted:** the breathing pause, the reflection question, and your streak, which starts at install time.

Click **Finish** and the tab closes. If you close it early, the popup shows a gentle **Finish setting up** prompt until you complete it. Updating from an earlier version never shows the welcome page or changes your settings.

---

## Install (Brave)

1. Open Brave and go to `brave://extensions` in the address bar.
2. Turn on **Developer mode** (the toggle in the top-right corner).
3. Click **Load unpacked**.
4. Select this folder: `C:\Users\micha\source\repos\DegenDetox`
5. Optional: click the puzzle-piece icon in the toolbar and pin **Degen Detox** so it's always one click away.
6. Test it: visit `kalshi.com`. You should land on the Degen Detox reminder page.

### Chrome and Edge

The steps are the same; only the address changes:

- **Chrome:** `chrome://extensions` → Developer mode (top-right) → Load unpacked → pick the folder.
- **Edge:** `edge://extensions` → Developer mode (left sidebar) → Load unpacked → pick the folder.

---

## How to use

1. **Write your why.** Click the Degen Detox icon, and in **My why** type the real reason you're doing this. Keep it short and honest; it's what you'll see when you're tempted.
2. **Check your categories.** Gambling, Adult, and Social media start switched on (green). To turn one off, click its switch, wait out the 5-second countdown, then click **Turn off**. To turn it back on, click the switch once.
3. **Add your own sites.** Type a site in **My sites** and press **Enter** or click **Add**. You can paste a full link; it's cleaned up for you. In the popup, you can also click **Block this site** at the top to add the tab you're on.
4. **Allow a site if you need to.** Open **Always allow**, type the site, click **Allow**, wait 5 seconds, then click **Confirm**. A site that My sites still blocks is refused, because allowing it would have no effect. To remove a site from the list, click **Remove** (instant).
5. **Test an address.** Paste a link or domain into **Test a site** and click **Test** to see whether it would be blocked and why.
6. **Remove one of your sites (if you really mean it).** Click **Remove**, wait out the 5-second countdown, then click **Confirm**.
7. **Check in on your progress.** Your streak sits near the top of the popup; the 7-day chart, hardest hours, top sites, and your reflections are further down.
8. **Optional: turn on a 4-digit code lock.** On the full page, under **4-digit code lock**, choose a 4-digit code. From then on, weakening your blocking asks for it first.

Your own list starts empty. The categories already cover the common sites, so only add what they miss.

---

## Privacy

- **Everything stays on your computer.** Your sites, why, settings, block log, streaks, and reflections are kept in the browser's local extension storage. Nothing syncs to an account or a server.
- **No network requests.** The extension doesn't contact any server. There are no analytics, no tracking, no ads, and no fonts, scripts, or images loaded from the internet. The category lists are built in, not downloaded.
- **Site icons come from your browser, not the internet.** They're read from the browser's own icon cache using its built-in favicon feature (the `favicon` permission). No outside icon service is used. A site you've never visited (which includes most blocked sites) simply gets a letter badge.
- **About the "read and change data on all websites" warning.** When you load the extension, the browser warns that it can read and change data on all websites. That permission is what lets Degen Detox send a blocked site to the reminder page. The blocking itself is done by the browser's built-in blocking engine (`declarativeNetRequest`). The extension hands the browser a short list of rules and never sees the pages you visit or what's on them. It can't read your pages, passwords, or form data. If you turn on the 4-digit code lock, only a salted hash is stored on this device, never the code itself, and it is never included in an export.

---

## File structure

```
DegenDetox/
├── manifest.json      Extension settings: name, permissions, popup, block page, icons
├── categories.js      Built-in Gambling / Adult / Social media site lists and keywords
├── match.js           Shared URL matching for blocking rules and open tabs
├── background.js      Turns My sites, Always allow, enabled categories, and keywords
│                      into blocking rules; rebuilds them on install, browser start,
│                      and whenever something changes; then sends newly blocked
│                      open tabs to the block page
├── stats.js           Streak, milestone, weekly chart, hours, top sites, and logging math
├── favicons.js        Site icons from the browser's local cache, with letter fallback
├── popup.html         The toolbar popup
├── options.html       The same screen as a full page
├── popup.js           Streak, switches, My sites, Block this site, Test a site, Always allow, 4-digit code lock, export/import, My why, stats, reflections
├── blocked.html       The reminder page shown instead of a blocked site
├── blocked.js         Your why, breathing pause, reflection box; logs each block
├── welcome.html       First-run setup page (opens once, on install)
├── welcome.js         Setup steps: categories, your why, how it works
├── styles.css         Shared frosted-glass styling, switches, chart, light and dark mode
├── README.md          This file
├── PRIVACY.md         Privacy policy (all data local, nothing collected)
├── CHANGELOG.md       Release notes, starting at 1.0.0
├── STORE_LISTING.md   Chrome Web Store listing draft, permissions, assets, policy notes
├── scripts/
│   ├── build-zip.ps1  Builds dist-release\degen-detox-<version>.zip for upload
│   ├── check-v103.js  Checks URL matching and badge celebration logic
│   └── check-v104.js  Checks keyword matching, false positives, and regex validity
└── icons/
    ├── icon16.png
    ├── icon32.png
    ├── icon48.png
    └── icon128.png
```

---

## Backup: export and import

On the full page (**Open as full page** in the popup), the **Backup** card has two buttons:

- **Export settings** saves a file like `degen-detox-settings-2026-12-01.json` to your Downloads folder. It includes your category switches, My sites, extra keywords, Always allow list, and why text. It never includes your 4-digit code, or the lock's hash, salt, or reset timer.
- **Import settings** lets you pick a file, then shows a preview of what will be added or removed. Choose **Merge** to add only, or **Replace** to make your settings match the file. A merge that only adds blocks applies right away. Anything that weakens blocking (including adding Always allow entries, turning a category off, or removing sites or keywords) goes through the 4-digit code lock if it's on, then the usual 5-second wait and confirm. Files that aren't a Degen Detox settings export are rejected with a short message. Older Degen Detox backup files are still accepted.

The file never leaves your computer unless you move it yourself.

---

## Version and publishing

- The version lives in one place: `"version"` in `manifest.json` (currently **1.0.8**). The small "Degen Detox v1.0.8" line at the bottom of the popup, full page, and block page reads it automatically.
- To ship an update: raise the version in `manifest.json`, add an entry to `CHANGELOG.md`, then build the upload zip:

  ```powershell
  powershell -ExecutionPolicy Bypass -File scripts\build-zip.ps1
  ```

  This creates `dist-release\degen-detox-<version>.zip` with only the files the extension needs (no docs or scripts). Upload that zip in the Chrome Web Store developer dashboard.
- Store listing text, permission justifications, and asset sizes are in `STORE_LISTING.md`. The privacy policy is in `PRIVACY.md`.

---

## Reloading after changes

The browser doesn't pick up edited files on its own. After changing any file in this folder (including `categories.js`):

1. Go to `brave://extensions` (or `chrome://extensions` / `edge://extensions`).
2. Find the **Degen Detox** card and click its **Reload** arrow.
3. Close and reopen the popup, and refresh any open block pages.

Your sites, why, settings, streaks, stats, and reflections are kept across reloads. They're only cleared if you **Remove** the extension entirely, or load it from a different folder (the browser treats that as a new extension). Export a backup first if you plan to do either.

---

## Troubleshooting

- **A site isn't blocked.** Check that its category is switched on and that it isn't in **Always allow**, or add it under **My sites**, or add a distinctive word from its address as an **Extra keyword** under the category. Use **Test a site** to see exactly why an address is or isn't blocked. Open tabs are sent to the block page as soon as a new block applies.
- **A normal site is blocked by mistake.** It probably contains one of the keywords in its address. Add it to **Always allow**, or remove an extra keyword you added if that's what caught it.
- **A site shows a letter instead of its icon.** The browser has no saved icon for it, usually because you haven't visited it (blocked sites never load). That's expected.
- **"Manifest" or loading errors.** Make sure you selected the `DegenDetox` folder itself (the one containing `manifest.json`), not a folder above it.
- **The glass looks flat.** The frosted effect needs a recent Chromium-based browser. Brave, Chrome, and Edge all support it.