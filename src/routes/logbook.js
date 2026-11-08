const express = require("express");
const { query } = require("../db");
const { requireAuth } = require("../auth");
const { wrap, toId } = require("../util");

const router = express.Router();
router.use(requireAuth);

const CATEGORIES = ["Seed", "Fertiliser", "Pesticide", "Labour", "Water", "Transport", "Other"];
const UNITS = ["kg", "bags", "tonnes", "baskets"];
const MAX_MONEY = 1e12;

const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const today = () => new Date().toISOString().slice(0, 10);

async function ownedCrop(cropId, userId) {
  const id = toId(cropId);
  if (!id) return null;
  const rows = await query(
    `SELECT c.id FROM crops c JOIN farms f ON f.id = c.farm_id
     WHERE c.id = $1 AND f.user_id = $2`,
    [id, userId]
  );
  return rows[0] || null;
}

function money(value, { allowZero = false } = {}) {
  if (value === "" || value === null || value === undefined) return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n > MAX_MONEY) return null;
  if (n < 0 || (n === 0 && !allowZero)) return null;
  return Math.round(n * 100) / 100;
}

router.get(
  "/crops/:cropId/logbook",
  wrap(async (req, res) => {
    const crop = await ownedCrop(req.params.cropId, req.userId);
    if (!crop) return res.status(404).json({ error: "Crop not found" });

    const [expenses, harvests, byCategory, harvestTotals] = await Promise.all([
      query(
        `SELECT id, category, amount, note, spent_on FROM expenses
         WHERE crop_id = $1 ORDER BY spent_on DESC, id DESC`,
        [crop.id]
      ),
      query(
        `SELECT id, quantity, unit, revenue, note, harvested_on FROM harvests
         WHERE crop_id = $1 ORDER BY harvested_on DESC, id DESC`,
        [crop.id]
      ),
      query(
        `SELECT category, SUM(amount)::float8 AS total FROM expenses
         WHERE crop_id = $1 GROUP BY category ORDER BY total DESC`,
        [crop.id]
      ),
      query(
        `SELECT unit, SUM(quantity)::float8 AS total FROM harvests
         WHERE crop_id = $1 GROUP BY unit ORDER BY unit`,
        [crop.id]
      ),
    ]);

    const spent = expenses.reduce((s, e) => s + e.amount, 0);
    const revenue = harvests.reduce((s, h) => s + h.revenue, 0);
    res.json({
      expenses,
      harvests,
      totals: { spent, revenue, profit: revenue - spent },
      byCategory,
      harvestTotals,
      categories: CATEGORIES,
      units: UNITS,
    });
  })
);

router.post(
  "/crops/:cropId/expenses",
  wrap(async (req, res) => {
    const crop = await ownedCrop(req.params.cropId, req.userId);
    if (!crop) return res.status(404).json({ error: "Crop not found" });

    const { category, amount, note, spent_on } = req.body || {};
    if (!CATEGORIES.includes(category)) {
      return res.status(400).json({ error: "Pick a cost category" });
    }
    const value = money(amount);
    if (value === null) {
      return res.status(400).json({ error: "Enter the amount spent as a number above 0" });
    }
    const rows = await query(
      `INSERT INTO expenses (crop_id, category, amount, note, spent_on)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, category, amount, note, spent_on`,
      [crop.id, category, value, note ? String(note).trim().slice(0, 200) : null, isDate(spent_on) ? spent_on : today()]
    );
    res.status(201).json({ expense: rows[0] });
  })
);

router.delete(
  "/expenses/:id",
  wrap(async (req, res) => {
    const id = toId(req.params.id);
    const rows = id
      ? await query(
          `DELETE FROM expenses WHERE id = $1 AND crop_id IN (
             SELECT c.id FROM crops c JOIN farms f ON f.id = c.farm_id WHERE f.user_id = $2
           ) RETURNING id`,
          [id, req.userId]
        )
      : [];
    if (!rows.length) return res.status(404).json({ error: "Cost not found" });
    res.json({ ok: true });
  })
);

router.post(
  "/crops/:cropId/harvests",
  wrap(async (req, res) => {
    const crop = await ownedCrop(req.params.cropId, req.userId);
    if (!crop) return res.status(404).json({ error: "Crop not found" });

    const { quantity, unit, revenue, note, harvested_on } = req.body || {};
    const qty = money(quantity);
    if (qty === null) {
      return res.status(400).json({ error: "Enter the harvest amount as a number above 0" });
    }
    if (!UNITS.includes(unit)) {
      return res.status(400).json({ error: "Pick a unit (kg, bags, tonnes or baskets)" });
    }
    const sales = money(revenue, { allowZero: true });
    if (revenue !== "" && revenue !== undefined && revenue !== null && sales === null) {
      return res.status(400).json({ error: "Sales must be a number, or leave it empty" });
    }
    const rows = await query(
      `INSERT INTO harvests (crop_id, quantity, unit, revenue, note, harvested_on)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, quantity, unit, revenue, note, harvested_on`,
      [
        crop.id,
        qty,
        unit,
        sales || 0,
        note ? String(note).trim().slice(0, 200) : null,
        isDate(harvested_on) ? harvested_on : today(),
      ]
    );
    res.status(201).json({ harvest: rows[0] });
  })
);

router.delete(
  "/harvests/:id",
  wrap(async (req, res) => {
    const id = toId(req.params.id);
    const rows = id
      ? await query(
          `DELETE FROM harvests WHERE id = $1 AND crop_id IN (
             SELECT c.id FROM crops c JOIN farms f ON f.id = c.farm_id WHERE f.user_id = $2
           ) RETURNING id`,
          [id, req.userId]
        )
      : [];
    if (!rows.length) return res.status(404).json({ error: "Harvest not found" });
    res.json({ ok: true });
  })
);

module.exports = router;
