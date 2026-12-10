# Codebase Gap Analysis — SatoshiDCA

> **Date:** 2026-12-10  
> **Scope:** Full-investigation of client/, server/, docs/, tooling, and tests.  
> **Baseline health:** 17/17 server tests (`node --test`), 3/3 client tests (Vitest), ESLint clean, `vite build` OK, `arch:check` 0 violations across 64 modules. All README screenshot references resolve. No TODO/FIXME debt markers.

Items are ordered by impact. Status legend: **open** | **fixed** (date) | **mitigated**.

---

## A. Bugs / Execution Gaps

### A1. Fallback chat parser misreads amounts — **fixed 2026-12-10**
- **Where:** `server/services/aiService.js` (`parsePromptFallback`, amount regex).
- **What (was):** `\$\?\s*(\d{2,6})` captured the first 2–6 digit run anywhere, including dates:
  - `"Run monthly DCA from 2020-01-01 to 2024-01-01"` → `amount: 2020`
  - `"Backtest from 2017-01-01 with 250 monthly"` → `amount: 2017`
  - `"Run $1,000 monthly"` → `amount: 0` (comma broke the digit run)
- **Effect:** any prompt where a date preceded the dollar figure ran a wildly wrong backtest (deterministic fallback path, and Gemini/llama error path).
- **Resolution:** `parsePromptFallback` now strips ISO dates (`YYYY-MM-DD`) before amount matching and prefers, in order: `$<amount>`, `<amount> usd|dollars`, then a bare number that is not part of a date or a rolling token (`3y`, `12m`). Falls back to default `500`. Regression tests added in `server/tests/aiService.test.js` (date-only, date-then-amount, `$1,000`, `750 usd`, rolling `12m`).

### A2. Strategy selector missing from UI — **fixed 2026-12-10** (UX wording)
- **Where:** `client/src/components/ParamBar.jsx` hard-codes `strategy: 'fixed'`; the AI deterministic fallback (`server/services/aiService.js`) previously told users to *"Try switching Strategy to Smart Dip (1.5x / 2x)"* — an action impossible from the UI.
- **Resolution:** AI prompt + fallback advice rewritten (aiService.js system-instruction rule 4 and the Next-Tweaks bullet) so it no longer advises manual strategy switching and notes Smart Dip is always run automatically in the comparison table. README already described Smart Dip as automatic (no README change needed).
- **Remaining option:** to make dipping user-selectable, add a Strategy `<select>` to `ParamBar` → `POST /api/backtests/run` (the server already accepts `strategy: 'dip'` — see `routes/backtests.js` and `dcaService.runDcaWithComparison`).

### A3. 401 interceptor never resets in-memory auth — **fixed 2026-12-10**
- **Where:** `client/src/services/api.js` response interceptor.
- **What (was):** On `401` (except `/auth/login`/`/auth/register`) it cleared `localStorage` but did not reset Jotai `tokenAtom`/`userAtom` and did not redirect to `/login`; the Navbar kept showing "Logout + email" for a dead session.
- **Resolution:** on `401` the interceptor now clears `localStorage`, resets `tokenAtom`/`userAtom` via `getDefaultStore()`, and calls `navigate('/login', { replace: true })` from `wouter/use-browser-location` (guarded against already being on `/login`/`/register`). Logout also resets `chatHistoryAtom` to the welcome message to prevent cross-user transcript leakage.

### A4. `chat_messages` is write-only — **fixed 2026-12-10**
- **Where:** `server/data/backtestRepo.js` `listChatMessages()`, `server/services/aiService.js`, `server/routes/chat.js`, `client/src/pages/TerminalPage.jsx`.
- **What (was):** chat was persisted per user but `listChatMessages()` had zero callers; no read endpoint; transcript vanished on refresh.
- **Resolution:** added `aiService.getChatHistory(userId)` → `GET /api/chat/history` (guarded by `authenticateWithJWT`) returning `{ messages }`. `TerminalPage` hydrates `chatHistoryAtom` (prepending the welcome message) whenever a token is present. Test in `server/tests/chatRoute.test.js` guards the route registration.

### A5. Production JWT secret guard hole — **fixed 2026-12-10**
- **Where:** `server/config/env.js` `getJwtSecret()`, `server/package.json`, `server/server.js`.
- **What (was):** guard threw only when `NODE_ENV === 'production'`, but `npm start` never set `NODE_ENV`, so real deploys silently ran on `dev_satoshidca_secret_change_me`.
- **Resolution:** `npm start` is now `NODE_ENV=production node server.js`, and `server.js` calls `getJwtSecret()` at boot (inside the listen block) so a missing/placeholder/example secret fails fast at startup instead of on the first auth request. `npm run dev` (`node --watch`) stays non-production. Tests added in `server/tests/auth.test.js` for the example placeholder and empty secret.

### A6. Duplicate meta/risk fetches on every backtest — **fixed 2026-12-10**
- **Where:** `client/src/pages/TerminalPage.jsx`.
- **What (was):** a single init `useEffect` depended on `activeResult`, so every "Run Backtest" re-fetched `/api/candles/meta` + `/api/backtests/risk-edge` (the latter recomputes 4y rolling windows server-side — expensive).
- **Resolution:** split into two effects — meta/risk fetch runs once on mount (`[setDatasetMeta]`); the initial default backtest is keyed on `activeResult` and early-returns when a result already exists.

### A7. Invalid backtest input returns 500 instead of 400 — **fixed 2026-12-10**
- **Where:** `server/routes/backtests.js`.
- **What (was):** no input validation; `Number(undefined)`/`NaN`, negative amounts, unknown `freq`, bad dates, and non-numeric `:id` propagated to the engine/DB and surfaced as a generic 500.
- **Resolution:** added exported `validateRunParams()` and `parseBacktestId()` helpers. `/run` now normalizes/validates `mode` (`single|rolling`), `freq` (`D|W|MS|QS|YS`, uppercased), non-negative `amount`/`initialCash`, `YYYY-MM-DD` dates, and `rollingWindow`/`rollingStep` (`\d+[ym]`) when rolling; `GET/DELETE /:id` require a positive integer. All failures set `err.status = 400`. Tests in `server/tests/backtestsRoute.test.js`.

### A8. Gemini second-leg failure discards the executed result — **fixed 2026-12-10**
- **Where:** `server/services/aiService.js` `runGeminiProvider`.
- **What (was):** after a successful tool execution, an error in the summary `generateContent` bubbled to `handleChat`'s catch → `parsePromptFallback` re-ran *deterministically*, losing the completed backtest and double-running the engine.
- **Resolution:** only the summary leg is wrapped in try/catch; on failure it returns `formatDeterministicReply(call.name, execution)` with the already-computed `result`/`rollingResults` instead of throwing. First-leg (tool-selection) failures still fall back via `handleChat` since no tool has run yet.

---

## B. Omissions (vs. docs / claims / checklist)

| Item | Where | Detail | Status |
|---|---|---|---|
| No LICENSE file | repo root | README badge + "MIT License, Copyright (c) 2026 SOW LEE KWAN" but no LICENSE file exists | open |
| Proposal identity placeholders | `docs/Capstone Proposal — DCA Backtest Chatbot (Module 8).docx` | Candidate Name = "Person", NRIC = "S/T XXXX ___ / _"; screenshot boxes referenced in plan | open |
| Final Packaging unchecked | `docs/SatoshiDCA_implementation_plan.md` §3 | `[ ] Final Packaging` still marked open (zip exists at repo root but checklist not updated) | open |
| Stale doc metrics | implementation plan + proposal | Say "12 server tests / 63 modules"; actuals: **17 tests / 64 modules** | open |
| Rate limiting absent | `server/routes/auth.js` | auth plan §4.4 "Recommended Hardening" (e.g. `express-rate-limit`) never implemented | open |
| No security headers | `server/server.js` | no `helmet` or equivalent; CORS wide-open (`cors()` default) | open |
| Good/Bad feedback not persisted | `client/src/components/AiAnalysisPanel.jsx` | feedback is component-local `useState`; never sent to an API (schema has no column either) | open |
| Dead endpoints | `GET /api/auth/me`, `GET /api/backtests/:id` | implemented server-side; zero client callers (app never token-validates on load; History "Load" re-runs instead of fetching the saved run) | open |
| CI workflow | repo | no `.github/workflows/*` — `npm test / lint / build / arch:check` exist but run manually only | open |
| `engines` field | root + `client/` + `server/package.json` | README says Node 20+ required; no `engines` guard anywhere | open |
| Filename with space | `docs/screenshots/Rolling -windows.png` | referenced via `<>` in README; rename to `rolling-windows.png` | open |

---

## C. Test coverage gaps

- **Server — addressed 2026-12-10:** added `server/tests/routes.integration.test.js`, which boots the real Express `app` on an ephemeral port and exercises routes over HTTP with built-in `fetch` (no supertest): `/api/health`, `/api/backtests/run` 400 validation, protected-route 401s, `:id` 400s, `/api/chat` empty-message 400, `/api/chat/analyze` missing-result 400, `/api/chat/history` 401.
- **Client — addressed 2026-12-10:** installed `jsdom` + `@testing-library/react`/`@testing-library/dom`. Global Vitest env stays `node`; DOM test files opt in with a top-of-file `// @vitest-environment jsdom` docblock. Added tests for `KpiGrid`, `YearBreakdownTable`, `RollingTable`, `ChatPanel`, `ParamBar` (guards the hard-coded `strategy: 'fixed'`), `AiAnalysisPanel`, and the `api.js` 401 interceptor.
- **Still untested:** `data/*Repo` against a real DB (needs MariaDB), `EquityChart`/`DrawdownChart` (Chart.js needs canvas), and page-level integration flows (TerminalPage/HistoryPage/LoginPage).

---

## D. Minor / quality

1. **Bundle:** single 688 kB JS chunk (build warns); add `build.rollupOptions.output.manualChunks` (e.g. split chart.js + react-markdown) or warning-limit bump.
2. **CSV export columns:** `exportReport.buildCsvContent` exports only Date/ClosePrice/CumInvested/Equity — omits drawdown, lump-sum, and the 3-way comparison columns shown in the UI.
3. **Two Sharpe definitions in one result:** `computeSharpe` (dcaService.js) measures equity returns net of deposits, while `calcSharpe` in `computeRiskMetrics` measures total-budget returns and is used for `lumpSharpe`; `sharpeSpread = sharpe - lumpSharpe` therefore mixes bases.
4. **Week-bucket drift:** `getBucketKey('W')` anchors Monday; the reference `docs/92_dca_backtest.py` (pandas `resample('W')`) anchors Sunday — slight parity drift vs. the Python ground truth.
5. **LLAMA_HEALTH_URL dead config:** declared in `.env.example` and parsed into `getLlmConfig()` but never read by any code path.
6. **Stale committed artifacts:** `client/dist/` build output (gitignored now but present on disk) and repo-root `SatoshiDCA_capstone_submission.zip` (2.15 MB).
7. **Global error handler message leak — fixed 2026-12-10** (see Section E): unexpected `5xx` now return a generic message; details are logged server-side only.

---

## E. Error-handling hardening (2026-12-10)

Fixed:
- **Llama post-execution double-run:** the llama summary `fetch`/`json` in `runLlamaProvider` is now wrapped so a failure after the tool ran returns the deterministic reply with the existing `result` (mirrors the A8 Gemini fix).
- **Best-effort persistence:** `handleChat`, `executeSingleBacktest`, and `executeRollingBacktest` now `try/catch` the `saveBacktestWithMessages` write and log it, so a DB write failure never discards an already-computed reply/backtest.
- **LLM request timeouts:** added `fetchWithTimeout()` (AbortController) used by all llama calls; configurable via `LLM_TIMEOUT_MS` (default `15000`, added to `.env.example`).
- **React ErrorBoundary:** `client/src/components/ErrorBoundary.jsx` wraps `<App/>` in `main.jsx` and renders a reload fallback on render errors.
- **`optionalJWT` no longer silently downgrades:** a presented-but-invalid/expired Bearer token now returns `401` (client interceptor clears session + redirects) instead of dropping persistence as anonymous. Anonymous requests (no header) still pass.
- **Global handler no longer leaks internals:** unexpected `5xx` return a generic `{ error: 'Internal server error' }` (details logged server-side only); expected `4xx` keep their messages and are no longer logged via `console.error`.
- **JSON 404 for unknown API routes:** a `/api` catch-all now returns `{ error: 'Not found' }` with HTTP 404 instead of Express HTML.
- **LLM tool args validated:** `normalizeBacktestToolArgs()` coerces/validates `amount`, `freq`, dates, and rolling offsets before they reach `dcaService`, failing with clear messages instead of raw engine errors.
- **`analyzeBacktest` logs the fallback:** the bare `catch {}` now captures the error, `console.error`s it, and returns `fallbackReason` alongside `fallbackUsed`.
- **Structured logging + request ids (pino):** added `pino` + `pino-http`; `server/config/logger.js` exports a shared logger (silent under `NODE_TEST_CONTEXT`, `LOG_LEVEL`/`LOG_PRETTY` configurable, `pino-pretty` optional in dev). `server.js` mounts `pino-http` with `genReqId` (echoes `x-request-id`), logs 4xx/5xx at the right level, and replaces console calls in `aiService`/`dcaService`. Startup + `app.listen` errors are now logged with an `EADDRINUSE` hint.
- **Malformed JSON body:** the global handler detects body-parser's `entity.parse.failed` and returns a generic `400 { error: 'Malformed JSON body.' }` instead of echoing parser internals.
- **Client network-error distinction:** new `client/src/services/errorMessage.js` `getErrorMessage()` distinguishes server-provided errors, 5xx, timeouts (`ECONNABORTED`/`ETIMEDOUT`), and unreachable-network failures; wired into `TerminalPage`, `HistoryPage`, `LoginPage`.
- **Client silent catches now telemetry-logged:** the meta/risk fetch and chat-history hydrate in `TerminalPage` `console.warn` with context instead of swallowing.
- Tests: `fetchWithTimeout` abort + `LLM_TIMEOUT_MS` parsing + `normalizeBacktestToolArgs` (`server/tests/aiService.test.js`); `optionalJWT` invalid/expired 401 (`server/tests/auth.test.js`); invalid-token 401 + JSON 404 + malformed-JSON 400 (`server/tests/routes.integration.test.js`); `ErrorBoundary` (`client/src/components/ErrorBoundary.test.jsx`); `getErrorMessage` (`client/src/services/errorMessage.test.js`).

Pino evaluation: chosen over `pino-pretty`-first / `winston` / `morgan` because it is the fastest low-allocation JSON logger, ships `pino-http` for request ids + child loggers out of the box, and supports ESM cleanly. Trade-off: raw JSON in dev unless `LOG_PRETTY=true` (pino-pretty is a devDependency). No remaining observability blockers.

---

## Suggested fix order

1. ~~**A1** (correctness of the headline AI feature) → add regression tests first.~~ **Done 2026-12-10.**
2. ~~**A5 + A7** (cheap security/validation wins).~~ **Done 2026-12-10.**
3. ~~**A3 + A4** (finish the advertised auth/chat UX loop).~~ **Done 2026-12-10.**
4. ~~**A6 + A8** (performance & resilience polish).~~ **Done 2026-12-10.**
5. **B-LICENSE / B-proposal placeholders** (submission compliance).
6. ~~**C** (route integration tests + jsdom component tests).~~ **Done 2026-12-10.**
