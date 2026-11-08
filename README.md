# AgriLens

Crop disease advisor with a farm and crop logbook. A farmer photographs a leaf, the backend sends it to a vision model, and the diagnosis (condition, severity, treatment, prevention) is saved against the crop it belongs to.

**Features**
- Leaf photo diagnosis with treatment and prevention advice
- Results in English, Nigerian Pidgin, Igbo, Hausa or Yoruba
- Weather-based disease alerts for each farm (fungal risk, heavy rain, heat, dry spells)
- Farm and crop logbook with a history of past checks
- Costs and harvest ledger per crop: spending by category, sales and profit (or loss), shown on the farm page too
- Follow-up checks: the new photo is compared with the previous one and marked improving, no change or getting worse, with a before/after view
- Re-check reminders for plants that were unwell at their last check
- Installable on a phone (PWA); the app opens offline and says clearly when data needs a connection
- Photos are compressed on the phone before upload to save mobile data
- Data and photos are stored in Postgres, so nothing is lost when the app redeploys

**Stack:** Node 20+, Express, Postgres (`pg`), JWT auth, multer, Anthropic API, Open-Meteo (weather, no key needed), plain HTML/CSS/JS frontend.

## 1. Get a free database

AgriLens needs a Postgres database. Neon has a free plan:

1. Sign up at neon.tech and create a project named `agrilens`.
2. On the project dashboard, click **Connect** and copy the connection string. It starts with `postgresql://`.
3. Keep it private. It contains your database password.

## 2. Run it

```bash
npm install
cp .env.example .env     # then fill in the four values below
npm run dev
```

In `.env`:

```
JWT_SECRET=...           # node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
ANTHROPIC_API_KEY=...    # from console.anthropic.com
ANTHROPIC_MODEL=claude-sonnet-5-5
DATABASE_URL=...         # the Neon connection string
```

Open http://localhost:3000. The tables are created automatically the first time the server starts.

## 3. Deploy on Render

Add the same four variables under **Environment** (plus `NODE_VERSION` = `22.12.0` if you like to pin Node). Build command `npm install`, start command `npm start`. The free plan still sleeps when idle, but your data now lives in Neon and survives restarts and redeploys.

## API

All routes except `/api/auth/*` need `Authorization: Bearer <token>`.

| Method | Route | Purpose |
|---|---|---|
| POST | `/api/auth/register` | Create account (optional `language`) |
| POST | `/api/auth/login` | Sign in |
| GET | `/api/auth/me` | Current user |
| PATCH | `/api/auth/language` | Change the language of results |
| GET / POST | `/api/farms` | List / add farms (location is geocoded) |
| DELETE | `/api/farms/:id` | Delete a farm |
| GET | `/api/farms/:id/weather` | 5-day forecast and disease-risk alerts |
| GET / POST | `/api/farms/:farmId/crops` | List / add crops |
| DELETE | `/api/crops/:id` | Delete a crop |
| POST | `/api/crops/:cropId/diagnose` | Upload `photo` (multipart), get a diagnosis |
| GET | `/api/crops/:cropId/diagnoses` | Diagnosis history for a crop |
| GET | `/api/diagnoses/:id/image` | The stored photo (owner only) |
| GET | `/api/crops/:cropId/logbook` | Costs, harvests, totals and spending by category |
| POST | `/api/crops/:cropId/expenses` | Add a cost (`category`, `amount`, optional `note`, `spent_on`) |
| DELETE | `/api/expenses/:id` | Delete a cost |
| POST | `/api/crops/:cropId/harvests` | Record a harvest (`quantity`, `unit`, optional `revenue`, `note`, `harvested_on`) |
| DELETE | `/api/harvests/:id` | Delete a harvest |

## Project layout

```
src/server.js          app setup
src/db.js              Postgres connection and schema
src/auth.js            register, login, language, JWT middleware
src/languages.js       supported result languages
src/weather.js         Open-Meteo calls and disease-risk rules
src/routes/farms.js    farms, crops, weather alerts
src/routes/diagnose.js photo upload, AI diagnosis and progress comparison
src/routes/logbook.js  costs and harvests
public/                frontend (index.html, app.js, styles.css)
public/sw.js           service worker (offline app shell; never caches /api data)
public/manifest.webmanifest and public/icons/   installable app files
```

## Install it on a phone

Open the live site in Chrome on Android and use the **Install AgriLens** button, or the browser menu's **Add to Home screen**. On iPhone, open it in Safari, tap Share, then **Add to Home Screen**.

## Ideas to extend it

- Ask-about-this-crop chat that knows the logbook, past checks and weather
- Cost-aware treatment advice with naira prices
- Market price tracker
- Extension officer view
