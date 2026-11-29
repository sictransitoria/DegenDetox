// Degen Detox block page: your why, a 36-second breathing pause (3 slow breaths), an optional reflection,
// and the block itself logged for streaks and weekly stats. Needs categories.js and stats.js.
const FALLBACK_WHY =
  "You blocked this because your time and attention are worth more than a quick hit. " +
  "That decision still stands. Take a breath and go do something you'll be glad you did.";

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

function siteFromParams() {
  let raw = (params.get("site") || "").trim();
  if (/^https?:\/\//i.test(raw)) {
    try { raw = new URL(raw).hostname; } catch (_) { /* keep raw */ }
  }
  raw = raw.toLowerCase().replace(/\.$/, "").replace(/:\d+$/, "").replace(/^www\d*\./, "");
  return raw.slice(0, 253);
}

const site = siteFromParams();
const catKey = params.get("cat") || "";
const category = Object.prototype.hasOwnProperty.call(DD_CATEGORIES, catKey) ? DD_CATEGORIES[catKey] : null;
const statKey = category ? catKey : "custom";
const inFrame = window.top !== window;

if (site) {
  $("site").textContent = site;
  $("site").before(ddFavicon(site, 22));
  document.title = `${site} is blocked - Degen Detox`;
} else {
  $("site").textContent = "This site";
  document.title = "This site is blocked - Degen Detox";
}
if (category) {
  $("cat").textContent = category.name;
  $("cat").hidden = false;
}

/* ---------- Record the block + show your why ---------- */

(async function init() {
  const data = await chrome.storage.local.get({
    why: "", blockCount: 0, blocksByCategory: {}, blockLog: [], lastBlockAt: 0, bestStreakMs: 0, since: 0
  });
  const why = (data.why || "").trim();
  $("why").textContent = why || FALLBACK_WHY;
  if (!why) $("why").classList.add("fallback");

  // Count and log this block, but not on a simple refresh or inside an embedded frame.
  const nav = performance.getEntriesByType("navigation")[0];
  const counted = !inFrame && !(nav && nav.type === "reload");
  let parts = [];
  if (counted) {
    const { endedStreakMs, save } = ddRecordBlock(data, { d: site, c: statKey });
    await chrome.storage.local.set(save);
    const n = save.blocksByCategory[statKey];
    parts.push(category ? `${category.name} block #${n}` : `Block #${save.blockCount}`);
    parts.push(`Streak before this: ${ddFormatDuration(endedStreakMs)}`);
    parts.push(`Best: ${ddFormatDuration(save.bestStreakMs)}`);
  } else {
    const s = ddStreak(data);
    parts.push(`Best streak: ${ddFormatDuration(s.bestMs)}`);
  }
  if (!why) parts.push('Tip: add your own reason under "My why" in the extension popup');
  $("meta").textContent = parts.join(" \u00b7 ");
})();

/* ---------- Breathing pause: 3 x (in 4s, out 8s) = 36 seconds ---------- */

const BREATHS = 3;
const IN_SECONDS = 4;
const OUT_SECONDS = 8;
const CYCLE = IN_SECONDS + OUT_SECONDS;
const TOTAL = BREATHS * CYCLE;

function startPause() {
  const started = Date.now();
  const back = $("back");
  const close = $("close");
  const orb = $("orb");
  let phase = "";

  const setPhase = (name, seconds) => {
    if (phase === name) return;
    phase = name;
    orb.style.transitionDuration = `${seconds}s`;
    orb.classList.toggle("grow", name.startsWith("in"));
  };

  const tick = () => {
    const elapsed = (Date.now() - started) / 1000;
    if (elapsed >= TOTAL) {
      clearInterval(timer);
      $("breathCount").textContent = "";
      $("breathText").textContent = "Okay. Your call now.";
      $("breathStep").textContent = "\u00a0";
      orb.style.transitionDuration = "1.2s";
      orb.classList.remove("grow");
      orb.classList.add("rest");
      back.textContent = "Go back";
      back.disabled = false;
      close.disabled = false;
      return;
    }
    const breath = Math.floor(elapsed / CYCLE);
    const inCycle = elapsed - breath * CYCLE;
    const inhaling = inCycle < IN_SECONDS;
    const left = inhaling ? Math.ceil(IN_SECONDS - inCycle) : Math.ceil(CYCLE - inCycle);
    setPhase(`${inhaling ? "in" : "out"}${breath}`, inhaling ? IN_SECONDS : OUT_SECONDS);
    $("breathText").textContent = inhaling ? "Breathe in" : "Breathe out";
    $("breathCount").textContent = String(left);
    $("breathStep").textContent = `Breath ${breath + 1} of ${BREATHS}`;
    back.textContent = `Go back (${Math.ceil(TOTAL - elapsed)}s)`;
  };
  const timer = setInterval(tick, 200);
  // Start one frame later so the first "grow" transition actually animates.
  requestAnimationFrame(() => requestAnimationFrame(tick));
}
/* ---------- Reflection ---------- */

let savedText = "";

async function saveReflection() {
  const text = $("reflect").value.trim();
  if (!text || text === savedText) return;
  const { reflections } = await chrome.storage.local.get({ reflections: [] });
  await chrome.storage.local.set({
    reflections: ddAddReflection(reflections, { t: Date.now(), text, d: site, c: statKey })
  });
  savedText = text;
  $("reflectStatus").textContent = "Saved. You can read these later in the extension.";
}

$("saveReflect").addEventListener("click", saveReflection);
$("reflect").addEventListener("input", () => {
  $("reflectStatus").textContent = "\u00a0";
});

/* ---------- Leaving ---------- */

$("back").addEventListener("click", async () => {
  await saveReflection();
  if (history.length > 1) history.back();
  else closeTab();
});

$("close").addEventListener("click", async () => {
  await saveReflection();
  closeTab();
});

function closeTab() {
  chrome.tabs.getCurrent((tab) => {
    if (tab && tab.id !== undefined) chrome.tabs.remove(tab.id);
    else window.close();
  });
}

if (inFrame) {
  // Embedded frames just show the reminder; the pause and buttons are for full pages.
  $("actions").hidden = true;
  $("pause").hidden = true;
} else {
  startPause();
}
/* ---------- Version (from manifest.json, never hard-coded) ---------- */
$("version").textContent = `Degen Detox v${chrome.runtime.getManifest().version}`;