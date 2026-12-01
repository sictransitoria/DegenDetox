// Degen Detox popup + options page logic (shared). Needs categories.js and stats.js loaded first.
const $ = (id) => document.getElementById(id);
const DOMAIN_RE = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;
const WAIT_SECONDS = 5;
const CONFIRM_WINDOW_MS = 10000;
const DEFAULT_CATEGORIES = { gambling: true, adult: true, social: true };
const IS_PAGE = document.body.classList.contains("page");

let sites = [];
let allowSites = [];
let categories = { ...DEFAULT_CATEGORIES };
let customKeywords = { gambling: [], adult: [], social: [] };
const DEFAULT_CUSTOM_KEYWORDS = { gambling: [], adult: [], social: [] };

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
// The confirm window is timed from the clock so it stays available for the full
// CONFIRM_WINDOW_MS after the countdown, even if the popup's timers hitch.
function deliberate(btn, confirmText, onConfirm, onReset) {
  const stop = () => {
    if (btn._tick) { clearInterval(btn._tick); btn._tick = null; }
  };
  if (btn.dataset.state === "armed") {
    stop();
    btn.dataset.state = "";
    btn.classList.remove("danger");
    onConfirm();
    return;
  }
  if (btn.dataset.state === "waiting") return;
  btn.dataset.state = "waiting";
  btn.disabled = true;
  const armAt = Date.now() + WAIT_SECONDS * 1000;
  const resetAt = armAt + CONFIRM_WINDOW_MS;
  const tick = () => {
    const now = Date.now();
    if (now < armAt) {
      const left = Math.max(1, Math.ceil((armAt - now) / 1000));
      btn.textContent = `Wait ${left}`;
      return;
    }
    if (now < resetAt) {
      if (btn.dataset.state !== "armed") {
        btn.dataset.state = "armed";
        btn.disabled = false;
        btn.textContent = confirmText;
        btn.classList.add("danger");
      }
      return;
    }
    stop();
    btn.dataset.state = "";
    btn.classList.remove("danger");
    btn.disabled = false;
    onReset();
  };
  tick();
  btn._tick = setInterval(tick, 200);
}


/* ---------- 4-digit code lock ---------- */

let lockRecord = null;
let lockDialogThen = null;

function lockIsOn() {
  return ddLockIsSet(lockRecord) && !ddLockIsResetDue(lockRecord);
}

function requireLock(then, btn) {
  // If this button is already in the wait/confirm window, the code was
  // accepted for this action. Don't ask again; let Confirm finish.
  if (btn && (btn.dataset.state === "armed" || btn.dataset.state === "waiting")) {
    then();
    return;
  }
  if (!lockIsOn()) {
    then();
    return;
  }
  openLockDialog(then);
}

async function loadLockRecord() {
  const data = await chrome.storage.local.get({ [DD_LOCK_KEY]: null });
  if (ddLockIsResetDue(data[DD_LOCK_KEY])) {
    await chrome.storage.local.set({ [DD_LOCK_KEY]: null });
    lockRecord = null;
    return true;
  }
  lockRecord = ddLockSanitize(data[DD_LOCK_KEY]);
  return false;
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
  const built = cat.keywords.length;
  const extra = (customKeywords[key] || []).length;
  let words = "";
  if (built || extra) {
    words = ` \u00b7 ${built} keyword${built === 1 ? "" : "s"}`;
    if (extra) words += ` + ${extra} yours`;
  }
  return `${cat.blurb} \u00b7 ${cat.domains.length} sites${words} \u00b7 ${plural(blocks, "block")}`;
}

function keywordChip(word, removable, onRemove) {
  const chip = el("span", "chip" + (removable ? " custom" : " built-in"));
  chip.append(document.createTextNode(word));
  if (!removable) {
    chip.title = "Built-in keyword";
    return chip;
  }
  const btn = el("button", "chip-x", "\u00d7");
  btn.type = "button";
  btn.title = `Remove ${word}`;
  btn.setAttribute("aria-label", `Remove keyword ${word}`);
  btn.addEventListener("click", () =>
    requireLock(() =>
      deliberate(btn, "Yes", () => onRemove(word), () => { btn.textContent = "\u00d7"; }),
      btn
    )
  );
  chip.append(btn);
  return chip;
}

function renderKeywordSection(key) {
  const cat = DD_CATEGORIES[key];
  const wrap = el("div", "cat-keys");
  const built = ddCleanKeywords(cat.keywords);
  const extras = customKeywords[key] || [];

  if (built.length) {
    const panelId = `kw-built-panel-${key}`;
    const box = el("div", "kw-built");
    const btn = el("button", "kw-built-toggle");
    btn.type = "button";
    const open = !!builtKeywordOpen[key];
    btn.setAttribute("aria-expanded", String(open));
    btn.setAttribute("aria-controls", panelId);
    btn.title = "These come with Degen Detox and can't be removed here";
    const tri = el("span", "kw-tri", "\u25B8");
    tri.setAttribute("aria-hidden", "true");
    btn.append(tri, el("span", "", `Built-in keywords \u00b7 ${built.length}`));
    const panel = el("div", "chips kw-built-chips");
    panel.id = panelId;
    panel.hidden = !open;
    for (const w of built) panel.append(keywordChip(w, false));
    btn.addEventListener("click", () => {
      builtKeywordOpen[key] = !builtKeywordOpen[key];
      const next = !!builtKeywordOpen[key];
      btn.setAttribute("aria-expanded", String(next));
      panel.hidden = !next;
    });
    box.append(btn, panel);
    wrap.append(box);
  }

  const extraLabel = el("div", "kw-label", extras.length ? `Extra keywords \u00b7 ${extras.length}` : "Extra keywords");
  wrap.append(extraLabel);
  const extraChips = el("div", "chips");
  extraChips.id = `kw-extra-${key}`;
  for (const w of extras) extraChips.append(keywordChip(w, true, (word) => removeKeyword(key, word)));
  wrap.append(extraChips);

  const form = el("form", "kw-add");
  form.autocomplete = "off";
  const input = document.createElement("input");
  input.type = "text";
  input.id = `kw-input-${key}`;
  input.placeholder = "Add a keyword, e.g. a site word";
  input.spellcheck = false;
  input.setAttribute("aria-label", `Add an extra ${cat.name} keyword`);
  const addBtn = el("button", "btn primary small", "Add");
  addBtn.type = "submit";
  addBtn.id = `kw-add-${key}`;
  form.append(input, addBtn);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    submitKeyword(key, input, addBtn);
  });
  wrap.append(form);

  const msg = el("div", "hint kw-msg", "\u00a0");
  msg.id = `kw-msg-${key}`;
  wrap.append(msg);
  return wrap;
}

const keywordWarn = {}; // key -> word waiting for "Add anyway"
const builtKeywordOpen = {}; // session-only: which Built-in keywords lists are expanded


async function submitKeyword(key, input, addBtn) {
  const word = ddNormalizeKeyword(input.value);
  const msg = $(`kw-msg-${key}`);
  const force = keywordWarn[key] === word && addBtn.dataset.warn === "1";
  if (!ddIsValidKeyword(word)) {
    keywordWarn[key] = "";
    addBtn.dataset.warn = "";
    addBtn.textContent = "Add";
    msg.classList.add("error");
    msg.textContent = word && word.length < 3
      ? "Use at least 3 letters or numbers."
      : "Use letters, numbers, or dashes only.";
    return;
  }
  const already = ddMergeKeywords(DD_CATEGORIES[key].keywords, customKeywords[key]);
  if (already.includes(word)) {
    keywordWarn[key] = "";
    addBtn.dataset.warn = "";
    addBtn.textContent = "Add";
    msg.classList.add("error");
    msg.textContent = `${word} is already in this list.`;
    return;
  }
  const hits = ddKeywordSafeHostHits(word);
  if (hits.length && !force) {
    keywordWarn[key] = word;
    addBtn.dataset.warn = "1";
    addBtn.textContent = "Add anyway";
    msg.classList.add("error");
    const sample = hits.slice(0, 3).join(", ");
    const more = hits.length > 3 ? `, and ${hits.length - 3} more` : "";
    msg.textContent = `This would also block ${sample}${more}. Click Add anyway if you're sure.`;
    return;
  }
  keywordWarn[key] = "";
  addBtn.dataset.warn = "";
  addBtn.textContent = "Add";
  input.value = "";
  msg.classList.remove("error");
  msg.textContent = `${word} will now be blocked when this category is on.`;
  customKeywords = ddNormalizeCustomKeywords({ ...customKeywords, [key]: [...(customKeywords[key] || []), word] });
  await chrome.storage.local.set({ customKeywords });
  renderCategories();
  await syncNow();
}

async function removeKeyword(key, word) {
  customKeywords = ddNormalizeCustomKeywords({
    ...customKeywords,
    [key]: (customKeywords[key] || []).filter((w) => w !== word)
  });
  await chrome.storage.local.set({ customKeywords });
  renderCategories();
  await syncNow();
}

function renderCategories() {
  const ul = $("cats");
  ul.textContent = "";
  for (const key of DD_CATEGORY_ORDER) {
    const cat = DD_CATEGORIES[key];
    const on = categories[key] !== false;

    const li = el("li", "cat-row");
    const top = el("div", "cat-top");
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

    const turnOff = () => requireLock(() => deliberate(
      confirmBtn,
      "Turn off",
      () => setCategory(key, false),
      () => { confirmBtn.hidden = true; }
    ), confirmBtn);

    sw.addEventListener("click", () => {
      if (categories[key] === false) {
        setCategory(key, true);
      } else {
        confirmBtn.hidden = false;
        turnOff();
      }
    });
    confirmBtn.addEventListener("click", turnOff);

    top.append(info, confirmBtn, sw);
    li.append(top, renderKeywordSection(key));
    ul.append(li);
  }
  refreshInsights();
  refreshBlockThisSite();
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
      requireLock(() =>
        deliberate(btn, "Confirm", () => removeSite(domain), () => { btn.textContent = "Remove"; }),
        btn
      )
    );
    li.append(ddFavicon(domain, 20), el("span", "domain", domain), btn);
    list.append(li);
  }
  refreshInsights();
  refreshBlockThisSite();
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
  refreshBlockThisSite();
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
  if (btn.dataset.state === "waiting") return;
  const startCountdown = () => {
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
  };
  requireLock(startCountdown, btn);
});

$("allowSite").addEventListener("input", () => {
  if ($("allowBtn").dataset.state === "armed") resetAllowButton();
  if (!pendingAllow) $("allowMsg").textContent = "\u00a0";
});


/* ---------- Test a site / Block this site ---------- */

function currentBlockState() {
  return { sites, allowSites, categories, customKeywords };
}

function testUrlFromInput(input) {
  let s = String(input || "").trim();
  if (!s) return "";
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = "https://" + s;
  return s;
}

$("testForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const raw = $("testSite").value;
  const out = $("testResult");
  if (!String(raw || "").trim()) {
    out.textContent = "Paste an address first.";
    return;
  }
  const url = testUrlFromInput(raw);
  const host = ddHostFromUrl(url);
  if (!host) {
    out.textContent = "That doesn't look like a website address.";
    return;
  }
  out.textContent = ddExplainBlock(url, currentBlockState()).text;
});

$("testSite").addEventListener("input", () => {
  if ($("testResult").textContent && $("testResult").textContent !== "\u00a0") {
    $("testResult").textContent = "\u00a0";
  }
});

async function refreshBlockThisSite() {
  const row = $("blockTabRow");
  const btn = $("blockTabBtn");
  if (!row || !btn) return;
  let url = "";
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    url = tabs && tabs[0] && tabs[0].url || "";
  } catch (_) {
    url = "";
  }
  const blockPage = chrome.runtime.getURL("blocked.html");
  if (!ddIsRedirectableUrl(url, blockPage)) {
    row.hidden = true;
    btn.disabled = true;
    btn.textContent = "Block this site";
    btn.removeAttribute("data-host");
    return;
  }
  const domain = normalize(url);
  if (validate(domain)) {
    row.hidden = true;
    btn.disabled = true;
    btn.removeAttribute("data-host");
    return;
  }
  row.hidden = false;
  if (ddExplainBlock(url, currentBlockState()).blocked) {
    btn.disabled = true;
    btn.textContent = "Already blocked";
    btn.title = `${domain} is already blocked`;
    btn.removeAttribute("data-host");
    return;
  }
  btn.disabled = false;
  btn.textContent = `Block ${domain}`;
  btn.title = `Add ${domain} to My sites`;
  btn.dataset.host = domain;
}

$("blockTabBtn").addEventListener("click", async () => {
  const domain = $("blockTabBtn").dataset.host;
  if (!domain) return;
  if (sites.includes(domain) || sites.some((s) => domain.endsWith("." + s))) {
    await refreshBlockThisSite();
    return;
  }
  $("site").value = "";
  await saveSites([...sites, domain].sort());
  showError("");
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

/* ---------- Incognito reminder ---------- */

async function refreshIncognitoCard() {
  const card = $("incognitoCard");
  if (!card) return;
  let allowed = true;
  try {
    const api = chrome.extension && chrome.extension.isAllowedIncognitoAccess;
    if (!api) { card.hidden = true; return; }
    const result = api.call(chrome.extension);
    allowed = !!(result && typeof result.then === "function" ? await result : await new Promise((resolve) => api.call(chrome.extension, resolve)));
  } catch (_) {
    allowed = true;
  }
  card.hidden = allowed;
}

$("incognitoBtn").addEventListener("click", () => {
  chrome.tabs.create({ url: "chrome://extensions/?id=" + chrome.runtime.id });
  if (!IS_PAGE) window.close();
});

/* ---------- 4-digit code lock UI (full page for set/change/remove; prompt is shared) ---------- */

function setLockMsg(text) {
  const node = $("lockMsg");
  if (node) node.textContent = text || "\u00a0";
}

function currentWhy() {
  const box = $("why");
  return box ? box.value : "";
}

function renderLockCard() {
  const setForm = $("lockSetForm");
  const onBox = $("lockOn");
  if (!setForm || !onBox) return;
  const on = ddLockIsSet(lockRecord);
  setForm.hidden = on;
  onBox.hidden = !on;
  const resetBtn = $("lockCancelReset");
  const resetStatus = $("lockResetStatus");
  if (on && lockRecord && lockRecord.resetAt) {
    resetStatus.textContent = ddLockRemainingText(lockRecord.resetAt);
    resetBtn.hidden = false;
  } else if (on) {
    resetStatus.textContent = "\u00a0";
    resetBtn.hidden = true;
  }
}


function restrictLockCodeInput(input) {
  if (!input) return;
  input.addEventListener("input", () => {
    const next = input.value.replace(/\D/g, "").slice(0, 4);
    if (input.value !== next) input.value = next;
  });
}
["lockPass", "lockPass2", "lockNewPass", "lockNewPass2", "lockDialogPass"].forEach((id) => restrictLockCodeInput($(id)));

let lockoutTicker = null;

function stopLockoutTicker() {
  if (lockoutTicker) { clearInterval(lockoutTicker); lockoutTicker = null; }
}

async function persistLockRecord(next) {
  lockRecord = next;
  await chrome.storage.local.set({ [DD_LOCK_KEY]: lockRecord });
}

async function prepareLockAttempts() {
  const next = ddLockNormalizeAttempts(lockRecord);
  if (!next) return;
  if (!lockRecord || next.fails !== lockRecord.fails || next.lockoutUntil !== lockRecord.lockoutUntil) {
    await persistLockRecord(next);
  } else {
    lockRecord = next;
  }
}

function showLockoutMessage() {
  const err = $("lockDialogError");
  const input = $("lockDialogPass");
  const ok = $("lockDialogOk");
  const sec = ddLockLockoutRemainingSec(lockRecord);
  if (sec <= 0) return false;
  err.classList.add("error");
  err.textContent = ddLockLockoutText(sec);
  input.disabled = true;
  ok.disabled = true;
  return true;
}

function startLockoutTicker() {
  stopLockoutTicker();
  lockoutTicker = setInterval(async () => {
    await prepareLockAttempts();
    if (!ddLockIsLockedOut(lockRecord)) {
      stopLockoutTicker();
      const input = $("lockDialogPass");
      const ok = $("lockDialogOk");
      const err = $("lockDialogError");
      if (input) input.disabled = false;
      if (ok) ok.disabled = false;
      if (err && /^Too many tries/.test(err.textContent)) err.textContent = "\u00a0";
      if (input && $("lockDialog") && !$("lockDialog").hidden) input.focus();
      return;
    }
    showLockoutMessage();
  }, 1000);
}

function openLockDialog(then) {
  const dialog = $("lockDialog");
  const input = $("lockDialogPass");
  const err = $("lockDialogError");
  lockDialogThen = then;
  $("lockDialogTitle").textContent = "Code required";
  err.classList.add("error");
  err.textContent = "\u00a0";
  input.value = "";
  input.disabled = false;
  $("lockDialogOk").hidden = false;
  $("lockDialogOk").disabled = false;
  dialog.hidden = false;
  prepareLockAttempts().then(() => {
    if (showLockoutMessage()) startLockoutTicker();
    else setTimeout(() => input.focus(), 0);
  });
}

function closeLockDialog() {
  stopLockoutTicker();
  const dialog = $("lockDialog");
  if (dialog) dialog.hidden = true;
  $("lockDialogPass").value = "";
  $("lockDialogPass").disabled = false;
  $("lockDialogOk").disabled = false;
  $("lockDialogError").textContent = "\u00a0";
  lockDialogThen = null;
}

$("lockDialogForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = $("lockDialogPass");
  const err = $("lockDialogError");
  await prepareLockAttempts();
  if (showLockoutMessage()) {
    startLockoutTicker();
    return;
  }
  const password = input.value;
  input.value = "";
  if (!ddLockIsValidCode(password)) {
    err.textContent = password ? "Use exactly 4 numbers." : "Type your 4-digit code to continue.";
    input.focus();
    return;
  }
  const ok = await ddLockVerify(password, lockRecord);
  if (!ok) {
    await persistLockRecord(ddLockRegisterFail(lockRecord));
    if (showLockoutMessage()) startLockoutTicker();
    else {
      err.textContent = "That code doesn't match. Try again.";
      input.focus();
    }
    return;
  }
  await persistLockRecord(ddLockClearFails(lockRecord));
  const then = lockDialogThen;
  closeLockDialog();
  if (then) then();
});

$("lockDialogCancel").addEventListener("click", () => closeLockDialog());

$("lockDialog").addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    e.preventDefault();
    closeLockDialog();
  }
});

async function startForgotReset() {
  if (!ddLockIsSet(lockRecord)) return;
  lockRecord = ddLockStartReset(lockRecord);
  await chrome.storage.local.set({ [DD_LOCK_KEY]: lockRecord });
  renderLockCard();
  setLockMsg(ddLockRemainingText(lockRecord.resetAt));
}

$("lockForgot").addEventListener("click", async (e) => {
  e.preventDefault();
  await startForgotReset();
});

$("lockDialogForgot").addEventListener("click", async (e) => {
  e.preventDefault();
  await startForgotReset();
  $("lockDialogTitle").textContent = "Reset started";
  $("lockDialogError").classList.remove("error");
  $("lockDialogError").textContent = ddLockRemainingText(lockRecord && lockRecord.resetAt) +
    (IS_PAGE ? "" : " You can cancel this on the full settings page.");
  $("lockDialogPass").disabled = true;
  $("lockDialogOk").hidden = true;
});

$("lockCancelReset").addEventListener("click", async () => {
  if (!ddLockIsSet(lockRecord)) return;
  lockRecord = ddLockCancelReset(lockRecord);
  await chrome.storage.local.set({ [DD_LOCK_KEY]: lockRecord });
  renderLockCard();
  setLockMsg("The reset was cancelled. The lock is still on.");
});

$("lockSetForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const a = $("lockPass").value;
  const b = $("lockPass2").value;
  $("lockPass").value = "";
  $("lockPass2").value = "";
  if (!ddLockIsValidCode(a)) {
    setLockMsg("Use exactly 4 numbers.");
    return;
  }
  if (a !== b) {
    setLockMsg("Those two codes didn't match. Try again.");
    return;
  }
  lockRecord = await ddLockCreate(a);
  await chrome.storage.local.set({ [DD_LOCK_KEY]: lockRecord });
  renderLockCard();
  setLockMsg("4-digit code lock is on. The code itself is not saved, only a locked copy of it.");
});

function readNewPasswordPair(aId, bId) {
  const a = $(aId).value;
  const b = $(bId).value;
  $(aId).value = "";
  $(bId).value = "";
  if (!ddLockIsValidCode(a)) return { error: "Use exactly 4 numbers." };
  if (a !== b) return { error: "Those two codes didn't match. Try again." };
  return { password: a };
}

let pendingLockPassword = "";

$("lockChangeForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const btn = $("lockChangeBtn");
  if (btn.dataset.state !== "armed" && btn.dataset.state !== "waiting") {
    const next = readNewPasswordPair("lockNewPass", "lockNewPass2");
    if (next.error) { setLockMsg(next.error); return; }
    pendingLockPassword = next.password;
  }
  requireLock(() => deliberate(btn, "Confirm", async () => {
    const password = pendingLockPassword;
    pendingLockPassword = "";
    if (!password) return;
    lockRecord = await ddLockCreate(password);
    await chrome.storage.local.set({ [DD_LOCK_KEY]: lockRecord });
    renderLockCard();
    setLockMsg("Your 4-digit code was changed.");
    btn.textContent = "Change code";
  }, () => { btn.textContent = "Change code"; pendingLockPassword = ""; }), btn);
});

$("lockRemoveBtn").addEventListener("click", () => {
  const btn = $("lockRemoveBtn");
  requireLock(() => deliberate(btn, "Confirm", async () => {
    lockRecord = null;
    await chrome.storage.local.set({ [DD_LOCK_KEY]: null });
    renderLockCard();
    setLockMsg("4-digit code lock is off.");
    btn.textContent = "Turn off lock";
  }, () => { btn.textContent = "Turn off lock"; }), btn);
});

/* ---------- Backup: export / import (full page only) ---------- */

function currentSettingsState() {
  return {
    sites,
    allowSites,
    categories,
    customKeywords,
    why: currentWhy()
  };
}

function formatList(items, limit = 6) {
  if (!items.length) return "";
  const shown = items.slice(0, limit);
  const more = items.length - shown.length;
  return shown.join(", ") + (more > 0 ? `, and ${more} more` : "");
}

function describeImportDiff(diff) {
  const bits = [];
  const names = { gambling: "Gambling", adult: "Adult", social: "Social media" };
  if (diff.sitesToAdd.length) bits.push(`add ${diff.sitesToAdd.length === 1 ? "the site " + diff.sitesToAdd[0] : diff.sitesToAdd.length + " sites (" + formatList(diff.sitesToAdd) + ")"}`);
  if (diff.sitesToRemove.length) bits.push(`remove ${diff.sitesToRemove.length === 1 ? "the site " + diff.sitesToRemove[0] : diff.sitesToRemove.length + " sites (" + formatList(diff.sitesToRemove) + ")"}`);
  if (diff.keywordAddCount) bits.push(`add ${diff.keywordAddCount} extra keyword${diff.keywordAddCount === 1 ? "" : "s"}`);
  if (diff.keywordRemoveCount) bits.push(`remove ${diff.keywordRemoveCount} extra keyword${diff.keywordRemoveCount === 1 ? "" : "s"}`);
  if (diff.catsToOn.length) bits.push(`turn on ${diff.catsToOn.map((k) => names[k] || k).join(" and ")}`);
  if (diff.catsToOff.length) bits.push(`turn off ${diff.catsToOff.map((k) => names[k] || k).join(" and ")}`);
  if (diff.allowToAdd.length) bits.push(`add ${diff.allowToAdd.length === 1 ? diff.allowToAdd[0] : diff.allowToAdd.length + " sites"} to Always allow`);
  if (diff.allowToRemove.length) bits.push(`remove ${diff.allowToRemove.length === 1 ? diff.allowToRemove[0] : diff.allowToRemove.length + " sites"} from Always allow`);
  if (diff.whyChanges) bits.push("replace your why text");
  if (!bits.length) return "This file matches your current settings, so nothing would change.";
  const action = diff.mode === "merge" ? "Merge would " : "Replace would ";
  let text = action + bits.join(", ") + ".";
  if (diff.weakens) text += " That weakens your blocking, so it needs a confirm" + (lockIsOn() ? " and your 4-digit code" : "") + ".";
  else text += " That only adds protection, so it applies right away.";
  return text;
}

$("exportBtn").addEventListener("click", () => {
  const payload = ddBuildSettingsExport(currentSettingsState());
  if (ddSettingsExportHasSecrets(payload)) {
    $("backupMsg").textContent = "Export stopped because it would have included lock data.";
    return;
  }
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `degen-detox-settings-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  $("backupMsg").textContent = "Exported. Check your Downloads folder. The file does not include your 4-digit code.";
});

let pendingImport = null;

function hideImportPreview() {
  pendingImport = null;
  const box = $("importPreview");
  if (box) box.hidden = true;
  $("importPreviewText").textContent = "";
  const merge = $("importMergeBtn");
  const replace = $("importReplaceBtn");
  if (merge) { merge.dataset.state = ""; merge.disabled = false; merge.textContent = "Merge"; merge.classList.remove("danger"); }
  if (replace) { replace.dataset.state = ""; replace.disabled = false; replace.textContent = "Replace"; replace.classList.remove("danger"); }
}

function showImportPreview(incoming) {
  pendingImport = incoming;
  const current = currentSettingsState();
  const mergeDiff = ddSettingsDiff(current, incoming, "merge");
  const replaceDiff = ddSettingsDiff(current, incoming, "replace");
  $("importPreviewText").textContent = ddImportPreviewText(
    describeImportDiff(mergeDiff),
    describeImportDiff(replaceDiff)
  );
  $("importPreview").hidden = false;
  $("backupMsg").textContent = "Choose Merge (add only) or Replace, or Cancel.";
}

async function applyImport(mode, btn) {
  if (!pendingImport) return;
  const current = currentSettingsState();
  const diff = ddSettingsDiff(current, pendingImport, mode);
  const incoming = pendingImport;
  const run = async () => {
    const next = ddApplySettingsDiff(current, incoming, mode);
    if (Array.isArray(next.sites)) next.sites = next.sites.map(normalize).filter((d) => DOMAIN_RE.test(d)).sort();
    if (Array.isArray(next.allowSites)) next.allowSites = next.allowSites.map(normalize).filter((d) => DOMAIN_RE.test(d)).sort();
    const toSet = {
      sites: next.sites,
      allowSites: next.allowSites,
      categories: next.categories,
      customKeywords: next.customKeywords,
      why: next.why
    };
    await chrome.storage.local.set(toSet);
    sites = toSet.sites;
    allowSites = toSet.allowSites;
    categories = { ...DEFAULT_CATEGORIES, ...toSet.categories };
    customKeywords = ddNormalizeCustomKeywords(toSet.customKeywords);
    $("why").value = toSet.why || "";
    hideImportPreview();
    renderCategories();
    render();
    renderAllow();
    await syncNow();
    $("backupMsg").textContent = mode === "merge" ? "Merged. New blocks were added." : "Replaced. Your settings now match the file.";
  };
  if (!diff.weakens) {
    await run();
    return;
  }
  requireLock(() => deliberate(btn, "Confirm", async () => {
    await run();
    btn.textContent = mode === "merge" ? "Merge" : "Replace";
  }, () => { btn.textContent = mode === "merge" ? "Merge" : "Replace"; }), btn);
}

$("importBtn").addEventListener("click", () => $("importFile").click());

$("importFile").addEventListener("change", async (e) => {
  const file = e.target.files && e.target.files[0];
  e.target.value = "";
  hideImportPreview();
  if (!file) return;
  try {
    const parsed = ddParseSettingsImport(await file.text());
    if (!parsed.ok) {
      $("backupMsg").textContent = parsed.error;
      return;
    }
    const incoming = parsed.data;
    if (incoming.sites) incoming.sites = incoming.sites.map(normalize).filter((d) => DOMAIN_RE.test(d));
    if (incoming.allowSites) incoming.allowSites = incoming.allowSites.map(normalize).filter((d) => DOMAIN_RE.test(d));
    showImportPreview(incoming);
  } catch (err) {
    $("backupMsg").textContent = "That file doesn't look like a Degen Detox settings export.";
  }
});

$("importMergeBtn").addEventListener("click", () => applyImport("merge", $("importMergeBtn")));
$("importReplaceBtn").addEventListener("click", () => applyImport("replace", $("importReplaceBtn")));
$("importCancelBtn").addEventListener("click", () => {
  hideImportPreview();
  $("backupMsg").textContent = "Import cancelled.";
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
  if (changes.customKeywords) {
    const next = ddNormalizeCustomKeywords(changes.customKeywords.newValue);
    if (JSON.stringify(next) !== JSON.stringify(customKeywords)) { customKeywords = next; renderCategories(); }
  }
  if (changes[DD_ONBOARDING_KEY]) renderSetup(changes[DD_ONBOARDING_KEY].newValue);
  if (changes[DD_LOCK_KEY]) {
    lockRecord = ddLockSanitize(changes[DD_LOCK_KEY].newValue);
    if (ddLockIsResetDue(lockRecord)) {
      lockRecord = null;
      chrome.storage.local.set({ [DD_LOCK_KEY]: null });
    }
    renderLockCard();
  }
  if (changes.blockCount || changes.blocksByCategory || changes.blockLog || changes.reflections ||
      changes.lastBlockAt || changes.bestStreakMs) refreshInsights();
});

// Keep the streak ticking while the page is open.
setInterval(refreshInsights, 60000);
setInterval(async () => {
  if (await loadLockRecord()) setLockMsg("The 4-digit code lock was turned off after the 24-hour reset.");
  renderLockCard();
}, 30000);


(async function init() {
  const expired = await loadLockRecord();
  const data = await chrome.storage.local.get({ sites: [], allowSites: [], why: "", categories: DEFAULT_CATEGORIES, customKeywords: DEFAULT_CUSTOM_KEYWORDS, [DD_ONBOARDING_KEY]: true });
  sites = Array.isArray(data.sites) ? data.sites : [];
  allowSites = Array.isArray(data.allowSites) ? data.allowSites : [];
  categories = { ...DEFAULT_CATEGORIES, ...(data.categories || {}) };
  customKeywords = ddNormalizeCustomKeywords(data.customKeywords);
  $("why").value = data.why || "";
  renderSetup(data[DD_ONBOARDING_KEY]);
  renderCategories();
  render();
  renderAllow();
  renderLockCard();
  await refreshIncognitoCard();
  if (expired) setLockMsg("The 4-digit code lock was turned off after the 24-hour reset.");
})();
/* ---------- Version (from manifest.json, never hard-coded) ---------- */
$("version").textContent = `Degen Detox v${chrome.runtime.getManifest().version}`;