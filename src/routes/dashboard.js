const express = require("express");
const { query } = require("../db");
const { requireAuth } = require("../auth");
const { wrap, toId } = require("../util");
const { getForecast, assessRisks } = require("../weather");
const { nearbyOutbreaks } = require("../outbreaks");
const { isDate, todayOf } = require("./tasks");

const router = express.Router();
router.use(requireAuth);

// Last N calendar months as "YYYY-MM", oldest first.
function lastMonths(n, today) {
  const [y, m] = today.split("-").map(Number);
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    out.push(d.toISOString().slice(0, 7));
  }
  return out;
}

// Monday of the week containing the date, as YYYY-MM-DD.
function weekStart(iso) {
  const d = new Date(iso + "T00:00:00Z");
  const back = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - back);
  return d.toISOString().slice(0, 10);
}

router.get(
  "/farms/:id/outbreaks",
  wrap(async (req, res) => {
    const id = toId(req.params.id);
    const rows = id ? await query("SELECT latitude, longitude FROM farms WHERE id = $1 AND user_id = $2", [id, req.userId]) : [];
    if (!rows.length) return res.status(404).json({ error: "Farm not found" });
    const outbreaks = await nearbyOutbreaks(req.userId, rows[0].latitude, rows[0].longitude);
    res.json({ outbreaks, located: rows[0].latitude != null });
  })
);

router.get(
  "/dashboard",
  wrap(async (req, res) => {
    const today = todayOf(req);
    const months = lastMonths(6, today);
    const since = months[0] + "-01";

    const [farms, crops, tasks, expenses, harvests, checks] = await Promise.all([
      query("SELECT id, name, location, latitude, longitude FROM farms WHERE user_id = $1 ORDER BY created_at", [req.userId]),
      query(
        `SELECT c.id, c.name, c.farm_id, f.name AS farm_name,
           (SELECT d.severity FROM diagnoses d WHERE d.crop_id = c.id ORDER BY d.created_at DESC LIMIT 1) AS last_severity,
           (SELECT d.condition_name FROM diagnoses d WHERE d.crop_id = c.id ORDER BY d.created_at DESC LIMIT 1) AS last_condition,
           (SELECT d.created_at FROM diagnoses d WHERE d.crop_id = c.id ORDER BY d.created_at DESC LIMIT 1) AS last_check_at,
           (SELECT COALESCE(SUM(e.amount), 0) FROM expenses e WHERE e.crop_id = c.id)::float8 AS spent,
           (SELECT COALESCE(SUM(h.revenue), 0) FROM harvests h WHERE h.crop_id = c.id)::float8 AS revenue
         FROM crops c JOIN farms f ON f.id = c.farm_id WHERE f.user_id = $1`,
        [req.userId]
      ),
      query(
        `SELECT t.id, t.crop_id, t.title, t.due_on, c.name AS crop_name, f.id AS farm_id, f.name AS farm_name
         FROM tasks t JOIN crops c ON c.id = t.crop_id JOIN farms f ON f.id = c.farm_id
         WHERE f.user_id = $1 AND t.done_at IS NULL ORDER BY t.due_on, t.id`,
        [req.userId]
      ),
      query(
        `SELECT e.category, e.amount, e.spent_on FROM expenses e JOIN crops c ON c.id = e.crop_id
         JOIN farms f ON f.id = c.farm_id WHERE f.user_id = $1 AND e.spent_on >= $2`,
        [req.userId, since]
      ),
      query(
        `SELECT h.revenue, h.harvested_on FROM harvests h JOIN crops c ON c.id = h.crop_id
         JOIN farms f ON f.id = c.farm_id WHERE f.user_id = $1 AND h.harvested_on >= $2`,
        [req.userId, since]
      ),
      query(
        `SELECT d.severity, d.created_at FROM diagnoses d JOIN crops c ON c.id = d.crop_id
         JOIN farms f ON f.id = c.farm_id WHERE f.user_id = $1 AND d.created_at > now() - interval '8 weeks'`,
        [req.userId]
      ),
    ]);

    // Money by month, and spending by category over the same months.
    const cash = months.map((m) => ({ month: m, spent: 0, revenue: 0 }));
    const byMonth = Object.fromEntries(cash.map((c) => [c.month, c]));
    const categories = {};
    for (const e of expenses) {
      const row = byMonth[String(e.spent_on).slice(0, 7)];
      if (row) {
        row.spent += e.amount;
        categories[e.category] = (categories[e.category] || 0) + e.amount;
      }
    }
    for (const h of harvests) {
      const row = byMonth[String(h.harvested_on).slice(0, 7)];
      if (row) row.revenue += h.revenue;
    }

    // Checks per week (last 8 weeks) split by how serious the finding was.
    const weeks = [];
    const start = weekStart(today);
    for (let i = 7; i >= 0; i--) {
      const d = new Date(start + "T00:00:00Z");
      d.setUTCDate(d.getUTCDate() - i * 7);
      weeks.push({ week: d.toISOString().slice(0, 10), none: 0, mild: 0, moderate: 0, severe: 0 });
    }
    const byWeek = Object.fromEntries(weeks.map((w) => [w.week, w]));
    for (const c of checks) {
      const w = byWeek[weekStart(new Date(c.created_at).toISOString().slice(0, 10))];
      if (w && w[c.severity] !== undefined) w[c.severity] += 1;
    }

    // Things that need attention now.
    const dayMs = 86400000;
    const recheck = crops
      .filter((c) => c.last_severity && c.last_severity !== "none" && c.last_check_at &&
        Date.now() - new Date(c.last_check_at).getTime() >= 7 * dayMs)
      .map((c) => ({ crop_id: c.id, crop: c.name, farm: c.farm_name, condition: c.last_condition,
        days: Math.floor((Date.now() - new Date(c.last_check_at).getTime()) / dayMs) }));

    const located = farms.filter((f) => f.latitude != null).slice(0, 6);
    const [weather, outbreaks] = await Promise.all([
      Promise.all(
        located.map(async (f) => {
          try {
            const fc = await getForecast(f.latitude, f.longitude);
            const alerts = assessRisks(fc.upcoming, fc.past).filter((a) => a.level !== "ok");
            return alerts.length ? { farm_id: f.id, farm: f.name, alerts: alerts.map((a) => ({ level: a.level, title: a.title })) } : null;
          } catch {
            return null;
          }
        })
      ),
      Promise.all(
        located.map(async (f) => {
          const list = await nearbyOutbreaks(req.userId, f.latitude, f.longitude).catch(() => []);
          return list.map((o) => ({ ...o, farm_id: f.id, farm: f.name }));
        })
      ),
    ]);

    const spent = crops.reduce((s, c) => s + c.spent, 0);
    const revenue = crops.reduce((s, c) => s + c.revenue, 0);
    res.json({
      today,
      totals: {
        farms: farms.length,
        crops: crops.length,
        spent,
        revenue,
        profit: revenue - spent,
        open_tasks: tasks.length,
        overdue: tasks.filter((t) => t.due_on < today).length,
      },
      tasks: tasks.filter((t) => t.due_on <= today).slice(0, 8),
      upcoming_tasks: tasks.filter((t) => t.due_on > today).slice(0, 4),
      recheck,
      weather: weather.filter(Boolean),
      outbreaks: outbreaks.flat().slice(0, 6),
      cash,
      categories: Object.entries(categories).map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount),
      crop_profit: crops
        .filter((c) => c.spent || c.revenue)
        .map((c) => ({ crop_id: c.id, crop: c.name, farm: c.farm_name, profit: c.revenue - c.spent }))
        .sort((a, b) => b.profit - a.profit)
        .slice(0, 8),
      weeks,
    });
  })
);

module.exports = router;
module.exports.lastMonths = lastMonths;
module.exports.weekStart = weekStart;
