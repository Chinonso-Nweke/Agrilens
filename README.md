# AgriLens

Crop disease advisor with a farm and crop logbook. A farmer photographs a leaf, the backend sends it to a vision model, and the diagnosis (condition, severity, treatment, prevention) is saved against the crop it belongs to.

**Stack:** Node 20+, Express, SQLite (better-sqlite3), JWT auth, multer uploads, Anthropic API, plain HTML/CSS/JS frontend.

## Run it

```bash
npm install
cp .env.example .env     # then fill in JWT_SECRET and ANTHROPIC_API_KEY
npm run dev
```

Open http://localhost:3000.

Generate a JWT secret with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

## API

All routes except `/api/auth/*` need `Authorization: Bearer <token>`.

| Method | Route | Purpose |
|---|---|---|
| POST | `/api/auth/register` | Create account |
| POST | `/api/auth/login` | Sign in |
| GET | `/api/auth/me` | Current user |
| GET / POST | `/api/farms` | List / add farms |
| DELETE | `/api/farms/:id` | Delete a farm |
| GET / POST | `/api/farms/:farmId/crops` | List / add crops |
| DELETE | `/api/crops/:id` | Delete a crop |
| POST | `/api/crops/:cropId/diagnose` | Upload `photo` (multipart), get a diagnosis |
| GET | `/api/crops/:cropId/diagnoses` | Diagnosis history for a crop |
| GET | `/api/diagnoses/:id/image` | The stored photo (owner only) |

## Project layout

```
src/server.js          app setup
src/db.js              SQLite schema
src/auth.js            register, login, JWT middleware
src/routes/farms.js    farms and crops
src/routes/diagnose.js photo upload and AI diagnosis
public/                frontend (index.html, app.js, styles.css)
```

## Deploying

Render or Railway both work. Set `JWT_SECRET`, `ANTHROPIC_API_KEY` and `ANTHROPIC_MODEL` as environment variables and mount a persistent disk for `data/` and `uploads/`, since SQLite and photos are stored on disk.

## Ideas to extend it

- Paystack-powered marketplace for inputs
- Market price tracking per crop
- Offline-friendly PWA for farms with poor signal
- Admin view for extension officers
