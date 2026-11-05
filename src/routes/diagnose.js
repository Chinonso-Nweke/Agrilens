const express = require("express");
const multer = require("multer");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const Anthropic = require("@anthropic-ai/sdk");
const db = require("../db");
const { requireAuth } = require("../auth");

const router = express.Router();
router.use(requireAuth);

const uploadDir = path.join(__dirname, "..", "..", "uploads");
fs.mkdirSync(uploadDir, { recursive: true });

const ALLOWED = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

const upload = multer({
  storage: multer.diskStorage({
    destination: uploadDir,
    filename: (req, file, cb) =>
      cb(null, crypto.randomBytes(16).toString("hex") + (ALLOWED[file.mimetype] || "")),
  }),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED[file.mimetype]) return cb(new Error("Only JPG, PNG or WebP images are allowed"));
    cb(null, true);
  },
});

const PROMPT = `You are an agricultural plant pathology assistant helping smallholder farmers in West Africa.
Look at this photo of a crop leaf or plant and assess its health.

Crop: {crop}{variety}
Location: {location}

Reply with ONLY a JSON object, no other text, using exactly these keys:
{
  "condition": "name of the most likely disease, pest damage or deficiency, or 'Healthy'",
  "confidence": "low" | "medium" | "high",
  "severity": "none" | "mild" | "moderate" | "severe",
  "summary": "2-3 plain-language sentences on what you see and why you think so",
  "treatment": ["practical step 1", "practical step 2"],
  "prevention": ["prevention tip 1", "prevention tip 2"]
}

Rules:
- Prefer treatments that are affordable and available to small farmers; mention cultural practices before chemicals.
- If the image is unclear, is not a plant, or you cannot tell, say so in the summary and set confidence to "low".
- Never claim certainty. This is guidance, not a substitute for a local extension officer.`;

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

function getOwnedCrop(cropId, userId) {
  return db
    .prepare(
      `SELECT c.*, f.location AS farm_location
       FROM crops c JOIN farms f ON f.id = c.farm_id
       WHERE c.id = ? AND f.user_id = ?`
    )
    .get(cropId, userId);
}

router.post("/crops/:cropId/diagnose", upload.single("photo"), async (req, res) => {
  const crop = getOwnedCrop(req.params.cropId, req.userId);
  if (!crop) {
    if (req.file) fs.unlink(req.file.path, () => {});
    return res.status(404).json({ error: "Crop not found" });
  }
  if (!req.file) return res.status(400).json({ error: "Attach a leaf photo in the 'photo' field" });
  if (!process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY === "your-api-key-here") {
    fs.unlink(req.file.path, () => {});
    return res.status(500).json({ error: "Server is missing ANTHROPIC_API_KEY" });
  }

  try {
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    const data = fs.readFileSync(req.file.path).toString("base64");
    const prompt = PROMPT.replace("{crop}", crop.name)
      .replace("{variety}", crop.variety ? ` (${crop.variety})` : "")
      .replace("{location}", crop.farm_location || "Nigeria");

    const response = await client.messages.create({
      model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
      max_tokens: 1024,
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: req.file.mimetype, data } },
            { type: "text", text: prompt },
          ],
        },
      ],
    });

    const raw = response.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    const result = parseJson(raw);
    if (!result) throw new Error("Could not read the model's answer");

    const info = db
      .prepare(
        `INSERT INTO diagnoses
         (crop_id, image_path, condition, confidence, severity, summary, treatment, prevention, raw_response)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        crop.id,
        req.file.filename,
        result.condition || "Unknown",
        result.confidence || "low",
        result.severity || "none",
        result.summary || null,
        asText(result.treatment),
        asText(result.prevention),
        raw
      );
    const diagnosis = db.prepare("SELECT * FROM diagnoses WHERE id = ?").get(info.lastInsertRowid);
    res.status(201).json({ diagnosis });
  } catch (err) {
    fs.unlink(req.file.path, () => {});
    console.error("Diagnosis failed:", err.message);
    res.status(502).json({ error: "Diagnosis failed, please try again" });
  }
});

router.get("/crops/:cropId/diagnoses", (req, res) => {
  const crop = getOwnedCrop(req.params.cropId, req.userId);
  if (!crop) return res.status(404).json({ error: "Crop not found" });
  const diagnoses = db
    .prepare(
      `SELECT id, crop_id, condition, confidence, severity, summary, treatment, prevention, created_at
       FROM diagnoses WHERE crop_id = ? ORDER BY created_at DESC`
    )
    .all(crop.id);
  res.json({ crop, diagnoses });
});

// Photos are served only to the owner.
router.get("/diagnoses/:id/image", (req, res) => {
  const row = db
    .prepare(
      `SELECT d.image_path FROM diagnoses d
       JOIN crops c ON c.id = d.crop_id
       JOIN farms f ON f.id = c.farm_id
       WHERE d.id = ? AND f.user_id = ?`
    )
    .get(req.params.id, req.userId);
  if (!row) return res.status(404).json({ error: "Image not found" });
  res.sendFile(path.join(uploadDir, row.image_path));
});

module.exports = router;
