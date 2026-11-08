const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { query } = require("./db");
const { wrap } = require("./util");
const { isValidLanguage } = require("./languages");

const router = express.Router();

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
         VALUES ($1, $2, $3, $4) RETURNING id, name, email, language`,
        [String(name).trim(), String(email).trim().toLowerCase(), hash, lang]
      );
    } catch (err) {
      if (err.code === "23505") {
        return res.status(409).json({ error: "That email is already registered" });
      }
      throw err;
    }
    const user = rows[0];
    res.status(201).json({ token: sign(user), user });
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
    const user = { id: row.id, name: row.name, email: row.email, language: row.language };
    res.json({ token: sign(user), user });
  })
);

router.get(
  "/me",
  requireAuth,
  wrap(async (req, res) => {
    const rows = await query("SELECT id, name, email, language FROM users WHERE id = $1", [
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

module.exports = { router, requireAuth };
