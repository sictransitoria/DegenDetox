// Degen Detox URL matching, shared by the background worker and tests.
// Mirrors the dynamic declarativeNetRequest rules:
//   My sites block (priority 3) > Always allow (priority 2) > category domains and host keywords (priority 1).
// Needs categories.js loaded first (DD_CATEGORIES, DD_CATEGORY_ORDER).

function ddSanitizeKeywords(words) {
  return (words || []).map((w) => w.replace(/[^a-z0-9-]/g, "")).filter(Boolean);
}

function ddKeywordRegex(words) {
  const alt = ddSanitizeKeywords(words).join("|");
  return "^https?://([^/?#:]*(?:" + alt + ")[^/?#:]*)(?:[/?#:].*)?$";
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

function ddDomainCovered(host, domains) {
  if (!host || !Array.isArray(domains)) return false;
  return domains.some((d) => host === d || host.endsWith("." + d));
}

function ddKeywordHit(host, words) {
  const alt = ddSanitizeKeywords(words).join("|");
  if (!host || !alt) return false;
  return new RegExp(alt, "i").test(host);
}

// Returns { site, cat } when the URL should be blocked, or null.
// cat is the category key, or null for a My sites block (no &cat= on the block page).
function ddMatchBlock(url, state) {
  const host = ddHostFromUrl(url);
  if (!host) return null;
  const sites = Array.isArray(state.sites) ? state.sites : [];
  const allowSites = Array.isArray(state.allowSites) ? state.allowSites : [];
  const categories = state.categories || {};
  if (ddDomainCovered(host, sites)) return { site: host, cat: null };
  if (ddDomainCovered(host, allowSites)) return null;
  for (const key of DD_CATEGORY_ORDER) {
    if (!categories[key]) continue;
    const cat = DD_CATEGORIES[key];
    if (!cat) continue;
    if (ddDomainCovered(host, cat.domains) || ddKeywordHit(host, cat.keywords)) {
      return { site: host, cat: key };
    }
  }
  return null;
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
    ddSanitizeKeywords, ddKeywordRegex, ddHostFromUrl, ddDomainCovered,
    ddKeywordHit, ddMatchBlock, ddIsRedirectableUrl, ddBlockedPageUrl
  };
}
