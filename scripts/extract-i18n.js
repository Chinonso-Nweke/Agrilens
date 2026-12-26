// Lists the fixed English text on screen (and the server's error messages) so each can be translated.
// Run: node scripts/extract-i18n.js   -> prints the list; tests/i18n check uses the same rules.
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const files = ["public/app.js", "public/index.html"];
const serverFiles = fs.readdirSync(path.join(root, "src")).filter((f) => f.endsWith(".js")).map((f) => "src/" + f)
  .concat(fs.readdirSync(path.join(root, "src/routes")).map((f) => "src/routes/" + f));
const SKIP = new Set(["Bearer", "It", "They", "Agri", "Lens", "AgriLens", "NGN", "Theme:", "Pidgin", "English", "Igbo", "Hausa", "Yoruba"]);
const bad = /[{};=]|=>|function|const |return |\bnew \b|\.\w+\(|\|\||&&/;
function keys() {
  const out = new Set();
  const add = (t) => {
    t = t.replace(/\s+/g, " ").trim();
    if (t.length < 2 || !/[A-Za-z]{2}/.test(t) || t.includes("${") || bad.test(t)) return;
    if (/^[,(.]\s*[a-z]+[:.]/.test(t) || /^[,(]/.test(t) || /ANTHROPIC|'photo'/.test(t)) return; // code fragments
    if (/^['"]|: '/.test(t)) return;
    if (/^[a-z][\w./#:-]*$/.test(t) || /^[A-Z0-9_]+$/.test(t) || SKIP.has(t)) return; // identifiers, HTTP verbs, codes
    out.add(t);
  };
  let m;
  const src = files.map(read).join("\n");
  for (const re of [/>([^<>`]+)</g, /\b(?:placeholder|aria-label|title|alt)="([^"$]+)"/g, /\b(?:toast|alert)\(\s*"([^"$]+)"/g, /showError\([^,]+,\s*"([^"$]+)"/g, /new Error\(\s*"([^"$]+)"/g, /[?:]\s*"([A-Z][^"$]{1,60})"/g]) {
    while ((m = re.exec(src))) add(m[1]);
  }
  // Crop calendar steps and fixed weather headlines come from the server but are shown on screen.
  const cal = read("src/cropCalendar.js") + "\n" + read("src/weather.js");
  const reC = /\b(?:title|detail|name|label):\s*"((?:[^"\\]|\\.)*)"/g;
  while ((m = reC.exec(cal))) add(m[1].replace(/\\"/g, '"'));
  const srv = serverFiles.map(read).join("\n");
  const re6 = /error:\s*"([^"$]+)"/g;
  while ((m = re6.exec(srv))) add(m[1]);
  return [...out];
}
module.exports = { keys };
if (require.main === module) console.log(keys().join("\n"));
