// Degen Detox background service worker.
// Keeps the browser's dynamic blocking rules in sync with storage:
//   - one rule for your own sites (all domains in one requestDomains list)        priority 3
//   - one "always allow" rule that overrides category and keyword blocks          priority 2
//   - one domain rule per enabled category, plus several small host-keyword
//     rules for built-in and extra keywords                                       priority 1
// The highest priority wins, so: My sites block > Always allow > categories.
// Keyword regexes are kept small and checked with isRegexSupported (2KB compiled
// RE2 limit). An unsupported chunk is skipped; the rest still apply.
// After rules are updated, any already-open tabs that are now blocked are
// sent to the block page right away (same URL the network rule would use).

importScripts("categories.js", "match.js");

const DEFAULT_SITES = []; // My sites starts empty; the categories cover the common sites.
const DEFAULT_CATEGORIES = { gambling: true, adult: true, social: true };
const BLOCK_PAGE = "/blocked.html";
const HOST_CAPTURE = "^https?://([^/?#:]+).*$";
const RESOURCE_TYPES = ["main_frame", "sub_frame"];

function redirect(cat) {
  const base = chrome.runtime.getURL(BLOCK_PAGE);
  // \1 = the host that was requested, so the block page can show it.
  return { type: "redirect", redirect: { regexSubstitution: base + "?site=\\1" + (cat ? "&cat=" + cat : "") } };
}

function coreRules(sites, categories, allowSites) {
  const rules = [];
  if (sites.length) {
    rules.push({
      id: 1,
      priority: 3,
      action: redirect(null),
      condition: { regexFilter: HOST_CAPTURE, requestDomains: sites, resourceTypes: RESOURCE_TYPES }
    });
  }
  if (allowSites.length) {
    rules.push({
      id: 2,
      priority: 2,
      action: { type: "allow" },
      condition: { requestDomains: allowSites, resourceTypes: RESOURCE_TYPES }
    });
  }
  DD_CATEGORY_ORDER.forEach((key, i) => {
    const cat = DD_CATEGORIES[key];
    if (!categories[key] || !cat) return;
    if (!cat.domains.length) return;
    rules.push({
      id: 10 + i * 100,
      priority: 1,
      action: redirect(key),
      condition: { regexFilter: HOST_CAPTURE, requestDomains: cat.domains, resourceTypes: RESOURCE_TYPES }
    });
  });
  return rules;
}

async function keywordRulesSupported(regex) {
  try {
    const result = await chrome.declarativeNetRequest.isRegexSupported({
      regex,
      requireCapturing: true
    });
    if (result && result.isSupported) return true;
    if (result && result.reason) {
      console.warn("Degen Detox: keyword regex not supported (" + result.reason + ")");
    }
    return false;
  } catch (err) {
    console.error("Degen Detox: isRegexSupported failed", err);
    return ddRegexLooksSafe(regex);
  }
}

async function buildKeywordRules(categories, customKeywords) {
  const rules = [];
  for (let i = 0; i < DD_CATEGORY_ORDER.length; i++) {
    const key = DD_CATEGORY_ORDER[i];
    const cat = DD_CATEGORIES[key];
    if (!categories[key] || !cat) continue;
    const words = ddMergeKeywords(cat.keywords, customKeywords[key]);
    if (!words.length) continue;
    const chunks = (await ddSupportedKeywordChunks(words, keywordRulesSupported))
      .slice(0, DD_KEYWORD_RULES_PER_CATEGORY);
    const baseId = 10 + i * 100;
    chunks.forEach((chunk, j) => {
      const regex = ddKeywordRegex(chunk);
      if (!regex) return;
      rules.push({
        id: baseId + 1 + j,
        priority: 1,
        action: redirect(key),
        condition: { regexFilter: regex, resourceTypes: RESOURCE_TYPES }
      });
    });
  }
  return rules;
}

async function readState() {
  const { sites, categories, allowSites, customKeywords } = await chrome.storage.local.get(["sites", "categories", "allowSites", "customKeywords"]);
  return {
    sites: Array.isArray(sites) ? sites : [],
    allowSites: Array.isArray(allowSites) ? allowSites : [],
    categories: Object.assign({}, DEFAULT_CATEGORIES, categories || {}),
    customKeywords: ddNormalizeCustomKeywords(customKeywords)
  };
}

async function applyRules(core, keywords) {
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: existing.map((r) => r.id),
    addRules: core
  });
  if (!keywords.length) return;
  try {
    await chrome.declarativeNetRequest.updateDynamicRules({ addRules: keywords });
  } catch (err) {
    // Don't drop every keyword rule if one chunk is still rejected.
    console.error("Degen Detox: could not add all keyword rules at once, adding one at a time", err);
    for (const rule of keywords) {
      try {
        await chrome.declarativeNetRequest.updateDynamicRules({ addRules: [rule] });
      } catch (err2) {
        console.error("Degen Detox: skipped keyword rule " + rule.id, err2);
      }
    }
  }
}

// Move already-open tabs to the block page once a site becomes blocked.
// tab.url is available because of <all_urls> host access (no "tabs" permission).
// chrome://, extension pages, and tabs already on blocked.html are left alone.
async function redirectBlockedTabs(state) {
  const blockPage = chrome.runtime.getURL(BLOCK_PAGE);
  let tabs = [];
  try {
    tabs = await chrome.tabs.query({});
  } catch (err) {
    console.error("Degen Detox: couldn't read open tabs", err);
    return;
  }
  for (const tab of tabs) {
    if (tab.id == null) continue;
    const url = tab.url || tab.pendingUrl || "";
    if (!ddIsRedirectableUrl(url, blockPage)) continue;
    const hit = ddMatchBlock(url, state);
    if (!hit) continue;
    const dest = ddBlockedPageUrl(blockPage, hit);
    try {
      await chrome.tabs.update(tab.id, { url: dest });
    } catch (_) {
      try {
        await chrome.tabs.reload(tab.id);
      } catch (err) {
        console.error("Degen Detox: couldn't move blocked tab", err);
      }
    }
  }
}

let queue = Promise.resolve();

function syncRules() {
  queue = queue
    .then(async () => {
      const { sites, categories, allowSites, customKeywords } = await readState();
      const state = { sites, categories, allowSites, customKeywords };
      const core = coreRules(sites, categories, allowSites);
      const keywords = await buildKeywordRules(categories, customKeywords);
      await applyRules(core, keywords);
      await redirectBlockedTabs(state);
    })
    .catch((err) => console.error("Degen Detox: rule sync failed", err));
  return queue;
}

// Fill in any missing settings without touching what the user already has.
function missingDefaults(data, now) {
  const fill = {};
  if (!Array.isArray(data.sites)) fill.sites = DEFAULT_SITES;
  if (!data.categories) fill.categories = DEFAULT_CATEGORIES;
  if (typeof data.why !== "string") fill.why = "";
  if (typeof data.blockCount !== "number") fill.blockCount = 0;
  if (!data.blocksByCategory) fill.blocksByCategory = { gambling: 0, adult: 0, social: 0, custom: 0 };
  if (typeof data.since !== "number") fill.since = now; // streak starts at install time
  if (!Array.isArray(data.allowSites)) fill.allowSites = [];
  if (!Array.isArray(data.blockLog)) fill.blockLog = [];
  if (!Array.isArray(data.reflections)) fill.reflections = [];
  if (typeof data.bestStreakMs !== "number") fill.bestStreakMs = 0;
  if (!data.customKeywords || typeof data.customKeywords !== "object") {
    fill.customKeywords = ddNormalizeCustomKeywords(null);
  }
  return fill;
}


async function maybeClearExpiredLock() {
  const { lock } = await chrome.storage.local.get(DD_LOCK_KEY);
  if (ddLockIsResetDue(lock)) await chrome.storage.local.set({ [DD_LOCK_KEY]: null });
}

chrome.runtime.onInstalled.addListener(async (details) => {
  const data = await chrome.storage.local.get(null);
  const fill = missingDefaults(data, Date.now());
  const flag = data[DD_ONBOARDING_KEY];
  if (details.reason === "install") {
    if (typeof flag !== "boolean") fill[DD_ONBOARDING_KEY] = false;
  } else if (typeof flag !== "boolean") {
    // Updating from a version without onboarding: this person has already set things up.
    fill[DD_ONBOARDING_KEY] = true;
  } else if (flag === false && typeof data.why === "string" && data.why.trim()) {
    // Setup was clearly done (a why is saved) but the flag never stuck: don't make them redo it.
    fill[DD_ONBOARDING_KEY] = true;
  }
  if (Object.keys(fill).length) await chrome.storage.local.set(fill);
  await maybeClearExpiredLock();
  await syncRules();
  if (details.reason === "install") {
    chrome.tabs.create({ url: chrome.runtime.getURL("welcome.html") });
  }
});
chrome.runtime.onStartup.addListener(() => { maybeClearExpiredLock(); syncRules(); });

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && (changes.sites || changes.categories || changes.allowSites || changes.customKeywords)) syncRules();
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === "sync") {
    syncRules().then(() => sendResponse({ ok: true }));
    return true;
  }
  return false;
});
