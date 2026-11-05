const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const db = require("./db");

const router = express.Router();

function sign(user) {
  return jwt.sign({ id: user.id }, process.env.JWT_SECRET, { expiresIn: "7d" });
}

function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Sign in required" });
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    // The account may be gone (e.g. database reset on a free host) while the token is still valid.
    const exists = db.prepare("SELECT id FROM users WHERE id = ?").get(payload.id);
    if (!exists) return res.status(401).json({ error: "Account not found, please sign in again" });
    req.userId = payload.id;
    next();
  } catch {
    res.status(401).json({ error: "Session expired, please sign in again" });
  }
}

router.post("/register", (req, res) => {
  const { name, email, password } = req.body || {};
  if (!name || !email || !password) {
    return res.status(400).json({ error: "Name, email and password are required" });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: "Password must be at least 8 characters" });
  }
  const normalized = String(email).trim().toLowerCase();
  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(normalized);
  if (existing) return res.status(409).json({ error: "That email is already registered" });

  const hash = bcrypt.hashSync(password, 10);
  const info = db
    .prepare("INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)")
    .run(String(name).trim(), normalized, hash);
  const user = { id: info.lastInsertRowid, name: String(name).trim(), email: normalized };
  res.status(201).json({ token: sign(user), user });
});

router.post("/login", (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required" });
  }
  const row = db
    .prepare("SELECT * FROM users WHERE email = ?")
    .get(String(email).trim().toLowerCase());
  if (!row || !bcrypt.compareSync(password, row.password_hash)) {
    return res.status(401).json({ error: "Wrong email or password" });
  }
  const user = { id: row.id, name: row.name, email: row.email };
  res.json({ token: sign(user), user });
});

router.get("/me", requireAuth, (req, res) => {
  const user = db.prepare("SELECT id, name, email FROM users WHERE id = ?").get(req.userId);
  if (!user) return res.status(404).json({ error: "User not found" });
  res.json({ user });
});

module.exports = { router, requireAuth };