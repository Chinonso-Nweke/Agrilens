const express = require("express");
const { query } = require("../db");
const { requireAuth } = require("../auth");
const { wrap, toId } = require("../util");

const router = express.Router();
router.use(requireAuth);

const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + "T00:00:00Z"));
const todayOf = (req) => (isDate(req.query.today) ? req.query.today : new Date().toISOString().slice(0, 10));

async function ownedCrop(cropId, userId) {
  const id = toId(cropId);
  if (!id) return null;
  const rows = await query(
    `SELECT c.id FROM crops c JOIN farms f ON f.id = c.farm_id WHERE c.id = $1 AND f.user_id = $2`,
    [id, userId]
  );
  return rows[0] || null;
}

const SELECT = `SELECT t.id, t.crop_id, t.diagnosis_id, t.title, t.due_on, t.done_at, c.name AS crop_name,
                       f.id AS farm_id, f.name AS farm_name
                FROM tasks t JOIN crops c ON c.id = t.crop_id JOIN farms f ON f.id = c.farm_id`;

// Open and recently finished jobs for one crop.
router.get(
  "/crops/:cropId/tasks",
  wrap(async (req, res) => {
    const crop = await ownedCrop(req.params.cropId, req.userId);
    if (!crop) return res.status(404).json({ error: "Crop not found" });
    const tasks = await query(
      `${SELECT} WHERE t.crop_id = $1 AND f.user_id = $2
         AND (t.done_at IS NULL OR t.done_at > now() - interval '7 days')
       ORDER BY (t.done_at IS NOT NULL), t.due_on, t.id`,
      [crop.id, req.userId]
    );
    res.json({ tasks, today: todayOf(req) });
  })
);

router.post(
  "/crops/:cropId/tasks",
  wrap(async (req, res) => {
    const crop = await ownedCrop(req.params.cropId, req.userId);
    if (!crop) return res.status(404).json({ error: "Crop not found" });
    const title = String((req.body || {}).title || "").trim().slice(0, 200);
    const due = (req.body || {}).due_on;
    if (!title) return res.status(400).json({ error: "Describe the job" });
    if (!isDate(due)) return res.status(400).json({ error: "Pick a due date" });
    const rows = await query("INSERT INTO tasks (crop_id, title, due_on) VALUES ($1, $2, $3) RETURNING id", [crop.id, title, due]);
    const task = (await query(`${SELECT} WHERE t.id = $1`, [rows[0].id]))[0];
    res.status(201).json({ task });
  })
);

// Tick a job off, or put it back.
router.patch(
  "/tasks/:id",
  wrap(async (req, res) => {
    const id = toId(req.params.id);
    const done = Boolean((req.body || {}).done);
    const rows = id
      ? await query(
          `UPDATE tasks SET done_at = ${done ? "now()" : "NULL"} WHERE id = $1
           AND crop_id IN (SELECT c.id FROM crops c JOIN farms f ON f.id = c.farm_id WHERE f.user_id = $2)
           RETURNING id`,
          [id, req.userId]
        )
      : [];
    if (!rows.length) return res.status(404).json({ error: "Job not found" });
    res.json({ task: (await query(`${SELECT} WHERE t.id = $1`, [id]))[0] });
  })
);

router.delete(
  "/tasks/:id",
  wrap(async (req, res) => {
    const id = toId(req.params.id);
    const rows = id
      ? await query(
          `DELETE FROM tasks WHERE id = $1
           AND crop_id IN (SELECT c.id FROM crops c JOIN farms f ON f.id = c.farm_id WHERE f.user_id = $2)
           RETURNING id`,
          [id, req.userId]
        )
      : [];
    if (!rows.length) return res.status(404).json({ error: "Job not found" });
    res.json({ ok: true });
  })
);

module.exports = router;
module.exports.isDate = isDate;
module.exports.todayOf = todayOf;
