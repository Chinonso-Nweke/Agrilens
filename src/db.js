const { Pool } = require("pg");

function buildConfig() {
  const raw = process.env.DATABASE_URL;
  if (!raw) return null;
  const url = new URL(raw);
  const isLocal = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  // We set SSL ourselves below, so remove the URL options that would override it.
  url.searchParams.delete("sslmode");
  url.searchParams.delete("channel_binding");
  return {
    connectionString: url.toString(),
    // Hosted databases (Neon, Supabase) need SSL. The connection is still encrypted.
    ssl: isLocal ? false : { rejectUnauthorized: false },
    max: 5,
  };
}

const config = buildConfig();
const pool = config ? new Pool(config) : null;
if (pool) {
  pool.on("error", (err) => console.error("Database connection error:", err.message));
}

function query(text, params) {
  if (!pool) throw new Error("DATABASE_URL is not set");
  return pool.query(text, params).then((r) => r.rows);
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'en',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS farms (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    location TEXT,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    size_hectares DOUBLE PRECISION,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS crops (
    id SERIAL PRIMARY KEY,
    farm_id INTEGER NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    variety TEXT,
    planted_on TEXT,
    expected_harvest TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS diagnoses (
    id SERIAL PRIMARY KEY,
    crop_id INTEGER NOT NULL REFERENCES crops(id) ON DELETE CASCADE,
    image BYTEA NOT NULL,
    image_type TEXT NOT NULL,
    condition_name TEXT,
    confidence TEXT,
    severity TEXT,
    summary TEXT,
    treatment TEXT,
    prevention TEXT,
    language TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  ALTER TABLE diagnoses ADD COLUMN IF NOT EXISTS progress TEXT;
  ALTER TABLE diagnoses ADD COLUMN IF NOT EXISTS progress_note TEXT;
  ALTER TABLE diagnoses ADD COLUMN IF NOT EXISTS alternatives TEXT;
  ALTER TABLE diagnoses ADD COLUMN IF NOT EXISTS spreads BOOLEAN;

  -- Whether a person's confirmed cases may be counted (anonymously) in nearby farmers' outbreak alerts.
  ALTER TABLE users ADD COLUMN IF NOT EXISTS share_signals BOOLEAN NOT NULL DEFAULT TRUE;

  -- Hashed one-time recovery code, used to set a new password when it is forgotten (no email service needed).
  ALTER TABLE users ADD COLUMN IF NOT EXISTS recovery_hash TEXT;

  -- Follow-up jobs: created from a diagnosis's treatment plan, or added by the farmer.
  CREATE TABLE IF NOT EXISTS tasks (
    id SERIAL PRIMARY KEY,
    crop_id INTEGER NOT NULL REFERENCES crops(id) ON DELETE CASCADE,
    diagnosis_id INTEGER REFERENCES diagnoses(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    due_on TEXT NOT NULL,
    done_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS idx_tasks_crop ON tasks(crop_id);

  CREATE TABLE IF NOT EXISTS expenses (
    id SERIAL PRIMARY KEY,
    crop_id INTEGER NOT NULL REFERENCES crops(id) ON DELETE CASCADE,
    category TEXT NOT NULL,
    amount DOUBLE PRECISION NOT NULL,
    note TEXT,
    spent_on TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS harvests (
    id SERIAL PRIMARY KEY,
    crop_id INTEGER NOT NULL REFERENCES crops(id) ON DELETE CASCADE,
    quantity DOUBLE PRECISION NOT NULL,
    unit TEXT NOT NULL,
    revenue DOUBLE PRECISION NOT NULL DEFAULT 0,
    note TEXT,
    harvested_on TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  -- One row per AI check attempt, used for the daily limit. Kept separate from diagnoses
  -- so that deleting a crop or a failed attempt cannot be used to get around the limit.
  CREATE TABLE IF NOT EXISTS usage_events (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE INDEX IF NOT EXISTS idx_usage_user_time ON usage_events(user_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_expenses_crop ON expenses(crop_id);
  CREATE INDEX IF NOT EXISTS idx_harvests_crop ON harvests(crop_id);
  CREATE INDEX IF NOT EXISTS idx_farms_user ON farms(user_id);
  CREATE INDEX IF NOT EXISTS idx_crops_farm ON crops(farm_id);
  CREATE INDEX IF NOT EXISTS idx_diagnoses_crop ON diagnoses(crop_id);
`;

async function init() {
  if (!pool) throw new Error("DATABASE_URL is not set");
  await pool.query(SCHEMA);
}

module.exports = { query, init };
