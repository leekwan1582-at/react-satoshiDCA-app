# SatoshiDCA — Full-Stack Implementation Plan

> **Target Rubric:** Module 8 Capstone ([`docs/5.SSG_Capstone.docx.pdf`](./5.SSG_Capstone.docx.pdf)) — Learning Outcomes **LO1–LO6**  
> **Architecture Blueprint:** 8-Phase Pipeline ([`docs/full-stack-pipeline.txt`](./full-stack-pipeline.txt))  
> **Math Reference:** [`docs/92_dca_backtest.py`](./92_dca_backtest.py)  
> **Visual Blueprint:** [`docs/DCA Backtest Chatbot — Fintech Wireframes.html`](./DCA%20Backtest%20Chatbot%20%E2%80%94%20Fintech%20Wireframes.html)  
> **Note on Scope:** [`docs/Industry Project 2 Marking Scheme.pdf`](./Industry%20Project%202%20Marking%20Scheme.pdf) (e-commerce + Stripe + HBS/EJS) is **not** part of Module 8 Capstone and is excluded unless dual-submitting.

---

## 1. Workspace & Monorepo Setup

Organize the repository as a root-orchestrated `client/` + `server/` monorepo with `concurrently` for single-terminal dev and `dependency-cruiser` for architecture enforcement and Mermaid diagram generation:

```text
react-satoshiDCA-app/
├── docs/                                  # Capstone proposal, rubric, wireframes, architecture .mmd
├── .dependency-cruiser.cjs                # Enforces 3-tier backend & one-way React dependencies
├── .env.example                           # Documented env vars (DB_*, JWT_SECRET, GEMINI_API_KEY)
├── package.json                           # Root scripts: dev, test, seed, lint, build, arch:check, arch:graph
├── README.md                              # Setup, architecture, API, testing & credits (LO5)
├── client/                                # React + Vite + Bootstrap 5
│   ├── src/
│   │   ├── atoms/                         # Jotai global state (auth, activeResult, rollingResults, chat, theme)
│   │   ├── components/                    # Navbar, ChatPanel, ParamBar, KpiGrid, EquityChart, YearBreakdownTable
│   │   ├── pages/                         # TerminalPage, HistoryPage, LoginPage
│   │   ├── services/api.js                # Axios instance with JWT interceptor
│   │   ├── App.jsx                        # Wouter <Switch> / <Route>
│   │   └── main.jsx
│   └── vite.config.js                     # Proxy /api -> http://localhost:5000
└── server/                                # Express 3-Tier Backend + MariaDB + CCXT + Gemini
    ├── config/db.js                       # mysql2/promise connection pool (connectionLimit: 10)
    ├── schema.sql                         # MariaDB DDL (users, market_candles, backtest_runs, chat_messages)
    ├── scripts/
    │   ├── seed.js                        # CCXT BTC/USDT daily OHLCV -> MariaDB (with deterministic fallback)
    │   └── mock_btc_2015_2026.json        # Deterministic synthetic BTC/USD fallback fixture (LO4)
    ├── data/                              # "The Vault" (SQL queries only; zero business math)
    ├── services/                          # "The Brain" (dcaService.js, authService.js, aiService.js)
    ├── routes/                            # "The Triage Desk" (auth.js, backtests.js, candles.js, chat.js)
    ├── middleware/auth.js                 # AuthenticateWithJWT
    ├── tests/                             # node --test unit & edge-case suite (LO4)
    └── server.js                          # Express app entrypoint
```

### Root `package.json` Scripts (Aligned Paths)
```json
{
  "scripts": {
    "dev": "concurrently -n \"server,client\" -c \"blue,green\" \"npm run dev:server\" \"npm run dev:client\"",
    "dev:server": "npm --prefix server run dev",
    "dev:client": "npm --prefix client run dev",
    "start": "npm --prefix server start",
    "test:server": "npm --prefix server test",
    "test:client": "npm --prefix client run test:run",
    "test": "npm --prefix server test && npm --prefix client run test:run",
    "lint": "npm --prefix client run lint",
    "build": "npm --prefix client run build",
    "seed": "npm --prefix server run seed",
    "arch:check": "depcruise client/src server --config .dependency-cruiser.cjs",
    "arch:graph": "npm run arch:graph:client && npm run arch:graph:server",
    "arch:graph:client": "depcruise client/src/main.jsx --include-only \"^client/src\" --collapse \"^client/src/(components|hooks|pages|services|atoms)/[^/]+\" --output-type mermaid > docs/architecture-flow.mmd",
    "arch:graph:server": "depcruise server/server.js --include-only \"^server\" --collapse \"^server/(routes|services|data|middleware|config)/[^/]+\" --output-type mermaid > docs/server-architecture-flow.mmd"
  }
}
```

### Dependencies
- **Root (`devDependencies`):** `concurrently`, `dependency-cruiser`
- **Client:** `react`, `react-dom`, `bootstrap`, `bootstrap-icons`, `wouter`, `jotai`, `axios`, `chart.js`, `react-chartjs-2` (dev: `vite`, `@vitejs/plugin-react`, `vitest`)
- **Server:** `express`, `mysql2`, `ccxt`, `bcryptjs`, `jsonwebtoken`, `dotenv`, `cors`, `@google/genai` (dev: `nodemon` or `node --watch`)

---

## 2. Phase-by-Phase Implementation Plan

### Phase 0: Wireframes, Component Tree & Schema Contracts
1. **Bootstrap 5 & Theme Toggle (`0.1`):**
   - Translate the layout in `docs/DCA Backtest Chatbot — Fintech Wireframes.html` from Tailwind + Lucide to **Bootstrap 5.3** (`container-fluid`, `row`, `col-lg-5`, `col-lg-7`, `card`, `table`) and **Bootstrap Icons** (`bi-*`).
   - Implement the **System / Dark / Light** cycler using Bootstrap 5.3's `data-bs-theme="dark" | "light"` on `<html>`.
2. **Component Tree Deconstruction (`0.2`):**
   - **Layout Containers:** `<Navbar />` (brand, dataset badge, theme cycler, auth status), `<TerminalLayout />`, `<WorkspaceTabs />` (`equity | years | rolling`).
   - **Atomic Units:** `<ChatMessageBubble />`, `<QuickPromptChips />`, `<ParamBar />`, `<KpiCard />`, `<EquityChart />`, `<YearBreakdownRow />`, `<RollingWindowRow />`.
3. **MariaDB Schema & Field Contracts (`0.3`):**
   Keep SQL aliases and JSON DTO keys identical (`camelCase` in JSON via SQL `AS` aliases) across MariaDB, Express, and React:

   | Table | Key Columns | Purpose |
   |---|---|---|
   | `users` | `id`, `email`, `password_hash`, `created_at` | User accounts for saved runs & chat history |
   | `market_candles` | `symbol`, `timeframe`, `candle_date`, `close_price` (`DECIMAL(18,8)`) | Daily BTC/USDT OHLCV seeded via CCXT / mock fixture |
   | `backtest_runs` | `id`, `user_id`, `symbol`, `amount`, `freq`, `start_date`, `end_date`, `mode`, `total_invested`, `final_value`, `squeeze_pct`, `sharpe`, `created_at` | Persisted single-run and rolling-window results |
   | `chat_messages` | `id`, `user_id`, `run_id`, `role`, `content`, `created_at` | Persisted conversational audit trail |

---

### Phase 1–2: Frontend Architecture & State Stratification
1. **JSX & One-Way Data Flow (`1.1–1.2`):**
   - `<TerminalPage />` passes read-only `result` / `rollingResults` props down to `<KpiGrid />`, `<EquityChart />`, `<YearBreakdownTable />`, and `<RollingTable />`, while receiving `onRunBacktest(params)` and `onSelectRollingWindow(win)` callbacks from children.
   - Include custom CSV upload (`Date,Close`) and one-click CSV / standalone HTML report export as specified in the Capstone Proposal.
2. **Client-Side Routing (`1.3`):**
   - Use `wouter` (`<Switch>`, `<Route>`) for `/`, `/history`, `/runs/:id`, `/login`, and `/register` so navigation never triggers full page reloads.
3. **State Diagnostic Matrix (`2.1–2.4`):**
   - **Ephemeral (`useState`):** Chat input draft, active workspace tab (`equity | years | rolling`), form inputs (`amount`, `freq`, `startDate`, `endDate`), loading/error states.
   - **Routing (`wouter`):** Active view and `/runs/:id` detail inspection.
   - **Global Atoms (`jotai`):** `authAtom`, `activeResultAtom`, `rollingResultsAtom`, `chatHistoryAtom`, `datasetMetaAtom`, `themeModeAtom` (`system | dark | light`).
   - **Persistent (`localStorage`):** `satoshi_jwt` and `satoshi_theme` (wrapped in `try/catch`).

---

### Phase 3–4: 3-Tier Backend, CCXT Seeding, Math Parity & Transactions
1. **Connection Pool & Seeder (`3.1`):**
   - `server/config/db.js`: `mysql2/promise` pool with `connectionLimit: 10`.
   - `server/scripts/seed.js`: Fetches daily `BTC/USDT` candles via `ccxt` (`binance` / `kraken`) from `2017-01-01` to today and upserts into `market_candles` (`INSERT ... ON DUPLICATE KEY UPDATE close_price = VALUES(close_price)`).
   - If offline or exchange API is unavailable, automatically falls back to `server/scripts/mock_btc_2015_2026.json` so local setup and grading never fail.
2. **3-Tier Separation (`3.2–3.4`):**
   - **Data Layer (`server/data/`):** `candleRepo.js` (queries `market_candles` with `CAST(close_price AS DOUBLE) AS closePrice`) and `backtestRepo.js` / `userRepo.js`. Zero business logic.
   - **Service Layer (`server/services/dcaService.js`):** JS port of `docs/92_dca_backtest.py`:
     - `parseOffset` (`3y` → 36 months, `6m` → 6 months)
     - `dcaBacktest` (supports `D`, `W`, `MS`, `QS`, `YS` schedules)
     - `runDca` & `runRolling`
     - `squeeze` (`dcaReturnPct - lumpSumReturnPct`), annualized Sharpe (`sqrt(252) * mean / std`), and `yearBreakdown`.
     - *Parity note:* `92_dca_backtest.py` line 142 sets `avg_price` to the final close price and ignores `initial_cash`. Compute true weighted average cost basis (`totalInvested / totalUnits`) for `avgPrice` while documenting the improvement.
   - **Router Layer (`server/routes/`):** Thin Express routers (`POST /api/backtests/run`, `GET /api/backtests/history`, `GET /api/backtests/:id`, `DELETE /api/backtests/:id`, `GET /api/candles/meta`, `POST /api/chat`).
3. **Transactions & DTOs (`4.1–4.2`):**
   - Wrap saving a `backtest_runs` row + associated `chat_messages` rows in `conn.beginTransaction()` → `commit()` with `rollback()` in `catch`.
   - Use SQL `CAST(... AS DOUBLE)` on decimal columns and strip `password_hash` from all user DTOs.

---

### Phase 5–6: Stateless JWT Auth & Network Lifecycle
1. **Stateless JWT Gate (`5.1–5.2`):**
   - `POST /api/auth/register`: Hashes password with `bcryptjs` (`saltRounds: 10`) and returns signed JWT.
   - `POST /api/auth/login`: Verifies with `bcrypt.compare` and signs `{ userId }` with `process.env.JWT_SECRET`.
   - `AuthenticateWithJWT` middleware verifies `Authorization: Bearer <token>` and attaches `req.userId`. All history/detail/delete queries filter by `WHERE user_id = ?` to prevent IDOR.
2. **6-Step Network Lifecycle (`6`):**
   - On `<TerminalPage />` mount, `useEffect(..., [])` dispatches `api.get('/api/candles/meta')` and (if authenticated) `api.get('/api/backtests/history')` via Axios.
   - Express processes `AuthenticateWithJWT` → `Service` → `Data` → MariaDB and returns sanitized JSON, updating Jotai atoms and re-rendering KPI cards and Chart.js canvases.

---

### Phase 7: Extensible AI Tool Calling Loop (LO6 Compliance)
> **Security Improvement over Proposal Draft:** Keep `@google/genai` strictly on the Express backend (`server/services/aiService.js`) rather than browser `fetch`, so `GEMINI_API_KEY` is never exposed to the client.

1. **Tool Declarations (`7.1`):**
   - `run_single_dca`: `{ amount, freq, startDate, endDate }`
   - `run_rolling_dca`: `{ amount, freq, rollingWindow, rollingStep }`
   - `explain_metrics`: `{ metricName }`
2. **Natural Language Routing & Execution (`7.2–7.3`):**
   - `POST /api/chat` sends the user prompt + tool declarations to Gemini.
   - On tool call, the backend runs `dcaService.runDca()` / `dcaService.runRolling()` against MariaDB `market_candles`, persists the run + messages in a transaction, feeds computed metrics back to Gemini for a plain-English summary, and returns `{ reply, result, rollingResults }`.
   - **Graceful Fallback:** If `GEMINI_API_KEY` is unset or offline, fall back to a deterministic rule parser so the chat assistant remains functional during demos/grading.

---

## 3. Capstone Rubric Verification (LO4, LO5, LO6 & Submission)

- **LO4 (Mock Data & Automated Tests):**
  - `server/scripts/mock_btc_2015_2026.json` provides deterministic offline data.
  - `server/tests/dcaService.test.js` (`node --test`) verifies `parseOffset`, `MS`/`W`/`QS` schedules, `squeeze`, annualized `sharpe`, rolling windows, and zero/negative-contribution edge cases.
  - `client/` component smoke test via `vitest` (`npm run test:client`).
- **LO5 (Documentation, Diagrams & Commits):**
  - `README.md` with MariaDB setup, `.env.example`, API reference, manual test cases, and embedded Mermaid diagrams generated by `npm run arch:graph`.
  - Clean phase-by-phase **Conventional Commits** (`chore(init): ...`, `feat(db): ...`, `feat(dca): ...`, `feat(ai): ...`, `feat(ui): ...`).
- **Submission Checklist (`docs/5.SSG_Capstone.docx.pdf`):**
  - [ ] Update candidate Name & NRIC in [`docs/Capstone Proposal — DCA Backtest Chatbot (Module 8).pdf`](./Capstone%20Proposal%20%E2%80%94%20DCA%20Backtest%20Chatbot%20%28Module%208%29.pdf).
  - [ ] Run `npm test`, `npm run lint`, `npm run build`, `npm run arch:check`, and `npm run arch:graph`.
  - [ ] Package source code, `docs/`, `README.md`, and `.env.example` (excluding `node_modules/` and `.env`) into the final `.zip` for LMS submission.
