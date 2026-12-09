/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiIntegrationsView } from '@/src/components/ApiIntegrationsView';
import { BacktestCalibrationView } from '@/src/components/BacktestCalibrationView';
import { LiveTerminalView } from '@/src/components/LiveTerminalView';
import { TopBar } from '@/src/components/TopBar';
import {
  computeSimulationMetrics,
  DEFAULT_PIPELINE_CONFIG,
  INITIAL_MARKETS,
} from '@/src/data/polyquantData';
import type {
  AgentCycleResult,
  BotBootstrapPayload,
  ComplianceStatus,
  IntegrationSecretStatus,
  MarketContract,
  PaperTradeEntry,
  PipelineConfig,
  RealBacktestSummary,
  SimulationParams,
  TopTraderSummary,
  WorkstationTab,
} from '@/src/types/polyquant';

function getTabFromHash(): WorkstationTab {
  const hash = window.location.hash.replace('#', '');
  if (hash === 'backtest' || hash === 'upgrade') return 'backtest';
  if (hash === 'integrations' || hash === 'pipeline') return 'integrations';
  return 'terminal';
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkstationTab>(getTabFromHash);
  const [markets, setMarkets] = useState<MarketContract[]>(INITIAL_MARKETS);
  const [marketsSource, setMarketsSource] = useState<'POLYMARKET_LIVE_API' | 'REPLAY_SNAPSHOT'>(
    'REPLAY_SNAPSHOT'
  );
  const [selectedMarketId, setSelectedMarketId] = useState<string>(INITIAL_MARKETS[0].id);
  const [upgraded, setUpgraded] = useState<boolean>(false);
  const [simParams, setSimParams] = useState<SimulationParams>({
    capital: 1000,
    maxPosPct: 2.5,
    minEdgePct: 5.0,
  });
  const [committedSimParams, setCommittedSimParams] = useState<SimulationParams>({
    capital: 1000,
    maxPosPct: 2.5,
    minEdgePct: 5.0,
  });
  const [pipelineConfig, setPipelineConfig] = useState<PipelineConfig>(DEFAULT_PIPELINE_CONFIG);
  const [paperTrades, setPaperTrades] = useState<PaperTradeEntry[]>([]);
  const [runIdCounter, setRunIdCounter] = useState<number>(42);
  const [cycleNumber, setCycleNumber] = useState<number>(418);
  const [compliance, setCompliance] = useState<ComplianceStatus | null>(null);
  const [lastCycleResult, setLastCycleResult] = useState<AgentCycleResult | null>(null);
  const [topTraders, setTopTraders] = useState<TopTraderSummary[]>([]);
  const [tradersSource, setTradersSource] = useState<'POLYMARKET_DATA_API' | 'SNAPSHOT'>('SNAPSHOT');
  const [secretStatus, setSecretStatus] = useState<IntegrationSecretStatus>({
    geminiKeyConfigured: false,
    customLlmKeyConfigured: false,
    polymarketSigningConfigured: false,
  });
  const [realBacktest, setRealBacktest] = useState<RealBacktestSummary | null>(null);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [isRunningCycle, setIsRunningCycle] = useState<boolean>(false);
  const [isRunningBacktest, setIsRunningBacktest] = useState<boolean>(false);
  const [isRefreshingTrades, setIsRefreshingTrades] = useState<boolean>(false);

  useEffect(() => {
    const onHashChange = () => setActiveTab(getTabFromHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/bot/bootstrap')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: BotBootstrapPayload | null) => {
        if (!active || !data) return;
        setUpgraded(data.upgraded);
        setSimParams(data.simParams);
        setCommittedSimParams(data.simParams);
        setPipelineConfig(data.pipelineConfig);
        setRunIdCounter(data.runIdCounter);
        setCycleNumber(data.cycleNumber);
        setPaperTrades(data.paperTrades);
        setCompliance(data.compliance);
        setLastCycleResult(data.lastCycleResult);
        setTopTraders(data.topTraders ?? []);
        setTradersSource(data.tradersSource ?? 'SNAPSHOT');
        if (data.secretStatus) {
          setSecretStatus(data.secretStatus);
        }
        if (data.realBacktest !== undefined) {
          setRealBacktest(data.realBacktest);
        }
        if (data.markets && data.markets.length > 0) {
          setMarkets(data.markets);
          setMarketsSource(data.marketsSource);
          setSelectedMarketId((prev) =>
            data.markets.some((m) => m.id === prev) ? prev : data.markets[0].id
          );
        }
      })
      .catch(() => {
        // Keep initial snapshot data if backend is unavailable
      });

    return () => {
      active = false;
    };
  }, []);

  const handleSelectTab = (tab: WorkstationTab) => {
    setActiveTab(tab);
    window.history.replaceState(null, '', `#${tab}`);
  };

  const metrics = useMemo(
    () => computeSimulationMetrics(committedSimParams, upgraded, pipelineConfig),
    [committedSimParams, upgraded, pipelineConfig]
  );

  const handleRunBacktest = useCallback(async () => {
    setCommittedSimParams(simParams);
    setIsRunningBacktest(true);
    try {
      const res = await fetch('/api/backtest/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(simParams),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          runIdCounter: number;
          realBacktest?: RealBacktestSummary | null;
        };
        setRunIdCounter(data.runIdCounter);
        if (data.realBacktest !== undefined) {
          setRealBacktest(data.realBacktest);
        }
        return;
      }
    } catch {
      // Fallback increment below
    } finally {
      setIsRunningBacktest(false);
    }
    setRunIdCounter((c) => c + 1);
  }, [simParams]);

  const handleRefreshPaperTrades = useCallback(async () => {
    if (isRefreshingTrades) return;
    setIsRefreshingTrades(true);
    try {
      const res = await fetch('/api/paper-trades/refresh', { method: 'POST' });
      if (res.ok) {
        const data = (await res.json()) as { paperTrades: PaperTradeEntry[] };
        setPaperTrades(data.paperTrades);
      }
    } catch {
      // Retain existing ledger
    } finally {
      setIsRefreshingTrades(false);
    }
  }, [isRefreshingTrades]);

  const handleResetPaperTrades = useCallback(async () => {
    try {
      const res = await fetch('/api/paper-trades/reset', { method: 'POST' });
      if (res.ok) {
        const data = (await res.json()) as { paperTrades: PaperTradeEntry[] };
        setPaperTrades(data.paperTrades);
      }
    } catch {
      // Ignore network error
    }
  }, []);

  const handleApplyUpgrade = useCallback(async () => {
    setUpgraded(true);
    setCommittedSimParams(simParams);
    try {
      const res = await fetch('/api/strategy/upgrade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(simParams),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          pipelineConfig: PipelineConfig;
          runIdCounter: number;
        };
        setPipelineConfig(data.pipelineConfig);
        setRunIdCounter(data.runIdCounter);
        return;
      }
    } catch {
      // Fallback state update below
    }
    setPipelineConfig((prev) => ({
      ...prev,
      minVolumeUsd: Math.max(prev.minVolumeUsd, 25000),
    }));
    setRunIdCounter((c) => c + 1);
  }, [simParams]);

  const handleRevertUpgrade = useCallback(async () => {
    setUpgraded(false);
    try {
      const res = await fetch('/api/strategy/revert', { method: 'POST' });
      if (res.ok) {
        const data = (await res.json()) as { runIdCounter: number };
        setRunIdCounter(data.runIdCounter);
        return;
      }
    } catch {
      // Fallback state update below
    }
    setRunIdCounter((c) => c + 1);
  }, []);

  const handleSyncOrderBook = useCallback(async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    try {
      const [marketsRes, tradersRes] = await Promise.all([
        fetch('/api/markets/live'),
        fetch('/api/traders/top'),
      ]);
      if (marketsRes.ok) {
        const data = (await marketsRes.json()) as {
          markets: MarketContract[];
          source: 'POLYMARKET_LIVE_API' | 'REPLAY_SNAPSHOT';
        };
        if (data.markets.length > 0) {
          setMarkets(data.markets);
          setMarketsSource(data.source);
          setSelectedMarketId((prev) =>
            data.markets.some((m) => m.id === prev) ? prev : data.markets[0].id
          );
        }
      }
      if (tradersRes.ok) {
        const tData = (await tradersRes.json()) as {
          traders: TopTraderSummary[];
          source: 'POLYMARKET_DATA_API' | 'SNAPSHOT';
        };
        setTopTraders(tData.traders ?? []);
        setTradersSource(tData.source ?? 'SNAPSHOT');
      }
    } catch {
      // Retain current markets on network failure
    } finally {
      setIsSyncing(false);
    }
  }, [isSyncing]);

  const handleRunAgentCycle = useCallback(
    async (queuePaperOrder = false) => {
      if (isRunningCycle) return;
      setIsRunningCycle(true);
      const selectedMarket = markets.find((m) => m.id === selectedMarketId) ?? markets[0];
      try {
        const res = await fetch('/api/pipeline/cycle', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            marketId: selectedMarket?.id,
            marketSnapshot: selectedMarket,
            queuePaperOrder,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            cycleResult: AgentCycleResult;
            cycleNumber: number;
            paperTrades: PaperTradeEntry[];
            compliance: ComplianceStatus;
          };
          setLastCycleResult(data.cycleResult);
          setCycleNumber(data.cycleNumber);
          setPaperTrades(data.paperTrades);
          setCompliance(data.compliance);
          setMarkets((prev) =>
            prev.map((m) =>
              m.id === data.cycleResult.marketId
                ? {
                    ...m,
                    llmFair: data.cycleResult.estimatedProb,
                    osintDivergence: data.cycleResult.osintDivergence,
                  }
                : m
            )
          );
        }
      } catch {
        // Keep current feed state
      } finally {
        setIsRunningCycle(false);
      }
    },
    [isRunningCycle, markets, selectedMarketId]
  );

  const handleSavePipelineConfig = useCallback(
    async (next: PipelineConfig): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch('/api/pipeline/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(next),
        });
        const data = (await res.json()) as {
          pipelineConfig?: PipelineConfig;
          cycleNumber?: number;
          secretStatus?: IntegrationSecretStatus;
          error?: string;
        };
        if (!res.ok) {
          return { ok: false, error: data.error ?? 'Failed to save settings' };
        }
        if (data.pipelineConfig) setPipelineConfig(data.pipelineConfig);
        if (typeof data.cycleNumber === 'number') setCycleNumber(data.cycleNumber);
        if (data.secretStatus) setSecretStatus(data.secretStatus);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error saving configuration' };
      }
    },
    []
  );

  const handleRecheckCompliance = useCallback(async () => {
    try {
      const res = await fetch('/api/compliance/geoblock?refresh=1');
      if (res.ok) {
        const data = (await res.json()) as ComplianceStatus;
        setCompliance(data);
      }
    } catch {
      // Ignore refresh error
    }
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-dark-surface text-dark-on-surface font-body">
      <TopBar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        metrics={metrics}
        upgraded={upgraded}
        isSyncing={isSyncing}
        onSyncOrderBook={handleSyncOrderBook}
        marketsSource={marketsSource}
        compliance={compliance}
      />

      {activeTab === 'terminal' && (
        <LiveTerminalView
          markets={markets}
          marketsSource={marketsSource}
          selectedMarketId={selectedMarketId}
          onSelectMarket={setSelectedMarketId}
          paperTrades={paperTrades}
          simParams={simParams}
          metrics={metrics}
          upgraded={upgraded}
          onNavigateToBacktest={() => handleSelectTab('backtest')}
          onNavigateToIntegrations={() => handleSelectTab('integrations')}
          pipelineConfig={pipelineConfig}
          cycleNumber={cycleNumber}
          isRunningCycle={isRunningCycle}
          lastCycleResult={lastCycleResult}
          compliance={compliance}
          topTraders={topTraders}
          tradersSource={tradersSource}
          isRefreshingTrades={isRefreshingTrades}
          onRunAgentCycle={handleRunAgentCycle}
          onRefreshPaperTrades={handleRefreshPaperTrades}
          onResetPaperTrades={handleResetPaperTrades}
        />
      )}

      {activeTab === 'backtest' && (
        <BacktestCalibrationView
          metrics={metrics}
          upgraded={upgraded}
          simParams={simParams}
          onChangeSimParams={setSimParams}
          pipelineConfig={pipelineConfig}
          paperTrades={paperTrades}
          runIdCounter={runIdCounter}
          realBacktest={realBacktest}
          isRunningBacktest={isRunningBacktest}
          onReRunWalkForward={handleRunBacktest}
          onApplyUpgrade={handleApplyUpgrade}
          onRevertUpgrade={handleRevertUpgrade}
        />
      )}

      {activeTab === 'integrations' && (
        <ApiIntegrationsView
          config={pipelineConfig}
          onSaveConfig={handleSavePipelineConfig}
          compliance={compliance}
          onRecheckCompliance={handleRecheckCompliance}
          marketsSource={marketsSource}
          tradersSource={tradersSource}
          secretStatus={secretStatus}
        />
      )}
    </div>
  );
}
