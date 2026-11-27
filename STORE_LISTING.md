# Chrome Web Store listing draft: Degen Detox

## Name
Degen Detox

## Short description (132 characters max)
Block gambling, porn, and social media. See your own reason why every time, take a breath, and track your streak. 100% private.

_(127 characters)_

## Full description

Degen Detox blocks the sites built to keep you hooked: sportsbooks, casinos, prediction markets, porn, and endless social feeds. When you try to open one, you don't get a generic error. You see your own reason for quitting, in your own words.

**Built-in categories, on by default**
- Gambling: sportsbooks, online and sweepstakes casinos, poker, daily fantasy, crypto casinos, and prediction markets
- Adult content
- Social media
Each category has its own switch. Keyword matching catches new gambling and adult sites by their address.

**Your own rules**
- Add any site in one click. Subdomains are covered automatically.
- "Always allow" lets a specific site through if a keyword catches it by mistake.
- Turning anything off takes a 5-second wait and a second click, so you can't undo your decision on impulse.

**A block page that helps**
- Your "why" front and center
- A guided breathing pause: three slow breaths before you can leave
- An optional prompt: "What are you actually looking for right now?"

**Track your progress**
- Current streak, best streak, and milestone badges at 1, 3, 7, 30, and 90 days
- Weekly chart of blocks per day, your hardest hours, top sites, and a breakdown by category

**Quick setup**
A one-minute welcome page on install: choose your categories and write your reason.

**Private by design**
Everything stays on your device. No accounts, no analytics, no tracking, no network requests. Blocking runs on the browser's built-in engine, so the extension never sees the pages you visit.

## Category
Suggested: **Productivity** (or **Lifestyle / Well-being** if available in the dashboard's current category list).

## Language
English

## Single purpose statement
Degen Detox has one purpose: to block websites the user chooses not to visit (gambling, adult, social media, and user-added sites) and show the user's own reminder in their place.

## Permission justifications

| Permission | Justification |
| --- | --- |
| `declarativeNetRequest` | Core feature. Creates the blocking rules that stop the browser from loading gambling, adult, social media, and user-added sites, using the browser's built-in engine. |
| `storage` | Saves the user's site lists, category settings, reminder text, streak, and stats locally on the device. Nothing is synced or transmitted. |
| `favicon` | Shows each site's icon next to its name in the user's lists, stats, and block page, read from the browser's local icon cache. No network requests. |
| Host permission `<all_urls>` | Required so blocked pages can be redirected to the extension's reminder page (redirect rules need host access). Users can block any site, and keyword rules must match sites not known in advance, so access cannot be limited to a fixed list. The extension does not read or modify page content and has no content scripts. |
| Remote code | None. All code is included in the package. |

## Privacy practices (dashboard answers)
- Data collected: **None.** All data stays on the user's device.
- Privacy policy URL: host `PRIVACY.md` publicly (for example on GitHub Pages or a public repo) and paste the link.
- Certify: not sold to third parties, not used for unrelated purposes, not used for creditworthiness.

## Store assets needed

| Asset | Size | Status |
| --- | --- | --- |
| Store icon | 128 x 128 PNG | Done (`icons/icon128.png`) |
| Screenshots | 1280 x 800 (or 640 x 400) PNG/JPEG, at least 1, up to 5 | **Needed** (suggested: popup with streak and categories; block page with breathing circle; full page with weekly stats) |
| Small promo tile | 440 x 280 PNG/JPEG | **Needed** |
| Marquee promo tile | 1400 x 560 | Optional |

## Policy notes and risks
- **Broad host permission.** `<all_urls>` triggers a longer, in-depth review. The justification above explains why it's needed.
- **Adult domain list in the package.** The extension contains a list of adult site addresses as plain text so it can block them. That's normal for blockers and isn't adult content, but keep the listing text and screenshots clean: no explicit site names or images in screenshots or the description.
- **Name.** "Degen" is slang, not a trademark, but do a quick store search for similar names before submitting. Avoid using other brands' names (DraftKings, Pornhub, etc.) in the title or short description.
- **Keyword stuffing.** Don't list many site names in the description; the store treats that as spam.
- **No Developer mode for users.** Once published, people install with one click from the store. Developer mode and "Load unpacked" are only for local testing.
- **Updates.** Each update needs a higher `version` in `manifest.json`, a new zip, and an upload in the developer dashboard. Updates go through review again.
- **Existing data.** The store version gets a different extension ID than the unpacked copy, so settings don't carry over automatically. Use Export/Import.