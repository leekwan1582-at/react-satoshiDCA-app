# SatoshiDCA — Full-Stack Implementation Plan (Submission Edition)

> **Status:** Implemented & Verified (17/17 server tests, 3/3 client tests, `arch:check` 0 violations)  
> **Target Rubric:** Module 8 Capstone ([`docs/5.SSG_Capstone.docx.pdf`](./5.SSG_Capstone.docx.pdf)) — Learning Outcomes **LO1–LO6**  
> **Architecture Blueprint:** 8-Phase Pipeline ([`docs/full-stack-pipeline.txt`](./full-stack-pipeline.txt))  
> **Math Reference:** [`docs/92_dca_backtest.py`](./92_dca_backtest.py)  
> **Visual Blueprint:** [`docs/DCA Backtest Chatbot — Fintech Wireframes.html`](./DCA%20Backtest%20Chatbot%20%E2%80%94%20Fintech%20Wireframes.html)  
> **Auth Spec:** [`docs/auth_implementation_plan.md`](./auth_implementation_plan.md)  
> **Note on Scope:** [`docs/Industry Project 2 Marking Scheme.pdf`](./Industry%20Project%202%20Marking%20Scheme.pdf) (e-commerce + Stripe + HBS/EJS) is **not** part of Module 8 Capstone and is excluded.

---

## 1. Workspace & Monorepo Setup

The repository is organized as a root-orchestrated `client/` + `server/` monorepo with `concurrently` for single-terminal dev and `dependency-cruiser` for architecture enforcement and Mermaid diagram generation:

```text
react-satoshiDCA-app/
├── docs/
│   ├── architectures/                     # client-architecture-flow.mmd & server-architecture-flow.mmd
│   ├── db/schema-erd.mmd                  # MariaDB logical ER diagram (Mermaid)
│   ├── screenshots/                       # Application screen captures for README & Proposal
│   ├── Capstone Proposal — DCA Backtest Chatbot (Module 8).docx
│   ├── SatoshiDCA_implementation_plan.md
│   └── auth_implementation_plan.md
├── .dependency-cruiser.cjs                # Enforces 3-tier backend & one-way React dependencies
├── .env.example                           # Documented env vars (DB_*, JWT_SECRET, LLM_PROVIDER, etc.)
├── package.json                           # Root scripts: dev, test, seed, lint, build, arch:check, arch:graph
├── README.md                              # Setup, architecture, ERD, API, testing & credits (LO5)
├── client/                                # React 18 + Vite 5 + Bootstrap 5.3
│   ├── src/
│   │   ├── atoms/index.js                 # Jotai global state (token, user, activeResult, rollingResults, chat, theme)
│   │   ├── components/                    # Navbar, ChatPanel, ParamBar, KpiGrid, EquityChart, DrawdownChart,
│   │   │                                  # AiAnalysisPanel, YearBreakdownTable, RollingTable, RiskEdgeCallout
│   │   ├── pages/                         # TerminalPage, HistoryPage, LoginPage
│   │   ├── services/api.js                # Axios instance with JWT request & 401 expiry interceptors
│   │   ├── utils/exportReport.js          # CSV, HTML, Markdown (.md), and Word/Docs (.doc) exports
│   │   ├── App.jsx                        # Wouter <Switch> / <Route>
│   │   ├── App.test.js                    # Vitest export suite
│   │   └── main.jsx
│   └── vite.config.js                     # Proxy /api -> http://localhost:5000
└── server/                                # Express 3-Tier Backend + MariaDB + CCXT + Gemini/Llama
    ├── config/                            # env.js (loadEnv, getJwtSecret), db.js (mysql2/promise pool)
    ├── schema.sql                         # MariaDB DDL (users, market_candles, backtest_runs, chat_messages)
    ├── scripts/seed.js                    # CCXT BTC/USDT daily OHLCV -> MariaDB (with deterministic fallback)
    ├── data/                              # "The Vault" (candleRepo.js, backtestRepo.js, userRepo.js)
    ├── services/                          # "The Brain" (dcaService.js, authService.js, aiService.js)
    ├── routes/                            # "The Triage Desk" (auth.js, backtests.js, candles.js, chat.js)
    ├── middleware/auth.js                 # authenticateWithJWT & optionalJWT
    ├── tests/                             # node --test suites (dcaService, aiService, auth, seed)
    └── server.js                          # Express app entrypoint
```

### Root `package.json` Scripts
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
    "arch:graph:client": "depcruise client/src/main.jsx --include-only \"^client/src\" --collapse \"^client/src/(components|hooks|pages|services|atoms)/[^/]+\" --output-type mermaid > docs/architectures/client-architecture-flow.mmd",
    "arch:graph:server": "depcruise server/server.js --include-only \"^server\" --collapse \"^server/(routes|services|data|middleware|config)/[^/]+\" --output-type mermaid > docs/architectures/server-architecture-flow.mmd"
  }
}
```

### Dependencies
- **Root (`devDependencies`):** `concurrently`, `dependency-cruiser`
- **Client:** `react`, `react-dom`, `bootstrap`, `bootstrap-icons`, `wouter`, `jotai`, `axios`, `chart.js`, `react-chartjs-2`, `react-markdown`, `remark-gfm` (dev: `vite`, `@vitejs/plugin-react`, `eslint`, `vitest`)
- **Server:** `express`, `mysql2`, `ccxt`, `bcryptjs`, `jsonwebtoken`, `dotenv`, `cors`, `@google/genai`

---

## 2. Phase-by-Phase Implementation Summary

### Phase 0: Wireframes, Component Tree & Schema Contracts
1. **Bootstrap 5 & Theme Toggle (`0.1`):**
   - Translated `docs/DCA Backtest Chatbot — Fintech Wireframes.html` into **Bootstrap 5.3** (`container-fluid`, `row`, `col-lg-5`, `col-lg-7`, `card`, `table`) and **Bootstrap Icons** (`bi-*`), with a **System / Dark / Light** cycler (`data-bs-theme`).
2. **Component Tree (`0.2`):**
   - `<Navbar />`, `<TerminalPage />`, `<HistoryPage />`, `<LoginPage />`, `<ChatPanel />`, `<ParamBar />`, `<KpiGrid />`, `<EquityChart />`, `<DrawdownChart />`, `<AiAnalysisPanel />`, `<YearBreakdownTable />`, `<RollingTable />`, and `<RiskEdgeCallout />`.
3. **MariaDB Schema & Field Contracts (`0.3`):**
   - Documented in [`server/schema.sql`](../server/schema.sql) and [`docs/db/schema-erd.mmd`](./db/schema-erd.mmd) (`users`, `market_candles`, `backtest_runs`, `chat_messages`) with `camelCase` JSON DTO aliases.

### Phase 1–2: Frontend Architecture & State Stratification
1. **One-Way Data Flow (`1.1–1.2`):** `<TerminalPage />` coordinates API calls and Jotai atoms, passing read-only props to child components and receiving `onRunBacktest`, `onSendMessage`, `onSelectRollingWindow`, and `onRunAnalysis` callbacks.
2. **Client-Side Routing (`1.3`):** `wouter` handles `/`, `/history`, `/login`, and `/register`.
3. **State Stratification (`2.1–2.4`):**
   - **Ephemeral (`useState`):** Chat draft, workspace tabs (`equity | years | drawdown | analysis | rolling`), form inputs (`mode`, `amount`, `initialCash`, `freq`, `startDate`, `endDate`), loading/error/feedback states.
   - **Global Atoms (`jotai`):** `tokenAtom`, `userAtom`, `themeModeAtom`, `activeResultAtom`, `rollingResultsAtom`, `chatHistoryAtom`, `datasetMetaAtom`.
   - **Persistent (`localStorage`):** `satoshi_jwt`, `satoshi_user`, `satoshi_email`, `satoshi_theme` (wrapped in `try/catch`).

### Phase 3–4: 3-Tier Backend, CCXT Seeding, Math Parity & Transactions
1. **Connection Pool & Seeder (`3.1`):**
   - `server/config/db.js`: `mysql2/promise` pool (`connectionLimit: 10`).
   - `server/scripts/seed.js`: Seeds `3,403` live daily `BTC/USDT` candles via `ccxt.binance()`, with automatic deterministic fallback (`generateDeterministicMockCandles()` 2015–2026) when offline.
2. **3-Tier Separation (`3.2–3.4`):**
   - **Data (`server/data/`):** `candleRepo.js` (`CAST(close_price AS DOUBLE)`), `backtestRepo.js`, `userRepo.js`.
   - **Service (`server/services/dcaService.js`):** JS port of `92_dca_backtest.py` (`parseOffset`, `dcaBacktest`, `runDca`, `runDcaWithComparison`, `runRolling`, `computeRiskEdgeInsights`). Computes simultaneous **Fixed DCA vs. Smart Dip (1.5x/2x) vs. Lump-Sum Baseline**, Total-Budget volatility & underwater drawdown, Time-Weighted Sharpe, weighted `avgPrice`, and live Risk-Edge insights (`GET /api/backtests/risk-edge`).
   - **Routes (`server/routes/`):** `auth.js`, `candles.js`, `backtests.js`, `chat.js`.
3. **Transactions & DTOs (`4.1–4.2`):** `saveBacktestWithMessages` and `createUser` wrap multi-step writes in `beginTransaction()` → `commit()` / `rollback()`.

### Phase 5–6: Stateless JWT Auth & Network Lifecycle
- `authService.js` hashes passwords with `bcryptjs` (`SALT_ROUNDS = 10`) and verifies via `bcrypt.compare` (one-way hashing, never decryption).
- `getJwtSecret()` in `server/config/env.js` enforces a non-default `JWT_SECRET` in production.
- `authenticateWithJWT` guards `/api/auth/me`, `/api/backtests/history`, and `GET/DELETE /api/backtests/:id` (`WHERE user_id = ?`); `optionalJWT` enables guest exploration while persisting authenticated runs.
- Axios interceptors in `client/src/services/api.js` attach `Bearer <token>` and clear stale tokens on `401`.

### Phase 7: Multi-Provider AI Tool Calling & Grounded Model Analysis (LO6)
- `server/services/aiService.js` routes `LLM_PROVIDER=gemini` (`@google/genai`) or `LLM_PROVIDER=llama` (OpenAI-compatible `LLAMA_BASE_URL/v1/chat/completions`) with configurable `LLM_TEMPERATURE`, falling back deterministically when offline.
- Supports 4 tools: `run_single_dca`, `run_rolling_dca`, `explain_metrics`, and grounded `analyze_backtest` (`POST /api/chat/analyze`).
- `AiAnalysisPanel.jsx` renders results via `react-markdown` + `remark-gfm` (with a 3-way GFM comparison table) and provides **Good response**, **Bad Response**, **Copy Response**, **Export to docs (`.doc`)**, and **Export to markdown (`.md`)**.

---

## 3. Capstone Submission Checklist (`docs/5.SSG_Capstone.docx.pdf`)

- [x] **LO1–LO2 (Target Audience & Features):** Documented in Proposal and `README.md`.
- [x] **LO3 (Proof of Concept):** Full-stack React + Bootstrap 5 + Express + MariaDB app operational.
- [x] **LO4 (Mock Data & Tests):** `generateDeterministicMockCandles()` + `17` server `node --test` tests + `3` client `vitest` tests passing.
- [x] **LO5 (Docs, Diagrams & Commits):** `README.md`, `docs/db/schema-erd.mmd`, `docs/architectures/*.mmd`, `npm run arch:check` (`0` violations), and Conventional Commits pushed to GitHub.
- [x] **LO6 (AI Integration):** Backend-only multi-provider tool calling + grounded `analyze_backtest` Markdown panel with deterministic fallback.
- [ ] **Final Packaging:**
  - Insert Candidate Name & NRIC in Section 1 of [`Capstone Proposal — DCA Backtest Chatbot (Module 8).docx`](./Capstone%20Proposal%20%E2%80%94%20DCA%20Backtest%20Chatbot%20%28Module%208%29.docx) and paste screenshots into the 4 placeholder boxes (and `docs/screenshots/`).
  - Merge feature branches into `main` on GitHub and push final `README.md` / `docs/`.
  - Package source code, `docs/`, `README.md`, and `.env.example` (excluding `node_modules/` and `.env`) into the final `.zip` for LMS submission.
