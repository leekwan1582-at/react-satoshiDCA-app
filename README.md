# SatoshiDCA

> *Turn plain-English questions into quantitative Bitcoin DCA backtests—without writing a single line of code.*

[![License: MIT](https://img.shields.io/badge/License-MIT-emerald.svg)](https://opensource.org/licenses/MIT)
[![Node.js](https://img.shields.io/badge/Node.js-ESM-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Bootstrap](https://img.shields.io/badge/Bootstrap-5.3-7952B3?logo=bootstrap&logoColor=white)](https://getbootstrap.com/)
[![MariaDB](https://img.shields.io/badge/MariaDB-3--Tier-003545?logo=mariadb&logoColor=white)](https://mariadb.org/)

---

## Description

**SatoshiDCA** is a full-stack financial simulation dashboard and conversational AI assistant built on the quantitative Dollar-Cost Averaging (DCA) engine derived from [`docs/92_dca_backtest.py`](docs/92_dca_backtest.py).

### The Problem It Solves
1. **High Technical Barrier to Quantitative Backtesting:** Reference engines like `92_dca_backtest.py` require Python environments, Pandas/PyArrow dependencies, CLI flags (`--file`, `--amount`, `--freq`, `--rolling`), and Parquet datasets—locking out non-technical investors.
2. **Timing Anxiety & DCA vs. Lump-Sum Uncertainty:** Retail investors struggle to measure whether systematic recurring buys actually reduce drawdown risk compared to a day-1 Lump-Sum commitment ("Squeeze"), or how strategies hold up across full 4-year market cycles.
3. **Fragmented Data & Non-Portable Insights:** Everyday savers lack a single workspace to run historical simulations, inspect risk-adjusted metrics, and export shareable audit reports.

### Target Audience
- **Demographics:** Retail investors and early-to-mid career working professionals aged **24–40** residing in Singapore.
- **Financial Profile:** Disciplined periodic savers allocating **SGD/USD 100–1,000/month** into volatile digital assets (e.g., `BTC/USDT`) over multi-year horizons.
- **Technical Proficiency:** Comfortable with modern consumer fintech apps (e.g., GrabInvest, Endowus, Syfe), but without Python, terminal, or statistical library experience.

---

## Features

- **Natural-Language AI Strategy Assistant (`POST /api/chat`):** Translates plain-English queries (e.g., *"Run $500 monthly from 2020-01-01 to 2024-01-01"*) into structured tool calls (`run_single_dca`, `run_rolling_dca`, `explain_metrics`, `analyze_backtest`) using configurable `LLM_PROVIDER` (`gemini` or local `llama`) and `LLM_TEMPERATURE`, with an automatic deterministic fallback parser when offline.
- **Simultaneous 3-Way Strategy Comparison:** Every single backtest automatically compares **Fixed DCA**, **Smart Dip (1.5x at ≥20% drawdown / 2.0x at ≥40% drawdown)**, and the **Lump-Sum Baseline** side-by-side—with optional **Initial Seed ($)** support.
- **Underwater Drawdown & Risk-Edge Analytics:** Computes Total-Budget volatility, Max Drawdown, Time Under Water %, annualized Sharpe, and live **Risk-Edge Insights** (December 2017 peak crash protection + the 4-year weekly profitability rule).
- **Grounded AI Model Analysis (`POST /api/chat/analyze`):** Renders structured Markdown insights via `react-markdown` and `remark-gfm` with **Good/Bad response** feedback, **Copy Response**, **Export to Docs (`.doc`)**, and **Export to Markdown (`.md`)**.
- **Stateless JWT Auth & Saved History:** Secure registration/login (`bcryptjs` + `jsonwebtoken`), `authenticateWithJWT` middleware preventing IDOR, and MariaDB transactional persistence (`backtest_runs` + `chat_messages`).
- **Responsive Fintech UI & Exports:** Bootstrap 5.3 with a **System / Dark / Light** theme switcher (`data-bs-theme`) plus one-click **CSV** and **standalone HTML** audit report exports.

---

## Screenshots

<!-- INSERT SCREENSHOT: Screen 1 — SatoshiDCA Dashboard showing ParamBar, KPI Grid, 3-Way Comparison Table, 4-line Equity Chart, and Risk-Edge Callout -->
> **Screen 1 — Dashboard & 3-Way Equity Comparison**  
![Dashboard & 3-Way Equity Comparison](docs/screenshots/dashboard.png)
> **Screen 2 — Underwater Drawdown & Rolling Windows**  
> Drawdown
![Underwater Drawdown](docs/screenshots/drawdown.png)
> rolling windows
![Rolling Windows](<docs/screenshots/Rolling -windows.png>)
> **Screen 3 — AI Strategy Assistant & Model Analysis**  
![AI Strategy Assistant & Model Analysis](docs/screenshots/ai-analysis.png)
> **Screen 4 — Login & Saved Backtest History**  
> Login
![login](docs/screenshots/login.png)
> Backtest history
![history](docs/screenshots/history.png)
---

## Technologies Used

| Layer | Technologies |
|---|---|
| **Frontend (`client/`)** | React 18, Vite 5, Bootstrap 5.3, Bootstrap Icons, Wouter (SPA routing), Jotai (atomic state), Axios (JWT interceptors), Chart.js + `react-chartjs-2`, `react-markdown` + `remark-gfm` |
| **Backend (`server/`)** | Node.js (ESM), Express 4, `mysql2/promise` (connection pool), `ccxt` (BTC/USDT OHLCV seeder), `bcryptjs`, `jsonwebtoken`, `dotenv`, `cors`, `@google/genai`, OpenAI-compatible `llama.cpp` fetch, `pino` + `pino-http` (structured logging + request IDs) |
| **Database** | MariaDB / MySQL (`users`, `market_candles`, `backtest_runs`, `chat_messages`) |
| **Tooling & QA** | `concurrently`, `dependency-cruiser` (architecture rules + Mermaid graphs), ESLint, `node --test`, Vitest + Testing Library (jsdom), `pino-pretty` (dev logs) |

---

## Architecture

Validated with `npm run arch:check` (`0` circular or layer violations).

### Frontend Component & State Flow
Source: [`docs/architectures/client-architecture-flow.mmd`](docs/architectures/client-architecture-flow.mmd)

```mermaid
flowchart LR

subgraph 0["client"]
subgraph 1["src"]
2["App.jsx"]
subgraph 3["atoms"]
4["index.js"]
end
subgraph 5["components"]
6["AiAnalysisPanel.jsx"]
7["ChatPanel.jsx"]
8["DrawdownChart.jsx"]
9["EquityChart.jsx"]
A["KpiGrid.jsx"]
B["Navbar.jsx"]
C["ParamBar.jsx"]
D["RiskEdgeCallout.jsx"]
E["RollingTable.jsx"]
F["YearBreakdownTable.jsx"]
end
G["main.jsx"]
subgraph H["pages"]
I["HistoryPage.jsx"]
J["LoginPage.jsx"]
K["TerminalPage.jsx"]
end
subgraph L["services"]
M["api.js"]
end
subgraph N["utils"]
O["exportReport.js"]
end
end
end
2-->B
2-->I
2-->J
2-->K
6-->O
B-->4
G-->2
I-->4
I-->M
J-->4
J-->M
K-->4
K-->6
K-->7
K-->8
K-->9
K-->A
K-->C
K-->D
K-->E
K-->F
K-->M
K-->O
```

### Backend 3-Tier Flow (`routes` → `services` → `data`)
Source: [`docs/architectures/server-architecture-flow.mmd`](docs/architectures/server-architecture-flow.mmd)

```mermaid
flowchart LR

subgraph 0["server"]
subgraph 1["config"]
2["db.js"]
3["env.js"]
end
subgraph 4["data"]
5["backtestRepo.js"]
6["candleRepo.js"]
7["userRepo.js"]
end
subgraph 8["middleware"]
9["auth.js"]
end
subgraph U["routes"]
V["auth.js"]
W["backtests.js"]
X["candles.js"]
Y["chat.js"]
end
Z["server.js"]
subgraph 10["services"]
11["aiService.js"]
12["authService.js"]
13["dcaService.js"]
end
end
5-->2
6-->2
7-->2
V-->9
V-->12
W-->9
W-->13
X-->13
Y-->9
Y-->11
Z-->3
Z-->V
Z-->W
Z-->X
Z-->Y
Z-->11
11-->3
11-->5
11-->13
12-->3
12-->7
13-->5
13-->6
```

### Database Logical Diagram (MariaDB)
Source: [`docs/db/schema-erd.mmd`](docs/db/schema-erd.mmd) · DDL: [`server/schema.sql`](server/schema.sql)

```mermaid
erDiagram
    direction LR 
    users ||--o{ backtest_runs : "owns (ON DELETE CASCADE)"
    users ||--o{ chat_messages : "writes (ON DELETE CASCADE)"
    backtest_runs ||--o{ chat_messages : "linked to (ON DELETE SET NULL)"

    users {
        INT id PK
        VARCHAR email UK
        VARCHAR password_hash
        TIMESTAMP created_at
    }

    backtest_runs {
        INT id PK
        INT user_id FK
        VARCHAR symbol
        DECIMAL amount
        VARCHAR freq
        DATE start_date
        DATE end_date
        ENUM mode
        DECIMAL total_invested
        DECIMAL final_value
        DECIMAL squeeze_pct
        DECIMAL sharpe
        TIMESTAMP created_at
    }

    chat_messages {
        INT id PK
        INT user_id FK
        INT run_id FK
        ENUM role
        TEXT content
        TIMESTAMP created_at
    }

    market_candles {
        BIGINT id PK
        VARCHAR symbol UK
        VARCHAR timeframe UK
        DATE candle_date UK
        DECIMAL open_price
        DECIMAL high_price
        DECIMAL low_price
        DECIMAL close_price
        DECIMAL volume
    }
```

---


## AI Tool Calling

SatoshiDCA uses **structured LLM function/tool calling** in [`server/services/aiService.js`](server/services/aiService.js) so natural-language chat prompts execute real quantitative backtests against MariaDB market candles instead of letting the LLM hallucinate numbers.

### 1. Registered Tools (`TOOL_DECLARATIONS`)
| Tool Name | Purpose | Key Arguments |
|---|---|---|
| `run_single_dca` | Runs a 3-way single-period DCA backtest (Fixed DCA vs. Smart Dip vs. Lump-Sum) | `amount`, `freq` (`D`, `W`, `MS`, `QS`, `YS`), `startDate`, `endDate` |
| `run_rolling_dca` | Runs overlapping rolling-window backtests across historical cycles | `amount`, `freq`, `rollingWindow` (e.g. `3y`, `4y`), `rollingStep` (e.g. `1y`, `1m`) |
| `explain_metrics` | Returns grounded definitions for `squeeze`, `sharpe`, `smart_dip`, or `drawdown` | `metricName` |

### 2. Execution & Validation Flow (`POST /api/chat`)
1. **Provider Selection:** `handleChat()` reads `LLM_PROVIDER` (`gemini` via `@google/genai` or `llama` via OpenAI-compatible `/v1/chat/completions` with `LLM_TIMEOUT_MS` timeout).
2. **Tool Call & Argument Normalization:** When the model emits a tool call, `normalizeBacktestToolArgs()` validates and coerces `amount`, `freq`, ISO dates (`YYYY-MM-DD`), and rolling offsets (`^\d+[ym]$`) before `executeToolCall()` invokes `dcaService`.
3. **Grounded Synthesis:** The exact JSON output from `dcaService` is passed back to the model as a tool response so the final natural-language reply cites only computed figures.
4. **Deterministic Fallback:** If `GEMINI_API_KEY` is unset/placeholder or the local `llama` server is unreachable, `parsePromptFallback()` + `formatDeterministicReply()` parse the prompt locally and execute the same `executeToolCall()` pipeline with zero downtime.
5. **Mode-Aware AI Analysis (`POST /api/chat/analyze`):** `analyzeBacktest()` evaluates either a single run (`{ result }`) or rolling windows (`{ rollingResults }`), returning structured Markdown plus a data-grounded **Summary / Conclusion** verdict (`DCA Strategy Working`, `DCA Strategy Mixed / Conditional`, or `DCA Strategy Not Working`).

---

## Market Data Seeding & Deterministic Mock Fixture (`seed.js`)

SatoshiDCA populates `market_candles` (and powers offline unit/integration tests) via [`server/scripts/seed.js`](server/scripts/seed.js):

1. **Live Exchange Fetch (`fetchCcxtCandles`):** When `npm run seed` runs, it first attempts to fetch daily (`1d`) `BTC/USDT` OHLCV candles from Binance starting `2017-01-01` using `ccxt` (with rate limiting enabled).
2. **Offline Deterministic Fallback (`generateDeterministicMockCandles`):** If the CCXT API is unreachable, `seed.js` falls back to a cached JSON fixture or calls `generateDeterministicMockCandles()`, which synthesizes deterministic daily `BTC/USDT` candles from **`2015-01-01` to `2026-12-01`** using a fixed starting price (`$315.00`), daily drift (`0.00145`), and dual-frequency cyclical volatility (`Math.sin(dayIdx / 210) * 0.012 + Math.cos(dayIdx / 47) * 0.008`).
3. **Idempotent Database Upsert (`upsertCandles`):** Candles are written transactionally into MariaDB (`market_candles`) using `ON DUPLICATE KEY UPDATE`, making re-seeding safe.
4. **Zero-DB Test Fixture:** Server unit and route integration tests import `generateDeterministicMockCandles()` directly in memory—so `npm test` runs deterministically without requiring a live exchange connection or MariaDB.

---

## Installation

### Prerequisites
- **Node.js** v20+ and **npm**
- **MariaDB** (or MySQL) running locally

### 1. Clone & Install Dependencies
```bash
git clone git@github.com:leekwan1582-at/react-satoshiDCA-app.git
cd react-satoshiDCA-app

npm install
npm --prefix server install
npm --prefix client install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` (and/or `server/.env`) and fill in your MariaDB credentials, JWT secret, and optional LLM settings:
```bash
cp .env.example .env
```

Key variables in `.env`:
```env
PORT=5000
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_mariadb_password
DB_NAME=satoshidca
JWT_SECRET=replace_with_a_long_random_secret_string

# LLM Provider: "gemini" or "llama" (falls back deterministically if unset)
LLM_PROVIDER=gemini
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.1-flash-lite
LLM_TEMPERATURE=0.7
LLM_TIMEOUT_MS=15000

# Structured logging (pino): trace|debug|info|warn|error|silent
LOG_LEVEL=info
LOG_PRETTY=false
# Optional NDJSON file sink (directory is created automatically); empty = stdout only
LOG_FILE=
```

### 3. Initialize MariaDB & Seed Market Data
Apply [`server/schema.sql`](server/schema.sql) and seed historical `BTC/USDT` daily candles (fetches live via CCXT, or falls back to the deterministic 2015–2026 fixture):
```bash
mysql -u root -p < server/schema.sql
npm run seed
```

---

## Usage

### Run Development Servers
Starts both Express (`http://localhost:5000`) and Vite (`http://localhost:5173` with `/api` proxy) concurrently:
```bash
npm run dev
```

### Example Chat Prompts
Try these in the **AI Strategy Assistant** panel:
- `"Run $500 monthly from 2020-01-01 to 2024-01-01"`
- `"Run rolling 4y window with $100 weekly"`
- `"Why is DCA better for risk management?"`
- `"What does Squeeze mean?"`

### Core API Endpoints
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Server & active `LLM_PROVIDER` status |
| `GET` | `/api/candles/meta` | Public | `BTC/USDT` candle count and date range |
| `POST` | `/api/auth/register` | Public | Register user (`bcryptjs`) & mint JWT |
| `POST` | `/api/auth/login` | Public | Verify credentials & mint JWT |
| `POST` | `/api/backtests/run` | Optional JWT | Run 3-way Single or Rolling backtest |
| `GET` | `/api/backtests/risk-edge` | Public | Dec 2017 peak protection & 4-year rule stats |
| `GET` | `/api/backtests/history` | Required JWT | List authenticated user's saved runs |
| `POST` | `/api/chat` | Optional JWT | Natural-language tool-calling assistant |
| `GET` | `/api/chat/history` | Required JWT | Hydrate the authenticated user's chat transcript |
| `POST` | `/api/chat/analyze` | Optional JWT | Grounded Markdown Model Analysis |

### Verification & Architecture Checks
```bash
npm test        # Runs server (node --test) and client (Vitest) suites
npm run lint    # Runs ESLint on client/
npm run build   # Builds production client bundle
npm run arch:check  # Validates 3-tier backend & React dependency rules
npm run arch:graph  # Regenerates Mermaid diagrams in docs/*.mmd
```

---

## Contributing

Contributions are welcome! Please follow the repository's 3-tier architecture rules (`npm run arch:check`) and Conventional Commits format (`feat(...)`, `fix(...)`, `docs(...)`):
1. Fork the repository and create a feature branch (`git checkout -b feat/your-feature`).
2. Ensure `npm test`, `npm run lint`, and `npm run arch:check` pass.
3. Commit your changes and open a Pull Request.

```bash
git branch -r
```
> Results
- origin/feat/auth-hardening-and-storage
- origin/feat/risk-drawdown-ai-analysis
- origin/main
---

## License

This project is licensed under the **MIT License**.  
Copyright (c) 2026 **SOW LEE KWAN**.

---

## Acknowledgments

- Quantitative DCA baseline derived from [`docs/92_dca_backtest.py`](docs/92_dca_backtest.py).
- Built for **Module 8: Capstone — Modern Frameworks for Software Development** (BELLS Institute of Higher Learning).
- Market data powered by [CCXT](https://github.com/ccxt/ccxt); charts powered by [Chart.js](https://www.chartjs.org/); AI orchestration powered by [Google Gemini](https://ai.google.dev/) / [llama.cpp](https://github.com/ggerganov/llama.cpp).
