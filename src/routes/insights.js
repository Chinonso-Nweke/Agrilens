const express = require("express");
const { query } = require("../db");
const { requireAuth } = require("../auth");
const { wrap, toId } = require("../util");
const { buildCalendar } = require("../cropCalendar");

const router = express.Router();
router.use(requireAuth);

// ---- Crop calendar: typical tasks and harvest window from the planting date ----
router.get(
  "/crops/:cropId/calendar",
  wrap(async (req, res) => {
    const id = toId(req.params.cropId);
    const rows = id
      ? await query(
          `SELECT c.name, c.planted_on FROM crops c JOIN farms f ON f.id = c.farm_id
           WHERE c.id = $1 AND f.user_id = $2`,
          [id, req.userId]
        )
      : [];
    if (!rows.length) return res.status(404).json({ error: "Crop not found" });
    res.json({ calendar: buildCalendar(rows[0].name, rows[0].planted_on) });
  })
);

// ---- Farm record: everything about one farm in one response, for printing or CSV ----
router.get(
  "/farms/:id/report",
  wrap(async (req, res) => {
    const id = toId(req.params.id);
    const farms = id
      ? await query(
          `SELECT f.id, f.name, f.location, f.size_hectares, u.name AS owner
           FROM farms f JOIN users u ON u.id = f.user_id
           WHERE f.id = $1 AND f.user_id = $2`,
          [id, req.userId]
        )
      : [];
    if (!farms.length) return res.status(404).json({ error: "Farm not found" });
    const farm = farms[0];

    const crops = await query(
      `SELECT id, name, variety, planted_on, expected_harvest, notes
       FROM crops WHERE farm_id = $1 ORDER BY created_at`,
      [farm.id]
    );
    const ids = crops.map((c) => c.id);

    let expenses = [];
    let harvests = [];
    let checks = [];
    if (ids.length) {
      [expenses, harvests, checks] = await Promise.all([
        query(
          `SELECT id, crop_id, category, amount, note, spent_on FROM expenses
           WHERE crop_id = ANY($1::int[]) ORDER BY spent_on, id`,
          [ids]
        ),
        query(
          `SELECT id, crop_id, quantity, unit, revenue, note, harvested_on FROM harvests
           WHERE crop_id = ANY($1::int[]) ORDER BY harvested_on, id`,
          [ids]
        ),
        query(
          `SELECT id, crop_id, condition_name AS condition, severity, confidence, progress, created_at
           FROM diagnoses WHERE crop_id = ANY($1::int[]) ORDER BY created_at`,
          [ids]
        ),
      ]);
    }

    const sum = (rows, key) => rows.reduce((s, r) => s + r[key], 0);
    const perCrop = crops.map((c) => {
      const ex = expenses.filter((e) => e.crop_id === c.id);
      const hv = harvests.filter((h) => h.crop_id === c.id);
      const spent = sum(ex, "amount");
      const revenue = sum(hv, "revenue");
      return {
        crop: c,
        expenses: ex,
        harvests: hv,
        checks: checks.filter((k) => k.crop_id === c.id),
        spent,
        revenue,
        profit: revenue - spent,
      };
    });
    const spent = sum(expenses, "amount");
    const revenue = sum(harvests, "revenue");

    res.json({
      farm,
      generated_at: new Date().toISOString(),
      totals: { spent, revenue, profit: revenue - spent, checks: checks.length },
      crops: perCrop,
    });
  })
);

module.exports = router;
