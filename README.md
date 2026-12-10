# PolyQuant Workstation

Self-hosted Polymarket prediction-market trading terminal. Live Gamma/CLOB market feed, multi-agent LangGraph-style signal pipeline, paper-trading ledger with mark-to-market, and real backtest audit over closed Polymarket contracts.

**PAPER MODE ONLY.** No wallet signing, no live order execution, no custody of funds. Not financial advice.

```
LangGraph-style pipeline
Signal (orderbook + momentum)
    ↓
OSINT (GDELT + Reddit news catalyst scan)
    ↓
Risk Guardrail (geoblock, min volume, max spread, Kelly cap — hard-coded, outside LLM control)
    ↓
Arbiter (Quarter-Kelly size, BUY_YES / BUY_NO / HOLD, paper order queue)
    ↓
Reflection (post-trade lesson, failure taxonomy, walk-forward strategy patch v2.3-wf → v2.4-wf)
```

## What it does

| Feature | Description |
|---|---|
| Live market feed | Polymarket Gamma API + CLOB order books (mid, bid/ask, spread, 24h volume, imbalance) |
| Top traders | Polymarket Data API leaderboard (PNL/volume snapshot fallback) |
| Compliance gate | Polymarket geoblock check — restricted/sanctioned jurisdictions forced to `PAPER_ONLY` |
| Agent pipeline | Signal → OSINT → Risk → Arbiter → Reflection with LLM (Gemini or OpenAI-compatible) |
| Quant math | Bayesian log-odds update, orderbook/whale/social deltas, modeled slippage, Quarter-Kelly sizing |
| Paper ledger | OPEN → mark-to-market from live CLOB → SETTLED_WIN/SETTLED_LOSS on resolution |
| Real backtest | Grades real closed/resolved Polymarket contracts using pre-settlement CLOB midpoint history (causal lookback only) |
| Walk-forward | Benchmark folds, calibration bins, price-tier edge breakdown |
| AI providers | Built-in AI Proxy (Gemini), NVIDIA NIM, OmniRoute, OpenRouter, Custom OpenAI endpoint |

## Project structure

```
PolyQuant/
├── server.ts              # Express API + Vite dev middleware (port 3000)
├── vite.config.ts
├── tsconfig.json
├── index.html
├── package.json
├── .env.example           # copy to .env and add your keys
├── README.md
├── data/                  # persisted bot store (polyquant_store.json)
│   └── polyquant_store.json
├── src/
│   ├── main.tsx
│   ├── App.tsx            # 3 tabs: terminal / backtest / integrations
│   ├── index.css
│   ├── types/polyquant.ts # shared TypeScript types
│   ├── data/polyquantData.ts   # snapshots, strategy versions, risk eval, metrics
│   ├── bot/
│   │   ├── server entry points
│   │   ├── complianceGate.ts   # Polymarket geoblock check
│   │   ├── polymarketClient.ts # Gamma + CLOB fetch
│   │   ├── smartMoneyClient.ts # leaderboard + whale flow
│   │   ├── socialScraper.ts    # GDELT + Reddit catalyst scan
│   │   ├── langGraphRunner.ts  # multi-agent pipeline + LLM inference
│   │   ├── quantMath.ts        # Bayesian quant + Kelly math
│   │   ├── paperSettlement.ts  # mark-to-market refresh
│   │   ├── realBacktest.ts     # closed-market backtest
│   │   └── stateStore.ts       # disk JSON store
│   └── components/
│       ├── TopBar.tsx
│       ├── LiveTerminalView.tsx
│       ├── BacktestCalibrationView.tsx
│       └── ApiIntegrationsView.tsx
└── design/                # design reference assets
```

## Install

Requires Node.js (v18+) and npm.

```bash
git clone https://github.com/marouanedaouyny-prog/PolyQuant.git
cd PolyQuant
npm install --legacy-peer-deps
cp .env.example .env
```

Edit `.env` and set at least one LLM key:

```
GEMINI_API_KEY="your_gemini_key"
# or
CUSTOM_LLM_API_KEY="your_openai_compatible_key"
CUSTOM_LLM_BASE_URL="https://api.openai.com/v1"
```

## Run

**Development** (Express + Vite HMR, http://localhost:3000):

```bash
npm run dev
```

**Production:**

```bash
npm run build
npm start        # node server.ts
```

Scripts:

| Script | Purpose |
|---|---|
| `npm run dev` | Start dev server with Vite middleware |
| `npm run start` | Run compiled production server |
| `npm run build` | Vite production build to `dist/` |
| `npm run preview` | Preview production build |
| `npm run lint` | TypeScript typecheck (`tsc --noEmit`) |
| `npm run clean` | Remove `dist/` and `server.js` |

## API endpoints

All under `http://localhost:3000`:

| Endpoint | Method | Description |
|---|---|---|
| `/api/bot/bootstrap` | GET | Full workstation state: markets, compliance, metrics, top traders, secrets |
| `/api/compliance/geoblock` | GET | Polymarket geoblock/enforcement tier check |
| `/api/markets/live` | GET | Live Gamma + CLOB market contracts |
| `/api/traders/top` | GET | Top Polymarket PNL traders |
| `/api/pipeline/cycle` | POST | Run one agent cycle (Signal → OSINT → Risk → Arbiter → Reflection) |
| `/api/pipeline/config` | POST | Save pipeline guardrail config |
| `/api/integrations/test-llm` | POST | Test configured AI endpoint |
| `/api/paper-trades/refresh` | POST | Refresh open paper trades mark-to-market |
| `/api/paper-trades/reset` | POST | Clear paper trade ledger |
| `/api/backtest/run` | POST | Run real backtest over closed Polymarket contracts |
| `/api/strategy/upgrade` | POST | Apply v2.4-wf strategy upgrade |
| `/api/strategy/revert` | POST | Revert to v2.3-wf |

## Configuration

Guardrails (editable in the Integrations tab or via `/api/pipeline/config`):

- `primaryProvider` — AI provider preset
- `minVolumeUsd` — minimum 24h volume to consider a market (default $25,000)
- `maxKellyFraction` — max bankroll fraction per trade (default 2.5%)
- `maxSpreadCents` — max CLOB spread in cents (default 3.0¢)
- `dailyDrawdownHaltPct` — daily drawdown circuit breaker (default 5%)
- `fallbackBehavior` — `sklearn Predictor + HOLD` or `Strict HOLD`

Simulation params (editable in Backtest tab):

- `capital` — simulated starting capital (default $1,000)
- `maxPosPct` — max position % (default 2.5%)
- `minEdgePct` — minimum edge in cents to trade (default 5.0¢)

## How the pipeline decides

1. **Signal** — pulls CLOB bid/ask imbalance, spread, momentum slope from live Gamma/CLOB.
2. **OSINT** — scans GDELT + Reddit for news catalysts on the market question, scores sentiment bias.
3. **Quant math** — Bayesian log-odds update combining orderbook + whale flow + social bias → posterior probability. Gross edge minus modeled slippage = net EV.
4. **Risk Guardrail** — hard-coded limits (geoblock, min volume, max spread, min edge, Kelly cap) outside LLM control. Vetoed or Held if any fail.
5. **Arbiter** — if approved, queues a Quarter-Kelly paper order (BUY_YES/BUY_NO).
6. **Reflection** — logs cycle result; losing trades feed the failure taxonomy (illiquid tail, low-OSINT, high-price reversal).

## Important disclaimers

- **Paper trading only.** No real money is executed. `executionMode` is always `PAPER_ONLY`.
- **Backtest results are simulated/historical.** They grade against resolved Polymarket contracts using pre-settlement prices, but they are not live trading results and do not predict future performance.
- **LLM signals can hallucinate.** Probability estimates come from a language model; verify independently before acting on anything.
- **Polymarket Terms of Use apply.** Geoblock enforcement is checked live; restricted jurisdictions are locked to paper mode.
- **Not financial advice, not a fund, not a broker.** Use at your own risk.

## License

Apache-2.0 (see `src/App.tsx` header).