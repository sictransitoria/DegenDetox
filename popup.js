// Degen Detox popup + options page logic (shared). Needs categories.js and stats.js loaded first.
const $ = (id) => document.getElementById(id);
const DOMAIN_RE = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;
const WAIT_SECONDS = 5;
const CONFIRM_WINDOW_MS = 6000;
const DEFAULT_CATEGORIES = { gambling: true, adult: true, social: true };
const IS_PAGE = document.body.classList.contains("page");

let sites = [];
let allowSites = [];
let categories = { ...DEFAULT_CATEGORIES };

// Turn whatever was typed or pasted into a bare domain:
// "https://www.Example.com/path?x=1" -> "example.com"
function normalize(input) {
  let s = String(input || "").trim().toLowerCase();
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, ""); // protocol
  s = s.replace(/^[^@/]*@/, "");               // user:pass@
  s = s.split(/[\/?#\s]/)[0];                  // path, query, hash
  s = s.replace(/:\d*$/, "");                  // port
  s = s.replace(/^\*\./, "");                  // *.example.com
  s = s.replace(/\.+$/, "");                   // trailing dot
  s = s.replace(/^www\d*\./, "");              // www.
  return s;
}

function validate(domain) {
  if (!domain) return "Type a site first.";
  if (!DOMAIN_RE.test(domain)) return `"${domain}" doesn't look like a website address.`;
  return "";
}

function plural(n, word) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

async function syncNow() {
  try { await chrome.runtime.sendMessage({ type: "sync" }); } catch (_) { /* worker syncs on storage change */ }
}

// A deliberate action: first click starts a countdown, then a second click confirms.
function deliberate(btn, confirmText, onConfirm, onReset) {
  if (btn.dataset.state === "armed") {
    clearTimeout(btn._reset);
    btn.dataset.state = "";
    btn.classList.remove("danger");
    onConfirm();
    return;
  }
  if (btn.dataset.state === "waiting") return;
  btn.dataset.state = "waiting";
  btn.disabled = true;
  let n = WAIT_SECONDS;
  btn.textContent = `Wait ${n}`;
  const timer = setInterval(() => {
    n -= 1;
    if (n > 0) {
      btn.textContent = `Wait ${n}`;
      return;
    }
    clearInterval(timer);
    btn.dataset.state = "armed";
    btn.disabled = false;
    btn.textContent = confirmText;
    btn.classList.add("danger");
    btn._reset = setTimeout(() => {
      btn.dataset.state = "";
      btn.classList.remove("danger");
      onReset();
    }, CONFIRM_WINDOW_MS);
  }, 1000);
}

/* ---------- Header + category counts ---------- */

function renderStats(data) {
  const total = data.blockCount || 0;
  const since = data.since || Date.now();
  const days = Math.max(0, Math.floor((Date.now() - since) / 86400000));
  $("stats").textContent = `${plural(total, "block")} \u00b7 day ${days + 1}`;
  const by = data.blocksByCategory || {};
  for (const key of DD_CATEGORY_ORDER) {
    const node = $(`meta-${key}`);
    if (node) node.textContent = categoryMeta(key, by[key] || 0);
  }
  $("siteCount").textContent = `\u00b7 ${plural(sites.length, "site")} \u00b7 ${plural(by.custom || 0, "block")}`;
}

/* ---------- Streak ---------- */

function renderStreak(data) {
  const s = ddStreak(data);
  const hoursLeftover = Math.floor((s.currentMs % DD_DAY) / 3600000);
  $("streakDays").textContent = String(s.currentDays);
  $("streakUnit").textContent = s.currentDays === 1 ? "day" : "days";
  $("streakSub").textContent = data.lastBlockAt
    ? `and ${plural(hoursLeftover, "hour")} since the last block`
    : `and ${plural(hoursLeftover, "hour")}, no blocks yet`;
  $("bestDays").textContent = String(s.bestDays);
  $("bestUnit").textContent = s.bestDays === 1 ? "day" : "days";

  const p = ddNextMilestone(s.currentMs);
  $("streakFill").style.width = `${p.pct}%`;
  $("streakBar").setAttribute("aria-valuenow", String(Math.round(p.pct)));
  $("streakNow").textContent = p.done
    ? `${ddShortDuration(s.currentMs)} / ${p.next} days`
    : `${ddShortDuration(s.currentMs)} / ${plural(p.next, "day")}`;
  $("streakNext").textContent = p.done ? "All badges earned" : `Next: ${p.next}-day badge`;

  const wrap = $("badges");
  wrap.textContent = "";
  for (const m of s.milestones) {
    const badge = el("span", "badge" + (m.reached ? " on" : m.everReached ? " was" : ""));
    badge.append(el("b", "", String(m.days)), el("small", "", m.days === 1 ? "day" : "days"));
    badge.title = m.reached
      ? `${m.days}-day milestone reached`
      : m.everReached ? `Reached before (best streak)` : `${m.days}-day milestone`;
    wrap.append(badge);
  }
  maybeCelebrateBadges(data, wrap);
}

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

let celebratedKey = "";

function maybeCelebrateBadges(data, wrap) {
  const result = ddPendingBadgeCelebrations(data);
  if (result.seed || result.pending.length) {
    chrome.storage.local.set({
      badgeCelebrations: { start: result.start, shown: [...result.shown, ...result.pending] }
    });
  }
  if (!result.pending.length) return;
  const key = `${result.start}:${result.pending.join(",")}`;
  if (celebratedKey === key) return;
  celebratedKey = key;
  playBadgeCelebration(result.pending, wrap);
}

function playBadgeCelebration(days, wrap) {
  const reduced = prefersReducedMotion();
  for (const d of days) {
    const badge = [...wrap.querySelectorAll(".badge")].find((el) => el.querySelector("b") && el.querySelector("b").textContent === String(d));
    if (badge) badge.classList.add(reduced ? "just-earned" : "pop");
  }
  const toast = $("badgeToast");
  if (toast) {
    toast.hidden = false;
    toast.textContent = ddBadgeCelebrationMessage(days);
    clearTimeout(toast._hide);
    toast._hide = setTimeout(() => { toast.hidden = true; }, 3500);
  }
  if (!reduced) burstConfetti(wrap.closest(".streak") || wrap);
}

function burstConfetti(root) {
  const existing = root.querySelector(".confetti-burst");
  if (existing) existing.remove();
  const layer = el("div", "confetti-burst");
  layer.setAttribute("aria-hidden", "true");
  const colors = ["#ffd60a", "#ff9f0a", "#0a84ff", "#5e5ce6", "#64d2ff", "#ff375f", "#ffffff"];
  const n = 28;
  for (let i = 0; i < n; i++) {
    const piece = el("i", "confetti-piece");
    const angle = (i / n) * 360 + (Math.random() * 24 - 12);
    const dist = 46 + Math.random() * 70;
    const rad = (angle * Math.PI) / 180;
    piece.style.setProperty("--dx", `${Math.cos(rad) * dist}px`);
    piece.style.setProperty("--dy", `${Math.sin(rad) * dist - 16}px`);
    piece.style.setProperty("--rot", `${180 + Math.random() * 400}deg`);
    piece.style.setProperty("--delay", `${Math.random() * 80}ms`);
    piece.style.background = colors[i % colors.length];
    piece.style.left = `${48 + Math.random() * 8}%`;
    piece.style.top = `${62 + Math.random() * 10}%`;
    layer.append(piece);
  }
  root.append(layer);
  setTimeout(() => layer.remove(), 1400);
}

// Console-only preview. Nothing is shown in the UI.
// On the full page, right-click, Inspect, then in the console run: ddPreviewBadgeCelebration(3)
globalThis.ddPreviewBadgeCelebration = function (days) {
  const wrap = $("badges");
  if (!wrap) return;
  const list = (Array.isArray(days) ? days : [days == null ? 3 : days])
    .map(Number)
    .filter((d) => DD_MILESTONES.includes(d));
  if (!list.length) list.push(3);
  for (const d of list) {
    const badge = [...wrap.querySelectorAll(".badge")].find((el) => el.querySelector("b") && el.querySelector("b").textContent === String(d));
    if (badge && !badge.classList.contains("on")) {
      badge.classList.add("on");
      badge.classList.remove("was");
    }
  }
  playBadgeCelebration(list, wrap);
};

/* ---------- Weekly stats ---------- */

const STAT_ORDER = ["gambling", "adult", "social", "custom"];

function renderWeek(data) {
  const log = Array.isArray(data.blockLog) ? data.blockLog : [];
  const days = ddLastDays(log, 7);
  const week = ddEntriesSince(log, days[0].start);
  const max = Math.max(1, ...days.map((d) => d.total));
  $("weekTotal").textContent = `\u00b7 ${plural(week.length, "block")}`;

  const chart = $("chart");
  chart.textContent = "";
  for (const d of days) {
    const col = el("div", "col" + (d.isToday ? " today" : ""));
    col.title = `${d.label}: ${plural(d.total, "block")}`;
    col.append(el("span", "n", d.total ? String(d.total) : ""));
    const track = el("div", "track");
    for (const key of STAT_ORDER) {
      if (!d.byCat[key]) continue;
      const seg = el("div", `seg c-${key}`);
      seg.style.height = `${(d.byCat[key] / max) * 100}%`;
      track.append(seg);
    }
    col.append(track, el("span", "d", d.label));
    chart.append(col);
  }

  const legend = $("legend");
  legend.textContent = "";
  for (const key of STAT_ORDER) {
    const item = el("span", "key");
    item.append(el("i", `dot c-${key}`), document.createTextNode(ddCategoryName(key)));
    legend.append(item);
  }

  // Hardest hours
  const hours = ddHours(week);
  const hmax = Math.max(1, ...hours);
  const strip = $("hourStrip");
  strip.textContent = "";
  hours.forEach((count, h) => {
    const bar = el("span", "h");
    bar.style.height = `${Math.max(6, (count / hmax) * 100)}%`;
    bar.style.opacity = count ? "1" : "0.25";
    bar.title = `${ddHourLabel(h)}: ${plural(count, "block")}`;
    strip.append(bar);
  });
  fillRank($("topHours"), ddTopHours(hours, 3).map((x) => [x.label, plural(x.count, "block")]),
    "No blocks in the last 7 days.");

  // Top sites
  fillRank($("topSites"), ddTopSites(week, 5).map((x) => [x.domain, plural(x.count, "block"), x.domain]),
    "No blocks in the last 7 days.");

  // Per category: this week, plus all-time from the counters
  const byWeek = ddByCategory(week);
  const allTime = { ...(data.blocksByCategory || {}) };
  const wmax = Math.max(1, ...STAT_ORDER.map((k) => byWeek[k]));
  const ul = $("catBreakdown");
  ul.textContent = "";
  for (const key of STAT_ORDER) {
    const li = el("li", "cat-stat");
    const top = el("div", "row");
    top.append(el("span", "", ddCategoryName(key)), el("span", "count", `${byWeek[key]} this week \u00b7 ${allTime[key] || 0} all time`));
    const bar = el("div", "meter");
    const fill = el("div", `fill c-${key}`);
    fill.style.width = `${(byWeek[key] / wmax) * 100}%`;
    bar.append(fill);
    li.append(top, bar);
    ul.append(li);
  }
}

function fillRank(list, rows, emptyText) {
  list.textContent = "";
  if (!rows.length) {
    list.append(el("li", "muted", emptyText));
    return;
  }
  for (const [name, value, domain] of rows) {
    const li = el("li");
    if (domain) li.append(ddFavicon(domain, 16));
    li.append(el("span", "name", name), el("span", "count", value));
    list.append(li);
  }
}

/* ---------- Reflections ---------- */

function renderReflections(data) {
  const items = Array.isArray(data.reflections) ? data.reflections : [];
  $("reflCount").textContent = items.length ? `\u00b7 ${items.length}` : "";
  $("reflEmpty").hidden = items.length > 0;
  const ul = $("reflections");
  ul.textContent = "";
  for (const r of items) {
    const li = el("li", "refl-item");
    li.append(el("p", "refl-text", r.text));
    const when = new Date(r.t).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    const bits = [when];
    if (r.d) bits.push(r.d);
    if (r.c) bits.push(ddCategoryName(r.c));
    li.append(el("span", "refl-meta", bits.join(" \u00b7 ")));
    ul.append(li);
  }
}

const INSIGHT_DEFAULTS = {
  blockCount: 0, since: 0, blocksByCategory: {}, blockLog: [], lastBlockAt: 0, bestStreakMs: 0, reflections: [],
  badgeCelebrations: null
};

function refreshInsights() {
  chrome.storage.local.get(INSIGHT_DEFAULTS).then((data) => {
    if (!data.since) data.since = Date.now();
    renderStats(data);
    renderStreak(data);
    renderWeek(data);
    renderReflections(data);
  });
}

/* ---------- Categories ---------- */

function categoryMeta(key, blocks) {
  const cat = DD_CATEGORIES[key];
  const extra = cat.keywords.length ? " + keywords" : "";
  return `${cat.blurb} \u00b7 ${cat.domains.length} sites${extra} \u00b7 ${plural(blocks, "block")}`;
}

function renderCategories() {
  const ul = $("cats");
  ul.textContent = "";
  for (const key of DD_CATEGORY_ORDER) {
    const cat = DD_CATEGORIES[key];
    const on = categories[key] !== false;

    const li = el("li", "cat-row");
    const info = el("div", "cat-info");
    const meta = el("span", "cat-meta", categoryMeta(key, 0));
    meta.id = `meta-${key}`;
    info.append(el("span", "cat-name", cat.name), meta);

    const confirmBtn = el("button", "btn ghost small");
    confirmBtn.type = "button";
    confirmBtn.hidden = true;

    const sw = el("button", "switch");
    sw.type = "button";
    sw.setAttribute("role", "switch");
    sw.setAttribute("aria-checked", String(on));
    sw.setAttribute("aria-label", `Block ${cat.name}`);

    const turnOff = () => deliberate(
      confirmBtn,
      "Turn off",
      () => setCategory(key, false),
      () => { confirmBtn.hidden = true; }
    );

    sw.addEventListener("click", () => {
      if (categories[key] === false) {
        setCategory(key, true);
      } else {
        confirmBtn.hidden = false;
        turnOff();
      }
    });
    confirmBtn.addEventListener("click", turnOff);

    li.append(info, confirmBtn, sw);
    ul.append(li);
  }
  refreshInsights();
}

async function setCategory(key, value) {
  categories = { ...categories, [key]: value };
  await chrome.storage.local.set({ categories });
  renderCategories();
  await syncNow();
}

/* ---------- My sites ---------- */

function render() {
  const list = $("list");
  list.textContent = "";
  $("empty").hidden = sites.length > 0;
  for (const domain of sites) {
    const li = el("li", "item");
    const btn = el("button", "btn ghost", "Remove");
    btn.type = "button";
    btn.title = `Stop blocking ${domain}`;
    btn.addEventListener("click", () =>
      deliberate(btn, "Confirm", () => removeSite(domain), () => { btn.textContent = "Remove"; })
    );
    li.append(ddFavicon(domain, 20), el("span", "domain", domain), btn);
    list.append(li);
  }
  refreshInsights();
}

async function saveSites(next) {
  sites = next;
  await chrome.storage.local.set({ sites });
  render();
  await syncNow();
}

async function removeSite(domain) {
  await saveSites(sites.filter((s) => s !== domain));
}

function showError(text) {
  $("addError").textContent = text || "\u00a0";
}

function coveringCategory(domain) {
  for (const key of DD_CATEGORY_ORDER) {
    if (categories[key] === false) continue;
    const hit = DD_CATEGORIES[key].domains.find((d) => domain === d || domain.endsWith("." + d));
    if (hit) return DD_CATEGORIES[key].name;
  }
  return null;
}

$("addForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const domain = normalize($("site").value);
  const problem = validate(domain);
  if (problem) return showError(problem);
  if (sites.includes(domain)) return showError(`${domain} is already in your list.`);
  const parent = sites.find((s) => domain.endsWith("." + s));
  if (parent) return showError(`Already covered: ${parent} blocks all of its subdomains.`);
  const cat = coveringCategory(domain);
  $("site").value = "";
  await saveSites([...sites, domain].sort());
  // Still added, so it stays blocked even if the category is turned off later.
  showError(cat ? `Added. (${cat} already blocks it too.)` : "");
});

$("site").addEventListener("input", () => showError(""));

/* ---------- Always allow ---------- */

function renderAllow() {
  $("allowCount").textContent = allowSites.length ? `\u00b7 ${allowSites.length}` : "";
  const list = $("allowList");
  list.textContent = "";
  for (const domain of allowSites) {
    const li = el("li", "item");
    const btn = el("button", "btn ghost", "Remove");
    btn.type = "button";
    btn.title = `Stop allowing ${domain} (blocks apply again right away)`;
    btn.addEventListener("click", () => saveAllow(allowSites.filter((s) => s !== domain)));
    li.append(ddFavicon(domain, 20), el("span", "domain", domain), btn);
    list.append(li);
  }
}

async function saveAllow(next) {
  allowSites = next;
  await chrome.storage.local.set({ allowSites });
  renderAllow();
  await syncNow();
}

let pendingAllow = "";

function resetAllowButton() {
  const btn = $("allowBtn");
  btn.dataset.state = "";
  btn.disabled = false;
  btn.classList.remove("danger");
  btn.textContent = "Allow";
  pendingAllow = "";
}

$("allowForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const btn = $("allowBtn");
  const msg = $("allowMsg");
  if (btn.dataset.state !== "armed") {
    const domain = normalize($("allowSite").value);
    const problem = validate(domain);
    if (problem) { msg.textContent = problem; return; }
    if (allowSites.includes(domain)) { msg.textContent = `${domain} is already allowed.`; return; }
    pendingAllow = domain;
    msg.textContent = sites.some((s) => domain === s || domain.endsWith("." + s))
      ? `Heads up: ${domain} is in My sites, and that block still wins.`
      : `Allowing ${domain} lets it past category and keyword blocks.`;
  }
  deliberate(btn, "Confirm", async () => {
    const domain = pendingAllow;
    resetAllowButton();
    if (!domain) return;
    $("allowSite").value = "";
    $("allowMsg").textContent = `${domain} is now allowed.`;
    await saveAllow([...allowSites, domain].sort());
  }, resetAllowButton);
});

$("allowSite").addEventListener("input", () => {
  if ($("allowBtn").dataset.state === "armed") resetAllowButton();
  if (!pendingAllow) $("allowMsg").textContent = "\u00a0";
});

/* ---------- My why ---------- */

let whyTimer;
$("why").addEventListener("input", () => {
  $("whyStatus").textContent = "Saving\u2026";
  clearTimeout(whyTimer);
  whyTimer = setTimeout(async () => {
    await chrome.storage.local.set({ why: $("why").value.trim() });
    $("whyStatus").textContent = "Saved";
  }, 450);
});

/* ---------- Backup: export / import (full page only) ---------- */

const BACKUP_KEYS = {
  sites: "array", allowSites: "array", categories: "object", why: "string",
  blockCount: "number", blocksByCategory: "object", blockLog: "array", lastBlockAt: "number",
  bestStreakMs: "number", since: "number", reflections: "array", badgeCelebrations: "object"
};

$("exportBtn").addEventListener("click", async () => {
  const data = await chrome.storage.local.get(Object.keys(BACKUP_KEYS));
  const blob = new Blob([JSON.stringify({ app: "Degen Detox", version: 1, exportedAt: new Date().toISOString(), data }, null, 2)],
    { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `degen-detox-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  $("backupMsg").textContent = "Exported. Check your Downloads folder.";
});

$("importBtn").addEventListener("click", () => $("importFile").click());

$("importFile").addEventListener("change", async (e) => {
  const file = e.target.files && e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    const src = parsed && parsed.data ? parsed.data : parsed;
    const clean = {};
    for (const [key, type] of Object.entries(BACKUP_KEYS)) {
      if (!(key in src)) continue;
      const v = src[key];
      const ok = type === "array" ? Array.isArray(v) : type === "object" ? v && typeof v === "object" && !Array.isArray(v) : typeof v === type;
      if (ok) clean[key] = v;
    }
    for (const key of ["sites", "allowSites"]) {
      if (clean[key]) clean[key] = [...new Set(clean[key].map(normalize).filter((d) => DOMAIN_RE.test(d)))].sort();
    }
    if (!Object.keys(clean).length) throw new Error("No Degen Detox settings found in that file.");
    if (!confirm(`Replace your current settings with this backup? (${Object.keys(clean).length} items)`)) return;
    await chrome.storage.local.set(clean);
    await syncNow();
    $("backupMsg").textContent = "Imported. Your settings are restored.";
    setTimeout(() => location.reload(), 600);
  } catch (err) {
    $("backupMsg").textContent = `Couldn't import: ${err.message}`;
  }
});

/* ---------- First-run setup prompt ---------- */

function renderSetup(done) {
  $("setupCard").hidden = done !== false;
}

$("setupBtn").addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("welcome.html") });
  if (!IS_PAGE) window.close();
});

/* ---------- Page wiring ---------- */

$("openOptions").addEventListener("click", (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
  if (!IS_PAGE) window.close();
});
if (IS_PAGE) {
  $("openOptions").hidden = true;
  for (const id of ["insights", "reflDetails", "allowDetails"]) $(id).open = true;
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.sites && Array.isArray(changes.sites.newValue)) {
    const next = changes.sites.newValue;
    if (next.join() !== sites.join()) { sites = next; render(); }
  }
  if (changes.allowSites && Array.isArray(changes.allowSites.newValue)) {
    const next = changes.allowSites.newValue;
    if (next.join() !== allowSites.join()) { allowSites = next; renderAllow(); }
  }
  if (changes.categories && changes.categories.newValue) {
    const next = { ...DEFAULT_CATEGORIES, ...changes.categories.newValue };
    if (JSON.stringify(next) !== JSON.stringify(categories)) { categories = next; renderCategories(); }
  }
  if (changes[DD_ONBOARDING_KEY]) renderSetup(changes[DD_ONBOARDING_KEY].newValue);
  if (changes.blockCount || changes.blocksByCategory || changes.blockLog || changes.reflections ||
      changes.lastBlockAt || changes.bestStreakMs) refreshInsights();
});

// Keep the streak ticking while the page is open.
setInterval(refreshInsights, 60000);

(async function init() {
  const data = await chrome.storage.local.get({ sites: [], allowSites: [], why: "", categories: DEFAULT_CATEGORIES, [DD_ONBOARDING_KEY]: true });
  sites = Array.isArray(data.sites) ? data.sites : [];
  allowSites = Array.isArray(data.allowSites) ? data.allowSites : [];
  categories = { ...DEFAULT_CATEGORIES, ...(data.categories || {}) };
  $("why").value = data.why || "";
  renderSetup(data[DD_ONBOARDING_KEY]);
  renderCategories();
  render();
  renderAllow();
})();
/* ---------- Version (from manifest.json, never hard-coded) ---------- */
$("version").textContent = `Degen Detox v${chrome.runtime.getManifest().version}`;