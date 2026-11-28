// Checks URL matching and badge celebration logic against the real source files.
// Usage (from the repo root):  node scripts/check-v103.js
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const context = vm.createContext({
  console,
  URL,
  Date,
  Math,
  Array,
  Object,
  String,
  Number,
  Boolean,
  RegExp,
  Map,
  Set,
  JSON,
  parseInt,
  parseFloat,
  isNaN,
  Infinity,
  NaN,
  undefined,
  self: {}
});
context.self = context;

function load(name) {
  const filename = path.join(root, name);
  vm.runInContext(fs.readFileSync(filename, "utf8"), context, { filename });
}

load("categories.js");
load("match.js");
load("stats.js");

let failed = 0;
function check(cond, msg) {
  if (cond) {
    console.log("ok  " + msg);
  } else {
    failed += 1;
    console.error("FAIL  " + msg);
  }
}

function eq(actual, expected, msg) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  check(ok, msg + (ok ? "" : ` (got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)})`));
}

const state = {
  sites: ["example.com", "blocked.me"],
  allowSites: ["news-poker.com", "instagram.com"],
  categories: { gambling: true, adult: true, social: true }
};

const { ddMatchBlock, ddHostFromUrl, ddIsRedirectableUrl, ddBlockedPageUrl, ddKeywordRegex, ddKeywordHit, ddDomainCovered } = context;

// Host parsing
check(ddHostFromUrl("https://WWW.Example.com/path?x=1") === "www.example.com", "host from https URL (case folded)");
check(ddHostFromUrl("http://old.reddit.com/") === "old.reddit.com", "host from http subdomain");
check(ddHostFromUrl("chrome://settings") === "", "chrome:// has no host");
check(ddHostFromUrl("chrome-extension://abcd/blocked.html?site=x") === "", "extension page has no host");
check(ddHostFromUrl("file:///tmp/x") === "", "file:// has no host");
check(ddHostFromUrl("not a url") === "", "garbage URL has no host");

// My sites (priority 3) beats allow and categories
eq(ddMatchBlock("https://example.com/foo", state), { site: "example.com", cat: null }, "My sites exact host");
eq(ddMatchBlock("https://www.example.com/", state), { site: "www.example.com", cat: null }, "My sites covers subdomains");
eq(ddMatchBlock("https://instagram.com/", { ...state, sites: ["instagram.com"] }), { site: "instagram.com", cat: null }, "My sites still wins over Always allow");

// Always allow (priority 2) beats categories
check(ddMatchBlock("https://instagram.com/", state) === null, "Always allow skips a social category site");
check(ddMatchBlock("https://www.instagram.com/reels", state) === null, "Always allow covers subdomains");
check(ddMatchBlock("https://news-poker.com/", state) === null, "Always allow skips a gambling keyword host");

// Category domain + keyword
eq(ddMatchBlock("https://www.reddit.com/r/all", state), { site: "www.reddit.com", cat: "social" }, "social category domain");
eq(ddMatchBlock("https://draftkings.com/sportsbook", state), { site: "draftkings.com", cat: "gambling" }, "gambling category domain");
eq(ddMatchBlock("https://coolcasino.net/", state), { site: "coolcasino.net", cat: "gambling" }, "gambling keyword in host");
eq(ddMatchBlock("https://nudes-site.example/", state), { site: "nudes-site.example", cat: "adult" }, "adult keyword in host");
check(ddMatchBlock("https://example.org/casino", state) === null, "keyword does not match the path");
check(ddMatchBlock("https://alphabet.com/", state) === null, "no short 'bet' keyword false positive");
check(ddMatchBlock("https://essex.gov.uk/", state) === null, "no short 'sex' keyword false positive");

// Category off
const socialOff = { ...state, categories: { gambling: true, adult: true, social: false } };
check(ddMatchBlock("https://reddit.com/", socialOff) === null, "disabled category is not blocked");
eq(ddMatchBlock("https://pornhub.com/", socialOff), { site: "pornhub.com", cat: "adult" }, "other categories still block");

// Redirect helpers
const blockPage = "chrome-extension://id/blocked.html";
check(ddIsRedirectableUrl("https://reddit.com/", blockPage) === true, "http(s) tabs are redirectable");
check(ddIsRedirectableUrl(blockPage + "?site=reddit.com&cat=social", blockPage) === false, "already on blocked.html is skipped");
check(ddIsRedirectableUrl("chrome://extensions", blockPage) === false, "chrome:// is skipped");
check(ddIsRedirectableUrl("brave://settings", blockPage) === false, "brave:// is skipped");
check(ddIsRedirectableUrl("about:blank", blockPage) === false, "about:blank is skipped");
check(ddIsRedirectableUrl("", blockPage) === false, "empty URL is skipped");
check(
  ddBlockedPageUrl(blockPage, { site: "www.reddit.com", cat: "social" }) === blockPage + "?site=www.reddit.com&cat=social",
  "block page URL includes site and category"
);
check(
  ddBlockedPageUrl(blockPage, { site: "example.com", cat: null }) === blockPage + "?site=example.com",
  "My sites block page URL has no cat param"
);

// Keyword regex agrees with keyword hit for hosts
const gambleRe = new RegExp(ddKeywordRegex(context.DD_CATEGORIES.gambling.keywords));
check(gambleRe.test("https://coolcasino.net/"), "DNR keyword regex matches gambling host");
check(!gambleRe.test("https://example.org/casino-path"), "DNR keyword regex ignores path");
check(ddKeywordHit("coolcasino.net", context.DD_CATEGORIES.gambling.keywords), "keyword helper agrees");
check(ddDomainCovered("old.reddit.com", ["reddit.com"]), "subdomain coverage");
check(!ddDomainCovered("notreddit.com", ["reddit.com"]), "suffix is not enough without a dot");

// Badge celebrations
const DAY = vm.runInContext("DD_DAY", context);
const now = Date.UTC(2026, 10, 28, 12, 0, 0);
const ddPendingBadgeCelebrations = context.ddPendingBadgeCelebrations;
const ddBadgeCelebrationMessage = context.ddBadgeCelebrationMessage;

eq(
  ddBadgeCelebrationMessage([3]),
  "3-day badge earned!",
  "single badge message"
);
eq(
  ddBadgeCelebrationMessage([1, 3]),
  "1-day and 3-day badges earned!",
  "two-badge message"
);
eq(
  ddBadgeCelebrationMessage([1, 3, 7]),
  "1-day, 3-day and 7-day badges earned!",
  "three-badge message"
);

// Upgrade from 1.0.2: already at 5 days, no celebration record -> seed, don't play
const upgrade = ddPendingBadgeCelebrations({ since: now - 5 * DAY, lastBlockAt: 0 }, now);
eq(upgrade.pending, [], "upgrade does not celebrate already-earned badges");
eq(upgrade.shown, [1, 3], "upgrade marks 1 and 3 as already shown");
check(upgrade.seed === true, "upgrade seeds the celebration record");

// Fresh streak, just earned 1 day, empty shown record
const first = ddPendingBadgeCelebrations({
  since: now - 1 * DAY,
  lastBlockAt: 0,
  badgeCelebrations: { start: now - 1 * DAY, shown: [] }
}, now);
eq(first.pending, [1], "first 1-day badge is pending");
check(first.seed === false, "existing record is not treated as an upgrade");

// Already celebrated 1, just earned 3
const third = ddPendingBadgeCelebrations({
  lastBlockAt: now - 3 * DAY,
  badgeCelebrations: { start: now - 3 * DAY, shown: [1] }
}, now);
eq(third.pending, [3], "3-day badge is pending after 1 was shown");
eq(third.shown, [1], "1-day stays in the shown list");

// After a streak reset, celebrations can play again
const reset = ddPendingBadgeCelebrations({
  lastBlockAt: now - 1 * DAY,
  bestStreakMs: 10 * DAY,
  badgeCelebrations: { start: now - 40 * DAY, shown: [1, 3, 7, 30] }
}, now);
eq(reset.pending, [1], "after a reset, the 1-day celebration is pending again");
eq(reset.shown, [], "old shown list is dropped when the streak start changes");

// No pending when already shown for this streak
const done = ddPendingBadgeCelebrations({
  lastBlockAt: now - 3 * DAY,
  badgeCelebrations: { start: now - 3 * DAY, shown: [1, 3] }
}, now);
eq(done.pending, [], "already-shown badges do not replay");

if (failed) {
  console.error(`\n${failed} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
