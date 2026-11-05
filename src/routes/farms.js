const express = require("express");
const db = require("../db");
const { requireAuth } = require("../auth");

const router = express.Router();
router.use(requireAuth);

// ---- Farms ----
router.get("/farms", (req, res) => {
  const farms = db
    .prepare(
      `SELECT f.*, (SELECT COUNT(*) FROM crops c WHERE c.farm_id = f.id) AS crop_count
       FROM farms f WHERE f.user_id = ? ORDER BY f.created_at DESC`
    )
    .all(req.userId);
  res.json({ farms });
});

router.post("/farms", (req, res) => {
  const { name, location, size_hectares } = req.body || {};
  if (!name) return res.status(400).json({ error: "Farm name is required" });
  const info = db
    .prepare("INSERT INTO farms (user_id, name, location, size_hectares) VALUES (?, ?, ?, ?)")
    .run(req.userId, String(name).trim(), location || null, size_hectares ? Number(size_hectares) : null);
  const farm = db.prepare("SELECT * FROM farms WHERE id = ?").get(info.lastInsertRowid);
  res.status(201).json({ farm });
});

router.delete("/farms/:id", (req, res) => {
  const info = db
    .prepare("DELETE FROM farms WHERE id = ? AND user_id = ?")
    .run(req.params.id, req.userId);
  if (!info.changes) return res.status(404).json({ error: "Farm not found" });
  res.json({ ok: true });
});

// ---- Crops ----
router.get("/farms/:farmId/crops", (req, res) => {
  const farm = db
    .prepare("SELECT id FROM farms WHERE id = ? AND user_id = ?")
    .get(req.params.farmId, req.userId);
  if (!farm) return res.status(404).json({ error: "Farm not found" });
  const crops = db
    .prepare(
      `SELECT c.*, (SELECT COUNT(*) FROM diagnoses d WHERE d.crop_id = c.id) AS diagnosis_count
       FROM crops c WHERE c.farm_id = ? ORDER BY c.created_at DESC`
    )
    .all(farm.id);
  res.json({ crops });
});

router.post("/farms/:farmId/crops", (req, res) => {
  const farm = db
    .prepare("SELECT id FROM farms WHERE id = ? AND user_id = ?")
    .get(req.params.farmId, req.userId);
  if (!farm) return res.status(404).json({ error: "Farm not found" });
  const { name, variety, planted_on, expected_harvest, notes } = req.body || {};
  if (!name) return res.status(400).json({ error: "Crop name is required" });
  const info = db
    .prepare(
      `INSERT INTO crops (farm_id, name, variety, planted_on, expected_harvest, notes)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(farm.id, String(name).trim(), variety || null, planted_on || null, expected_harvest || null, notes || null);
  const crop = db.prepare("SELECT * FROM crops WHERE id = ?").get(info.lastInsertRowid);
  res.status(201).json({ crop });
});

router.delete("/crops/:id", (req, res) => {
  const info = db
    .prepare(
      `DELETE FROM crops WHERE id = ?
       AND farm_id IN (SELECT id FROM farms WHERE user_id = ?)`
    )
    .run(req.params.id, req.userId);
  if (!info.changes) return res.status(404).json({ error: "Crop not found" });
  res.json({ ok: true });
});

module.exports = router;
