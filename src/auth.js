const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const { query } = require("./db");
const { wrap } = require("./util");
const { isValidLanguage } = require("./languages");

const router = express.Router();

// Recovery codes: 16 characters from an alphabet without look-alikes (about 80 bits), shown as XXXX-XXXX-XXXX-XXXX.
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function newRecoveryCode() {
  let raw = "";
  for (let i = 0; i < 16; i++) raw += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  return raw.match(/.{4}/g).join("-");
}
function normaliseCode(code) {
  return String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}
// Stores a fresh code (only its hash) and returns the readable code to show once.
async function issueRecoveryCode(userId) {
  const code = newRecoveryCode();
  const hash = await bcrypt.hash(normaliseCode(code), 10);
  await query("UPDATE users SET recovery_hash = $1 WHERE id = $2", [hash, userId]);
  return code;
}
// Used to keep the "wrong email or code" answer the same speed whether or not the account exists.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-code", 10);

function sign(user) {
  return jwt.sign({ id: user.id }, process.env.JWT_SECRET, { expiresIn: "7d" });
}

const requireAuth = wrap(async (req, res, next) => {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Sign in required" });

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ error: "Session expired, please sign in again" });
  }

  // The account may be gone while the token is still valid, so check it exists.
  const rows = await query("SELECT id FROM users WHERE id = $1", [payload.id]);
  if (!rows.length) {
    return res.status(401).json({ error: "Account not found, please sign in again" });
  }
  req.userId = payload.id;
  next();
});

router.post(
  "/register",
  wrap(async (req, res) => {
    const { name, email, password, language } = req.body || {};
    if (!name || !email || !password) {
      return res.status(400).json({ error: "Name, email and password are required" });
    }
    if (String(password).length < 8) {
      return res.status(400).json({ error: "Password must be at least 8 characters" });
    }
    const lang = isValidLanguage(language) ? language : "en";
    const hash = await bcrypt.hash(String(password), 10);

    let rows;
    try {
      rows = await query(
        `INSERT INTO users (name, email, password_hash, language)
         VALUES ($1, $2, $3, $4) RETURNING id, name, email, language, share_signals`,
        [String(name).trim(), String(email).trim().toLowerCase(), hash, lang]
      );
    } catch (err) {
      if (err.code === "23505") {
        return res.status(409).json({ error: "That email is already registered" });
      }
      throw err;
    }
    const user = rows[0];
    const recovery_code = await issueRecoveryCode(user.id);
    res.status(201).json({ token: sign(user), user, recovery_code });
  })
);

router.post(
  "/login",
  wrap(async (req, res) => {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required" });
    }
    const rows = await query("SELECT * FROM users WHERE email = $1", [
      String(email).trim().toLowerCase(),
    ]);
    const row = rows[0];
    if (!row || !(await bcrypt.compare(String(password), row.password_hash))) {
      return res.status(401).json({ error: "Wrong email or password" });
    }
    const user = { id: row.id, name: row.name, email: row.email, language: row.language, share_signals: row.share_signals };
    res.json({ token: sign(user), user });
  })
);

// Forgot password: email + recovery code + new password. The code works once, then a new one is issued.
router.post(
  "/reset",
  wrap(async (req, res) => {
    const { email, code, password } = req.body || {};
    if (!email || !code || !password) {
      return res.status(400).json({ error: "Email, recovery code and a new password are required" });
    }
    if (String(password).length < 8) {
      return res.status(400).json({ error: "Password must be at least 8 characters" });
    }
    const rows = await query("SELECT * FROM users WHERE email = $1", [String(email).trim().toLowerCase()]);
    const row = rows[0];
    const ok = await bcrypt.compare(normaliseCode(code), (row && row.recovery_hash) || DUMMY_HASH);
    if (!row || !row.recovery_hash || !ok) {
      return res.status(401).json({ error: "That email and recovery code do not match" });
    }
    const hash = await bcrypt.hash(String(password), 10);
    await query("UPDATE users SET password_hash = $1 WHERE id = $2", [hash, row.id]);
    const recovery_code = await issueRecoveryCode(row.id);
    const user = { id: row.id, name: row.name, email: row.email, language: row.language, share_signals: row.share_signals };
    res.json({ token: sign(user), user, recovery_code });
  })
);

// Make a new recovery code (the old one stops working). Needs the current password.
router.post(
  "/recovery-code",
  requireAuth,
  wrap(async (req, res) => {
    const { password } = req.body || {};
    const rows = await query("SELECT password_hash FROM users WHERE id = $1", [req.userId]);
    if (!password || !rows[0] || !(await bcrypt.compare(String(password), rows[0].password_hash))) {
      return res.status(401).json({ error: "Wrong password" });
    }
    res.json({ recovery_code: await issueRecoveryCode(req.userId) });
  })
);

router.get(
  "/me",
  requireAuth,
  wrap(async (req, res) => {
    const rows = await query("SELECT id, name, email, language, share_signals, (recovery_hash IS NOT NULL) AS has_recovery FROM users WHERE id = $1", [
      req.userId,
    ]);
    if (!rows.length) return res.status(404).json({ error: "User not found" });
    res.json({ user: rows[0] });
  })
);

router.patch(
  "/language",
  requireAuth,
  wrap(async (req, res) => {
    const { language } = req.body || {};
    if (!isValidLanguage(language)) {
      return res.status(400).json({ error: "Unsupported language" });
    }
    await query("UPDATE users SET language = $1 WHERE id = $2", [language, req.userId]);
    res.json({ language });
  })
);

// Opt in or out of adding your cases (anonymously) to nearby farmers' outbreak alerts.
router.patch(
  "/signals",
  requireAuth,
  wrap(async (req, res) => {
    const share = Boolean((req.body || {}).share);
    await query("UPDATE users SET share_signals = $1 WHERE id = $2", [share, req.userId]);
    res.json({ share_signals: share });
  })
);

// Everything stored about the signed-in user, as JSON (photos are left out because of their size).
router.get(
  "/export",
  requireAuth,
  wrap(async (req, res) => {
    const [users, farms, crops, expenses, harvests, diagnoses, tasks] = await Promise.all([
      query("SELECT id, name, email, language, share_signals, created_at FROM users WHERE id = $1", [req.userId]),
      query("SELECT * FROM farms WHERE user_id = $1 ORDER BY id", [req.userId]),
      query(
        `SELECT c.* FROM crops c JOIN farms f ON f.id = c.farm_id
         WHERE f.user_id = $1 ORDER BY c.id`,
        [req.userId]
      ),
      query(
        `SELECT e.* FROM expenses e JOIN crops c ON c.id = e.crop_id JOIN farms f ON f.id = c.farm_id
         WHERE f.user_id = $1 ORDER BY e.id`,
        [req.userId]
      ),
      query(
        `SELECT h.* FROM harvests h JOIN crops c ON c.id = h.crop_id JOIN farms f ON f.id = c.farm_id
         WHERE f.user_id = $1 ORDER BY h.id`,
        [req.userId]
      ),
      query(
        `SELECT d.id, d.crop_id, d.condition_name AS condition, d.confidence, d.severity, d.summary,
                d.treatment, d.prevention, d.language, d.progress, d.progress_note, d.created_at
         FROM diagnoses d JOIN crops c ON c.id = d.crop_id JOIN farms f ON f.id = c.farm_id
         WHERE f.user_id = $1 ORDER BY d.id`,
        [req.userId]
      ),
      query(
        `SELECT t.id, t.crop_id, t.title, t.due_on, t.done_at FROM tasks t
         JOIN crops c ON c.id = t.crop_id JOIN farms f ON f.id = c.farm_id
         WHERE f.user_id = $1 ORDER BY t.id`,
        [req.userId]
      ),
    ]);
    res.json({
      exported_at: new Date().toISOString(),
      account: users[0],
      farms,
      crops,
      expenses,
      harvests,
      diagnoses,
      tasks,
      note: "Leaf photos are not included in this file.",
    });
  })
);

// Permanently deletes the account and everything that belongs to it.
router.delete(
  "/account",
  requireAuth,
  wrap(async (req, res) => {
    const { password } = req.body || {};
    const rows = await query("SELECT password_hash FROM users WHERE id = $1", [req.userId]);
    // 403, not 401, so a wrong password does not sign the person out in the app.
    if (!rows.length || !password || !(await bcrypt.compare(String(password), rows[0].password_hash))) {
      return res.status(403).json({ error: "That password is not correct" });
    }
    await query("DELETE FROM users WHERE id = $1", [req.userId]); // cascades to all their data
    res.json({ ok: true });
  })
);

module.exports = { router, requireAuth };
