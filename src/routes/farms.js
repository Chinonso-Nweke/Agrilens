const express = require("express");
const { query } = require("../db");
const { requireAuth } = require("../auth");
const { wrap, toId } = require("../util");
const { geocode, getForecast, assessRisks } = require("../weather");
const { dueCount } = require("../cropCalendar");

const router = express.Router();
router.use(requireAuth);

async function ownedFarm(farmId, userId) {
  const id = toId(farmId);
  if (!id) return null;
  const rows = await query("SELECT * FROM farms WHERE id = $1 AND user_id = $2", [id, userId]);
  return rows[0] || null;
}

// ---- Farms ----
router.get(
  "/farms",
  wrap(async (req, res) => {
    const farms = await query(
      `SELECT f.*, (SELECT COUNT(*)::int FROM crops c WHERE c.farm_id = f.id) AS crop_count
       FROM farms f WHERE f.user_id = $1 ORDER BY f.created_at DESC`,
      [req.userId]
    );
    res.json({ farms });
  })
);

router.post(
  "/farms",
  wrap(async (req, res) => {
    const { name, location, size_hectares } = req.body || {};
    if (!name) return res.status(400).json({ error: "Farm name is required" });

    const place = location ? String(location).trim() : null;
    const geo = place ? await geocode(place) : null;
    const size = size_hectares !== undefined && size_hectares !== "" ? Number(size_hectares) : null;

    const rows = await query(
      `INSERT INTO farms (user_id, name, location, latitude, longitude, size_hectares)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [
        req.userId,
        String(name).trim(),
        place,
        geo ? geo.latitude : null,
        geo ? geo.longitude : null,
        Number.isFinite(size) ? size : null,
      ]
    );
    res.status(201).json({ farm: rows[0] });
  })
);

router.delete(
  "/farms/:id",
  wrap(async (req, res) => {
    const id = toId(req.params.id);
    const rows = id
      ? await query("DELETE FROM farms WHERE id = $1 AND user_id = $2 RETURNING id", [id, req.userId])
      : [];
    if (!rows.length) return res.status(404).json({ error: "Farm not found" });
    res.json({ ok: true });
  })
);

// ---- Weather alerts for a farm ----
router.get(
  "/farms/:id/weather",
  wrap(async (req, res) => {
    const farm = await ownedFarm(req.params.id, req.userId);
    if (!farm) return res.status(404).json({ error: "Farm not found" });

    // Try again to find the location if it was not found when the farm was created.
    if (farm.latitude == null && farm.location) {
      const geo = await geocode(farm.location);
      if (geo) {
        await query("UPDATE farms SET latitude = $1, longitude = $2 WHERE id = $3", [
          geo.latitude,
          geo.longitude,
          farm.id,
        ]);
        farm.latitude = geo.latitude;
        farm.longitude = geo.longitude;
      }
    }
    if (farm.latitude == null) {
      return res.json({
        available: false,
        reason: "We could not find this farm's location. Use a town or city name, like Enugu, Nigeria.",
      });
    }
    try {
      const forecast = await getForecast(farm.latitude, farm.longitude);
      res.json({
        available: true,
        days: forecast.upcoming,
        alerts: assessRisks(forecast.upcoming, forecast.past),
      });
    } catch (err) {
      console.error("Weather failed:", err.message);
      res.json({ available: false, reason: "Weather is unavailable right now. Try again later." });
    }
  })
);

// ---- Crops ----
router.get(
  "/farms/:farmId/crops",
  wrap(async (req, res) => {
    const farm = await ownedFarm(req.params.farmId, req.userId);
    if (!farm) return res.status(404).json({ error: "Farm not found" });
    const crops = await query(
      `SELECT c.*,
         (SELECT COUNT(*)::int FROM diagnoses d WHERE d.crop_id = c.id) AS diagnosis_count,
         (SELECT d.created_at FROM diagnoses d WHERE d.crop_id = c.id ORDER BY d.created_at DESC LIMIT 1) AS last_check_at,
         (SELECT d.severity FROM diagnoses d WHERE d.crop_id = c.id ORDER BY d.created_at DESC LIMIT 1) AS last_severity,
         (SELECT COALESCE(SUM(e.amount), 0) FROM expenses e WHERE e.crop_id = c.id)::float8 AS spent,
         (SELECT COALESCE(SUM(h.revenue), 0) FROM harvests h WHERE h.crop_id = c.id)::float8 AS revenue
       FROM crops c WHERE c.farm_id = $1 ORDER BY c.created_at DESC`,
      [farm.id]
    );
    // tasks_due: crop calendar tasks that are due this week or were due last week
    res.json({ crops: crops.map((c) => ({ ...c, tasks_due: dueCount(c.name, c.planted_on) })) });
  })
);

router.post(
  "/farms/:farmId/crops",
  wrap(async (req, res) => {
    const farm = await ownedFarm(req.params.farmId, req.userId);
    if (!farm) return res.status(404).json({ error: "Farm not found" });
    const { name, variety, planted_on, expected_harvest, notes } = req.body || {};
    if (!name) return res.status(400).json({ error: "Crop name is required" });
    const rows = await query(
      `INSERT INTO crops (farm_id, name, variety, planted_on, expected_harvest, notes)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [
        farm.id,
        String(name).trim(),
        variety || null,
        planted_on || null,
        expected_harvest || null,
        notes || null,
      ]
    );
    res.status(201).json({ crop: rows[0] });
  })
);

// Set or change the planting date (used by the crop calendar).
router.patch(
  "/crops/:id",
  wrap(async (req, res) => {
    const id = toId(req.params.id);
    const { planted_on } = req.body || {};
    if (planted_on && !/^\d{4}-\d{2}-\d{2}$/.test(planted_on)) {
      return res.status(400).json({ error: "Enter a valid planting date" });
    }
    const rows = id
      ? await query(
          `UPDATE crops SET planted_on = $1 WHERE id = $2
           AND farm_id IN (SELECT id FROM farms WHERE user_id = $3) RETURNING *`,
          [planted_on || null, id, req.userId]
        )
      : [];
    if (!rows.length) return res.status(404).json({ error: "Crop not found" });
    res.json({ crop: rows[0] });
  })
);

router.delete(
  "/crops/:id",
  wrap(async (req, res) => {
    const id = toId(req.params.id);
    const rows = id
      ? await query(
          `DELETE FROM crops WHERE id = $1
           AND farm_id IN (SELECT id FROM farms WHERE user_id = $2) RETURNING id`,
          [id, req.userId]
        )
      : [];
    if (!rows.length) return res.status(404).json({ error: "Crop not found" });
    res.json({ ok: true });
  })
);

module.exports = router;
