// Degen Detox background service worker.
// Keeps the browser's dynamic blocking rules in sync with storage:
//   - one rule for your own sites (all domains in one requestDomains list)        priority 3
//   - one "always allow" rule that overrides category and keyword blocks          priority 2
//   - one domain rule per enabled category, plus one host-keyword rule for
//     categories that have keywords                                               priority 1
// The highest priority wins, so: My sites block > Always allow > categories.
// That is at most 7 dynamic rules, far under the browser's limits.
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

function buildRules(sites, categories, includeKeywords = true, allowSites = []) {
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
    const baseId = 10 + i * 10;
    if (cat.domains.length) {
      rules.push({
        id: baseId,
        priority: 1,
        action: redirect(key),
        condition: { regexFilter: HOST_CAPTURE, requestDomains: cat.domains, resourceTypes: RESOURCE_TYPES }
      });
    }
    if (includeKeywords && cat.keywords.length) {
      rules.push({
        id: baseId + 1,
        priority: 1,
        action: redirect(key),
        condition: { regexFilter: ddKeywordRegex(cat.keywords), resourceTypes: RESOURCE_TYPES }
      });
    }
  });
  return rules;
}

async function readState() {
  const { sites, categories, allowSites } = await chrome.storage.local.get(["sites", "categories", "allowSites"]);
  return {
    sites: Array.isArray(sites) ? sites : [],
    allowSites: Array.isArray(allowSites) ? allowSites : [],
    categories: Object.assign({}, DEFAULT_CATEGORIES, categories || {})
  };
}

async function applyRules(addRules) {
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: existing.map((r) => r.id),
    addRules
  });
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
      const { sites, categories, allowSites } = await readState();
      const state = { sites, categories, allowSites };
      try {
        await applyRules(buildRules(sites, categories, true, allowSites));
      } catch (err) {
        // If the browser ever rejects a keyword rule, still block the domain lists.
        console.error("Degen Detox: rule sync failed, retrying without keyword rules", err);
        await applyRules(buildRules(sites, categories, false, allowSites));
      }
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
  return fill;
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
  await syncRules();
  if (details.reason === "install") {
    chrome.tabs.create({ url: chrome.runtime.getURL("welcome.html") });
  }
});
chrome.runtime.onStartup.addListener(() => syncRules());

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && (changes.sites || changes.categories || changes.allowSites)) syncRules();
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === "sync") {
    syncRules().then(() => sendResponse({ ok: true }));
    return true;
  }
  return false;
});
