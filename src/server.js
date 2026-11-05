require("dotenv").config();
const express = require("express");
const path = require("path");

if (!process.env.JWT_SECRET) {
  console.error("JWT_SECRET is not set. Copy .env.example to .env and fill it in.");
  process.exit(1);
}

const { router: authRouter } = require("./auth");
const farmsRouter = require("./routes/farms");
const diagnoseRouter = require("./routes/diagnose");

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "..", "public")));

app.use("/api/auth", authRouter);
app.use("/api", farmsRouter);
app.use("/api", diagnoseRouter);

app.get("/api/health", (req, res) => res.json({ ok: true }));

// Error handler (covers multer errors such as oversized files)
app.use((err, req, res, next) => {
  if (err.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({ error: "Photo is too large (max 8 MB)" });
  }
  console.error(err.message);
  res.status(400).json({ error: err.message || "Something went wrong" });
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`AgriLens running on http://localhost:${port}`));
