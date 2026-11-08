# AgriLens

Crop disease advisor with a farm and crop logbook. A farmer photographs a leaf, the backend sends it to a vision model, and the diagnosis (condition, severity, treatment, prevention) is saved against the crop it belongs to.

**Features**
- Leaf photo diagnosis with treatment and prevention advice
- Results in English, Nigerian Pidgin, Igbo, Hausa or Yoruba
- Weather-based disease alerts for each farm (fungal risk, heavy rain, heat, dry spells)
- Farm and crop logbook with a history of past checks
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

## Project layout

```
src/server.js          app setup
src/db.js              Postgres connection and schema
src/auth.js            register, login, language, JWT middleware
src/languages.js       supported result languages
src/weather.js         Open-Meteo calls and disease-risk rules
src/routes/farms.js    farms, crops, weather alerts
src/routes/diagnose.js photo upload and AI diagnosis
public/                frontend (index.html, app.js, styles.css)
```

## Ideas to extend it

- Follow-up reminders to re-check a plant after 7 days
- Costs, inputs and harvest tracking with profit per season
- Installable offline-friendly PWA
- Market price tracker
- Extension officer view
