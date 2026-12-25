# Snackit

Hyperlocal, walk-to-stall food discovery platform connecting customers with nearby street-food stalls and local vendors using real menu prices, in-app directions, geofenced QR check-ins, and optional AI-assisted review moderation.

> Guests can browse menus and save stalls right away. Payment happens directly at the stall counter.

## Screenshots

| Desktop | Dark Mode (Desktop) | Mobile | Dark Mode (Mobile) |
| --- | --- | --- | --- |
| ![Snackit desktop](docs/snackit/desktop.png) | ![Snackit desktop dark](docs/snackit/dark-desktop.png) | ![Snackit mobile](docs/snackit/mobile.png) | ![Snackit mobile dark](docs/snackit/dark-mobile.png) |

Additional previews: [Appearance](docs/snackit/appearance.png) · [Dish loading](docs/snackit/dish-loading.png) · [Motion preview](docs/snackit/motion.webm)

## Features

- **Hyperlocal discovery:** Filter nearby stalls and dishes by category, budget, distance, open status, dietary preference (`all`, `veg`, `non_veg`, `pure_veg`), and sorting.
- **In-app directions:** Turn-by-turn walking and driving routes using Google Maps (`VITE_GOOGLE_MAPS_API_KEY`) or Leaflet + OpenStreetMap/OSRM out of the box.
- **Verified QR check-ins & reviews:** Customers scan a stall's QR code (or enter its 4-digit stand code) within the stall's geofence radius before submitting taste, cleanliness, service, and value ratings.
- **Optional AI review moderation:** Uses `@google/genai` (with heuristic fallback) to assess review authenticity when `GEMINI_API_KEY` is configured.
- **Partner (vendor) workspace:** Register a stall with FSSAI details for manual review, manage menu items, upload header/dish media, view engagement metrics, and generate printable QR stands.
- **Admin moderation console:** Approve vendor identity and documents independently, review complaints and appeals, and moderate flagged content.
- **Installable PWA & accessibility:** Light/Dark/System theme, independent Full/Reduced motion setting, offline read-only sample snapshot (`9` stalls, `29` dishes) when live menus are unavailable, and a mobile-first bottom tab bar.

## Tech Stack

- **Frontend:** React 19, Vite 8, TypeScript, Tailwind CSS 4, Motion, Lucide React
- **Backend:** Node.js, Express 4, Helmet, `express-rate-limit`, Zod
- **Database:** PostgreSQL (Google Cloud SQL via `@google-cloud/cloud-sql-connector` or direct `DATABASE_URL`) with Drizzle ORM; PGlite for tests and local preview
- **Authentication:** Firebase Authentication (Google & Phone with reCAPTCHA Enterprise) and Firebase Admin SDK
- **Maps & QR:** `@vis.gl/react-google-maps`, Leaflet, OSRM routing, `qrcode`, `jsqr`
- **AI (optional):** Google Gemini (`@google/genai`)

## Prerequisites

- **Node.js** 22.14+ (Node 24.12+ recommended to avoid Firebase dependency engine warnings)
- **npm**
- **Optional for local cloud-free login preview:** Firebase CLI (`npm run preview:login`)
- **For live backend:** A PostgreSQL or Cloud SQL database and a Firebase project

## Quick Start

1. **Install dependencies:**
   ```bash
   npm install
   ```
   *(Or `npm ci` for a clean lockfile install.)*

2. **Create your local environment file:**
   ```bash
   cp .env.example .env
   ```
   Fill in your database and Firebase settings. Keep all server credentials outside source control. See [Login and backend setup](docs/snackit/backend.md) for Cloud SQL IAM, restricted DB role setup, and Firebase configuration.

3. **Verify backend prerequisites (optional):**
   ```bash
   npm run check:backend
   ```

4. **Start the development server:**
   ```bash
   npm run dev
   ```
   The app runs on `http://127.0.0.1:3000` by default (`PORT` and `SNACKIT_HOST` are configurable).

### Test Login Locally Without Cloud Credentials

If you have the Firebase CLI installed, you can run a self-contained preview using the Firebase Auth emulator and a temporary in-memory PostgreSQL database:

```bash
npm run preview:login
```

Open `http://127.0.0.1:3100/profile` and sign in with a fictional test account. All test data is discarded when the process exits.

## Available Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Start the Express + Vite server with `tsx` |
| `npm run build` | Build the production frontend into `dist/` |
| `npm start` | Run the production server (`node --import tsx server.ts`) |
| `npm run lint` | Type-check the project with `tsc --noEmit` |
| `npm test` | Run unit and backend tests with `tsx --test` |
| `npm run check:backend` | Run read-only schema, permission, and credential checks |
| `npm run db:push` | Push the Drizzle schema using `src/db/drizzle.config.ts` |
| `npm run preview:login` | Launch isolated local preview with Firebase Auth emulator + PGlite |
| `npm run admin:grant` | Interactively grant admin role to an existing user |
| `npm run clean` | Remove `dist/` and `server.js` |

## Environment Variables

Copy [.env.example](.env.example) to `.env`:

| Group | Variables | Notes |
| --- | --- | --- |
| Server | `APP_URL`, `PORT`, `SNACKIT_HOST` | Defaults to `http://localhost:3000`, port `3000`, host `127.0.0.1` |
| Cloud SQL | `CLOUD_SQL_INSTANCE`, `CLOUD_SQL_IP_TYPE`, `CLOUD_SQL_AUTH_TYPE`, `CLOUD_SQL_USER`, `CLOUD_SQL_PASSWORD`, `SQL_DB_NAME` | Uses `@google-cloud/cloud-sql-connector`; omit password when `CLOUD_SQL_AUTH_TYPE=IAM` |
| Direct PostgreSQL | `DATABASE_URL`, `SQL_CA_FILE`, `MIGRATION_DATABASE_URL` | Used when `CLOUD_SQL_INSTANCE` is empty |
| Firebase (Client) | `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID` | Public browser configuration baked into the build |
| Firebase (Admin) | `FIREBASE_PROJECT_ID`, `GOOGLE_APPLICATION_CREDENTIALS`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` | Uses ADC by default |
| Maps & Routing | `VITE_GOOGLE_MAPS_API_KEY`, `VITE_GOOGLE_MAP_ID`, `VITE_ROUTING_BASE_URL` | Optional; falls back to Leaflet + OpenStreetMap/OSRM |
| AI & Media | `GEMINI_API_KEY`, `SNACKIT_MEDIA_DIR` | Optional; media defaults to `~/.snackit/media` |

> Never commit `.env`, service account keys, or database credentials. Only variables prefixed with `VITE_` are exposed to the browser.

## Project Structure

```text
├── docs/snackit/        # Setup, operations, UI review, and screenshots
├── public/              # PWA manifest, icons, SVGs, and food images
├── scripts/             # Backend checks, admin grant, runtime SQL grants, login preview
├── src/
│   ├── components/      # Discovery, maps, QR check-in, vendor/admin dashboards, auth UI
│   ├── db/              # Drizzle schema, connection pool, and repository helpers
│   ├── lib/             # API client, Firebase client/admin, Gemini intelligence, motion
│   ├── middleware/      # Auth, HTTP security headers, input validation, media handling
│   └── utils/           # Directions, diet filtering, check-in, and platform logic
├── tests/               # Backend, directions, and login wait tests
└── server.ts            # Express server entry point and API routes
```

## Documentation

- [Login and backend setup](docs/snackit/backend.md) — Cloud SQL, Firebase Auth, reCAPTCHA Enterprise, and staging checks
- [Operations guide](docs/snackit/operations.md) — First admin setup, vendor review workflow, media limits, and QR codes
- [UI and release review](docs/snackit/review.md) — Appearance/motion settings, product decisions, verification notes, and pre-launch checklist
- [Artwork notes](docs/snackit/artwork.md) — Imagery and prompt references
