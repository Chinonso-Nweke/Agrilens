// Typical timelines for common crops in Nigeria, counted in weeks from planting.
// These are general guides for common varieties. Variety, soil, rainfall and region change them,
// so the app tells farmers to follow their extension officer when advice differs.

const PROFILES = [
  {
    key: "maize",
    label: "Maize",
    aliases: ["maize", "corn"],
    stages: [
      { from: 0, name: "Germination and establishment" },
      { from: 2, name: "Vegetative growth" },
      { from: 7, name: "Tasselling and silking" },
      { from: 10, name: "Grain filling" },
      { from: 13, name: "Maturity and drying" },
    ],
    harvest: { from: 13, to: 17 },
    tasks: [
      { week: 1, title: "Replace seeds that did not come up", detail: "Fill gaps within the first 10 days so the stand stays even." },
      { week: 2, title: "First weeding, thin plants and apply NPK", detail: "Thin to 1 or 2 healthy plants per stand and place NPK fertiliser a few centimetres from the plants." },
      { week: 6, title: "Second weeding and top-dress with nitrogen", detail: "Apply urea or CAN when plants are knee-high, when there is moisture in the soil." },
      { week: 8, title: "Check for fall armyworm", detail: "Look inside the leaf whorls for caterpillars and ragged holes. Check twice a week and act early." },
      { week: 10, title: "Keep the crop watered at tasselling", detail: "Dry spells at tasselling and silking cut the yield badly. Mulch or irrigate if you can." },
      { week: 14, title: "Check if the cobs are ready", detail: "Husks turn dry and brown and the grains are hard. Harvest when mature." },
      { week: 16, title: "Dry cobs well before storing", detail: "Damp grain grows mould that can carry aflatoxin. Dry until grains are hard, then store in clean, dry bags." },
    ],
  },
  {
    key: "cassava",
    label: "Cassava",
    aliases: ["cassava", "casava", "manioc"],
    stages: [
      { from: 0, name: "Sprouting" },
      { from: 4, name: "Canopy development" },
      { from: 16, name: "Tuber bulking" },
      { from: 36, name: "Maturity" },
    ],
    harvest: { from: 36, to: 52 },
    tasks: [
      { week: 3, title: "Replace cuttings that did not sprout", detail: "Replant gaps with fresh, healthy stems." },
      { week: 4, title: "First weeding", detail: "Cassava grows slowly at first, so weeds can take over quickly." },
      { week: 6, title: "Apply NPK fertiliser and weed again", detail: "Place fertiliser in a ring a short distance from each plant." },
      { week: 12, title: "Third weeding before the canopy closes", detail: "Once leaves cover the ground, weeds are shaded out." },
      { week: 16, title: "Check leaves for mosaic and blight", detail: "Remove and burn plants showing yellow mosaic patterns or wilting shoots so they do not spread." },
      { week: 32, title: "Dig one plant to check tuber size", detail: "This shows how close the field is to harvest." },
      { week: 36, title: "Harvest window opens", detail: "Harvest when tubers are big enough for your market. Cassava spoils within a few days of uprooting, so only dig what you can sell or process quickly." },
    ],
  },
  {
    key: "yam",
    label: "Yam",
    aliases: ["yam"],
    stages: [
      { from: 0, name: "Sprouting" },
      { from: 5, name: "Vine growth" },
      { from: 16, name: "Tuber bulking" },
      { from: 28, name: "Maturity" },
    ],
    harvest: { from: 28, to: 40 },
    tasks: [
      { week: 4, title: "First weeding", detail: "Weed carefully so mounds and young vines are not damaged." },
      { week: 5, title: "Stake the vines", detail: "Give each sprouting vine a stake or support so leaves get more light." },
      { week: 8, title: "Second weeding and mulch", detail: "Mulch keeps the mounds cool and moist." },
      { week: 12, title: "Third weeding", detail: "Keep weeds down while vines are still filling out." },
      { week: 16, title: "Watch for anthracnose and yam beetles", detail: "Look for dark leaf spots, dieback and chewed tubers. Remove badly affected vines." },
      { week: 28, title: "Harvest window opens", detail: "Harvest when the vines yellow and dry. Handle tubers gently to avoid cuts." },
    ],
  },
  {
    key: "rice",
    label: "Rice",
    aliases: ["rice"],
    stages: [
      { from: 0, name: "Establishment" },
      { from: 3, name: "Tillering" },
      { from: 8, name: "Panicle formation and flowering" },
      { from: 11, name: "Grain filling" },
      { from: 14, name: "Maturity" },
    ],
    harvest: { from: 14, to: 20 },
    tasks: [
      { week: 2, title: "First weeding and apply NPK", detail: "Weed early, because rice cannot compete with weeds in its first weeks." },
      { week: 6, title: "Top-dress with nitrogen at tillering", detail: "Apply urea when plants are producing side shoots." },
      { week: 8, title: "Keep water in the field and check for blast", detail: "Look for diamond-shaped leaf spots with grey centres." },
      { week: 12, title: "Keep the field watered during flowering", detail: "Water stress at flowering leaves empty grains." },
      { week: 13, title: "Drain the field before harvest", detail: "Drain 1 to 2 weeks before cutting so the ground is firm." },
      { week: 14, title: "Harvest window opens", detail: "Harvest when most grains are straw-coloured and the rest are firm." },
    ],
  },
  {
    key: "tomato",
    label: "Tomato",
    aliases: ["tomato", "tomatoes"],
    stages: [
      { from: 0, name: "Establishment after transplanting" },
      { from: 3, name: "Vegetative growth" },
      { from: 6, name: "Flowering and fruit set" },
      { from: 9, name: "Harvest period" },
    ],
    harvest: { from: 9, to: 14 },
    tasks: [
      { week: 1, title: "Stake the plants and mulch", detail: "Staking keeps fruit off wet soil, which lowers rot." },
      { week: 2, title: "Weed and apply fertiliser", detail: "Apply NPK a short distance from the stems." },
      { week: 4, title: "Prune side shoots and tie the plants", detail: "Remove lower leaves that touch the soil." },
      { week: 5, title: "Check for blights, leaf curl and whiteflies", detail: "Check leaves twice a week. Remove infected leaves early and act at the first spots." },
      { week: 6, title: "Apply potassium-rich fertiliser at flowering", detail: "Potassium helps fruit set and quality." },
      { week: 9, title: "Harvest window opens", detail: "Pick when fruits start to turn red and handle gently to avoid damage in transport." },
    ],
  },
  {
    key: "pepper",
    label: "Pepper",
    aliases: ["pepper", "chilli", "chili", "ata rodo", "atarodo", "tatashe", "scotch bonnet"],
    stages: [
      { from: 0, name: "Establishment after transplanting" },
      { from: 3, name: "Vegetative growth" },
      { from: 6, name: "Flowering and fruit set" },
      { from: 10, name: "Harvest period" },
    ],
    harvest: { from: 10, to: 16 },
    tasks: [
      { week: 2, title: "Weed and apply NPK fertiliser", detail: "Keep fertiliser off the leaves and stems." },
      { week: 4, title: "Second weeding and mulch", detail: "Mulch cuts weeds and keeps moisture in." },
      { week: 5, title: "Check for leaf curl, thrips and mites", detail: "Look under leaves. Curling or silvery marks are early signs." },
      { week: 7, title: "Apply potassium-rich fertiliser at flowering", detail: "This supports fruit set." },
      { week: 10, title: "Harvest window opens", detail: "Pick fruits as they colour up and keep picking regularly to encourage more." },
    ],
  },
  {
    key: "cowpea",
    label: "Cowpea (beans)",
    aliases: ["cowpea", "beans", "black-eyed", "black eyed", "ewa"],
    stages: [
      { from: 0, name: "Germination and establishment" },
      { from: 2, name: "Vegetative growth" },
      { from: 5, name: "Flowering and podding" },
      { from: 8, name: "Pod filling and drying" },
    ],
    harvest: { from: 9, to: 12 },
    tasks: [
      { week: 2, title: "First weeding and thin plants", detail: "Remove weeds before they shade young plants." },
      { week: 4, title: "Second weeding", detail: "Keep the field clean until flowering." },
      { week: 5, title: "Check for aphids and pod borers", detail: "Flowering is when pests do the most damage. Check flowers and young pods twice a week." },
      { week: 9, title: "Harvest window opens", detail: "Pick pods when they are dry and brown, and harvest in batches as they ripen." },
      { week: 11, title: "Dry and store in airtight bags", detail: "Sealed bags protect against weevils." },
    ],
  },
  {
    key: "groundnut",
    label: "Groundnut",
    aliases: ["groundnut", "peanut", "ground nut"],
    stages: [
      { from: 0, name: "Germination and establishment" },
      { from: 3, name: "Flowering and pegging" },
      { from: 7, name: "Pod filling" },
      { from: 12, name: "Maturity" },
    ],
    harvest: { from: 13, to: 17 },
    tasks: [
      { week: 3, title: "Weed and earth up around the plants", detail: "Light soil around the stems helps the pegs enter the soil." },
      { week: 6, title: "Apply gypsum at flowering", detail: "Calcium helps pods fill properly." },
      { week: 8, title: "Check for leaf spot", detail: "Look for dark spots on leaves and act early." },
      { week: 13, title: "Harvest window opens", detail: "Harvest when leaves yellow and pods rattle. Pull a few plants to check." },
      { week: 14, title: "Dry the pods quickly", detail: "Slow drying lets mould grow that can carry aflatoxin." },
    ],
  },
  {
    key: "okra",
    label: "Okra",
    aliases: ["okra", "okro", "lady finger", "ladyfinger"],
    stages: [
      { from: 0, name: "Germination and establishment" },
      { from: 2, name: "Vegetative growth" },
      { from: 5, name: "Flowering" },
      { from: 7, name: "Harvest period" },
    ],
    harvest: { from: 7, to: 14 },
    tasks: [
      { week: 2, title: "Thin plants and weed", detail: "Keep 1 healthy plant per stand." },
      { week: 4, title: "Apply fertiliser", detail: "Apply NPK a short distance from the stems." },
      { week: 5, title: "Check for flea beetles and leaf curl", detail: "Look for small holes in leaves and curled shoots." },
      { week: 7, title: "Harvest window opens", detail: "Pick pods every 2 or 3 days while they are tender. Old pods stop the plant producing." },
    ],
  },
];

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

function parseDate(s) {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(s + "T00:00:00Z");
  return Number.isNaN(d.getTime()) ? null : d;
}

const isoDate = (ms) => new Date(ms).toISOString().slice(0, 10);

// Different crops that share a word with the ones above. They must not get the wrong timeline.
const NOT_THESE = /cocoyam|coco-yam|coco yam|soy|bambara|yam bean|sweet potato/;

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Matches whole words only (plurals allowed), so "cocoyam" does not match "yam".
function findProfile(name) {
  const n = String(name || "").toLowerCase();
  if (!n.trim() || NOT_THESE.test(n)) return null;
  return (
    PROFILES.find((p) =>
      p.aliases.some((a) => new RegExp(`(^|[^a-z])${escapeRegExp(a)}(e?s)?([^a-z]|$)`).test(n))
    ) || null
  );
}

function stageAt(profile, week) {
  let current = profile.stages[0];
  for (const s of profile.stages) if (week >= s.from) current = s;
  return current;
}

// today: "YYYY-MM-DD" (defaults to now, in UTC)
function buildCalendar(cropName, plantedOn, today) {
  const profile = findProfile(cropName);
  if (!profile) {
    return { known: false, reason: "We do not have a timeline for this crop yet. Ask your extension officer for the local planting calendar." };
  }
  const planted = parseDate(plantedOn);
  if (!planted) {
    return { known: true, hasDate: false, label: profile.label };
  }
  const now = parseDate(today) || parseDate(isoDate(Date.now()));
  const weekNow = Math.floor((now.getTime() - planted.getTime()) / WEEK_MS);
  const dateOf = (week) => isoDate(planted.getTime() + week * WEEK_MS);
  const tasks = profile.tasks.map((t) => ({ ...t, date: dateOf(t.week) }));

  const groups = { recent: [], now: [], soon: [] };
  if (weekNow < 0) {
    // Not planted yet: show what the first weeks look like.
    groups.soon = tasks.filter((t) => t.week <= 3);
  } else {
    groups.recent = tasks.filter((t) => t.week === weekNow - 1);
    groups.now = tasks.filter((t) => t.week === weekNow);
    groups.soon = tasks.filter((t) => t.week > weekNow && t.week <= weekNow + 3);
  }

  const { from, to } = profile.harvest;
  const harvestState = weekNow < from ? "before" : weekNow <= to ? "open" : "past";
  const stage = weekNow < 0 ? null : stageAt(profile, weekNow).name;
  const progress = weekNow < 0 ? 0 : Math.min(100, Math.round((weekNow / to) * 100));

  return {
    known: true,
    hasDate: true,
    label: profile.label,
    plantedOn,
    weekNow,
    started: weekNow >= 0,
    stage,
    progress,
    harvest: { fromWeek: from, toWeek: to, fromDate: dateOf(from), toDate: dateOf(to), state: harvestState },
    groups,
  };
}

// Number of tasks that are due this week or were due last week.
function dueCount(cropName, plantedOn, today) {
  const cal = buildCalendar(cropName, plantedOn, today);
  if (!cal.known || !cal.hasDate) return 0;
  return cal.groups.recent.length + cal.groups.now.length;
}

module.exports = { buildCalendar, dueCount, findProfile, PROFILES };
