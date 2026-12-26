const express = require("express");
const multer = require("multer");
const Anthropic = require("@anthropic-ai/sdk");
const { query } = require("../db");
const { requireAuth } = require("../auth");
const { wrap, toId } = require("../util");
const { languagePrompt } = require("../languages");
const { getForecast, weatherNote } = require("../weather");
const { nearbyOutbreaks } = require("../outbreaks");
const { buildCalendar } = require("../cropCalendar");

const router = express.Router();
router.use(requireAuth);

const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp"]);

// Photos are kept in memory, then stored in the database.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED.has(file.mimetype)) {
      const err = new Error("Only JPG, PNG or WebP images are allowed");
      err.status = 400;
      return cb(err);
    }
    cb(null, true);
  },
});

const PROMPT = `You are an agricultural plant pathology assistant helping smallholder farmers in West Africa.
Look at this photo of a crop leaf or plant and assess its health.

Crop: {crop}{variety}
Location: {location}
{weather}
{stage}
{nearby}
{previous}

Reply with ONLY a JSON object, no other text, using exactly these keys:
{
  "condition": "name of the most likely disease, pest damage or deficiency, or 'Healthy'",
  "confidence": "low" | "medium" | "high",
  "severity": "none" | "mild" | "moderate" | "severe",
  "summary": "2-3 plain-language sentences on what you see and why you think so",
  "alternatives": ["second most likely cause", "third most likely cause"],
  "spreads": true | false,
  "treatment": ["practical step 1", "practical step 2"],
  "actions": [{ "task": "one short job the farmer should do", "days": 0 }],
  "prevention": ["prevention tip 1", "prevention tip 2"],
  "progress": "improving" | "same" | "worse" | null,
  "progress_note": "one sentence comparing the new photo with the previous one, or null"
}

Rules:
- Prefer treatments that are affordable and available to small farmers; mention cultural practices before chemicals.
- If the image is unclear, is not a plant, or you cannot tell, say so in the summary and set confidence to "low".
- "alternatives" lists up to 2 other plausible causes (an empty list if the diagnosis is clear). "spreads" is true if the problem can pass from plant to plant or field to field (infection, insects), false for deficiencies, drought or damage.
- "actions" is a short schedule built from your treatment advice: 1 to 4 jobs, each with "days" = how many days from today it should be done (0 = today, at most 30). Include a re-check photo job about 7 days out unless the plant is healthy. For a healthy plant return an empty list.
- Reports from nearby farms, if mentioned above, are only context. Never let them replace what you see in the photo.
- Never claim certainty. This is guidance, not a substitute for a local extension officer.
- If no previous photo is mentioned above, set "progress" and "progress_note" to null.
- Language: write "summary", "treatment", "prevention", "progress_note", every "task" and every item of "alternatives" in {language}, in simple words a farmer will understand. Keep the JSON keys, and the values of "confidence", "severity" and "progress", in English. Write "condition" in English and add its common local name in parentheses if you know one.`;

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}

function asText(v) {
  return Array.isArray(v) ? v.map((s) => `- ${s}`).join("\n") : v ? String(v) : null;
}

const DAILY_LIMIT = Math.max(1, Number.parseInt(process.env.DAILY_CHECK_LIMIT, 10) || 10);

async function usageToday(userId) {
  const rows = await query(
    `SELECT COUNT(*)::int AS used FROM usage_events
     WHERE user_id = $1 AND kind = 'diagnosis' AND created_at > now() - interval '24 hours'`,
    [userId]
  );
  const used = rows[0].used;
  return { limit: DAILY_LIMIT, used, remaining: Math.max(0, DAILY_LIMIT - used) };
}

router.get(
  "/usage",
  wrap(async (req, res) => {
    res.json(await usageToday(req.userId));
  })
);

async function ownedCrop(cropId, userId) {
  const id = toId(cropId);
  if (!id) return null;
  const rows = await query(
    `SELECT c.*, f.location AS farm_location, f.latitude, f.longitude
     FROM crops c JOIN farms f ON f.id = c.farm_id
     WHERE c.id = $1 AND f.user_id = $2`,
    [id, userId]
  );
  return rows[0] || null;
}

router.post(
  "/crops/:cropId/diagnose",
  upload.single("photo"),
  wrap(async (req, res) => {
    const crop = await ownedCrop(req.params.cropId, req.userId);
    if (!crop) return res.status(404).json({ error: "Crop not found" });
    if (!req.file) {
      return res.status(400).json({ error: "Attach a leaf photo in the 'photo' field" });
    }
    if (!process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY === "your-api-key-here") {
      console.error("Diagnosis failed: ANTHROPIC_API_KEY is not set");
      return res.status(500).json({ error: "Server is missing ANTHROPIC_API_KEY" });
    }

    // Daily cap per user, so one account (or a leaked link) cannot run up the AI bill.
    const usage = await usageToday(req.userId);
    if (usage.remaining <= 0) {
      return res.status(429).json({
        error: `You have used all ${usage.limit} checks for today. Try again tomorrow.`,
      });
    }
    // Counted before the AI call, because a failed attempt can still cost money.
    await query("INSERT INTO usage_events (user_id, kind) VALUES ($1, 'diagnosis')", [req.userId]);

    try {
      const users = await query("SELECT language FROM users WHERE id = $1", [req.userId]);
      const language = users[0] ? users[0].language : "en";

      // Recent weather helps the model, but the check still works without it.
      let weather = "";
      if (crop.latitude != null) {
        try {
          weather = weatherNote(await getForecast(crop.latitude, crop.longitude));
        } catch {
          weather = "";
        }
      }

      // Growth stage and nearby cases give the model context. Neither is required.
      let stage = "";
      if (crop.planted_on) {
        const cal = buildCalendar(crop.name, crop.planted_on);
        if (cal.known && cal.hasDate && cal.stage) stage = `Growth stage: ${cal.stage}, about week ${cal.weekNow + 1} after planting.`;
      }
      let nearby = "";
      try {
        const list = (await nearbyOutbreaks(req.userId, crop.latitude, crop.longitude)).filter(
          (o) => o.crop.toLowerCase() === crop.name.trim().toLowerCase()
        );
        if (list.length) {
          nearby =
            "Other farmers within 40 km recently reported on the same crop: " +
            list.map((o) => `${o.condition} (${o.farms} farms)`).join("; ") + ".";
        }
      } catch {
        nearby = "";
      }

      // The latest earlier check (within 60 days) lets the model judge progress.
      const prevRows = await query(
        `SELECT condition_name, severity, image, image_type, created_at
         FROM diagnoses
         WHERE crop_id = $1 AND created_at > now() - interval '60 days'
         ORDER BY created_at DESC LIMIT 1`,
        [crop.id]
      );
      const prev = prevRows[0] || null;
      const prevDays = prev
        ? Math.max(0, Math.floor((Date.now() - new Date(prev.created_at).getTime()) / 86400000))
        : 0;
      const previousNote = prev
        ? `Previous check, ${prevDays} day(s) ago: ${prev.condition_name}, severity ${prev.severity}. ` +
          "The previous photo is shown first, then the new photo. Compare them and report whether the plant is improving, the same, or getting worse."
        : "";

      // Function replacers keep "$" in user text from being treated as a pattern.
      const prompt = PROMPT.replace("{crop}", () => crop.name)
        .replace("{variety}", () => (crop.variety ? ` (${crop.variety})` : ""))
        .replace("{location}", () => crop.farm_location || "Nigeria")
        .replace("{weather}", () => weather)
        .replace("{stage}", () => stage)
        .replace("{nearby}", () => nearby)
        .replace("{previous}", () => previousNote)
        .replace("{language}", () => languagePrompt(language));

      const content = [];
      if (prev) {
        content.push({ type: "text", text: `Previous photo, taken ${prevDays} day(s) ago:` });
        content.push({
          type: "image",
          source: { type: "base64", media_type: prev.image_type, data: prev.image.toString("base64") },
        });
        content.push({ type: "text", text: "New photo:" });
      }
      content.push({
        type: "image",
        source: {
          type: "base64",
          media_type: req.file.mimetype,
          data: req.file.buffer.toString("base64"),
        },
      });
      content.push({ type: "text", text: prompt });

      const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
      const response = await client.messages.create({
        model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
        max_tokens: 4000,
        messages: [{ role: "user", content }],
      });

      const raw = response.content.filter((b) => b.type === "text").map((b) => b.text).join("");
      const result = parseJson(raw);
      if (!result) throw new Error("Could not read the model's answer");

      const progress =
        prev && ["improving", "same", "worse"].includes(result.progress) ? result.progress : null;
      const progressNote =
        progress && result.progress_note ? String(result.progress_note).slice(0, 300) : null;

      const rows = await query(
        `INSERT INTO diagnoses
           (crop_id, image, image_type, condition_name, confidence, severity, summary, treatment,
            prevention, language, progress, progress_note, alternatives, spreads)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
         RETURNING id, crop_id, condition_name AS condition, confidence, severity, summary,
                   treatment, prevention, language, progress, progress_note, alternatives, spreads, created_at`,
        [
          crop.id,
          req.file.buffer,
          req.file.mimetype,
          result.condition || "Unknown",
          result.confidence || "low",
          result.severity || "none",
          result.summary || null,
          asText(result.treatment),
          asText(result.prevention),
          language,
          progress,
          progressNote,
          asText(Array.isArray(result.alternatives) ? result.alternatives.slice(0, 2) : null),
          typeof result.spreads === "boolean" ? result.spreads : null,
        ]
      );
      const diagnosis = rows[0];

      // Turn the treatment plan into dated jobs the farmer can tick off.
      const today = new Date();
      const actions = (Array.isArray(result.actions) ? result.actions : [])
        .filter((a) => a && typeof a.task === "string" && a.task.trim())
        .slice(0, 4);
      const tasks = [];
      for (const a of actions) {
        const days = Math.min(30, Math.max(0, Math.round(Number(a.days)) || 0));
        const due = new Date(today.getTime() + days * 86400000).toISOString().slice(0, 10);
        const t = await query(
          "INSERT INTO tasks (crop_id, diagnosis_id, title, due_on) VALUES ($1, $2, $3, $4) RETURNING id, title, due_on",
          [crop.id, diagnosis.id, a.task.trim().slice(0, 200), due]
        );
        tasks.push(t[0]);
      }

      // How many other farmers nearby are seeing the same thing right now.
      let nearbyNow = null;
      try {
        const norm = (s) => String(s || "").replace(/\(.*\)/g, "").trim().toLowerCase();
        const list = await nearbyOutbreaks(req.userId, crop.latitude, crop.longitude);
        const hit = list.find((o) => o.condition.toLowerCase() === norm(diagnosis.condition));
        if (hit && diagnosis.severity !== "none") nearbyNow = { farms: hit.farms, within_km: hit.within_km };
      } catch {
        nearbyNow = null;
      }
      res.status(201).json({ diagnosis, tasks, nearby: nearbyNow });
    } catch (err) {
      console.error("Diagnosis failed:", err.message);
      res.status(502).json({ error: "Diagnosis failed, please try again" });
    }
  })
);

router.get(
  "/crops/:cropId/diagnoses",
  wrap(async (req, res) => {
    const crop = await ownedCrop(req.params.cropId, req.userId);
    if (!crop) return res.status(404).json({ error: "Crop not found" });
    const diagnoses = await query(
      `SELECT id, crop_id, condition_name AS condition, confidence, severity, summary,
              treatment, prevention, language, progress, progress_note, alternatives, spreads, created_at
       FROM diagnoses WHERE crop_id = $1 ORDER BY created_at DESC`,
      [crop.id]
    );
    res.json({ crop, diagnoses });
  })
);

// Photos are served only to their owner.
router.get(
  "/diagnoses/:id/image",
  wrap(async (req, res) => {
    const id = toId(req.params.id);
    const rows = id
      ? await query(
          `SELECT d.image, d.image_type FROM diagnoses d
           JOIN crops c ON c.id = d.crop_id
           JOIN farms f ON f.id = c.farm_id
           WHERE d.id = $1 AND f.user_id = $2`,
          [id, req.userId]
        )
      : [];
    if (!rows.length) return res.status(404).json({ error: "Image not found" });
    res.set("Content-Type", rows[0].image_type);
    res.set("Cache-Control", "private, max-age=86400");
    res.send(rows[0].image);
  })
);

module.exports = router;
