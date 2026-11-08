const express = require("express");
const multer = require("multer");
const Anthropic = require("@anthropic-ai/sdk");
const { query } = require("../db");
const { requireAuth } = require("../auth");
const { wrap, toId } = require("../util");
const { languagePrompt } = require("../languages");
const { getForecast, weatherNote } = require("../weather");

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
{previous}

Reply with ONLY a JSON object, no other text, using exactly these keys:
{
  "condition": "name of the most likely disease, pest damage or deficiency, or 'Healthy'",
  "confidence": "low" | "medium" | "high",
  "severity": "none" | "mild" | "moderate" | "severe",
  "summary": "2-3 plain-language sentences on what you see and why you think so",
  "treatment": ["practical step 1", "practical step 2"],
  "prevention": ["prevention tip 1", "prevention tip 2"],
  "progress": "improving" | "same" | "worse" | null,
  "progress_note": "one sentence comparing the new photo with the previous one, or null"
}

Rules:
- Prefer treatments that are affordable and available to small farmers; mention cultural practices before chemicals.
- If the image is unclear, is not a plant, or you cannot tell, say so in the summary and set confidence to "low".
- Never claim certainty. This is guidance, not a substitute for a local extension officer.
- If no previous photo is mentioned above, set "progress" and "progress_note" to null.
- Language: write "summary", "treatment", "prevention" and "progress_note" in {language}, in simple words a farmer will understand. Keep the JSON keys, and the values of "confidence", "severity" and "progress", in English. Write "condition" in English and add its common local name in parentheses if you know one.`;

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
        max_tokens: 1500,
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
            prevention, language, progress, progress_note)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         RETURNING id, crop_id, condition_name AS condition, confidence, severity, summary,
                   treatment, prevention, language, progress, progress_note, created_at`,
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
        ]
      );
      res.status(201).json({ diagnosis: rows[0] });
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
              treatment, prevention, language, progress, progress_note, created_at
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
