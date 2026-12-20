# Testing

## Automated tests
`npm test` runs 47 tests with Node's built-in test runner and supertest against a separate PostgreSQL database (`TEST_DATABASE_URL`, emptied before each file). The wger API is replaced by `test/support/mock-wger.js`, a local server that answers in wger's `exerciseinfo` format with **test data**, so tests are repeatable and do not depend on the internet.

Result of the last run (20 Dec 2026, local, PostgreSQL 16): **47 passed, 0 failed**.

| Area | File | What is checked |
|---|---|---|
| Registration & login | auth.test.js | valid/invalid registration with field messages; bcrypt hash; duplicate email (case-insensitive); generic login error (no account enumeration); session regenerated on login; logout; guests redirected / 401; open-redirect protection; blocked user logged out and refused; login rate limit (429 after 10 failures) |
| Account | auth.test.js | kg/lb conversion of settings; password change needs current password and logs out other devices; account deletion removes all data |
| Training logic | training.test.js | Epley e1RM and unit conversion; routine CRUD, validation, reorder, sharing and copying; workout from routine; one active workout (409); set validation; warm-ups ignored; PR only for real improvements; notifications; goals reached; records rebuilt after deleting a workout; history search and date filter; statistics; CSV export with formula-injection guard |
| Plate calculator | plates.test.js | kg and lb plates, empty bar, below bar, weights that cannot be loaded |
| Security | security.test.js | CSRF on API and forms; IDOR (13 attempts on another user's data → 404, data unchanged); private custom exercises; admin role (403 for users, block/unblock, cannot block self); HTML escaping of user text; CSP and security headers; SQL injection attempt treated as text; clean 400/404 errors without stack traces |
| wger integration | wger.test.js | normalisation (English translation, HTML → text, script content removed, only https wger image URLs); older response format; multi-page import is idempotent and logged; library served from the database; wger down → 502 with a clear message and the library unchanged |
| Pages & SEO | pages.test.js | title, description, canonical, Open Graph, JSON-LD, one h1; exercise page titles; noindex on search and app pages; robots.txt, sitemap.xml; 404 page and JSON 404; static assets and health check; every app page renders |

## Browser checks (local, Chrome via Playwright, 1440×900 and 390×844)
| Check | Result |
|---|---|
| Home, library, dashboard, routines, progress, history, workout logger at desktop and mobile width | rendered correctly after fixes (see below) |
| Login → start a routine → log a set → rest timer appears → discard workout | passed on both widths |
| Browser console errors on all visited pages | none |
| Dark mode (prefers-color-scheme: dark) dashboard | passed |

Problems found by these checks and fixed: inline `style` attributes were blocked by our own Content Security Policy (replaced by CSS classes); the progress chart text was too small on phones and its tooltip widened the page (chart now drawn at the container width, tooltip kept inside); the workout logger was too wide on large screens; 58.75 kg was rounded to 58.8.

## Lighthouse (local, desktop, 20 Dec 2026)
| Page | Performance | Accessibility | Best practices | SEO |
|---|---|---|---|---|
| `/` | 100 | 100 | 100 | 100 |
| `/exercises` | 100 | 100 (98 before the heading-order fix) | 100 | 100 |
| `/exercises/bench-press-…` | 100 | 100 | 100 | 100 |
| `/register` | 100 | 100 | 100 | – (noindex on purpose) |

## Live deployment tests
To be filled in after the public URL has been opened and tested (see the checklist in DEPLOYMENT.md). Nothing here is claimed before it has been done.
