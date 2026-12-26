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

Add the same four variables under **Environment** (plus `NODE_VERSION` = `22.12.0` if you like to pin Node). Build command `npm install`, start command `npm start`. Optional: `DAILY_CHECK_LIMIT` (default 10) caps AI checks per user per day so one person cannot use up your credit.

The free plan sleeps when idle and takes up to a minute to wake. Your data lives in Neon, so nothing is lost. To avoid the wait, point a free uptime monitor (for example UptimeRobot) at `https://YOUR-APP.onrender.com/api/health` every 5 minutes, or use a paid Render instance. The app also opens instantly from the phone's saved copy and shows a "waking up" message while it retries.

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
| GET | `/api/usage` | Checks used and left today |
| PATCH | `/api/crops/:id` | Set the planting date (`planted_on`) |
| GET | `/api/crops/:cropId/calendar` | Growth stage, tasks due and harvest window |
| GET | `/api/farms/:id/report` | Farm record: costs, harvests, profit, checks |
| GET | `/api/auth/export` | Download all your data as JSON |
| DELETE | `/api/auth/account` | Delete your account (needs `password`) |
| GET | `/api/health` | Health check (use for uptime monitors) |
| GET | `/api/dashboard?today=YYYY-MM-DD` | Today screen: jobs due, alerts, outbreaks, 6-month money, spend by category, crop profit, weekly checks |
| GET / POST | `/api/crops/:cropId/tasks` | A crop's jobs / add a job (`title`, `due_on`) |
| PATCH / DELETE | `/api/tasks/:id` | Tick a job off (`done: true/false`) / delete it |
| GET | `/api/farms/:id/outbreaks` | Anonymous disease reports from other farmers within 40 km (last 21 days) |
| PATCH | `/api/auth/signals` | Opt in or out of sharing your checks anonymously (`share`) |

## What is new in 1.5

- **Forgot password.** There is no email service, so each account gets a one-time recovery code (shown once at sign-up, stored only as a hash). On the sign-in screen, "Forgot password?" takes your email and recovery code and lets you set a new password; a fresh code is issued each time. Signed-in users can make a new code under Privacy and data (`POST /api/auth/recovery-code`). Accounts created before 1.5 have no code until they make one there.
- **Seven languages for the whole app**: English, Igbo, Pidgin, French, Spanish, Japanese and Dutch. Menus, buttons, messages, dates and the AI diagnosis all follow the chosen language, on the sign-in screen too. English is the key text; translations live in `scripts/i18n-src/<lang>.txt`. After adding text to the app, run `node scripts/build-i18n.js` (appends keys), add the lines to each language file, then `node scripts/build-i18n-langs.js` (checks nothing is missing and `{placeholders}` match). Igbo and Pidgin should be reviewed by native speakers.

## What is new in 1.4

- **Today screen**: jobs due, late jobs, weather and disease alerts, and charts for money (6 months), spending by category, profit by crop and leaf checks per week.
- **Treatment plan**: each diagnosis returns 1 to 4 dated jobs (including a re-check photo). They appear in the crop's plan and on the Today screen and can be ticked off. Farmers can add their own jobs.
- **Smarter diagnosis**: the AI also lists other possible causes, says whether the problem can spread, and is told the crop's growth stage and what nearby farmers have reported.
- **Outbreak watch**: anonymous, nearby (40 km, 3 weeks) disease reports from other users. A pattern shows only when at least 2 different farmers report it, only disease, crop and a distance band are shown, and people can switch sharing off in Privacy and data.

## Android app

The `mobile/` folder wraps AgriLens as a real Android app with Capacitor. The screens are bundled inside the app, so it opens instantly even while the free Render server is waking up. Data still comes from the server.

- **Get it:** open https://github.com/Chinonso-Nweke/Agrilens/releases/tag/android-latest on an Android phone, download `AgriLens.apk`, tap it and allow installs from your browser when asked.
- **How it is built:** the workflow `.github/workflows/android.yml` builds the APK on every push that changes `public/` or `mobile/`, then replaces the `android-latest` release. You can also run it by hand from the Actions tab.
- **Server address:** `mobile/scripts/prepare-web.js` writes it into the app (default is the Render URL). Change it there if you move the server.
- **Signing:** every build is signed with `mobile/keystore/agrilens-debug.jks`, a sideload key that lives in the repo on purpose, so a new APK installs over the old one. Do not use it for the Play Store; make a private key for that.
- **Extra allowed web origins:** set `EXTRA_ORIGINS` (comma separated) on the server if you serve the screens from another address.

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
