import 'dotenv/config';
import express from 'express';
import path from 'path';
import { checkPolymarketCompliance } from './src/bot/complianceGate.ts';
import {
  getIntegrationSecretStatus,
  runAgentPipelineCycle,
  testLlmIntegrationConnection,
  validateOpenAiCompatibleBaseUrl,
} from './src/bot/langGraphRunner.ts';
import { refreshPaperTradesMarkToMarket } from './src/bot/paperSettlement.ts';
import { fetchLivePolymarketContracts } from './src/bot/polymarketClient.ts';
import { runRealPolymarketBacktest } from './src/bot/realBacktest.ts';
import { fetchTopPolymarketTraders } from './src/bot/smartMoneyClient.ts';
import { readBotStore, writeBotStore } from './src/bot/stateStore.ts';
import { computeSimulationMetrics } from './src/data/polyquantData.ts';
import type { PipelineConfig, SimulationParams } from './src/types/polyquant.ts';

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

function sanitizeSimParams(raw: unknown, current: SimulationParams): SimulationParams {
  if (!raw || typeof raw !== 'object') return current;
  const obj = raw as Record<string, unknown>;
  const capital =
    typeof obj.capital === 'number' && Number.isFinite(obj.capital)
      ? Math.min(1_000_000, Math.max(50, obj.capital))
      : current.capital;
  const maxPosPct =
    typeof obj.maxPosPct === 'number' && Number.isFinite(obj.maxPosPct)
      ? Math.min(10, Math.max(0.5, obj.maxPosPct))
      : current.maxPosPct;
  const minEdgePct =
    typeof obj.minEdgePct === 'number' && Number.isFinite(obj.minEdgePct)
      ? Math.min(20, Math.max(1, obj.minEdgePct))
      : current.minEdgePct;
  return { capital, maxPosPct, minEdgePct };
}

function sanitizePipelineConfig(raw: unknown, current: PipelineConfig): PipelineConfig {
  if (!raw || typeof raw !== 'object') return current;
  const obj = raw as Record<string, unknown>;
  const allowedProviders = new Set([
    'Built-in AI Proxy',
    'NVIDIA NIM (OpenAI-Compatible)',
    'OmniRoute (OpenAI-Compatible)',
    'OpenRouter (OpenAI-Compatible)',
    'Custom OpenAI Endpoint',
  ]);
  const allowedFallbacks = new Set(['sklearn Predictor + HOLD', 'Strict HOLD']);

  const primaryProvider = allowedProviders.has(String(obj.primaryProvider))
    ? (obj.primaryProvider as PipelineConfig['primaryProvider'])
    : current.primaryProvider;

  let customBaseUrl = current.customBaseUrl ?? '';
  if (typeof obj.customBaseUrl === 'string') {
    const trimmed = obj.customBaseUrl.trim();
    if (!trimmed) {
      customBaseUrl = '';
    } else {
      customBaseUrl = validateOpenAiCompatibleBaseUrl(trimmed);
    }
  }

  const rawModel = typeof obj.modelIdentifier === 'string' ? obj.modelIdentifier.trim() : '';
  const modelIdentifier =
    rawModel.length >= 2 && rawModel.length <= 120 && /^[a-zA-Z0-9._:/-]+$/.test(rawModel)
      ? rawModel
      : current.modelIdentifier;

  return {
    primaryProvider,
    customBaseUrl,
    modelIdentifier,
    timeoutMs:
      typeof obj.timeoutMs === 'number' && Number.isFinite(obj.timeoutMs)
        ? Math.min(30_000, Math.max(500, obj.timeoutMs))
        : current.timeoutMs,
    fallbackBehavior: allowedFallbacks.has(String(obj.fallbackBehavior))
      ? (obj.fallbackBehavior as PipelineConfig['fallbackBehavior'])
      : current.fallbackBehavior,
    minVolumeUsd:
      typeof obj.minVolumeUsd === 'number' && Number.isFinite(obj.minVolumeUsd)
        ? Math.min(5_000_000, Math.max(1000, obj.minVolumeUsd))
        : current.minVolumeUsd,
    maxKellyFraction:
      typeof obj.maxKellyFraction === 'number' && Number.isFinite(obj.maxKellyFraction)
        ? Math.min(0.1, Math.max(0.005, obj.maxKellyFraction))
        : current.maxKellyFraction,
    maxSpreadCents:
      typeof obj.maxSpreadCents === 'number' && Number.isFinite(obj.maxSpreadCents)
        ? Math.min(10, Math.max(0.5, obj.maxSpreadCents))
        : current.maxSpreadCents,
    dailyDrawdownHaltPct:
      typeof obj.dailyDrawdownHaltPct === 'number' && Number.isFinite(obj.dailyDrawdownHaltPct)
        ? Math.min(20, Math.max(1, obj.dailyDrawdownHaltPct))
        : current.dailyDrawdownHaltPct,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // 1. Bootstrap full workstation state + live markets + geoblock compliance + top traders
  app.get('/api/bot/bootstrap', async (_req, res) => {
    try {
      const store = readBotStore();
      const [compliance, liveData, tradersData] = await Promise.all([
        checkPolymarketCompliance(false),
        fetchLivePolymarketContracts(),
        fetchTopPolymarketTraders(),
      ]);
      const metrics = computeSimulationMetrics(
        store.simParams,
        store.upgraded,
        store.pipelineConfig
      );
      res.json({
        ...store,
        markets: liveData.markets,
        marketsSource: liveData.source,
        compliance,
        metrics,
        topTraders: tradersData.traders,
        tradersSource: tradersData.source,
        secretStatus: getIntegrationSecretStatus(),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to bootstrap bot state',
      });
    }
  });

  // 2. Polymarket ToS & Geoblock Compliance Check
  app.get('/api/compliance/geoblock', async (req, res) => {
    const force = req.query.refresh === '1';
    const compliance = await checkPolymarketCompliance(force);
    res.json(compliance);
  });

  // 3. Live Polymarket Gamma + CLOB Orderbook Fetch
  app.get('/api/markets/live', async (_req, res) => {
    const liveData = await fetchLivePolymarketContracts();
    res.json(liveData);
  });

  // 3b. Live Polymarket Top PNL Traders
  app.get('/api/traders/top', async (_req, res) => {
    const tradersData = await fetchTopPolymarketTraders();
    res.json(tradersData);
  });

  // 4. Execute Multi-Agent Cyclic Pipeline (Signal -> OSINT -> Risk -> Arbiter -> Reflection)
  app.post('/api/pipeline/cycle', async (req, res) => {
    try {
      const store = readBotStore();
      const body = (req.body ?? {}) as Record<string, unknown>;
      const marketId = typeof body.marketId === 'string' ? body.marketId : '';
      const queuePaperOrder = Boolean(body.queuePaperOrder);

      const liveData = await fetchLivePolymarketContracts();
      const market =
        liveData.markets.find((m) => m.id === marketId) ??
        (body.marketSnapshot && typeof body.marketSnapshot === 'object'
          ? (body.marketSnapshot as (typeof liveData.markets)[number])
          : liveData.markets[0]);

      const compliance = await checkPolymarketCompliance(false);
      const nextCycleNumber = store.cycleNumber + 1;

      const cycleResult = await runAgentPipelineCycle({
        market,
        config: store.pipelineConfig,
        simParams: store.simParams,
        upgraded: store.upgraded,
        compliance,
        cycleNumber: nextCycleNumber,
        queuePaperOrder,
      });

      const nextTrades = cycleResult.queuedTrade
        ? [cycleResult.queuedTrade, ...store.paperTrades].slice(0, 50)
        : store.paperTrades;

      const updatedStore = writeBotStore({
        ...store,
        cycleNumber: nextCycleNumber,
        paperTrades: nextTrades,
        lastCycleResult: cycleResult,
      });

      res.json({
        cycleResult,
        cycleNumber: updatedStore.cycleNumber,
        paperTrades: updatedStore.paperTrades,
        compliance,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Agent cycle execution failed',
      });
    }
  });

  // 5. Save Pipeline & Guardrail Config
  app.post('/api/pipeline/config', (req, res) => {
    try {
      const store = readBotStore();
      const nextConfig = sanitizePipelineConfig(req.body, store.pipelineConfig);
      const nextCycle = store.cycleNumber + 1;
      const updated = writeBotStore({
        ...store,
        pipelineConfig: nextConfig,
        cycleNumber: nextCycle,
      });
      const metrics = computeSimulationMetrics(
        updated.simParams,
        updated.upgraded,
        updated.pipelineConfig
      );
      res.json({
        pipelineConfig: updated.pipelineConfig,
        cycleNumber: updated.cycleNumber,
        metrics,
        secretStatus: getIntegrationSecretStatus(),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Invalid pipeline configuration',
      });
    }
  });

  // 5b. Test configured AI / OpenAI-compatible integration endpoint
  app.post('/api/integrations/test-llm', async (req, res) => {
    try {
      const store = readBotStore();
      const nextConfig = sanitizePipelineConfig(req.body, store.pipelineConfig);
      const result = await testLlmIntegrationConnection(nextConfig);
      res.json(result);
    } catch (err) {
      res.status(400).json({
        ok: false,
        provider: 'Unknown',
        model: '',
        latencyMs: 0,
        message: err instanceof Error ? err.message : 'Endpoint verification failed',
      });
    }
  });

  // 5c. Refresh OPEN paper trades with live CLOB mark-to-market & Polymarket settlement
  app.post('/api/paper-trades/refresh', async (_req, res) => {
    try {
      const store = readBotStore();
      const refreshed = await refreshPaperTradesMarkToMarket(store.paperTrades);
      const updated = writeBotStore({
        ...store,
        paperTrades: refreshed.trades,
      });
      res.json({
        paperTrades: updated.paperTrades,
        updatedCount: refreshed.updatedCount,
        settledCount: refreshed.settledCount,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to refresh paper trade marks',
      });
    }
  });

  // 5d. Clear benchmark trades and start a clean $0 live paper ledger
  app.post('/api/paper-trades/reset', (_req, res) => {
    const store = readBotStore();
    const updated = writeBotStore({
      ...store,
      paperTrades: [],
    });
    res.json({ paperTrades: updated.paperTrades });
  });

  // 6. Run Walk-Forward + Real Polymarket Closed-Market Backtest
  app.post('/api/backtest/run', async (req, res) => {
    const store = readBotStore();
    const nextParams = sanitizeSimParams(req.body, store.simParams);
    const nextRunId = store.runIdCounter + 1;
    const realBacktest = await runRealPolymarketBacktest({
      simParams: nextParams,
      config: store.pipelineConfig,
      upgraded: store.upgraded,
    });
    const updated = writeBotStore({
      ...store,
      simParams: nextParams,
      runIdCounter: nextRunId,
      realBacktest,
    });
    const metrics = computeSimulationMetrics(
      updated.simParams,
      updated.upgraded,
      updated.pipelineConfig
    );
    res.json({
      simParams: updated.simParams,
      runIdCounter: updated.runIdCounter,
      metrics,
      realBacktest: updated.realBacktest,
    });
  });

  // 7. Apply Strategy Upgrade (v2.3-wf -> v2.4-wf)
  app.post('/api/strategy/upgrade', (req, res) => {
    const store = readBotStore();
    const nextParams = sanitizeSimParams(req.body, store.simParams);
    const nextConfig: PipelineConfig = {
      ...store.pipelineConfig,
      minVolumeUsd: Math.max(store.pipelineConfig.minVolumeUsd, 25000),
    };
    const updated = writeBotStore({
      ...store,
      upgraded: true,
      simParams: nextParams,
      pipelineConfig: nextConfig,
      runIdCounter: store.runIdCounter + 1,
    });
    const metrics = computeSimulationMetrics(
      updated.simParams,
      updated.upgraded,
      updated.pipelineConfig
    );
    res.json({
      upgraded: updated.upgraded,
      pipelineConfig: updated.pipelineConfig,
      runIdCounter: updated.runIdCounter,
      metrics,
    });
  });

  // 8. Revert Strategy Upgrade (v2.4-wf -> v2.3-wf)
  app.post('/api/strategy/revert', (_req, res) => {
    const store = readBotStore();
    const updated = writeBotStore({
      ...store,
      upgraded: false,
      runIdCounter: store.runIdCounter + 1,
    });
    const metrics = computeSimulationMetrics(
      updated.simParams,
      updated.upgraded,
      updated.pipelineConfig
    );
    res.json({
      upgraded: updated.upgraded,
      runIdCounter: updated.runIdCounter,
      metrics,
    });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PolyQuant Workstation server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
