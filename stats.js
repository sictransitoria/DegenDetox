// Degen Detox stats helpers (pure functions, no browser APIs).
// Shared by the popup/options page and the block page. Needs categories.js loaded first for names.

const DD_DAY = 86400000;
const DD_MILESTONES = [1, 3, 7, 30, 90];
const DD_LOG_KEEP_MS = 90 * DD_DAY;   // keep about 90 days of block events
const DD_LOG_MAX = 5000;              // hard cap so storage stays small
const DD_REFLECTIONS_MAX = 50;        // keep the last 50 answers
const DD_STAT_KEYS = ["gambling", "adult", "social", "custom"];

function ddEmptyCounts() {
  return { gambling: 0, adult: 0, social: 0, custom: 0 };
}

function ddCategoryName(key) {
  if (key === "custom") return "My sites";
  return (typeof DD_CATEGORIES !== "undefined" && DD_CATEGORIES[key]) ? DD_CATEGORIES[key].name : key;
}

// Plain-English label for the rule that caused a logged block.
function ddBlockRuleText(entry) {
  if (!entry) return "";
  const cat = DD_STAT_KEYS.includes(entry.c) ? entry.c : "custom";
  if (entry.r === "mysite" || cat === "custom") return "My sites";
  if (entry.r === "keyword" && entry.m) return `${ddCategoryName(cat)} keyword "${entry.m}"`;
  if (entry.r === "domain" && entry.m) return `${ddCategoryName(cat)} list (${entry.m})`;
  return ddCategoryName(cat);
}

// Streak = time since the last block (or since install if nothing has been blocked yet).
function ddStreak(data, now = Date.now()) {
  const start = data.lastBlockAt || data.since || now;
  const currentMs = Math.max(0, now - start);
  const bestMs = Math.max(data.bestStreakMs || 0, currentMs);
  return {
    currentMs,
    bestMs,
    currentDays: Math.floor(currentMs / DD_DAY),
    bestDays: Math.floor(bestMs / DD_DAY),
    milestones: DD_MILESTONES.map((days) => ({
      days,
      reached: currentMs >= days * DD_DAY,
      everReached: bestMs >= days * DD_DAY
    }))
  };
}

// Progress from the last milestone passed (or 0) to the next one.
function ddNextMilestone(currentMs) {
  const next = DD_MILESTONES.find((m) => currentMs < m * DD_DAY);
  if (next === undefined) {
    const last = DD_MILESTONES[DD_MILESTONES.length - 1];
    return { done: true, prev: last, next: last, pct: 100 };
  }
  const idx = DD_MILESTONES.indexOf(next);
  const prev = idx > 0 ? DD_MILESTONES[idx - 1] : 0;
  const pct = ((currentMs - prev * DD_DAY) / ((next - prev) * DD_DAY)) * 100;
  return { done: false, prev, next, pct: Math.max(0, Math.min(100, pct)) };
}

function ddShortDuration(ms) {
  const totalHours = Math.floor(ms / 3600000);
  if (totalHours < 24) return `${totalHours}h`;
  const d = Math.floor(totalHours / 24), h = totalHours % 24;
  return h ? `${d}d ${h}h` : `${d}d`;
}

function ddFormatDuration(ms) {
  const hours = Math.floor(ms / 3600000);
  if (hours < 1) return "under an hour";
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"}`;
  const days = Math.floor(ms / DD_DAY);
  return `${days} day${days === 1 ? "" : "s"}`;
}

// Everything that changes when a block happens. Returns the values to save.
function ddRecordBlock(data, entry, now = Date.now()) {
  const prevStart = data.lastBlockAt || data.since || now;
  const endedStreakMs = Math.max(0, now - prevStart);
  const cat = DD_STAT_KEYS.includes(entry.c) ? entry.c : "custom";
  const blockLog = (Array.isArray(data.blockLog) ? data.blockLog : []).filter((e) => e && now - e.t <= DD_LOG_KEEP_MS);
  const logged = { t: now, d: entry.d || "", c: cat };
  if (entry.r) logged.r = String(entry.r);
  if (entry.m) logged.m = String(entry.m);
  blockLog.push(logged);
  while (blockLog.length > DD_LOG_MAX) blockLog.shift();
  const blocksByCategory = { ...ddEmptyCounts(), ...(data.blocksByCategory || {}) };
  blocksByCategory[cat] = (blocksByCategory[cat] || 0) + 1;
  return {
    endedStreakMs,
    save: {
      blockLog,
      lastBlockAt: now,
      bestStreakMs: Math.max(data.bestStreakMs || 0, endedStreakMs),
      blockCount: (data.blockCount || 0) + 1,
      blocksByCategory
    }
  };
}

function ddAddReflection(list, item) {
  return [item, ...(Array.isArray(list) ? list : [])].slice(0, DD_REFLECTIONS_MAX);
}

function ddStartOfDay(t) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

// The last n calendar days (oldest first), each with a total and a per-category count.
function ddLastDays(log, n = 7, now = Date.now()) {
  const today = new Date(ddStartOfDay(now));
  const days = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    days.push({
      start: d.getTime(),
      label: d.toLocaleDateString(undefined, { weekday: "short" }),
      isToday: i === 0,
      total: 0,
      byCat: ddEmptyCounts()
    });
  }
  const index = new Map(days.map((d) => [d.start, d]));
  for (const e of log || []) {
    const day = index.get(ddStartOfDay(e.t));
    if (!day) continue;
    day.total += 1;
    const c = DD_STAT_KEYS.includes(e.c) ? e.c : "custom";
    day.byCat[c] += 1;
  }
  return days;
}

function ddEntriesSince(log, start) {
  return (log || []).filter((e) => e.t >= start);
}

function ddHours(entries) {
  const hours = new Array(24).fill(0);
  for (const e of entries) hours[new Date(e.t).getHours()] += 1;
  return hours;
}

function ddHourLabel(h) {
  const hr = h % 12 === 0 ? 12 : h % 12;
  return `${hr} ${h < 12 ? "AM" : "PM"}`;
}

function ddTopHours(hours, n = 3) {
  return hours
    .map((count, hour) => ({ hour, count }))
    .filter((x) => x.count > 0)
    .sort((a, b) => b.count - a.count || a.hour - b.hour)
    .slice(0, n)
    .map((x) => ({ ...x, label: `${ddHourLabel(x.hour)} \u2013 ${ddHourLabel((x.hour + 1) % 24)}` }));
}

function ddTopSites(entries, n = 5) {
  const counts = new Map();
  for (const e of entries) {
    if (!e.d) continue;
    const prev = counts.get(e.d) || { domain: e.d, count: 0, c: e.c, r: e.r, m: e.m };
    prev.count += 1;
    prev.c = e.c;
    prev.r = e.r;
    prev.m = e.m;
    counts.set(e.d, prev);
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.domain.localeCompare(b.domain)).slice(0, n);
}

function ddRecentBlocks(entries, n = 8) {
  return (Array.isArray(entries) ? entries : [])
    .filter((e) => e && e.t)
    .slice()
    .sort((a, b) => b.t - a.t)
    .slice(0, n);
}

function ddByCategory(entries) {
  const counts = ddEmptyCounts();
  for (const e of entries) {
    const c = DD_STAT_KEYS.includes(e.c) ? e.c : "custom";
    counts[c] += 1;
  }
  return counts;
}


// Badges that should celebrate the next time the popup or full page opens.
// Each badge plays once per streak. A missing record means an upgrade from an
// older version: already-reached badges are marked shown, not celebrated.
// After a streak reset (a new start time), previously shown celebrations can play again.
function ddPendingBadgeCelebrations(data, now = Date.now()) {
  const s = ddStreak(data, now);
  const start = data.lastBlockAt || data.since || 0;
  const reached = s.milestones.filter((m) => m.reached).map((m) => m.days);
  if (!data.badgeCelebrations || typeof data.badgeCelebrations !== "object") {
    return { start, shown: reached.slice(), pending: [], seed: true };
  }
  const same = data.badgeCelebrations.start === start;
  const prevShown = same && Array.isArray(data.badgeCelebrations.shown)
    ? data.badgeCelebrations.shown.filter((d) => reached.includes(d))
    : [];
  const pending = reached.filter((d) => !prevShown.includes(d));
  return { start, shown: prevShown, pending, seed: false };
}

function ddBadgeCelebrationMessage(days) {
  if (!days || !days.length) return "";
  if (days.length === 1) return `${days[0]}-day badge earned!`;
  const labels = days.map((d) => `${d}-day`);
  const last = labels.pop();
  return `${labels.join(", ")} and ${last} badges earned!`;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { ddStreak, ddNextMilestone, ddShortDuration, ddFormatDuration, ddRecordBlock, ddAddReflection, ddLastDays, ddEntriesSince,
    ddHours, ddTopHours, ddTopSites, ddByCategory, ddHourLabel, ddPendingBadgeCelebrations, ddBadgeCelebrationMessage,
    ddBlockRuleText, ddRecentBlocks, ddCategoryName,
    DD_DAY, DD_MILESTONES, DD_LOG_KEEP_MS, DD_REFLECTIONS_MAX };
}