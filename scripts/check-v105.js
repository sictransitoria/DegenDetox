// Source checks for 1.0.5 (keyword disclosure, Test a site, Block this site),
// plus ddExplainBlock tests, then runs check-v104.js.
// Usage (from the repo root):  node scripts/check-v105.js
"use strict";

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
let failed = 0;
function check(cond, msg) {
  if (cond) console.log("ok  " + msg);
  else { failed += 1; console.error("FAIL  " + msg); }
}
function eq(actual, expected, msg) {
  const ok = (actual && typeof actual === "object") || (expected && typeof expected === "object")
    ? JSON.stringify(actual) === JSON.stringify(expected)
    : actual === expected;
  check(ok, msg + (ok ? "" : ` (got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)})`));
}

const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
const verParts = String(manifest.version).split(".").map((n) => Number(n));
check(verParts[0] > 1 || (verParts[0] === 1 && (verParts[1] > 0 || verParts[2] >= 5)),
  "manifest version is 1.0.5 or later");
check(JSON.stringify(manifest.permissions) === JSON.stringify(["declarativeNetRequest", "storage", "favicon"]),
  "no new permissions were added");
check(JSON.stringify(manifest.host_permissions) === JSON.stringify(["<all_urls>"]),
  "host permissions are still only <all_urls>");
check(!JSON.stringify(manifest.permissions).includes("tabs") && !JSON.stringify(manifest.permissions).includes("activeTab"),
  "tabs and activeTab permissions were not added");

const popup = fs.readFileSync(path.join(root, "popup.js"), "utf8");
check(popup.includes("kw-built-toggle"), "popup.js uses a real Built-in keywords toggle button");
check(popup.includes("aria-expanded"), "popup.js sets aria-expanded");
check(popup.includes("builtKeywordOpen"), "popup.js remembers open state for the session");
check(!/details\.open\s*=\s*true/.test(popup), "popup.js does not force a details list open");
check(!/el\("details"/.test(popup) && !/el\('details'/.test(popup), "popup.js no longer uses a details element for keywords");
check(/panel\.hidden = !open/.test(popup) && /panel\.hidden = !next/.test(popup), "chips are hidden when the list is collapsed");
check(popup.includes("ddExplainBlock"), "popup.js uses ddExplainBlock for Test a site / Already blocked");
check(popup.includes('chrome.tabs.query({ active: true, currentWindow: true })'), "Block this site reads the current tab URL without a tabs permission");
check(popup.includes("Already blocked"), "Block this site shows Already blocked when the tab is covered");
check(/const CONFIRM_WINDOW_MS = 10000/.test(popup), "confirm stays armed for 10 seconds after the countdown");
check(popup.includes("Date.now()") && popup.includes("resetAt"), "confirm window is timed from the clock so it is not cut short");
check(popup.includes("testUrlFromInput") && popup.includes('"https://"'), "Test a site adds https:// when a protocol is missing");

const welcome = fs.readFileSync(path.join(root, "welcome.js"), "utf8");
check(!/Built-in keywords/.test(welcome), "welcome page does not render built-in keyword lists");

const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");
check(css.includes(".kw-built-toggle"), "styles include the toggle button");
check(css.includes(".kw-tri"), "styles include a rotating triangle");
check(/kw-built-toggle\[aria-expanded="true"\]\s*\.kw-tri/.test(css) && css.includes("rotate(90deg)"), "expanded state rotates the triangle");
check(/prefers-reduced-motion:\s*reduce[\s\S]{0,80}\.kw-tri[\s\S]{0,80}transition:\s*none/.test(css), "triangle rotation is disabled when reduced motion is preferred");
check(/\[hidden\][^{]*\{\s*display:\s*none\s*!important/.test(css), "hidden attribute still wins over display:flex on chips");
check(css.includes("body.page .popup-only"), "Block this site is hidden on the full page");

for (const name of ["popup.html", "options.html"]) {
  const html = fs.readFileSync(path.join(root, name), "utf8");
  check(html.includes('id="testForm"') && html.includes('id="testSite"') && html.includes(">Test<"),
    `${name} has the Test a site form`);
  check(html.includes('id="blockTabBtn"') && html.includes("popup-only"),
    `${name} includes the Block this site control (hidden on the full page)`);
}
const popupHtml = fs.readFileSync(path.join(root, "popup.html"), "utf8");
const blockAt = popupHtml.indexOf('id="blockTabRow"');
const headerAt = popupHtml.indexOf("<header");
const streakAt = popupHtml.indexOf("card streak");
const catsAt = popupHtml.indexOf("Block categories");
check(blockAt > headerAt && blockAt < streakAt && blockAt < catsAt,
  "Block this site sits at the top of the popup, above the streak and categories");

const matchSrc = fs.readFileSync(path.join(root, "match.js"), "utf8");
check(matchSrc.includes("function ddExplainBlock"), "match.js defines ddExplainBlock");
check(/function ddMatchBlock\([^)]*\)\s*\{[\s\S]*ddExplainBlock/.test(matchSrc),
  "ddMatchBlock shares logic with ddExplainBlock");

// --- ddExplainBlock behavior ---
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

const { DD_CATEGORIES, ddExplainBlock, ddMatchBlock, ddHostFromUrl } = context;
const defaultCats = { gambling: true, adult: true, social: true };
const emptyCustom = { gambling: [], adult: [], social: [] };
const base = { sites: [], allowSites: [], categories: defaultCats, customKeywords: emptyCustom };

function text(url, state) {
  return ddExplainBlock(url, state || base).text;
}
function hit(url, state) {
  return ddMatchBlock(url, state || base);
}

eq(text("https://mine.example"), "Not blocked", "ordinary site is not blocked");
eq(text("https://mine.example", { ...base, sites: ["mine.example"] }),
  "Blocked: on your My sites list", "My sites is reported in plain English");
eq(hit("https://www.mine.example", { ...base, sites: ["mine.example"] }),
  { site: "www.mine.example", cat: null }, "My sites covers subdomains and keeps the real host");
eq(text("https://www.pornhub.com/watch"), "Blocked: in Adult list (pornhub.com)",
  "Adult domain match names the list entry");
eq(text("https://newcasino123.com/"), 'Blocked: Gambling keyword "casino"',
  "Gambling keyword match names the keyword");
eq(text("https://pornhub.com", { ...base, allowSites: ["pornhub.com"] }),
  "Allowed: on your Always allow list", "Always allow is reported in plain English");
eq(text("https://pornhub.com", { ...base, sites: ["pornhub.com"], allowSites: ["pornhub.com"] }),
  "Blocked: on your My sites list", "My sites still wins over Always allow");
eq(hit("https://pornhub.com", { ...base, allowSites: ["pornhub.com"] }), null,
  "Always allow prevents a category block");
eq(text("https://pornhub.com", { ...base, categories: { ...defaultCats, adult: false } }),
  "Would be blocked by Adult, but that category is off",
  "an off category is explained instead of silently ignored");
eq(hit("https://pornhub.com", { ...base, categories: { ...defaultCats, adult: false } }), null,
  "an off category does not actually block");
eq(text("https://example.com/casino-bonus"), "Not blocked",
  "keywords do not match the path");
eq(text("https://themyforum.com", { ...base, customKeywords: { ...emptyCustom, social: ["myforum"] } }),
  'Blocked: Social media keyword "myforum"',
  "extra keywords are included");
eq(text("chrome://extensions"), "Not blocked", "non-http(s) addresses are not blocked");
eq(hit("https://www.pornhub.com/"), { site: "www.pornhub.com", cat: "adult" },
  "ddMatchBlock still returns the host and category key");

const samples = [
  "https://mine.example",
  "https://www.pornhub.com/watch",
  "https://newcasino123.com/",
  "https://themyforum.com",
  "https://example.com/casino-bonus",
  "chrome://extensions",
  "https://reddit.com/"
];
const states = [
  base,
  { ...base, sites: ["mine.example"] },
  { ...base, allowSites: ["pornhub.com"] },
  { ...base, sites: ["pornhub.com"], allowSites: ["pornhub.com"] },
  { ...base, categories: { ...defaultCats, adult: false, gambling: false, social: false } },
  { ...base, customKeywords: { ...emptyCustom, social: ["myforum"] } }
];
let agree = true;
for (const state of states) {
  for (const url of samples) {
    const expl = ddExplainBlock(url, state);
    const match = ddMatchBlock(url, state);
    const blocked = !!(match && match.site);
    if (blocked !== !!expl.blocked) agree = false;
    if (expl.blocked && match && (match.site !== expl.site || (match.cat || null) !== (expl.cat || null))) agree = false;
    if (!expl.blocked && match) agree = false;
  }
}
check(agree, "ddMatchBlock and ddExplainBlock agree on every sample");
check(ddHostFromUrl("pornhub.com") === "" && ddHostFromUrl("https://pornhub.com") === "pornhub.com",
  "Test a site needs a full URL (https:// is added in the popup)");

if (failed) {
  console.error(`\n${failed} 1.0.5 check(s) failed.`);
  process.exit(1);
}
console.log("\n1.0.5 source and matcher checks passed. Running check-v104.js...\n");

const result = spawnSync(process.execPath, [path.join(root, "scripts", "check-v104.js")], { stdio: "inherit" });
process.exit(result.status == null ? 1 : result.status);
