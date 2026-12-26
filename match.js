// Degen Detox URL matching, shared by the background worker, the popup, and tests.
// Mirrors the dynamic declarativeNetRequest rules:
//   My sites block (priority 3) > Always allow (priority 2) > category domains and host keywords (priority 1).
// Needs categories.js loaded first (DD_CATEGORIES, DD_CATEGORY_ORDER, DD_KEYWORD_SAFE_HOSTS).

const DD_KEYWORD_MIN_LEN = 3;
// Chrome compiles regexFilter with RE2 and rejects a pattern if the compiled form
// uses more than 2KB of memory. A large alternation wrapped in [^/?#:]* on both
// sides blows that limit even when the string itself is only a few hundred characters.
// Keep each chunk small, use a simple pattern, and let the background worker
// confirm with chrome.declarativeNetRequest.isRegexSupported before installing a rule.
const DD_KEYWORD_CHUNK_MAX_WORDS = 8;
const DD_KEYWORD_CHUNK_MAX_CHARS = 80; // length of the joined keyword alternation
const DD_KEYWORD_RULES_PER_CATEGORY = 50; // well under the 1000 regex-rule cap

function ddSanitizeKeywords(words) {
  return (words || []).map((w) => String(w).toLowerCase().replace(/[^a-z0-9-]/g, "")).filter(Boolean);
}

function ddCleanKeywords(words) {
  const seen = new Set();
  const out = [];
  for (const w of ddSanitizeKeywords(words)) {
    if (w.length < DD_KEYWORD_MIN_LEN || w.startsWith("-") || w.endsWith("-") || seen.has(w)) continue;
    seen.add(w);
    out.push(w);
  }
  return out;
}

function ddNormalizeKeyword(input) {
  return String(input || "").trim().toLowerCase().replace(/[^a-z0-9-]/g, "");
}

function ddIsValidKeyword(word) {
  return /^[a-z0-9-]{3,}$/.test(word) && !word.startsWith("-") && !word.endsWith("-");
}

function ddNormalizeCustomKeywords(raw) {
  const out = { gambling: [], adult: [], social: [] };
  if (!raw || typeof raw !== "object") return out;
  for (const key of DD_CATEGORY_ORDER) {
    out[key] = ddCleanKeywords(raw[key]);
  }
  return out;
}

function ddMergeKeywords(builtin, custom) {
  return ddCleanKeywords([...(builtin || []), ...(custom || [])]);
}

function ddKeywordRegex(words) {
  const alt = ddCleanKeywords(words).join("|");
  if (!alt) return "";
  // Capture the hostname so the block page can show ?site=. Finish the host with a
  // narrow [a-z0-9.-]* after the keyword instead of a second unbounded [^/?#:]*
  // around the whole alternation (that is what exceeded the 2KB compiled limit).
  // Consume the rest of the URL too: Chrome replaces only the regex match, so a
  // leftover "/" or path would otherwise stick to &cat= and hide the category.
  return "^https?://([^/?#]*(?:" + alt + ")[a-z0-9.-]*).*$";
}

function ddKeywordAltLength(words) {
  return ddCleanKeywords(words).join("|").length;
}

function ddKeywordChunkFits(words, maxWords, maxChars) {
  const clean = ddCleanKeywords(words);
  if (!clean.length) return true;
  if (clean.length > maxWords) return false;
  if (ddKeywordAltLength(clean) > maxChars) return false;
  return true;
}

// Split a keyword list into small chunks (by word count and alternation length).
function ddChunkKeywords(words, maxChars = DD_KEYWORD_CHUNK_MAX_CHARS, maxWords = DD_KEYWORD_CHUNK_MAX_WORDS) {
  const clean = ddCleanKeywords(words);
  const chunks = [];
  let current = [];
  for (const w of clean) {
    const trial = [...current, w];
    if (current.length && !ddKeywordChunkFits(trial, maxWords, maxChars)) {
      chunks.push(current);
      current = [w];
    } else {
      current.push(w);
    }
  }
  if (current.length) chunks.push(current);
  return chunks;
}

// Conservative check used in tests and as a pre-filter. The real gate in the
// browser is chrome.declarativeNetRequest.isRegexSupported.
function ddRegexLooksSafe(regex) {
  if (!regex || typeof regex !== "string") return false;
  if (regex.length > 220) return false;
  // The old pattern: unbounded class, big alternation, unbounded class, then the rest of the URL.
  if (/\[[^\]]+\]\*\(\?:/.test(regex) && /\)\[[^\]]+\]\*(?:\(|$)/.test(regex)) return false;
  const alt = (regex.match(/\(\?:([^)]*)\)/) || [])[1] || "";
  if (!alt) return false;
  const count = alt.split("|").length;
  return alt.length <= DD_KEYWORD_CHUNK_MAX_CHARS && count <= DD_KEYWORD_CHUNK_MAX_WORDS;
}

// Recursively split chunks until each regex is supported. A single keyword that
// still is not supported is skipped (the rest still apply).
async function ddSupportedKeywordChunks(words, isSupported) {
  const check = typeof isSupported === "function"
    ? isSupported
    : (regex) => Promise.resolve(ddRegexLooksSafe(regex));
  const out = [];
  for (const chunk of ddChunkKeywords(words)) {
    const accepted = await ddSplitUntilSupported(chunk, check);
    out.push(...accepted);
  }
  return out;
}

async function ddSplitUntilSupported(chunk, isSupported) {
  if (!chunk.length) return [];
  const regex = ddKeywordRegex(chunk);
  try {
    if (await isSupported(regex)) return [chunk];
  } catch (_) {
    // Treat a checker error as unsupported and keep splitting or skip.
  }
  if (chunk.length === 1) return [];
  const mid = Math.ceil(chunk.length / 2);
  const left = await ddSplitUntilSupported(chunk.slice(0, mid), isSupported);
  const right = await ddSplitUntilSupported(chunk.slice(mid), isSupported);
  return left.concat(right);
}

function ddKeywordSafeHostHits(word, hosts) {
  const list = hosts || (typeof DD_KEYWORD_SAFE_HOSTS !== "undefined" ? DD_KEYWORD_SAFE_HOSTS : []);
  if (!word) return [];
  return list.filter((h) => String(h).toLowerCase().includes(word));
}

function ddHostFromUrl(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    return u.hostname.replace(/\.$/, "").toLowerCase();
  } catch (_) {
    return "";
  }
}

function ddCoveringDomain(host, domains) {
  if (!host || !Array.isArray(domains)) return "";
  let best = "";
  for (const d of domains) {
    if (typeof d !== "string" || !d) continue;
    if (host === d || host.endsWith("." + d)) {
      if (d.length > best.length) best = d;
    }
  }
  return best;
}

function ddDomainCovered(host, domains) {
  return !!ddCoveringDomain(host, domains);
}

function ddKeywordMatch(host, words) {
  const clean = ddCleanKeywords(words);
  if (!host || !clean.length) return "";
  for (const w of clean) {
    const re = new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    if (re.test(host)) return w;
  }
  return "";
}

function ddKeywordHit(host, words) {
  return !!ddKeywordMatch(host, words);
}

// Plain-English explanation of what would happen for a URL with the current lists.
// Shares the same priority as real blocking: My sites, then Always allow, then categories.
function ddExplainBlock(url, state) {
  const host = ddHostFromUrl(url);
  if (!host) return { blocked: false, reason: "invalid", text: "Not blocked" };
  const sites = Array.isArray(state.sites) ? state.sites : [];
  const allowSites = Array.isArray(state.allowSites) ? state.allowSites : [];
  const categories = state.categories || {};
  const customKeywords = state.customKeywords || {};
  const mySite = ddCoveringDomain(host, sites);
  if (mySite) {
    return { blocked: true, reason: "mysite", site: host, cat: null, match: mySite,
      text: "Blocked: on your My sites list" };
  }
  const allowed = ddCoveringDomain(host, allowSites);
  if (allowed) {
    return { blocked: false, reason: "allow", site: host, cat: null, match: allowed,
      text: "Allowed: on your Always allow list" };
  }
  let offHit = null;
  for (const key of DD_CATEGORY_ORDER) {
    const cat = DD_CATEGORIES[key];
    if (!cat) continue;
    const words = ddMergeKeywords(cat.keywords, customKeywords[key]);
    const domainHit = ddCoveringDomain(host, cat.domains);
    const keywordHit = domainHit ? "" : ddKeywordMatch(host, words);
    if (!domainHit && !keywordHit) continue;
    const match = domainHit || keywordHit;
    if (categories[key]) {
      const text = domainHit
        ? `Blocked: in ${cat.name} list (${domainHit})`
        : `Blocked: ${cat.name} keyword "${keywordHit}"`;
      return { blocked: true, reason: domainHit ? "domain" : "keyword", site: host, cat: key, match, text };
    }
    if (!offHit) {
      offHit = { blocked: false, reason: "category-off", site: host, cat: key, match,
        text: `Would be blocked by ${cat.name}, but that category is off` };
    }
  }
  return offHit || { blocked: false, reason: "none", site: host, text: "Not blocked" };
}

// Returns { site, cat } when the URL should be blocked, or null.
// cat is the category key, or null for a My sites block (no &cat= on the block page).
function ddMatchBlock(url, state) {
  const expl = ddExplainBlock(url, state);
  if (!expl.blocked) return null;
  return { site: expl.site, cat: expl.cat || null };
}

function ddIsRedirectableUrl(url, blockPageBase) {
  if (!url || typeof url !== "string") return false;
  if (blockPageBase && url.startsWith(blockPageBase)) return false;
  return /^https?:\/\//i.test(url);
}

function ddBlockedPageUrl(blockPageBase, hit) {
  return blockPageBase + "?site=" + encodeURIComponent(hit.site) + (hit.cat ? "&cat=" + hit.cat : "");
}

// Category query values can pick up a leftover path if a redirect regex did not
// consume the whole URL (for example "gambling/"). Keep the leading category key.
function ddCategoryKeyFromParam(raw) {
  const s = String(raw || "").trim().toLowerCase();
  if (!s || typeof DD_CATEGORIES === "undefined") return "";
  if (Object.prototype.hasOwnProperty.call(DD_CATEGORIES, s)) return s;
  const head = (s.match(/^[a-z0-9]+/) || [])[0] || "";
  return Object.prototype.hasOwnProperty.call(DD_CATEGORIES, head) ? head : "";
}


/* ---------- Password lock (salted hash only; never store the plain password) ---------- */

const DD_LOCK_KEY = "lock";
const DD_LOCK_ITERATIONS = 100000;
const DD_LOCK_MIN_LEN = 4;
const DD_LOCK_CODE_LEN = 4;
const DD_LOCK_CODE_RE = /^\d{4}$/;
const DD_LOCK_MAX_FAILS = 5;
const DD_LOCK_LOCKOUT_MS = 60 * 1000;
const DD_LOCK_RESET_MS = 24 * 60 * 60 * 1000;
const DD_SETTINGS_FORMAT = "degen-detox-settings";
const DD_SETTINGS_FORMAT_VERSION = 2;

function ddLockBytesToB64(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s);
}

function ddLockB64ToBytes(b64) {
  const s = atob(String(b64 || ""));
  const arr = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) arr[i] = s.charCodeAt(i);
  return arr;
}

function ddLockEqualBytes(a, b) {
  const aa = a instanceof Uint8Array ? a : new Uint8Array(a);
  const bb = b instanceof Uint8Array ? b : new Uint8Array(b);
  if (aa.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < aa.length; i++) diff |= aa[i] ^ bb[i];
  return diff === 0;
}

function ddLockIsSet(record) {
  return !!(record && typeof record === "object" && record.salt && record.hash && !Array.isArray(record));
}

function ddLockLooksLikePlaintext(record) {
  if (!record || typeof record !== "object") return false;
  const keys = ["password", "pass", "pin", "secret", "plaintext"];
  return keys.some((k) => typeof record[k] === "string" && record[k].length > 0);
}

function ddLockIsValidCode(value) {
  return DD_LOCK_CODE_RE.test(String(value || ""));
}

function ddLockSanitize(record) {
  if (!ddLockIsSet(record) || ddLockLooksLikePlaintext(record)) return null;
  const iterations = Number(record.iterations) || DD_LOCK_ITERATIONS;
  if (iterations < 10000 || iterations > 1000000) return null;
  let resetAt = null;
  if (typeof record.resetAt === "number" && isFinite(record.resetAt) && record.resetAt > 0) resetAt = record.resetAt;
  let fails = Number(record.fails) || 0;
  if (!isFinite(fails) || fails < 0) fails = 0;
  let lockoutUntil = null;
  if (typeof record.lockoutUntil === "number" && isFinite(record.lockoutUntil) && record.lockoutUntil > 0) {
    lockoutUntil = record.lockoutUntil;
  }
  return {
    salt: String(record.salt),
    hash: String(record.hash),
    algo: "pbkdf2-sha256",
    iterations,
    resetAt,
    fails,
    lockoutUntil
  };
}

function ddLockNormalizeAttempts(record, now = Date.now()) {
  const clean = ddLockSanitize(record);
  if (!clean) return null;
  if (clean.lockoutUntil && now >= clean.lockoutUntil) {
    return { ...clean, fails: 0, lockoutUntil: null };
  }
  return clean;
}

function ddLockIsLockedOut(record, now = Date.now()) {
  const clean = ddLockSanitize(record);
  return !!(clean && clean.lockoutUntil && now < clean.lockoutUntil);
}

function ddLockLockoutRemainingSec(record, now = Date.now()) {
  const clean = ddLockSanitize(record);
  if (!clean || !clean.lockoutUntil || now >= clean.lockoutUntil) return 0;
  return Math.max(1, Math.ceil((clean.lockoutUntil - now) / 1000));
}

function ddLockLockoutText(seconds) {
  const s = Math.max(1, Number(seconds) || 1);
  return s === 1 ? "Too many tries. Try again in 1 second." : `Too many tries. Try again in ${s} seconds.`;
}

function ddLockRegisterFail(record, now = Date.now()) {
  const clean = ddLockNormalizeAttempts(record, now);
  if (!clean) return null;
  if (clean.lockoutUntil && now < clean.lockoutUntil) return clean;
  const fails = (clean.fails || 0) + 1;
  if (fails >= DD_LOCK_MAX_FAILS) {
    return { ...clean, fails, lockoutUntil: now + DD_LOCK_LOCKOUT_MS };
  }
  return { ...clean, fails, lockoutUntil: null };
}

function ddLockClearFails(record) {
  const clean = ddLockSanitize(record);
  if (!clean) return null;
  return { ...clean, fails: 0, lockoutUntil: null };
}

async function ddLockDerive(password, saltBytes, iterations) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: saltBytes, iterations, hash: "SHA-256" },
    key,
    256
  );
  return new Uint8Array(bits);
}

async function ddLockCreate(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await ddLockDerive(password, salt, DD_LOCK_ITERATIONS);
  return {
    salt: ddLockBytesToB64(salt),
    hash: ddLockBytesToB64(hash),
    algo: "pbkdf2-sha256",
    iterations: DD_LOCK_ITERATIONS,
    resetAt: null,
    fails: 0,
    lockoutUntil: null
  };
}

async function ddLockVerify(password, record) {
  const clean = ddLockSanitize(record);
  if (!clean) return false;
  try {
    const salt = ddLockB64ToBytes(clean.salt);
    const expected = ddLockB64ToBytes(clean.hash);
    const actual = await ddLockDerive(password, salt, clean.iterations);
    return ddLockEqualBytes(actual, expected);
  } catch (_) {
    return false;
  }
}

function ddLockIsResetDue(record, now = Date.now()) {
  const clean = ddLockSanitize(record);
  return !!(clean && clean.resetAt && now >= clean.resetAt);
}

function ddLockStartReset(record, now = Date.now()) {
  const clean = ddLockSanitize(record);
  if (!clean) return null;
  return { ...clean, resetAt: now + DD_LOCK_RESET_MS };
}

function ddLockCancelReset(record) {
  const clean = ddLockSanitize(record);
  if (!clean) return null;
  return { ...clean, resetAt: null };
}

function ddLockRemainingText(resetAt, now = Date.now()) {
  if (typeof resetAt !== "number" || !isFinite(resetAt)) return "";
  const ms = resetAt - now;
  if (ms <= 0) return "The lock is ready to turn off. It will clear the next time you open Degen Detox.";
  const totalMins = Math.max(1, Math.ceil(ms / 60000));
  const hours = Math.floor((resetAt - now) / 3600000);
  const mins = totalMins - hours * 60;
  const hourPart = hours === 1 ? "1 hour" : hours > 1 ? `${hours} hours` : "";
  const minPart = mins === 1 ? "1 minute" : mins > 0 ? `${mins} minutes` : "";
  if (hours >= 1 && mins > 0) return `The lock will turn off in ${hourPart} and ${minPart}.`;
  if (hours >= 1) return `The lock will turn off in ${hourPart}.`;
  if (totalMins <= 1) return "The lock will turn off in less than a minute.";
  return `The lock will turn off in ${totalMins} minutes.`;
}

/* ---------- Settings export / import (never includes the password lock) ---------- */

function ddBuildSettingsExport(state) {
  const categories = state.categories || {};
  const custom = ddNormalizeCustomKeywords(state.customKeywords);
  const sites = Array.isArray(state.sites) ? state.sites.slice() : [];
  const allowSites = Array.isArray(state.allowSites) ? state.allowSites.slice() : [];
  return {
    app: "Degen Detox",
    format: DD_SETTINGS_FORMAT,
    version: DD_SETTINGS_FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      categories: {
        gambling: categories.gambling !== false,
        adult: categories.adult !== false,
        social: categories.social !== false
      },
      sites,
      allowSites,
      customKeywords: custom,
      why: typeof state.why === "string" ? state.why : ""
    }
  };
}

function ddSettingsExportHasSecrets(obj) {
  const banned = new Set(["password", "pass", "pin", "secret", "plaintext", "salt", "hash", "resetAt", "lock"]);
  const walk = (v, depth) => {
    if (!v || typeof v !== "object" || depth > 6) return false;
    for (const k of Object.keys(v)) {
      if (banned.has(k)) return true;
      if (walk(v[k], depth + 1)) return true;
    }
    return false;
  };
  return walk(obj, 0);
}

function ddParseSettingsImport(raw) {
  const fail = "That file doesn't look like a Degen Detox settings export.";
  let parsed;
  try { parsed = typeof raw === "string" ? JSON.parse(raw) : raw; }
  catch (_) { return { ok: false, error: fail }; }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { ok: false, error: fail };
  const known = parsed.format === DD_SETTINGS_FORMAT || parsed.app === "Degen Detox";
  if (!known) return { ok: false, error: "That file isn't a Degen Detox settings export, so it wasn't imported." };
  const src = parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data) ? parsed.data : parsed;
  const data = {};
  if (src.categories && typeof src.categories === "object" && !Array.isArray(src.categories)) {
    data.categories = {
      gambling: src.categories.gambling !== false,
      adult: src.categories.adult !== false,
      social: src.categories.social !== false
    };
  }
  if (Array.isArray(src.sites)) {
    data.sites = [...new Set(src.sites.map((s) => String(s || "").trim().toLowerCase()).filter(Boolean))];
  }
  if (Array.isArray(src.allowSites)) {
    data.allowSites = [...new Set(src.allowSites.map((s) => String(s || "").trim().toLowerCase()).filter(Boolean))];
  }
  if (src.customKeywords && typeof src.customKeywords === "object" && !Array.isArray(src.customKeywords)) {
    data.customKeywords = ddNormalizeCustomKeywords(src.customKeywords);
  }
  if (typeof src.why === "string") data.why = src.why;
  if (!Object.keys(data).length) return { ok: false, error: "That file doesn't contain any Degen Detox settings." };
  return { ok: true, data };
}

function ddKeywordSet(map, key) {
  return new Set((map && map[key]) || []);
}

function ddSettingsDiff(current, incoming, mode) {
  const curSites = new Set(Array.isArray(current.sites) ? current.sites : []);
  const incSites = new Set(Array.isArray(incoming.sites) ? incoming.sites : (mode === "replace" ? [] : curSites));
  const curAllow = new Set(Array.isArray(current.allowSites) ? current.allowSites : []);
  const incAllow = new Set(Array.isArray(incoming.allowSites) ? incoming.allowSites : (mode === "replace" ? [] : curAllow));
  const curCats = current.categories || {};
  const incCats = incoming.categories;
  const curKw = current.customKeywords || {};
  const incKw = incoming.customKeywords;

  const sitesToAdd = [];
  const sitesToRemove = [];
  const allowToAdd = [];
  const allowToRemove = [];
  const keywordsToAdd = { gambling: [], adult: [], social: [] };
  const keywordsToRemove = { gambling: [], adult: [], social: [] };
  const catsToOn = [];
  const catsToOff = [];

  const hasSites = Array.isArray(incoming.sites);
  const hasAllow = Array.isArray(incoming.allowSites);
  const hasKw = !!incoming.customKeywords;
  const hasCats = !!incoming.categories;

  if (hasSites) {
    for (const s of incSites) if (!curSites.has(s)) sitesToAdd.push(s);
    if (mode === "replace") {
      for (const s of curSites) if (!incSites.has(s)) sitesToRemove.push(s);
    }
  }
  if (hasAllow) {
    for (const s of incAllow) if (!curAllow.has(s)) allowToAdd.push(s);
    if (mode === "replace") {
      for (const s of curAllow) if (!incAllow.has(s)) allowToRemove.push(s);
    }
  }
  const keys = (typeof DD_CATEGORY_ORDER !== "undefined") ? DD_CATEGORY_ORDER : ["gambling", "adult", "social"];
  if (hasKw) {
    for (const key of keys) {
      const cur = ddKeywordSet(curKw, key);
      const inc = ddKeywordSet(incKw, key);
      for (const w of inc) if (!cur.has(w)) keywordsToAdd[key].push(w);
      if (mode === "replace") {
        for (const w of cur) if (!inc.has(w)) keywordsToRemove[key].push(w);
      }
    }
  }
  if (hasCats && incCats) {
    for (const key of keys) {
      const nowOn = curCats[key] !== false;
      const nextOn = incCats[key] !== false;
      if (!nowOn && nextOn) catsToOn.push(key);
      if (mode === "replace" && nowOn && !nextOn) catsToOff.push(key);
    }
  }

  const keywordAddCount = keys.reduce((n, k) => n + keywordsToAdd[k].length, 0);
  const keywordRemoveCount = keys.reduce((n, k) => n + keywordsToRemove[k].length, 0);
  const whyChanges = mode === "replace" && typeof incoming.why === "string" && incoming.why !== (current.why || "");
  const weakens = catsToOff.length > 0 || sitesToRemove.length > 0 || keywordRemoveCount > 0 || allowToAdd.length > 0;

  return {
    sitesToAdd, sitesToRemove, allowToAdd, allowToRemove,
    keywordsToAdd, keywordsToRemove, keywordAddCount, keywordRemoveCount,
    catsToOn, catsToOff, whyChanges, weakens, mode
  };
}

function ddImportPreviewText(mergeText, replaceText) {
  const merge = String(mergeText || "");
  const replace = String(replaceText || "");
  if (!merge) return replace;
  if (!replace || merge === replace) return merge;
  return merge + " " + replace;
}

function ddApplySettingsDiff(current, incoming, mode) {
  const diff = ddSettingsDiff(current, incoming, mode);
  const next = {
    sites: Array.isArray(current.sites) ? current.sites.slice() : [],
    allowSites: Array.isArray(current.allowSites) ? current.allowSites.slice() : [],
    categories: { ...(current.categories || {}) },
    customKeywords: ddNormalizeCustomKeywords(current.customKeywords),
    why: typeof current.why === "string" ? current.why : ""
  };
  if (mode === "merge") {
    next.sites = [...new Set(next.sites.concat(diff.sitesToAdd))].sort();
    next.allowSites = [...new Set(next.allowSites.concat(diff.allowToAdd))].sort();
    for (const key of Object.keys(diff.keywordsToAdd)) {
      next.customKeywords[key] = [...new Set((next.customKeywords[key] || []).concat(diff.keywordsToAdd[key]))];
    }
    for (const key of diff.catsToOn) next.categories[key] = true;
  } else {
    if (Array.isArray(incoming.sites)) next.sites = incoming.sites.slice().sort();
    if (Array.isArray(incoming.allowSites)) next.allowSites = incoming.allowSites.slice().sort();
    if (incoming.customKeywords) next.customKeywords = ddNormalizeCustomKeywords(incoming.customKeywords);
    if (incoming.categories) next.categories = { ...next.categories, ...incoming.categories };
    if (typeof incoming.why === "string") next.why = incoming.why;
  }
  return next;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    ddSanitizeKeywords, ddCleanKeywords, ddNormalizeKeyword, ddIsValidKeyword,
    ddNormalizeCustomKeywords, ddMergeKeywords, ddKeywordRegex, ddKeywordAltLength,
    ddKeywordChunkFits, ddChunkKeywords, ddRegexLooksSafe, ddSupportedKeywordChunks, ddSplitUntilSupported,
    ddKeywordSafeHostHits, ddHostFromUrl, ddCoveringDomain, ddDomainCovered,
    ddKeywordMatch, ddKeywordHit, ddExplainBlock, ddMatchBlock, ddIsRedirectableUrl, ddBlockedPageUrl,
    ddCategoryKeyFromParam,
    DD_LOCK_KEY, DD_LOCK_ITERATIONS, DD_LOCK_MIN_LEN, DD_LOCK_CODE_LEN, DD_LOCK_CODE_RE,
    DD_LOCK_MAX_FAILS, DD_LOCK_LOCKOUT_MS, DD_LOCK_RESET_MS,
    DD_SETTINGS_FORMAT, DD_SETTINGS_FORMAT_VERSION,
    ddLockBytesToB64, ddLockB64ToBytes, ddLockEqualBytes, ddLockIsSet, ddLockLooksLikePlaintext,
    ddLockIsValidCode, ddLockSanitize, ddLockNormalizeAttempts, ddLockIsLockedOut,
    ddLockLockoutRemainingSec, ddLockLockoutText, ddLockRegisterFail, ddLockClearFails,
    ddLockDerive, ddLockCreate, ddLockVerify, ddLockIsResetDue,
    ddLockStartReset, ddLockCancelReset, ddLockRemainingText,
    ddBuildSettingsExport, ddSettingsExportHasSecrets, ddParseSettingsImport,
    ddSettingsDiff, ddApplySettingsDiff, ddImportPreviewText,
    DD_KEYWORD_MIN_LEN, DD_KEYWORD_CHUNK_MAX_WORDS, DD_KEYWORD_CHUNK_MAX_CHARS, DD_KEYWORD_RULES_PER_CATEGORY
  };
}
