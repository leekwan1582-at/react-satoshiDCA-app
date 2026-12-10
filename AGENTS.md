# AGENTS.md — SatoshiDCA

Full-stack DCA backtest chatbot. Three independent packages (no npm workspaces): root orchestrator + `client/` (React 18 / Vite 5) + `server/` (Express 4, ESM, MariaDB). Each has its own `node_modules`.

## Setup (order matters)
```bash
npm install && npm --prefix server install && npm --prefix client install
cp .env.example .env            # repo needs root .env; only .env.example is committed
mysql -u root -p < server/schema.sql   # must run before server can serve anything
npm run seed                    # CCXT live fetch, falls back to deterministic 2015–2026 fixture
```
- MariaDB is required for `dev`/`start`/`seed`, but **NOT** for tests (tests use the in-memory fixture `generateDeterministicMockCandles()` from `server/scripts/seed.js`).
- Env loading: `server/config/env.js` loads `server/.env` then root `.env` (dotenv: first file wins per key). Only root `.env` normally exists.
- `npm run dev` starts Express (:5000) + Vite (:5173, proxies `/api`→5000). Use `npm run dev`, not the sub-scripts, for full stack.

## Verify
```bash
npm test              # server (node --test) then client (vitest run)
npm run lint          # client ONLY — server has no linter
npm run build         # vite build
npm run arch:check    # dependency-cruiser, must stay 0 violations
```
- Server single test file: `npm --prefix server test -- tests/dcaService.test.js` (or `cd server && node --test tests/dcaService.test.js`).
- Single test by name: `cd server && node --test --test-name-pattern="parseOffset" tests/dcaService.test.js`.
- Client Vitest keeps global `test.environment: 'node'` (see `client/vite.config.js`). DOM/component tests opt in per file with a top-of-file `// @vitest-environment jsdom` docblock (`jsdom` + `@testing-library/react` are installed). Chart components (`EquityChart`/`DrawdownChart`) are untested — Chart.js needs canvas.
- Server route integration tests (`server/tests/routes.integration.test.js`) import the default `app` from `server.js`, `app.listen(0)`, and hit it with built-in `fetch` (no supertest). Importing `server.js` does NOT start listening — only `npm start`/`dev` do.

## Architecture rules (enforced by `arch:check` — run it after touching server imports)
Strict 3-tier server: `routes` → `services` → `data`; `config/db.js` is infra.
- Routes must NOT import `server/data/` or `config/db.js` directly.
- Data layer must NOT import services or routes.
- Services must NOT import routes.
- Client `components/` must NOT import `pages/`.
- No circular dependencies anywhere.

## Repo-specific gotchas
- **Persisted runs lose fields:** `backtest_runs` schema has no `strategy` or `initialCash` columns; `saveBacktestWithMessages` silently drops them. History cannot reconstruct Smart Dip / seed runs.
- **Smart Dip is automatic, not user-selectable:** `client/src/components/ParamBar.jsx` hard-codes `strategy: 'fixed'`. Every run still computes Fixed vs Smart Dip vs Lump-Sum server-side (`runDcaWithComparison`). Do not add AI/documentation advising users to "switch to Smart Dip".
- **LLM has a deterministic fallback:** if `GEMINI_API_KEY` is empty/`xxxx` or the llama server is down, `aiService` uses `parsePromptFallback` + rule-based replies. Its amount regex strips ISO dates and ignores rolling tokens, so date-only prompts default to `$500` (fixed 2026-12-10; see Section A1 in `docs/codebase_gap_analysis.md`). Llama HTTP calls go through `fetchWithTimeout` (`LLM_TIMEOUT_MS`, default 15000). Chat/backtest persistence is best-effort — a DB write failure is logged, not surfaced. The SPA is wrapped in `ErrorBoundary` in `main.jsx`.
- **`npm start` forces `NODE_ENV=production`** (and `server.js` calls `getJwtSecret()` at boot), so a missing/placeholder `JWT_SECRET` aborts startup. Use `npm run dev` for local work. `/api/backtests/run` and `/:id` validate input and return 400 on bad params (`validateRunParams`/`parseBacktestId` in `server/routes/backtests.js`).
- API surface includes unused endpoints `GET /api/auth/me` and `GET /api/backtests/:id` (no client callers). Chat history is read via `GET /api/chat/history` (JWT-guarded) and hydrated into `chatHistoryAtom` on TerminalPage mount. The `api.js` 401 interceptor resets `tokenAtom`/`userAtom` and redirects to `/login`. `optionalJWT` now returns 401 for a presented-but-invalid token (anonymous requests with no header still pass); unexpected 5xx return a generic message (details logged server-side); unknown `/api/*` returns JSON 404.
- `docs/92_dca_backtest.py` is the reference math engine; `server/services/dcaService.js` is its JS port (keep math parity if editing).
- **Logging:** server uses `pino` via `server/config/logger.js` + `pino-http` (per-request ids echoed in `x-request-id`; silent under `NODE_TEST_CONTEXT`). Use the shared `logger`, not `console.*`, in server code. Request/response `authorization`/`cookie`/`set-cookie`/`x-api-key` headers are **redacted** (`[redacted]`) — keep that redaction list current. `LOG_LEVEL`/`LOG_PRETTY`/`LOG_FILE` env vars; `LOG_FILE` adds an NDJSON file sink (`pino/file`, dir auto-created), `pino-pretty` is a server devDependency (`LOG_PRETTY=true` for readable dev logs).
- Client error text goes through `client/src/services/errorMessage.js` `getErrorMessage()` (distinguishes server message / 5xx / timeout / unreachable network).
- `client/dist/` and `SatoshiDCA_capstone_submission.zip` may exist on disk but are gitignored — do not commit them.

## Conventions
- Conventional Commits (`feat(...)`, `fix(...)`, `docs(...)`). Only commit when explicitly asked.
- Branch/PR flow into `main`; no CI workflow exists (run the checks above manually).
- Do not add code comments unless asked (repo style is comment-light).

## Known outstanding gaps
See `docs/codebase_gap_analysis.md` for the full, verified list (bugs, omissions, test gaps, fix order) before starting non-trivial work.
