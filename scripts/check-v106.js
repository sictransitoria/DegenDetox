// Source and behavior checks for 1.0.6 (incognito reminder, 4-digit code lock, settings export/import),
// then runs check-v105.js (which also runs check-v104.js).
// Usage (from the repo root):  node scripts/check-v106.js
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
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  check(ok, msg + (ok ? "" : ` (got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)})`));
}

const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
check(manifest.version === "1.0.6", "manifest version is 1.0.6");
check(JSON.stringify(manifest.permissions) === JSON.stringify(["declarativeNetRequest", "storage", "favicon"]),
  "no new permissions were added");
check(JSON.stringify(manifest.host_permissions) === JSON.stringify(["<all_urls>"]),
  "host permissions are still only <all_urls>");

const popup = fs.readFileSync(path.join(root, "popup.js"), "utf8");
const popupHtml = fs.readFileSync(path.join(root, "popup.html"), "utf8");
const optionsHtml = fs.readFileSync(path.join(root, "options.html"), "utf8");
const welcomeJs = fs.readFileSync(path.join(root, "welcome.js"), "utf8");
const welcomeHtml = fs.readFileSync(path.join(root, "welcome.html"), "utf8");
const background = fs.readFileSync(path.join(root, "background.js"), "utf8");

check(popup.includes("isAllowedIncognitoAccess") && welcomeJs.includes("isAllowedIncognitoAccess"),
  "popup and welcome recheck incognito access");
check(popup.includes("chrome://extensions/?id=") && welcomeJs.includes("chrome://extensions/?id="),
  "the reminder button opens the extension's settings page");
check(popupHtml.includes('id="incognitoCard"') && welcomeHtml.includes('id="incognitoCard"'),
  "the incognito reminder card is in the popup and welcome page");
check(popupHtml.indexOf('id="incognitoCard"') < popupHtml.indexOf("Block categories"),
  "the incognito card sits near the top of the popup");

check(popup.includes("function requireLock") && popup.includes("ddLockVerify"),
  "weakening actions can require the 4-digit code first");
check(popup.includes("requireLock(() =>") && /turnOff = \(\) => requireLock/.test(popup),
  "turning a category off is gated by the 4-digit code lock");
check(popup.includes("requireLock(() =>") && popup.includes("removeSite(domain)"),
  "removing a My sites entry is gated by the 4-digit code lock");
check(popup.includes("requireLock(() =>") && popup.includes("onRemove(word)"),
  "removing an extra keyword is gated by the 4-digit code lock");
check(popup.includes("requireLock(startCountdown, btn)"),
  "adding to Always allow is gated by the 4-digit code lock before the countdown");
check(popup.includes("lockChangeForm") && popup.includes("lockRemoveBtn") && popup.includes("requireLock"),
  "changing or removing the 4-digit code is gated");
check(!/console\.(log|info|debug|warn|error)\([^)]*(password|code)/.test(popup),
  "the popup does not log the code");

check(optionsHtml.includes("4-digit code lock") && optionsHtml.includes("page-only") && popupHtml.includes('id="lockCard"'),
  "the 4-digit code lock section is on the full settings page");
check(popupHtml.includes("can't stop someone from removing the extension") &&
  optionsHtml.includes("can't stop someone from removing the extension"),
  "the lock section includes the honest limitation note");
check(popupHtml.includes('id="lockDialog"') && popupHtml.includes('aria-modal="true"') &&
  popupHtml.includes('for="lockDialogPass"') && popupHtml.includes('for="lockPass"'),
  "the code prompt and forms have labels and dialog semantics");
check(popupHtml.includes("Forgot code?") && optionsHtml.includes("Forgot code?"),
  "a Forgot code? link is present");
check(popupHtml.includes("Code required") && popup.includes("Code required"),
  "the prompt title is Code required");
check(popup.includes("Use exactly 4 numbers.") && popupHtml.includes('inputmode="numeric"') &&
  popupHtml.includes('pattern="[0-9]{4}"') && popupHtml.includes('maxlength="4"') &&
  /autocomplete="(off|one-time-code)"/.test(popupHtml) &&
  optionsHtml.includes('inputmode="numeric"') && optionsHtml.includes('pattern="[0-9]{4}"') &&
  optionsHtml.includes('maxlength="4"'),
  "set, change, and prompt fields accept exactly 4 digits");
check(popup.includes("ddLockRegisterFail") && popup.includes("ddLockClearFails") &&
  popup.includes("persistLockRecord") && popup.includes("ddLockLockoutText"),
  "wrong tries are counted, persisted, and shown as a lockout with remaining seconds");
check(background.includes("maybeClearExpiredLock") && background.includes("ddLockIsResetDue"),
  "the background worker clears an expired 24-hour reset");

check(popup.includes("degen-detox-settings-") && popup.includes("ddBuildSettingsExport"),
  "export uses the degen-detox-settings filename and shared builder");
check(popup.includes("ddSettingsExportHasSecrets") && popup.includes("importMergeBtn"),
  "export refuses lock data and import offers Merge and Replace");
check(popup.includes('applyImport("merge"') && popup.includes('applyImport("replace"'),
  "import can merge or replace");
check(popup.includes("diff.weakens") && popup.includes("requireLock(() => deliberate"),
  "a weakening import goes through the 4-digit code lock and the confirm wait");
check(/function requireLock\s*\(\s*then\s*,\s*btn/.test(popup) &&
  /btn\.dataset\.state === "armed"/.test(popup) &&
  /btn\.dataset\.state === "waiting"/.test(popup),
  "requireLock does not ask for the code again when Confirm is already armed");
check(popup.includes("requireLock(startCountdown, btn)") &&
  popup.includes("), confirmBtn)") &&
  popup.includes("pendingLockPassword") &&
  /requireLock\([\s\S]{0,400}Turn off lock[\s\S]{0,200}, btn\)/.test(popup) &&
  /requireLock\([\s\S]{0,250}mode === "merge"[\s\S]{0,200}, btn\)/.test(popup),
  "Turn off lock, Change code, Allow, import, and other gated actions pass the button to requireLock");
check(popup.includes("ddImportPreviewText(") && !/describeImportDiff\(mergeDiff\) \+ " " \+ describeImportDiff\(replaceDiff\)/.test(popup),
  "the import preview uses a single combined summary instead of always concatenating both");

const context = vm.createContext({
  console, URL, Date, Math, Array, Object, String, Number, Boolean, RegExp,
  Map, Set, JSON, parseInt, parseFloat, isNaN, Infinity, NaN, undefined,
  crypto, btoa, atob, TextEncoder, TextDecoder, self: {}
});
context.self = context;
function load(name) {
  const filename = path.join(root, name);
  vm.runInContext(fs.readFileSync(filename, "utf8"), context, { filename });
}
load("categories.js");
load("match.js");

const {
  ddLockCreate, ddLockVerify, ddLockSanitize, ddLockLooksLikePlaintext, ddLockIsSet,
  ddLockIsResetDue, ddLockStartReset, ddLockCancelReset, ddLockRemainingText,
  ddLockIsValidCode, ddLockRegisterFail, ddLockClearFails, ddLockNormalizeAttempts,
  ddLockIsLockedOut, ddLockLockoutRemainingSec, ddLockLockoutText,
  ddBuildSettingsExport, ddSettingsExportHasSecrets, ddParseSettingsImport,
  ddSettingsDiff, ddApplySettingsDiff, ddImportPreviewText
} = context;
const DD_LOCK_RESET_MS = vm.runInContext("DD_LOCK_RESET_MS", context);
const DD_LOCK_MIN_LEN = vm.runInContext("DD_LOCK_MIN_LEN", context);
const DD_LOCK_CODE_LEN = vm.runInContext("DD_LOCK_CODE_LEN", context);
const DD_LOCK_MAX_FAILS = vm.runInContext("DD_LOCK_MAX_FAILS", context);
const DD_LOCK_LOCKOUT_MS = vm.runInContext("DD_LOCK_LOCKOUT_MS", context);
const DD_SETTINGS_FORMAT = vm.runInContext("DD_SETTINGS_FORMAT", context);

(async function run() {
  check(typeof crypto !== "undefined" && crypto.subtle, "crypto.subtle is available for tests");

  check(DD_LOCK_CODE_LEN === 4 && DD_LOCK_MIN_LEN === 4, "the code length is exactly 4");
  check(ddLockIsValidCode("1234"), "a 4-digit code is accepted");
  check(!ddLockIsValidCode("123"), "a 3-digit code is rejected");
  check(!ddLockIsValidCode("12345"), "a 5-digit code is rejected");
  check(!ddLockIsValidCode("abcd"), "letters only are rejected");
  check(!ddLockIsValidCode("12a4"), "a mixed letter-digit code is rejected");
  check(!ddLockIsValidCode("correct-horse"), "a text password is rejected");
  check(!ddLockIsValidCode(""), "an empty code is rejected");

  const record = await ddLockCreate("1234");
  check(ddLockIsSet(record), "creating a lock stores a record");
  check(!ddLockLooksLikePlaintext(record), "the stored record is not flagged as plaintext");
  check(!Object.values(record).some((v) => v === "1234"), "the plain code is not stored in the record");
  const json = JSON.stringify(record);
  check(!/"1234"/.test(json), "the plain code is not stored as a JSON string value");
  check(record.salt && record.hash && record.algo === "pbkdf2-sha256" && record.iterations >= 10000,
    "the record is a salted PBKDF2-SHA-256 hash");
  check(record.fails === 0 && record.lockoutUntil == null, "a new record starts with no failed tries");
  check(await ddLockVerify("1234", record), "the correct code verifies");
  check(!(await ddLockVerify("0000", record)), "a wrong code is rejected");
  check(!(await ddLockVerify("", record)), "an empty code is rejected");
  check(ddLockSanitize({ password: "1234", salt: "x", hash: "y" }) === null,
    "a record that includes a plaintext password field is rejected");

  const now = 1_700_000_000_000;
  const pending = ddLockStartReset(record, now);
  check(pending.resetAt === now + DD_LOCK_RESET_MS, "forgot-code starts a 24-hour timer");
  check(!ddLockIsResetDue(pending, now + DD_LOCK_RESET_MS - 1), "the lock stays on before 24 hours are up");
  check(ddLockIsResetDue(pending, now + DD_LOCK_RESET_MS), "the lock is due once 24 hours have passed");
  const cancelled = ddLockCancelReset(pending);
  check(cancelled.resetAt === null && !ddLockIsResetDue(cancelled, now + DD_LOCK_RESET_MS + 1),
    "cancelling the reset keeps the lock on");
  const remain = ddLockRemainingText(now + 2 * 3600000 + 5 * 60000, now);
  check(/2 hours/.test(remain) && /5 minutes/.test(remain),
    "remaining time is described in plain English: " + remain);

  check(DD_LOCK_MAX_FAILS === 5 && DD_LOCK_LOCKOUT_MS === 60 * 1000, "5 wrong tries lock out for 1 minute");
  const t0 = 5_000_000_000_000;
  let attempts = record;
  for (let i = 1; i <= 4; i++) {
    attempts = ddLockRegisterFail(attempts, t0);
    check(!ddLockIsLockedOut(attempts, t0), "wrong try " + i + " does not yet lock out");
  }
  attempts = ddLockRegisterFail(attempts, t0);
  check(ddLockIsLockedOut(attempts, t0), "the 5th wrong try starts a 1-minute lockout");
  check(attempts.fails === 5 && typeof attempts.lockoutUntil === "number",
    "attempt count and lockout time live on the stored record");
  check(ddLockLockoutRemainingSec(attempts, t0) === 60, "lockout remaining seconds start at 60");
  check(/60 seconds/.test(ddLockLockoutText(60)), "the lockout message includes the remaining seconds");
  check(ddLockIsLockedOut(attempts, t0 + 59999), "lockout still holds just before 1 minute");
  const after = ddLockNormalizeAttempts(attempts, t0 + 60000);
  check(!ddLockIsLockedOut(after, t0 + 60000) && after.fails === 0 && after.lockoutUntil == null,
    "lockout ends after 1 minute and the try count resets");
  const cleared = ddLockClearFails(attempts);
  check(!ddLockIsLockedOut(cleared, t0) && cleared.fails === 0 && cleared.lockoutUntil == null,
    "a correct code resets the try count");

  const state = {
    sites: ["mine.example"],
    allowSites: [],
    categories: { gambling: true, adult: true, social: true },
    customKeywords: { gambling: ["extra"], adult: [], social: [] },
    why: "I want my evenings back.",
    lock: record
  };
  const exported = ddBuildSettingsExport(state);
  check(exported.format === DD_SETTINGS_FORMAT && exported.version === 2 && exported.app === "Degen Detox",
    "export includes the format and version fields");
  check(!ddSettingsExportHasSecrets(exported), "export object does not contain lock, hash, salt, or reset keys");
  const exportedText = JSON.stringify(exported);
  check(!/"lock"\s*:/.test(exportedText) && !/"salt"\s*:/.test(exportedText) &&
    !/"hash"\s*:/.test(exportedText) && !/"resetAt"\s*:/.test(exportedText) &&
    !/"1234"/.test(exportedText),
    "exported JSON never includes the 4-digit code or lock material");
  eq(exported.data.sites, ["mine.example"], "export includes My sites");
  eq(exported.data.why, "I want my evenings back.", "export includes the why text");

  const bad = ddParseSettingsImport('{"foo":1}');
  check(!bad.ok && /isn't a Degen Detox settings export/.test(bad.error),
    "unknown formats are rejected with a plain message");
  const notJson = ddParseSettingsImport("not-json");
  check(!notJson.ok, "invalid JSON is rejected");
  const parsed = ddParseSettingsImport(JSON.stringify(exported));
  check(parsed.ok && parsed.data.sites[0] === "mine.example", "a current settings export is accepted");
  const oldFormat = ddParseSettingsImport(JSON.stringify({
    app: "Degen Detox",
    version: 1,
    data: { sites: ["old.example"], why: "stay the course" }
  }));
  check(oldFormat.ok && oldFormat.data.sites[0] === "old.example", "an older Degen Detox backup is still accepted");

  const incoming = {
    sites: ["mine.example", "new.example"],
    allowSites: ["news.example"],
    categories: { gambling: true, adult: false, social: true },
    customKeywords: { gambling: [], adult: [], social: [] },
    why: "new why"
  };
  const mergeAddOnly = ddSettingsDiff(state, { sites: ["mine.example", "new.example"], customKeywords: { gambling: ["extra", "added"] } }, "merge");
  check(!mergeAddOnly.weakens && mergeAddOnly.sitesToAdd[0] === "new.example" && mergeAddOnly.keywordAddCount === 1,
    "a merge that only adds sites or keywords does not weaken blocking");
  const mergeAllow = ddSettingsDiff(state, { allowSites: ["news.example"] }, "merge");
  check(mergeAllow.weakens && mergeAllow.allowToAdd[0] === "news.example",
    "a merge that adds Always allow entries is treated as weakening");
  const replaceDiff = ddSettingsDiff(state, incoming, "replace");
  check(replaceDiff.weakens, "replace weakens when it turns a category off, removes a keyword, or adds Always allow");
  check(replaceDiff.catsToOff.includes("adult") && replaceDiff.sitesToAdd.includes("new.example") &&
    replaceDiff.keywordRemoveCount === 1 && replaceDiff.allowToAdd.includes("news.example"),
    "replace preview reports removed keywords, added sites, turned-off categories, and new allows");
  const appliedMerge = ddApplySettingsDiff(state, { sites: ["new.example"] }, "merge");
  check(appliedMerge.sites.includes("mine.example") && appliedMerge.sites.includes("new.example"),
    "merge keeps existing sites and adds new ones");
  const appliedReplace = ddApplySettingsDiff(state, incoming, "replace");
  check(appliedReplace.categories.adult === false && !appliedReplace.sites.includes("removed-not-present"),
    "replace applies incoming categories and site list");

  const matchText = "This file matches your current settings, so nothing would change.";
  eq(ddImportPreviewText(matchText, matchText), matchText,
    "identical merge and replace previews are shown once");
  eq(ddImportPreviewText("Merge would add new.example.", "Replace would remove mine.example."),
    "Merge would add new.example. Replace would remove mine.example.",
    "different merge and replace previews are both shown");
  const identical = ddSettingsDiff(state, { sites: state.sites, allowSites: state.allowSites, categories: state.categories, customKeywords: state.customKeywords, why: state.why }, "replace");
  check(!identical.weakens && !identical.sitesToRemove.length,
    "importing a file identical to current settings is not a weakening action and can go straight to preview");
  const weakenReplace = ddSettingsDiff(
    { sites: ["keep.example", "drop.example"], allowSites: [], categories: { gambling: true, adult: true, social: true }, customKeywords: { gambling: [], adult: [], social: [] }, why: "" },
    { sites: ["keep.example"] },
    "replace"
  );
  check(weakenReplace.weakens && weakenReplace.sitesToRemove.includes("drop.example"),
    "a Replace import that removes sites is a weakening action and must be code-gated");

  const sources = ["categories.js", "match.js", "popup.js", "background.js", "welcome.js", "README.md"];
  let banned = false;
  for (const name of sources) {
    const text = fs.readFileSync(path.join(root, name), "utf8");
    if (/\bLUCD\b|\bVRTX\b|Lucid Diagnostics/.test(text)) banned = true;
  }
  check(!banned, "source and README do not mention LUCD or VRTX");

  if (failed) {
    console.error(`\n${failed} 1.0.6 check(s) failed.`);
    process.exit(1);
  }
  console.log("\n1.0.6 source and lock/import checks passed. Running check-v105.js...\n");
  const result = spawnSync(process.execPath, [path.join(root, "scripts", "check-v105.js")], { stdio: "inherit" });
  process.exit(result.status == null ? 1 : result.status);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
