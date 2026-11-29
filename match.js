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
  return "^https?://([^/?#]*(?:" + alt + ")[a-z0-9.-]*)";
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

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    ddSanitizeKeywords, ddCleanKeywords, ddNormalizeKeyword, ddIsValidKeyword,
    ddNormalizeCustomKeywords, ddMergeKeywords, ddKeywordRegex, ddKeywordAltLength,
    ddKeywordChunkFits, ddChunkKeywords, ddRegexLooksSafe, ddSupportedKeywordChunks, ddSplitUntilSupported,
    ddKeywordSafeHostHits, ddHostFromUrl, ddCoveringDomain, ddDomainCovered,
    ddKeywordMatch, ddKeywordHit, ddExplainBlock, ddMatchBlock, ddIsRedirectableUrl, ddBlockedPageUrl,
    DD_KEYWORD_MIN_LEN, DD_KEYWORD_CHUNK_MAX_WORDS, DD_KEYWORD_CHUNK_MAX_CHARS, DD_KEYWORD_RULES_PER_CATEGORY
  };
}
