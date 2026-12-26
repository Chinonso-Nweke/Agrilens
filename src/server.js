require("dotenv").config();
const express = require("express");
const path = require("path");

for (const key of ["JWT_SECRET", "DATABASE_URL"]) {
  if (!process.env[key]) {
    console.error(`${key} is not set. Copy .env.example to .env and fill it in.`);
    process.exit(1);
  }
}

const { init } = require("./db");
const { router: authRouter } = require("./auth");
const farmsRouter = require("./routes/farms");
const diagnoseRouter = require("./routes/diagnose");
const logbookRouter = require("./routes/logbook");
const insightsRouter = require("./routes/insights");
const tasksRouter = require("./routes/tasks");
const dashboardRouter = require("./routes/dashboard");
const { rateLimit } = require("./rateLimit");

const app = express();
// Render and similar hosts sit behind a proxy, so trust it to get each visitor's real IP.
app.set("trust proxy", 1);

// The Android app loads its screens from the phone itself, so its requests come from another origin.
const APP_ORIGINS = new Set(["https://localhost", "http://localhost", "capacitor://localhost", "ionic://localhost"]);
app.use("/api", (req, res, next) => {
  const origin = req.headers.origin;
  // The Vercel copy of the website lives at agrilens*.vercel.app. No cookies are used, so this only lets those pages call the API.
  const vercelSite = /^https:\/\/agrilens[a-z0-9-]*\.vercel\.app$/.test(origin || "");
  if (origin && (APP_ORIGINS.has(origin) || vercelSite || (process.env.EXTRA_ORIGINS || "").split(",").includes(origin))) {
    res.set("Access-Control-Allow-Origin", origin);
    res.set("Vary", "Origin");
    res.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
    res.set("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
    res.set("Access-Control-Max-Age", "86400");
    if (req.method === "OPTIONS") return res.sendStatus(204);
  }
  next();
});
app.use(express.json());
app.use(express.static(path.join(__dirname, "..", "public")));

// Slow down password guessing and mass sign-ups from one address.
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30 });
app.use("/api/auth/login", authLimiter);
app.use("/api/auth/register", authLimiter);
app.use("/api/auth/reset", rateLimit({ windowMs: 15 * 60 * 1000, max: 8 }));
app.use("/api/auth/recovery-code", rateLimit({ windowMs: 15 * 60 * 1000, max: 10 }));

// Health page comes before the /api routers, which all require sign-in
app.get("/api/health", (req, res) => res.json({ ok: true }));

app.use("/api/auth", authRouter);
app.use("/api", farmsRouter);
app.use("/api", diagnoseRouter);
app.use("/api", logbookRouter);
app.use("/api", insightsRouter);
app.use("/api", tasksRouter);
app.use("/api", dashboardRouter);

// Error handler (covers upload errors such as oversized files)
app.use((err, req, res, next) => {
  if (err.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({ error: "Photo is too large (max 8 MB)" });
  }
  if (err.status === 400 || err.name === "MulterError") {
    return res.status(400).json({ error: err.message });
  }
  console.error("Server error:", err.message);
  res.status(500).json({ error: "Something went wrong on the server" });
});

const port = process.env.PORT || 3000;
// Render's free plan sleeps after 15 minutes without inbound traffic.
// When running on Render, visit our own public health page every
// 10 minutes so the service stays awake (GitHub's scheduled ping is
// kept as a backup, but GitHub runs it only a few times a day).
function startKeepAwake() {
  const base = process.env.RENDER_EXTERNAL_URL;
  if (!base) return;
  const ping = () =>
    fetch(`${base}/api/health`, { signal: AbortSignal.timeout(30000) }).catch((err) =>
      console.warn("Keep-awake ping failed:", err.message)
    );
  setTimeout(ping, 60 * 1000);
  setInterval(ping, 10 * 60 * 1000);
}

init()
  .then(() =>
    app.listen(port, () => {
      console.log(`AgriLens running on http://localhost:${port}`);
      startKeepAwake();
    })
  )
  .catch((err) => {
    console.error("Could not connect to the database:", err.message);
    process.exit(1);
  });
