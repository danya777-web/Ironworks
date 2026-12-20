# Ironworks REST API

Base path `/api`. JSON in and out. Authentication is the session cookie set by `/login`; every request that changes data must send the CSRF token from the page's `<meta name="csrf-token">` in the `X-CSRF-Token` header. Weights are always **kilograms** in the API (the browser converts to pounds).

Errors: `{ "error": "message", "fields": { "field": "message" } }` with status 400 (validation), 401 (not logged in), 403 (CSRF or role), 404 (not found or not yours), 409 (conflict), 429 (rate limit), 502 (wger unavailable).

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/health` | – | `{ status: "ok" }` (Render health check) |
| GET | `/me` | – | current user or `null` |
| GET | `/exercises?q=&muscle=&equipment=&category=&page=` | – | search the library (24 per page; own custom exercises included) |
| GET | `/exercises/filters` | – | lists of muscles, equipment, categories |
| POST | `/exercises` | user | create a custom exercise `{ name, category?, description? }` |
| DELETE | `/exercises/:id` | owner | delete a custom exercise (409 if used in a workout) |
| GET / POST | `/routines` | user | list / create `{ title, description?, isPublic? }` |
| GET / PATCH / DELETE | `/routines/:id` | owner | read with items / update / delete |
| POST | `/routines/:id/duplicate` | owner | copy a routine |
| POST | `/routines/:id/items` | owner | add `{ exerciseId, targetSets?, repsMin?, repsMax?, restSeconds?, notes? }` |
| PUT | `/routines/:id/order` | owner | `{ ids: [...] }` – all item ids in the new order |
| PATCH / DELETE | `/routine-items/:id` | owner | change targets / remove |
| POST | `/public-routines/:slug/copy` | user | copy a shared routine into your account |
| GET | `/workouts?q=&from=&to=&page=` | user | finished workouts (20 per page) |
| GET | `/workouts/active` | user | the workout in progress or `null` |
| POST | `/workouts` | user | start `{ routineId? , title? }`; 409 + `activeId` if one is running |
| GET / PATCH / DELETE | `/workouts/:id` | owner | detail (exercises, sets, last session) / `{ title, notes }` / delete |
| POST | `/workouts/:id/finish` | owner | finish; returns new records and goals reached |
| POST | `/workouts/:id/exercises` | owner | add `{ exerciseId }` |
| DELETE | `/workout-exercises/:id` | owner | remove an exercise from a workout |
| POST | `/workout-exercises/:id/sets` | owner | log `{ weightKg, reps, rpe?, isWarmup? }`; returns `{ set, pr: { weight, e1rm } }` |
| PATCH / DELETE | `/sets/:id` | owner | edit / delete a set (records are rebuilt for finished workouts) |
| GET | `/stats/overview` | user | week totals, streak, 26-week calendar, recent records, muscles |
| GET | `/stats/exercise/:id` | user | per-session e1RM, top weight, volume; records |
| GET / POST | `/goals` | user | list / create `{ exerciseId, targetKg, targetDate? }` |
| DELETE | `/goals/:id` | owner | delete |
| GET | `/notifications` | user | latest 50 and unread count |
| POST | `/notifications/:id/read`, `/notifications/read-all` | user | mark as read |
| GET | `/admin/stats`, `/admin/users?q=&page=`, `/admin/sync-log` | admin | statistics, users, import log |
| PATCH | `/admin/users/:id` | admin | `{ isBlocked }` (not for admins or yourself); blocked users are logged out |
| POST | `/admin/sync` | admin | import exercises from wger now (rate limited) |

Rate limits: 10 failed logins per 15 minutes per IP; 600 API requests per 15 minutes; 60 per minute for search and import.
