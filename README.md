# Ironworks – strength training logbook

Ironworks is a web application for people who lift weights. You plan routines, log every set at the gym from your phone, and Ironworks tracks your personal records, progress charts and goals. The exercise library (exercises, muscles, equipment, images) is imported from the open **wger** API through the backend.

- Public pages: home, exercise library with filters, exercise pages, shared routines, about, privacy
- Training app: dashboard, live workout logger (plate calculator, rest timer, live PR badge), routines editor, history, progress charts, goals, notifications, settings (kg/lb, CSV export, account deletion)
- Admin: platform statistics, wger import with log, block/unblock users

## Technology

| Layer | Choice |
|---|---|
| Server | Node.js 22, Express 5, EJS (server-rendered pages) |
| Browser | Vanilla JavaScript ES modules, no framework; self-hosted Archivo variable font; Lucide icons as an SVG sprite |
| Database | PostgreSQL (Render PostgreSQL in production) through `pg` with parameterised SQL and versioned migrations |
| Sessions | `express-session` with a PostgreSQL session store, `iw.sid` cookie (HttpOnly, SameSite=Lax, Secure in production) |
| Validation & security | zod, bcryptjs, helmet (strict CSP), express-rate-limit, CSRF synchronizer tokens |
| External API | wger REST API `GET /api/v2/exerciseinfo/` (no key needed), called only from the server |
| Hosting | Render: free web service + free PostgreSQL, defined in `render.yaml` |

## Run locally

Requirements: Node.js 20+ and a PostgreSQL database (local or a free Neon project).

```bash
npm install
cp .env.example .env        # then fill in DATABASE_URL and SESSION_SECRET
npm run setup               # migrations + wger import + demo data (only on an empty database)
npm run dev                 # http://localhost:3000
```

Demo login: `demo@ironworks.app` / `Demo12345` (8 weeks of example training). The admin account is created from `ADMIN_EMAIL` / `ADMIN_PASSWORD` (development default: `admin@ironworks.app` / `Admin12345`).

Offline work: `node test/support/mock-wger.js 4020` starts a small local stand-in for the wger API with **test data**, then run with `WGER_URL=http://localhost:4020`.

| Script | What it does |
|---|---|
| `npm start` / `npm run dev` | start the server (dev restarts on file changes) |
| `npm run db:migrate` | apply new SQL migrations from `src/db/migrations` |
| `npm run wger:sync` | import/update all exercises from wger |
| `npm run db:seed` | recreate the demo user and admin |
| `npm test` | 47 automated tests against `TEST_DATABASE_URL` |
| `npm run icons` | rebuild `public/img/icons.svg` from lucide-static |

## Project structure

```
src/
  app.js, server.js, config.js
  db/            pool, migrations runner, SQL migrations, session store
  middleware/    auth (roles), CSRF, security headers & rate limits, validation (zod), errors
  models/        SQL for users, exercises, routines, workouts, stats, goals
  routes/        public pages, auth, account, app pages, SEO, api/* (JSON REST API)
  services/      wger client, exercise import, auth, external HTTP helper
views/           EJS templates (partials, public pages, app, admin)
public/          CSS design system, JS modules (lib, plates, pages/*), images
scripts/         migrate, wger import, seed, icon build
test/            node:test + supertest suites, mock wger server
docs/            API.md, DEPLOYMENT.md, TESTING.md
```

## Documentation

- [API reference](docs/API.md)
- [Deployment guide (GitHub → Render)](docs/DEPLOYMENT.md)
- [Testing](docs/TESTING.md)

## Data and licences

Exercise data and images come from [wger](https://wger.de) (AGPL software; exercise content licensed per exercise, mostly CC-BY-SA). Each exercise page shows its licence and author. Icons: Lucide (ISC). Font: Archivo (SIL Open Font License).
