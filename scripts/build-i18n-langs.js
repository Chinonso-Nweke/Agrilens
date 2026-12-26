// Turns scripts/i18n-src/<lang>.txt ("number|translation" per line) into public/i18n/<lang>.js,
// and refuses to build if anything is missing, duplicated, or has different {placeholders} from the English.
// Run: node scripts/build-i18n-langs.js
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const root = path.join(__dirname, "..");
const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(root, "public/i18n/keys.js"), "utf8"), ctx);
const KEYS = ctx.window.I18N_KEYS;
const ph = (s) => (s.match(/\{\w+\}/g) || []).sort().join(",");
let failed = false;
const only = process.argv[2];
for (const f of fs.readdirSync(path.join(__dirname, "i18n-src")).filter((f) => f.endsWith(".txt"))) {
  const code = f.replace(".txt", "");
  if (only && only !== code) continue;
  const out = new Array(KEYS.length).fill(null);
  const problems = [];
  fs.readFileSync(path.join(__dirname, "i18n-src", f), "utf8").split("\n").forEach((line, ln) => {
    if (!line.trim()) return;
    const i = line.indexOf("|");
    const n = Number(line.slice(0, i));
    const text = line.slice(i + 1);
    if (!Number.isInteger(n) || n < 0 || n >= KEYS.length) return problems.push(`line ${ln + 1}: bad number`);
    if (out[n] !== null) problems.push(`#${n}: written twice`);
    if (ph(text) !== ph(KEYS[n])) problems.push(`#${n}: placeholders differ  EN: ${KEYS[n]}  ->  ${text}`);
    out[n] = text;
  });
  out.forEach((v, n) => { if (v === null) problems.push(`#${n}: missing (${KEYS[n].slice(0, 50)})`); });
  if (problems.length) { failed = true; console.log(code + ": " + problems.length + " problems"); problems.slice(0, 15).forEach((p) => console.log("  " + p)); continue; }
  const body = "(window.I18N_DATA = window.I18N_DATA || {})." + code + " = " + JSON.stringify(out, null, 0).replace(/","/g, '",\n"') + ";\n";
  fs.writeFileSync(path.join(root, "public/i18n", code + ".js"), body);
  console.log(code + ": ok (" + out.length + " strings)");
}
process.exit(failed ? 1 : 0);
