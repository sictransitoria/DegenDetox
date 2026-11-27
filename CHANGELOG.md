# Changelog

All notable changes to Degen Detox are listed here. Versions follow `MAJOR.MINOR.PATCH`.

## [1.0.2] - 2026-11-27

### Fixed
- The "Finish setting up" card in the popup stayed visible after finishing setup. The card's layout style overrode the browser's hidden setting, so it showed no matter what. Hidden elements now always stay hidden. This also fixes an empty category tag on the block page for your own sites, and the leave buttons showing in embedded frames.

### Changed
- One shared storage key for "setup finished", used by the welcome page, popup, and background.
- The welcome page confirms the setting is saved before closing.
- On update, if a why is already saved but setup was never marked finished, it's marked finished automatically.
- Removed one AI chat site from the built-in Adult list (Adult now has 41 sites).

## [1.0.1] - 2026-11-27

### Added
- First-run welcome page that opens on install: what Degen Detox does, pick your categories (no wait during setup), write your why with optional example prompts, and how the breathing pause and streak work.
- A gentle "Finish setting up" prompt in the popup until setup is done.

### Changed
- **My sites now starts empty** on a fresh install. The built-in categories cover the common sites.
- Clearer empty-state text for My sites.
- Default settings are only filled in where missing, so updates never overwrite existing sites, settings, or stats. People updating from 1.0.0 skip the welcome page.
- Fresh installs start cleanly: the streak begins at install time, and empty stats show friendly placeholders.
- README (new First run section) and store listing updated.

## [1.0.0] - 2026-11-27

First release.

### Added
- Built-in blocking categories with on/off switches: **Gambling** (sportsbooks, casinos, poker, DFS, sweepstakes casinos, crypto casinos, prediction markets), **Adult**, and **Social media**.
- Keyword blocking for gambling and adult sites, matched on the site address only, with common false alarms avoided.
- **My sites**: block any site from the popup; takes effect immediately; subdomains included.
- **Always allow**: let specific sites past category and keyword blocks (My sites blocks still win).
- 5-second wait and confirm for anything that weakens blocking.
- **My why**: your own reason, shown on every block page.
- Block page with a guided breathing pause (3 breaths: in 4 seconds, out 8 seconds) before you can leave.
- Optional reflection box ("What are you actually looking for right now?"); last 50 answers viewable in the popup.
- Streak tracker with best streak, progress bar, and milestone badges at 1, 3, 7, 30, and 90 days.
- Weekly stats: blocks per day, hardest hours, top sites, and a per-category breakdown.
- Site icons from the browser's local favicon cache, with a letter fallback.
- Export and import settings as a JSON file.
- Frosted-glass design with light and dark mode.
- Version number shown at the bottom of every page.