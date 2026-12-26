// Keeps public/i18n/keys.js up to date. The order of keys never changes (new text is added at the end),
// because every language file is a list in that same order.
// Run: node scripts/build-i18n.js
const fs = require("fs");
const path = require("path");
const { keys } = require("./extract-i18n");
const file = path.join(__dirname, "..", "public", "i18n", "keys.js");

// Text built from pieces in the code, and words only the code knows about.
const EXTRA = [
  "Set planting date",
  "Change planting date", "If you ever forget your password, this code is the only way back into your account. It works one time, and then you get a new one.",
  "Password", "Name",
  "Seed", "Fertiliser", "Pesticide", "Labour", "Water", "Transport", "Other",
  "kg", "bags", "tonnes", "baskets",
  "{n} job to do today", "{n} jobs to do today", "{n} thing to watch", "{n} things to watch",
  "{n} job to do today.", "{n} jobs to do today.", "{n} thing to watch on your farms.", "{n} things to watch on your farms.",
  "{a} and {b}.",
  "open job", "open jobs", "late", "loss so far", "profit so far",
  "crop on {n} farm", "crop on {n} farms", "crops on {n} farm", "crops on {n} farms",
  "No location", "{n} ha", "{n} crop", "{n} crops",
  "{n} day late", "{n} days late",
  "Delete {name} and all its crops and checks?", "Delete {name} and its checks?",
  "Delete your account and all your data? This cannot be undone.", "Delete this entry?",
  "Harvest: {q} {u}", "Harvested: {list}",
  "Good morning", "Good afternoon", "Good evening",
  "{hello}, {name}",
  "until {date}", "Harvest window: {from} to {to}",
  "Past the typical harvest window ({from} to {to}). If the crop is still in the field, check whether it is ready.",
  "· Week {n} of about {total}", "Planting date is {date}. Here is what the first weeks look like.",
  "Add the planting date to see what to do each week for {crop}, and when to expect harvest.",
  "We do not have a timeline for this crop yet. Ask your extension officer for the local planting calendar.",
  "{n} late job", "{n} late jobs", "Re-check {crop}", "{farm}: {condition} was found {n} days ago.",
  "{condition} near {farm}", "{n} farms reported it on {crop} within {km} km",
  ". You have seen it too.", ". Check your own plants.",
  "Planted {date}", "Harvest {date}", "{n} check", "{n} checks", "Profit {amount}", "Loss {amount}", "{n} task due", "{n} tasks due", "It has been {n} day since the last check ({condition}). Take a new photo to see if the plant is improving.", "It has been {n} days since the last check ({condition}). Take a new photo to see if the plant is improving.", "Re-check in {n} day", "Re-check in {n} days", "The last check found {condition}. A photo in a week shows whether the treatment is working.", "{n} other farms within {km} km reported this too", "It may be spreading in your area. Look at nearby fields and tell your extension officer.", "{n} job added to your plan", "{n} jobs added to your plan", "Tick them off below as you do them.", "Improving", "No change", "Getting worse", "low confidence", "medium confidence", "high confidence", "Before, {date}", "Now, {date}", "You have used all {limit} checks for today. Each one frees up again 24 hours after it was used.", "{remaining} of {limit} checks left today.", "Total spent", "Total sales", "Result", "AI checks", "Prepared on {date}", "Finding", "Severity", "Progress", "Harvested", "Amount", "Spent {amount}", "Sales {amount}", "AgriLens check for {crop}: {condition} ({severity}).", "AgriLens check: {condition} ({severity}).", "What to do:", "Preparing photo…", "Examining leaf…", "Waking up the server. This can take up to a minute the first time. Please wait...", "Theme: {name}", "{n} saved photo was checked.", "{n} saved photos were checked.", "We could not find this farm's location. Use a town or city name, like Enugu, Nigeria.",
];

let existing = [];
if (fs.existsSync(file)) {
  const m = fs.readFileSync(file, "utf8").match(/I18N_KEYS\s*=\s*(\[[\s\S]*\]);/);
  if (m) existing = JSON.parse(m[1]);
}
const have = new Set(existing);
const all = existing.slice();
for (const k of keys().concat(EXTRA)) if (!have.has(k)) { have.add(k); all.push(k); }
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, "window.I18N_KEYS = " + JSON.stringify(all, null, 0).replace(/","/g, '",\n"') + ";\n");
console.log(all.length + " strings (" + (all.length - existing.length) + " new)");
