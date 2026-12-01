// Degen Detox first-run onboarding. Needs categories.js loaded first.
const $ = (id) => document.getElementById(id);
const DEFAULT_CATEGORIES = { gambling: true, adult: true, social: true };
const TOTAL_STEPS = 4;
const EXAMPLES = [
  "I want my evenings back.",
  "My money is for things that actually matter to me.",
  "I want to be present with the people I care about.",
  "I want to trust myself again.",
  "I want to spend my time on things I'm proud of."
];

let step = 1;
let categories = { ...DEFAULT_CATEGORIES };

function showStep(n) {
  step = n;
  document.querySelectorAll(".step").forEach((s) => { s.hidden = Number(s.dataset.step) !== n; });
  document.querySelectorAll("#dots i").forEach((d, i) => d.classList.toggle("on", i < n));
  $("backBtn").hidden = n === 1;
  $("nextBtn").textContent = n === 1 ? "Get started" : n === TOTAL_STEPS ? "Finish" : "Next";
  if (n === 3) $("why").focus();
}

/* Step 2: category switches (instant during setup) */
function renderCategories() {
  const ul = $("cats");
  ul.textContent = "";
  for (const key of DD_CATEGORY_ORDER) {
    const cat = DD_CATEGORIES[key];
    const li = document.createElement("li");
    li.className = "cat-row";
    const info = document.createElement("div");
    info.className = "cat-info";
    const name = document.createElement("span");
    name.className = "cat-name";
    name.textContent = cat.name;
    const meta = document.createElement("span");
    meta.className = "cat-meta";
    meta.textContent = cat.blurb;
    info.append(name, meta);
    const sw = document.createElement("button");
    sw.type = "button";
    sw.className = "switch";
    sw.setAttribute("role", "switch");
    sw.setAttribute("aria-label", `Block ${cat.name}`);
    sw.setAttribute("aria-checked", String(categories[key] !== false));
    sw.addEventListener("click", async () => {
      categories = { ...categories, [key]: categories[key] === false };
      sw.setAttribute("aria-checked", String(categories[key]));
      await chrome.storage.local.set({ categories });
    });
    const top = document.createElement("div");
    top.className = "cat-top";
    top.append(info, sw);
    li.append(top);
    ul.append(li);
  }
}

/* Step 3: my why */
let whyTimer;
function saveWhySoon() {
  $("whyStatus").textContent = "Saving\u2026";
  clearTimeout(whyTimer);
  whyTimer = setTimeout(saveWhy, 400);
}
async function saveWhy() {
  clearTimeout(whyTimer);
  await chrome.storage.local.set({ why: $("why").value.trim() });
  $("whyStatus").textContent = $("why").value.trim() ? "Saved" : "\u00a0";
}
$("why").addEventListener("input", saveWhySoon);

for (const text of EXAMPLES) {
  const chip = document.createElement("button");
  chip.type = "button";
  chip.className = "chip";
  chip.textContent = text;
  chip.addEventListener("click", () => {
    const box = $("why");
    box.value = box.value.trim() ? `${box.value.trim()} ${text}` : text;
    box.focus();
    saveWhySoon();
  });
  $("chips").append(chip);
}

/* Navigation */
$("backBtn").addEventListener("click", () => showStep(Math.max(1, step - 1)));
$("nextBtn").addEventListener("click", async () => {
  if (step === 3) await saveWhy();
  if (step < TOTAL_STEPS) return showStep(step + 1);
  await saveWhy();
  await chrome.storage.local.set({ [DD_ONBOARDING_KEY]: true });
  // Read it back so we never close the tab before the flag is really stored.
  const check = await chrome.storage.local.get(DD_ONBOARDING_KEY);
  if (check[DD_ONBOARDING_KEY] !== true) {
    $("nextBtn").textContent = "Couldn't save. Try again";
    return;
  }
  try { await chrome.runtime.sendMessage({ type: "sync" }); } catch (_) { /* worker syncs on storage change */ }
  $("nextBtn").textContent = "All set";
  $("nextBtn").disabled = true;
  setTimeout(() => {
    chrome.tabs.getCurrent((tab) => {
      if (tab && tab.id !== undefined) chrome.tabs.remove(tab.id);
      else window.close();
    });
  }, 700);
});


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
});

$("version").textContent = `Degen Detox v${chrome.runtime.getManifest().version}`;

(async function init() {
  const data = await chrome.storage.local.get({ categories: DEFAULT_CATEGORIES, why: "" });
  categories = { ...DEFAULT_CATEGORIES, ...(data.categories || {}) };
  $("why").value = data.why || "";
  renderCategories();
  showStep(1);
  refreshIncognitoCard();
})();