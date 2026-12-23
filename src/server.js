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

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "..", "public")));

// Health page comes before the /api routers, which all require sign-in
app.get("/api/health", (req, res) => res.json({ ok: true }));

app.use("/api/auth", authRouter);
app.use("/api", farmsRouter);
app.use("/api", diagnoseRouter);
app.use("/api", logbookRouter);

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
init()
  .then(() => app.listen(port, () => console.log(`AgriLens running on http://localhost:${port}`)))
  .catch((err) => {
    console.error("Could not connect to the database:", err.message);
    process.exit(1);
  });
