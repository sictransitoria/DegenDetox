// Source and behavior checks for 1.0.7 (4-digit code form messages),
// then runs check-v106.js (which also runs check-v105.js and check-v104.js).
// Usage (from the repo root):  node scripts/check-v107.js
"use strict";

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const root = path.resolve(__dirname, "..");
let failed = 0;
function check(cond, msg) {
  if (cond) console.log("ok  " + msg);
  else { failed += 1; console.error("FAIL  " + msg); }
}

const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
check(manifest.version === "1.0.7", "manifest version is 1.0.7");
check(JSON.stringify(manifest.permissions) === JSON.stringify(["declarativeNetRequest", "storage", "favicon"]),
  "no new permissions were added");

const popup = fs.readFileSync(path.join(root, "popup.js"), "utf8");
const popupHtml = fs.readFileSync(path.join(root, "popup.html"), "utf8");
const optionsHtml = fs.readFileSync(path.join(root, "options.html"), "utf8");

function formHasNovalidate(html, id) {
  const re = new RegExp('<form\\b[^>]*\\sid="' + id + '"[^>]*>');
  const m = html.match(re);
  return !!(m && /\bnovalidate\b/.test(m[0]));
}

check(formHasNovalidate(popupHtml, "lockSetForm") && formHasNovalidate(popupHtml, "lockChangeForm") &&
  formHasNovalidate(popupHtml, "lockDialogForm") && formHasNovalidate(optionsHtml, "lockSetForm") &&
  formHasNovalidate(optionsHtml, "lockChangeForm") && formHasNovalidate(optionsHtml, "lockDialogForm"),
  "lock forms skip the browser format tooltip so our own message can show");
check(popup.includes("Use exactly 4 numbers."),
  "a non-digit or short code shows our own message");
check(popupHtml.includes('pattern="[0-9]{4}"') && popupHtml.includes('maxlength="4"') &&
  popupHtml.includes('inputmode="numeric"'),
  "the fields still ask for exactly 4 digits");

if (failed) {
  console.error(`\n${failed} 1.0.7 check(s) failed.`);
  process.exit(1);
}
console.log("\n1.0.7 source checks passed. Running check-v106.js...\n");
const result = spawnSync(process.execPath, [path.join(root, "scripts", "check-v106.js")], { stdio: "inherit" });
process.exit(result.status == null ? 1 : result.status);
