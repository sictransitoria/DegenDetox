// Checks for the proposed Test a site, Always allow, block-page, and stats fixes.
// Usage (from the repo root):  node scripts/check-proposal.js
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const context = vm.createContext({
  console, URL, Date, Math, Array, Object, String, Number, Boolean, RegExp,
  Map, Set, JSON, parseInt, parseFloat, isNaN, Infinity, NaN, undefined, self: {}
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
  if (cond) console.log("ok  " + msg);
  else { failed += 1; console.error("FAIL  " + msg); }
}
function eq(actual, expected, msg) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  check(ok, msg + (ok ? "" : ` (got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)})`));
}

const {
  ddHostFromUrl, ddKeywordRegex, ddExplainBlock, ddMatchBlock, ddCoveringDomain,
  ddCategoryKeyFromParam, ddBlockedPageUrl, ddRecordBlock, ddBlockRuleText, ddRecentBlocks,
  DD_CATEGORIES
} = context;

const DOMAIN_RE = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;
const popup = fs.readFileSync(path.join(root, "popup.js"), "utf8");
const blocked = fs.readFileSync(path.join(root, "blocked.js"), "utf8");
const blockedHtml = fs.readFileSync(path.join(root, "blocked.html"), "utf8");
const matchSrc = fs.readFileSync(path.join(root, "match.js"), "utf8");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));

check(manifest.version === "1.0.8", "version was not bumped for this proposal");
check(popup.includes("DOMAIN_RE.test(host)"), "Test a site reuses the existing website-address check");
check(popup.includes("That doesn't look like a website address."), "Test a site still uses the existing rejection message");
check(popup.includes("ddCoveringDomain(domain, sites)"), "Always allow reuses the My sites covering rule");
check(!popup.includes("Heads up:"), "Always allow no longer warns and then saves a My sites host");
check(blocked.includes("sessionStorage"), "block page keeps visit state across reload");
check(blocked.includes("pauseStarted"), "block page restores the remaining pause from the original start");
check(blockedHtml.includes("This breathing pause is the wait before you can leave."),
  "block page describes breathing and the wait as one pause");
check(!blocked.includes("Go back (${"), "Go back no longer shows a separate countdown");
check(blockedHtml.includes('src="match.js"'), "block page loads the shared matcher");
check(matchSrc.includes(".*$"), "keyword redirect regex consumes the rest of the URL");

function testUrlFromInput(input) {
  let s = String(input || "").trim();
  if (!s) return "";
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = "https://" + s;
  return s;
}
function testLooksLikeAddress(raw) {
  const host = ddHostFromUrl(testUrlFromInput(raw));
  return !!(host && DOMAIN_RE.test(host));
}

check(!testLooksLikeAddress("not a url"), '"not a url" is not treated as a website address');
check(!testLooksLikeAddress("example"), '"example" is not treated as a website address');
check(!testLooksLikeAddress("chrome://settings"), "chrome://settings is not treated as a website address");
check(!testLooksLikeAddress("javascript:alert(1)"), "javascript: URLs are not treated as a website address");
check(!testLooksLikeAddress("file:///tmp/x"), "file:// URLs are not treated as a website address");
check(testLooksLikeAddress("example.com"), "example.com is a website address");
check(testLooksLikeAddress("https://www.example.com/path"), "a full https URL is a website address");

const defaultCats = { gambling: true, adult: true, social: true };
const base = { sites: ["mine.example"], allowSites: [], categories: defaultCats, customKeywords: { gambling: [], adult: [], social: [] } };
check(!!ddCoveringDomain("mine.example", base.sites), "My sites covering rule matches the listed host");
check(!!ddCoveringDomain("www.mine.example", base.sites), "My sites covering rule matches a subdomain");
eq(ddExplainBlock("https://mine.example/", { ...base, allowSites: ["mine.example"] }).reason, "mysite",
  "My sites still wins over Always allow");

eq(ddCategoryKeyFromParam("gambling"), "gambling", "plain category param is kept");
eq(ddCategoryKeyFromParam("gambling/"), "gambling", "stray trailing slash on cat is ignored");
eq(ddCategoryKeyFromParam("gambling/foo"), "gambling", "leftover path on cat is ignored");
eq(ddCategoryKeyFromParam("custom"), "", "unknown category param is ignored");

function dnrRedirect(url, regex, substitution) {
  const re = new RegExp(regex);
  const m = re.exec(url);
  if (!m) return url;
  const replaced = substitution.replace(/\\1/g, m[1]).replace(/\\0/g, m[0]);
  return replaced + url.slice(m.index + m[0].length);
}

const keywordRe = ddKeywordRegex(DD_CATEGORIES.gambling.keywords);
const redirected = dnrRedirect(
  "https://example-casino-test.com/",
  keywordRe,
  "chrome-extension://id/blocked.html?site=\\1&cat=gambling"
);
eq(redirected, "chrome-extension://id/blocked.html?site=example-casino-test.com&cat=gambling",
  "keyword redirect no longer leaves a trailing slash on cat");
check(new RegExp(keywordRe).exec("https://example-casino-test.com/path")[1] === "example-casino-test.com",
  "keyword regex still captures the host");
check(!new RegExp(keywordRe).test("https://example.com/casino-bonus"),
  "keyword regex still ignores the path");

eq(ddMatchBlock("https://example-casino-test.com/", {
  sites: [], allowSites: [], categories: defaultCats, customKeywords: { gambling: [], adult: [], social: [] }
}), { site: "example-casino-test.com", cat: "gambling" }, "keyword host matches gambling");

const recorded = ddRecordBlock(
  { blockCount: 0, blocksByCategory: {}, blockLog: [], lastBlockAt: 0, bestStreakMs: 0, since: 1 },
  { d: "example-casino-test.com", c: "gambling", r: "keyword", m: "casino" },
  1000
);
eq(recorded.save.blocksByCategory.gambling, 1, "keyword block increments Gambling");
eq(recorded.save.blocksByCategory.custom, 0, "keyword block does not increment My sites");
eq(recorded.save.blockLog[0].r, "keyword", "block log stores the causing rule type");
eq(recorded.save.blockLog[0].m, "casino", "block log stores the causing keyword");
eq(ddBlockRuleText(recorded.save.blockLog[0]), 'Gambling keyword "casino"',
  "stats can name the keyword rule");
eq(ddBlockRuleText({ c: "custom", r: "mysite", m: "mine.example" }), "My sites",
  "stats can name a My sites rule");
eq(ddBlockRuleText({ c: "adult", r: "domain", m: "pornhub.com" }), "Adult list (pornhub.com)",
  "stats can name a category list rule");
eq(ddRecentBlocks(recorded.save.blockLog, 8).length, 1, "recent blocks returns the logged entry");

eq(
  ddBlockedPageUrl("chrome-extension://id/blocked.html", { site: "example-casino-test.com", cat: "gambling" }),
  "chrome-extension://id/blocked.html?site=example-casino-test.com&cat=gambling",
  "open-tab block page URL still has a clean category"
);

if (failed) {
  console.error(`\n${failed} proposal check(s) failed.`);
  process.exit(1);
}
console.log("\nProposal checks passed.");
