// Degen Detox favicons: uses the browser's own local favicon cache (Chromium MV3 "_favicon" API).
// No external favicon services. If the browser has no icon for a site (it returns a generic globe),
// a rounded glass badge with the site's first letter is shown instead.

const DD_FAV_FETCH_SIZE = 32;
let ddDefaultFavPromise = null;

function ddFaviconUrl(domain) {
  return chrome.runtime.getURL(
    `/_favicon/?pageUrl=${encodeURIComponent("https://" + domain)}&size=${DD_FAV_FETCH_SIZE}`
  );
}

// A small pixel fingerprint, used to spot the browser's generic "no icon" globe.
function ddFavFingerprint(img) {
  try {
    const c = document.createElement("canvas");
    c.width = 16;
    c.height = 16;
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0, 16, 16);
    return c.toDataURL();
  } catch (_) {
    return null;
  }
}

function ddDefaultFavFingerprint() {
  if (!ddDefaultFavPromise) {
    ddDefaultFavPromise = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(ddFavFingerprint(img));
      img.onerror = () => resolve(null);
      img.src = ddFaviconUrl("degendetox-no-such-site.invalid");
    });
  }
  return ddDefaultFavPromise;
}

function ddLetterHue(domain) {
  let h = 0;
  for (const ch of domain) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

// Returns an element right away (letter badge), swapped for the real icon once it loads.
function ddFavicon(domain, size = 20) {
  const clean = String(domain || "").toLowerCase().replace(/^www\d*\./, "");
  const wrap = document.createElement("span");
  wrap.className = "fav letter";
  wrap.setAttribute("aria-hidden", "true");
  wrap.style.width = `${size}px`;
  wrap.style.height = `${size}px`;
  wrap.style.fontSize = `${Math.round(size * 0.52)}px`;
  wrap.style.setProperty("--hue", String(ddLetterHue(clean || "?")));
  wrap.textContent = (clean.charAt(0) || "?").toUpperCase();

  if (!clean || typeof chrome === "undefined" || !chrome.runtime || !chrome.runtime.getURL) return wrap;

  const img = new Image();
  img.alt = "";
  img.decoding = "async";
  img.width = size;
  img.height = size;
  img.onload = async () => {
    if (img.naturalWidth < 2) return;
    const [fp, def] = [ddFavFingerprint(img), await ddDefaultFavFingerprint()];
    if (fp && def && fp === def) return; // generic globe: keep the letter
    wrap.textContent = "";
    wrap.classList.remove("letter");
    wrap.append(img);
  };
  img.src = ddFaviconUrl(clean);
  return wrap;
}