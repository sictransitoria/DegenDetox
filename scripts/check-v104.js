// Checks keyword matching, false positives, and regex validity against the real source.
// Usage (from the repo root):  node scripts/check-v104.js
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
  DD_CATEGORIES, DD_CATEGORY_ORDER, DD_KEYWORD_SAFE_HOSTS
} = context;
const {
  ddMatchBlock, ddHostFromUrl, ddIsRedirectableUrl, ddBlockedPageUrl,
  ddKeywordRegex, ddKeywordAltLength, ddKeywordHit, ddDomainCovered, ddCleanKeywords,
  ddNormalizeKeyword, ddIsValidKeyword, ddNormalizeCustomKeywords,
  ddMergeKeywords, ddChunkKeywords, ddRegexLooksSafe, ddSupportedKeywordChunks,
  ddKeywordSafeHostHits
} = context;
const DD_KEYWORD_CHUNK_MAX_CHARS = vm.runInContext("DD_KEYWORD_CHUNK_MAX_CHARS", context);
const DD_KEYWORD_CHUNK_MAX_WORDS = vm.runInContext("DD_KEYWORD_CHUNK_MAX_WORDS", context);
const DD_KEYWORD_RULES_PER_CATEGORY = vm.runInContext("DD_KEYWORD_RULES_PER_CATEGORY", context);

let RE2 = null;
for (const candidate of ["re2", path.join("/tmp/re2try/node_modules/re2"), path.join(root, "node_modules/re2")]) {
  try { RE2 = require(candidate); break; } catch (_) { /* optional */ }
}

const DOMAIN_RE = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;
const defaultCats = { gambling: true, adult: true, social: true };
const baseState = { sites: [], allowSites: [], categories: defaultCats, customKeywords: { gambling: [], adult: [], social: [] } };

function blockedAs(url, state) {
  return ddMatchBlock(url, state || baseState);
}

// --- Domain lists ---
const expectedCounts = { gambling: 80, adult: 120, social: 13 };
for (const key of DD_CATEGORY_ORDER) {
  const cat = DD_CATEGORIES[key];
  const seen = new Set();
  let valid = true, lower = true, uniq = true, noSecrets = true;
  for (const d of cat.domains) {
    if (!DOMAIN_RE.test(d)) valid = false;
    if (d !== d.toLowerCase() || /[^a-z0-9.-]/.test(d)) lower = false;
    if (seen.has(d)) uniq = false;
    seen.add(d);
    if (d === "secrets.ai" || d.endsWith(".secrets.ai") || d.includes("secrets.ai")) noSecrets = false;
  }
  eq(cat.domains.length, expectedCounts[key], `${key} domain count is ${expectedCounts[key]}`);
  check(valid, `${key} domains are valid hostnames`);
  check(lower, `${key} domains are lowercase ASCII`);
  check(uniq, `${key} domains are unique`);
  check(noSecrets, `${key} does not include secrets.ai`);
}

const src = ["categories.js", "match.js", "background.js", "popup.js", "manifest.json"]
  .map((f) => {
    const fp = path.join(root, f);
    return fs.existsSync(fp) ? fs.readFileSync(fp, "utf8") : "";
  }).join("\n");
check(!/["']secrets\.ai["']/.test(src), "source files do not list secrets.ai as a domain");

// --- Built-in keywords vs safe hosts ---
eq(DD_CATEGORIES.gambling.keywords.length, 16, "gambling has 16 built-in keywords");
eq(DD_CATEGORIES.adult.keywords.length, 46, "adult has 46 built-in keywords");
eq(DD_CATEGORIES.social.keywords.length, 0, "social has no built-in keywords");

for (const key of DD_CATEGORY_ORDER) {
  for (const w of DD_CATEGORIES[key].keywords) {
    check(ddIsValidKeyword(w), `${key} keyword "${w}" is valid`);
    const hits = ddKeywordSafeHostHits(w);
    check(hits.length === 0, `${key} keyword "${w}" does not hit a safe host` + (hits.length ? ` (${hits.join(", ")})` : ""));
  }
}

const legitHosts = [
  "essex.ac.uk", "middlesex.edu", "sussex.ac.uk", "wessex.ac.uk", "essexlive.com",
  "alphabet.com", "betterhelp.com", "betterment.com", "bethel.edu",
  "google.com", "bing.com", "wikipedia.org", "en.wikipedia.org",
  "scunthorpe.gov.uk", "massachusetts.edu", "classic.com",
  "milford.com", "javascript.com", "safebooru.org", "dfs.com",
  "analytics.google.com", "booking.com", "github.com", "bbc.co.uk",
  "cam.ac.uk", "harvard.edu", "nytimes.com", "espn.com", "nhs.uk"
];
for (const host of legitHosts) {
  check(blockedAs("https://" + host + "/") === null, "legit host is not blocked: " + host);
}

// Dangerous short words would be caught by the warning list
check(ddKeywordSafeHostHits("sex").includes("essex.ac.uk"), '"sex" would hit essex.ac.uk');
check(ddKeywordSafeHostHits("bet").includes("alphabet.com"), '"bet" would hit alphabet.com');
check(ddKeywordSafeHostHits("bet").includes("betterhelp.com"), '"bet" would hit betterhelp.com');
check(ddKeywordSafeHostHits("milf").includes("milford.com"), '"milf" would hit milford.com');
check(ddKeywordSafeHostHits("jav").includes("javascript.com"), '"jav" would hit javascript.com');

// --- Matching: domains, keywords, custom, priority ---
eq(blockedAs("https://www.pornhub.com/video"), { site: "www.pornhub.com", cat: "adult" }, "adult domain");
eq(blockedAs("https://coolcasino.net/"), { site: "coolcasino.net", cat: "gambling" }, "gambling keyword in host");
eq(blockedAs("https://watch-porno.tv/"), { site: "watch-porno.tv", cat: "adult" }, "adult keyword porno");
eq(blockedAs("https://clone-xnxx.net/"), { site: "clone-xnxx.net", cat: "adult" }, "adult keyword xnxx");
eq(blockedAs("https://xvideo-mirror.com/"), { site: "xvideo-mirror.com", cat: "adult" }, "adult keyword xvideo");
eq(blockedAs("https://onlyfans-leaks.example/"), { site: "onlyfans-leaks.example", cat: "adult" }, "adult keyword onlyfans");
eq(blockedAs("https://live-sexcam.net/"), { site: "live-sexcam.net", cat: "adult" }, "adult keyword sexcam");
eq(blockedAs("https://lucky-slots.net/"), { site: "lucky-slots.net", cat: "gambling" }, "gambling keyword slots");
eq(blockedAs("https://site-sweepstakes.com/"), { site: "site-sweepstakes.com", cat: "gambling" }, "gambling keyword sweepstake");
check(blockedAs("https://news.com/casino-article") === null, "keyword does not match the path");
check(blockedAs("https://news.com/porn-story") === null, "adult keyword does not match the path");
check(blockedAs("https://alphabet.com/") === null, "no short bet false positive");
check(blockedAs("https://essex.ac.uk/") === null, "no short sex false positive");

const socialOff = { ...baseState, categories: { gambling: true, adult: true, social: false } };
check(blockedAs("https://reddit.com/", socialOff) === null, "disabled category is not blocked");

eq(blockedAs("https://instagram.com/", { ...baseState, allowSites: ["instagram.com"] }), null, "Always allow skips category");
eq(blockedAs("https://instagram.com/", { ...baseState, sites: ["instagram.com"], allowSites: ["instagram.com"] }), { site: "instagram.com", cat: null }, "My sites still wins over Always allow");

// Custom keywords, including Social
eq(
  blockedAs("https://forums.example.com/", { ...baseState, customKeywords: { gambling: [], adult: [], social: ["forum"] } }),
  { site: "forums.example.com", cat: "social" },
  "custom social keyword blocks a host"
);
eq(
  blockedAs("https://forums.example.com/", { ...baseState, categories: { gambling: true, adult: true, social: false }, customKeywords: { gambling: [], adult: [], social: ["forum"] } }),
  null,
  "custom keywords turn off with the category"
);
eq(
  blockedAs("https://my-escort-dir.net/", baseState),
  { site: "my-escort-dir.net", cat: "adult" },
  "built-in escort keyword"
);

// Sanitize / merge
eq(ddNormalizeKeyword("  PORN-X! "), "porn-x", "normalize strips punctuation and case");
check(!ddIsValidKeyword("se"), "keywords shorter than 3 are rejected");
check(!ddIsValidKeyword("sex!"), "punctuation-only leftover is rejected after normalize check of raw invalid");
check(ddIsValidKeyword("sex"), "sex is 3 letters (warning is separate)");
eq(ddCleanKeywords(["Porn", "porn", "xx", "ok-word", "-bad", "bad-"]), ["porn", "ok-word"], "clean dedupes, drops short and dangling dashes");
eq(ddMergeKeywords(["porn", "xxx"], ["porn", "camsex", "XXX"]), ["porn", "xxx", "camsex"], "merge built-in + custom, deduped");
eq(ddNormalizeCustomKeywords({ adult: ["LEWD", "x"], gambling: ["Slots"], extra: ["nope"] }),
  { gambling: ["slots"], adult: ["lewd"], social: [] },
  "normalize custom keywords by category");

// Regex validity and splitting
const oldStyle = "^https?://([^/?#:]*(?:porn|porno|xxx|nsfw|hentai|camgirl|nudes|nude|xnxx|xvideo)[^/?#:]*)(?:[/?#:].*)?$";
check(!ddRegexLooksSafe(oldStyle), "the old wrapped-alternation pattern is rejected as unsafe");

let totalKeywordRules = 0;
const customSample = { gambling: ["newbookie"], adult: ["newcamsex"], social: ["forum"] };
for (const key of DD_CATEGORY_ORDER) {
  const words = ddMergeKeywords(DD_CATEGORIES[key].keywords, customSample[key]);
  const chunks = ddChunkKeywords(words);
  totalKeywordRules += chunks.length;
  check(chunks.length <= DD_KEYWORD_RULES_PER_CATEGORY, `${key} keyword chunks stay under ${DD_KEYWORD_RULES_PER_CATEGORY}`);
  for (let i = 0; i < chunks.length; i++) {
    const re = ddKeywordRegex(chunks[i]);
    const altLen = ddKeywordAltLength(chunks[i]);
    check(chunks[i].length <= DD_KEYWORD_CHUNK_MAX_WORDS, `${key} chunk ${i} has ${chunks[i].length} keywords (<= ${DD_KEYWORD_CHUNK_MAX_WORDS})`);
    check(altLen <= DD_KEYWORD_CHUNK_MAX_CHARS, `${key} chunk ${i} alternation length ${altLen} <= ${DD_KEYWORD_CHUNK_MAX_CHARS}`);
    check(ddRegexLooksSafe(re), `${key} chunk ${i} looks safe`);
    check(!/\[\^\/\?#:\]\*\(\?:/.test(re) || !/\)\[\^\/\?#:\]\*/.test(re), `${key} chunk ${i} does not use the old double unbounded wrapper`);
    let compiled = null;
    try { compiled = new RegExp(re); } catch (err) { compiled = err; }
    check(compiled instanceof RegExp, `${key} chunk ${i} compiles as a regex`);
    if (compiled instanceof RegExp && chunks[i][0]) {
      const host = "prefix-" + chunks[i][0] + "-site.com";
      const m = compiled.exec("https://" + host + "/path");
      check(!!m, `${key} chunk ${i} matches a host containing the first keyword`);
      check(m && m[1] === host, `${key} chunk ${i} captures the full host in group 1`);
      check(!compiled.test("https://example.com/" + chunks[i][0]), `${key} chunk ${i} does not match the path`);
    }
    if (RE2) {
      let re2ok = false, re2host = "";
      try {
        const r2 = new RE2(re);
        const m2 = r2.exec("https://prefix-" + chunks[i][0] + "-site.com/path");
        re2ok = !!m2;
        re2host = m2 && m2[1] || "";
      } catch (err) {
        re2ok = false;
      }
      check(re2ok, `${key} chunk ${i} compiles and matches in RE2`);
      check(re2host === "prefix-" + chunks[i][0] + "-site.com", `${key} chunk ${i} RE2 captures the full host`);
    }
  }
}
check(totalKeywordRules > 0 && totalKeywordRules < 40, "default+sample custom keywords produce a modest number of regex rules (" + totalKeywordRules + ")");
if (RE2) console.log("ok  RE2 package was available and used for compile checks");
else console.log("ok  RE2 package not installed; conservative length/shape checks were used");

(async function main() {
  // Unsupported chunks are split or skipped one at a time, not all dropped
  const mixed = ["casino", "sportsbook", "toolongkeywordthatweshallreject", "poker"];
  const accepted = await ddSupportedKeywordChunks(mixed, async (regex) => !regex.includes("toolongkeywordthatweshallreject"));
  eq(accepted.flat().sort(), ["casino", "poker", "sportsbook"].sort(), "unsupported chunk is skipped, other keywords kept");

  const many = Array.from({ length: 80 }, (_, i) => "word" + String(i).padStart(3, "0"));
  const split = ddChunkKeywords(many);
  check(split.length > 1, "long keyword lists are split into several regexes");
  check(split.every((ch) => ch.length <= DD_KEYWORD_CHUNK_MAX_WORDS && ddKeywordAltLength(ch) <= DD_KEYWORD_CHUNK_MAX_CHARS), "each split stays under the word and char caps");
  check(split.every((ch) => ddRegexLooksSafe(ddKeywordRegex(ch))), "each split regex looks safe");
  check(split.reduce((n, ch) => n + ch.length, 0) === many.length, "splitting keeps every keyword");

  // Helpers still skip internal pages
  const blockPage = "chrome-extension://id/blocked.html";
  check(ddIsRedirectableUrl("https://pornhub.com/", blockPage), "http(s) tabs are redirectable");
  check(!ddIsRedirectableUrl(blockPage + "?site=pornhub.com&cat=adult", blockPage), "already on blocked.html is skipped");
  check(!ddIsRedirectableUrl("chrome://extensions", blockPage), "chrome:// is skipped");
  check(!ddIsRedirectableUrl("brave://settings", blockPage), "brave:// is skipped");
  check(ddHostFromUrl("chrome://settings") === "", "chrome:// has no host");

  if (failed) {
    console.error(`\n${failed} check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll checks passed.");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
