import React, { useMemo, useState } from 'react';
import { evaluateMarketRisk } from '@/src/data/polyquantData';
import type {
  AgentCycleResult,
  ComplianceStatus,
  ComputedSimulationMetrics,
  MarketContract,
  PaperTradeEntry,
  PipelineConfig,
  SimulationParams,
  TopTraderSummary,
} from '@/src/types/polyquant';

interface LiveTerminalViewProps {
  markets: MarketContract[];
  marketsSource: 'POLYMARKET_LIVE_API' | 'REPLAY_SNAPSHOT';
  selectedMarketId: string;
  onSelectMarket: (id: string) => void;
  paperTrades: PaperTradeEntry[];
  simParams: SimulationParams;
  metrics: ComputedSimulationMetrics;
  upgraded: boolean;
  onNavigateToBacktest: () => void;
  onNavigateToIntegrations: () => void;
  pipelineConfig: PipelineConfig;
  cycleNumber: number;
  isRunningCycle: boolean;
  lastCycleResult: AgentCycleResult | null;
  compliance: ComplianceStatus | null;
  topTraders: TopTraderSummary[];
  tradersSource: 'POLYMARKET_DATA_API' | 'SNAPSHOT';
  isRefreshingTrades: boolean;
  onRunAgentCycle: (queueOrder?: boolean) => void;
  onRefreshPaperTrades: () => void;
  onResetPaperTrades: () => void;
}

export const LiveTerminalView: React.FC<LiveTerminalViewProps> = ({
  markets,
  marketsSource,
  selectedMarketId,
  onSelectMarket,
  paperTrades,
  simParams,
  metrics,
  upgraded,
  onNavigateToBacktest,
  onNavigateToIntegrations,
  pipelineConfig,
  cycleNumber,
  isRunningCycle,
  lastCycleResult,
  compliance,
  topTraders,
  tradersSource,
  isRefreshingTrades,
  onRunAgentCycle,
  onRefreshPaperTrades,
  onResetPaperTrades,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [chartMode, setChartMode] = useState<'price' | 'equity'>('price');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const filteredMarkets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return markets;
    return markets.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        m.badgeLabel.toLowerCase().includes(q)
    );
  }, [markets, searchQuery]);

  const activeMarket = useMemo(
    () => markets.find((m) => m.id === selectedMarketId) ?? markets[0],
    [markets, selectedMarketId]
  );

  const riskEval = useMemo(
    () => evaluateMarketRisk(activeMarket, pipelineConfig, simParams, upgraded),
    [activeMarket, pipelineConfig, simParams, upgraded]
  );

  const chartData = useMemo(() => {
    const xStart = 36;
    const xEnd = 504;
    const yTop = 24;
    const yBottom = 156;

    if (chartMode === 'price') {
      const allVals = activeMarket.series.flatMap((pt) => [pt.mid, pt.fair]);
      const minVal = Math.max(0.05, Math.floor((Math.min(...allVals) - 0.08) * 20) / 20);
      const maxVal = Math.min(0.98, Math.ceil((Math.max(...allVals) + 0.06) * 20) / 20);
      const span = Math.max(0.15, maxVal - minVal);

      const toY = (v: number) => yBottom - ((v - minVal) / span) * (yBottom - yTop);
      const pts = activeMarket.series.map((pt, i) => {
        const x = xStart + (i / Math.max(1, activeMarket.series.length - 1)) * (xEnd - xStart);
        return {
          x,
          label: pt.label,
          primaryVal: pt.mid,
          secondaryVal: pt.fair,
          primaryY: toY(pt.mid),
          secondaryY: toY(pt.fair),
        };
      });

      const ticks = [0, 1, 2, 3].map((idx) => {
        const val = maxVal - (idx / 3) * span;
        const y = yTop + (idx / 3) * (yBottom - yTop);
        return { y, label: val.toFixed(2) };
      });

      return {
        pts,
        ticks,
        primaryLabel: `Polymarket Mid ($${activeMarket.midPrice.toFixed(2)})`,
        secondaryLabel: `AI Fair Prob ($${activeMarket.llmFair.toFixed(2)})`,
        formatVal: (v: number) => `$${v.toFixed(2)}`,
      };
    }

    const cap = metrics.capital;
    const eqVals = metrics.equitySeries;
    const allVals = [cap, ...eqVals];
    const minVal = Math.floor((Math.min(...allVals) * 0.96) / 10) * 10;
    const maxVal = Math.ceil((Math.max(...allVals) * 1.03) / 10) * 10;
    const span = Math.max(20, maxVal - minVal);

    const toY = (v: number) => yBottom - ((v - minVal) / span) * (yBottom - yTop);
    const labels = ['T-7', 'T-6', 'T-5', 'T-4', 'T-3', 'T-2', 'T-1', 'Now'];
    const pts = eqVals.map((val, i) => {
      const x = xStart + (i / Math.max(1, eqVals.length - 1)) * (xEnd - xStart);
      return {
        x,
        label: labels[i] ?? `T-${i}`,
        primaryVal: val,
        secondaryVal: cap,
        primaryY: toY(val),
        secondaryY: toY(cap),
      };
    });

    const ticks = [0, 1, 2, 3].map((idx) => {
      const val = maxVal - (idx / 3) * span;
      const y = yTop + (idx / 3) * (yBottom - yTop);
      return { y, label: `$${Math.round(val)}` };
    });

    return {
      pts,
      ticks,
      primaryLabel: `Simulated Equity ($${metrics.equity.toFixed(2)})`,
      secondaryLabel: `Initial Capital ($${cap.toFixed(0)})`,
      formatVal: (v: number) => `$${v.toFixed(2)}`,
    };
  }, [chartMode, activeMarket, metrics]);

  const primaryPath = chartData.pts
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.primaryY.toFixed(1)}`)
    .join(' ');
  const secondaryPath = chartData.pts
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.secondaryY.toFixed(1)}`)
    .join(' ');

  const lastPt = chartData.pts[chartData.pts.length - 1];
  const inspectedPt = hoveredIdx !== null ? chartData.pts[hoveredIdx] : null;

  const badgeClass = (variant: MarketContract['badgeVariant']) => {
    if (variant === 'success') {
      return 'bg-dark-secondary-container text-dark-on-secondary-container';
    }
    if (variant === 'error') {
      return 'bg-dark-error-container text-dark-on-error-container';
    }
    return 'bg-dark-surface-variant text-dark-on-surface-variant';
  };

  const matchingCycle =
    lastCycleResult && lastCycleResult.marketId === activeMarket.id ? lastCycleResult : null;
  const riskStatus = matchingCycle ? matchingCycle.riskStatus : riskEval.status;
  const signalText = matchingCycle ? matchingCycle.signalSummary : activeMarket.signalNote;
  const osintText = matchingCycle ? matchingCycle.osintSummary : activeMarket.osintNote;
  const riskText = matchingCycle
    ? matchingCycle.riskSummary
    : `${riskEval.riskSummary}${compliance ? ` [${compliance.enforcementTier} · PAPER MODE]` : ''}`;
  const arbiterText = matchingCycle ? matchingCycle.arbiterSummary : riskEval.arbiterSummary;

  const edgeCents = (activeMarket.llmFair - activeMarket.midPrice) * 100;

  return (
    <main className="flex-1 w-full max-w-[1440px] mx-auto p-gutter-md grid grid-cols-1 lg:grid-cols-12 gap-gutter-md items-start">
      {/* LEFT SIDEBAR (4 cols): Live Polymarket Markets + Top PNL Traders */}
      <aside className="lg:col-span-4 flex flex-col gap-gutter-md">
        <article className="bg-dark-surface-container-low border border-dark-outline-variant rounded-md p-gutter-md flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-headline text-headline-md text-dark-on-surface">
                Polymarket Markets
              </h2>
              <p className="font-body text-body-sm text-dark-on-surface-variant">
                {marketsSource === 'POLYMARKET_LIVE_API'
                  ? 'Live Gamma + CLOB feed'
                  : 'Snapshot replay feed'}
              </p>
            </div>
            <span
              role="status"
              className="inline-flex items-center justify-center bg-dark-surface-container-high text-dark-on-surface rounded-full px-gutter-sm py-gutter-xs font-mono text-mono-sm tabular-nums"
            >
              {filteredMarkets.length}
            </span>
          </div>

          <label className="flex flex-col gap-gutter-xs w-full">
            <span className="sr-only">Search Polymarket markets</span>
            <div className="relative flex items-center">
              <span
                className="material-symbols-outlined text-[18px] text-dark-on-surface-variant absolute left-2.5 pointer-events-none"
                aria-hidden="true"
              >
                search
              </span>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search markets..."
                className="w-full bg-dark-surface-container-lowest border border-dark-outline-variant rounded pl-9 pr-gutter-sm py-gutter-sm font-body text-body-sm text-dark-on-surface placeholder:text-dark-outline focus:outline-none focus:border-dark-primary focus:ring-1 focus:ring-dark-primary"
              />
            </div>
          </label>

          <div className="flex flex-col gap-gutter-sm">
            {filteredMarkets.length === 0 ? (
              <div className="bg-dark-surface-container-lowest border border-dark-outline-variant rounded-md p-gutter-md text-center flex flex-col items-center gap-gutter-sm">
                <p className="font-body text-body-sm text-dark-on-surface-variant">
                  No contracts match "{searchQuery}"
                </p>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="px-gutter-sm py-gutter-xs rounded bg-dark-surface-container-high text-dark-on-surface font-body text-label-sm hover:bg-dark-surface-variant transition-colors"
                >
                  Clear Filter
                </button>
              </div>
            ) : (
              filteredMarkets.map((market, idx) => {
                const isSelected = market.id === activeMarket.id;
                return (
                  <button
                    key={`market-${idx}-${market.id}`}
                    type="button"
                    onClick={() => onSelectMarket(market.id)}
                    className={`text-left w-full bg-dark-surface-container-lowest rounded-md p-gutter-sm cursor-pointer transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary ${
                      isSelected
                        ? 'border-2 border-dark-primary'
                        : 'border border-dark-outline-variant hover:border-dark-primary'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-gutter-sm mb-gutter-xs">
                      <span className="font-mono text-mono-sm text-dark-on-surface-variant">
                        {market.category}
                      </span>
                      <span
                        className={`shrink-0 inline-flex items-center rounded-full px-gutter-sm py-gutter-xs font-body text-label-sm whitespace-nowrap ${badgeClass(
                          market.badgeVariant
                        )}`}
                      >
                        {market.badgeLabel}
                      </span>
                    </div>
                    <h3 className="font-title text-body-md font-semibold text-dark-on-surface mb-gutter-xs">
                      {market.title}
                    </h3>
                    <div className="flex items-center justify-between font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
                      <span>
                        Mid <strong className="text-dark-on-surface">${market.midPrice.toFixed(2)}</strong>
                      </span>
                      <span>Vol {market.volumeLabel}</span>
                      <span>Spd {market.spreadCents.toFixed(1)}¢</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </article>

        {/* Top Polymarket Traders */}
        <article className="bg-dark-surface-container-low border border-dark-outline-variant rounded-md p-gutter-md flex flex-col gap-gutter-sm">
          <div className="flex items-center justify-between gap-gutter-sm">
            <div>
              <h3 className="font-title text-title-md text-dark-on-surface">Top PNL Traders</h3>
              <p className="font-body text-body-sm text-dark-on-surface-variant">
                Tracked smart-money leaderboard
              </p>
            </div>
            <span className="font-mono text-mono-sm text-dark-on-surface-variant">
              {tradersSource === 'POLYMARKET_DATA_API' ? 'Data API' : 'Snapshot'}
            </span>
          </div>
          {topTraders.length === 0 ? (
            <p className="font-body text-body-sm text-dark-on-surface-variant">
              Loading Polymarket leaderboard…
            </p>
          ) : (
            <div className="flex flex-col divide-y divide-dark-outline-variant/50">
              {topTraders.slice(0, 5).map((trader, idx) => (
                <div
                  key={`trader-${idx}-${trader.rank}-${trader.address}`}
                  className="py-gutter-xs flex items-center justify-between gap-gutter-sm font-mono text-mono-sm tabular-nums"
                >
                  <div className="min-w-0 flex items-center gap-gutter-xs">
                    <span className="text-dark-on-surface-variant">#{trader.rank}</span>
                    <span className="font-body text-body-sm text-dark-on-surface truncate">
                      {trader.displayName}
                    </span>
                  </div>
                  <span className="text-dark-secondary shrink-0">
                    +${trader.pnlUsd.toLocaleString('en-US')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </article>
      </aside>

      {/* RIGHT WORKSPACE (8 cols): Chart + Simple Bot Decision + Quantitative Evidence + Paper Log */}
      <section className="lg:col-span-8 flex flex-col gap-gutter-md">
        {/* Market Chart + Primary Actions */}
        <article className="bg-dark-surface-container-lowest border border-dark-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-md">
          <header className="flex flex-wrap items-start justify-between gap-gutter-md">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-gutter-sm mb-gutter-xs">
                <h2 className="font-headline text-headline-md text-dark-on-surface">
                  {activeMarket.title}
                </h2>
                <span
                  className={`font-mono text-mono-sm rounded-full px-gutter-sm py-gutter-xs whitespace-nowrap ${
                    riskStatus === 'VETOED'
                      ? 'bg-dark-error-container text-dark-on-error-container'
                      : riskStatus === 'HOLD'
                      ? 'bg-dark-surface-variant text-dark-on-surface-variant'
                      : 'bg-dark-secondary-container text-dark-on-secondary-container'
                  }`}
                >
                  {riskStatus}
                </span>
              </div>
              <p className="font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
                Mid ${activeMarket.midPrice.toFixed(2)} · AI Fair ${activeMarket.llmFair.toFixed(2)} (
                {edgeCents >= 0 ? '+' : ''}
                {edgeCents.toFixed(1)}¢) · Bid ${activeMarket.bestBid.toFixed(3)} / Ask $
                {activeMarket.bestAsk.toFixed(3)}
              </p>
            </div>

            <div
              className="inline-flex bg-dark-surface-container-low border border-dark-outline-variant rounded p-gutter-xs gap-gutter-xs shrink-0"
              role="tablist"
              aria-label="Chart view"
            >
              <button
                type="button"
                role="tab"
                aria-selected={chartMode === 'price'}
                onClick={() => setChartMode('price')}
                className={`rounded-sm px-gutter-sm py-gutter-xs font-body text-label-sm whitespace-nowrap transition-colors ${
                  chartMode === 'price'
                    ? 'bg-dark-surface-container-lowest text-dark-on-surface shadow-sm'
                    : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                }`}
              >
                Market Price
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={chartMode === 'equity'}
                onClick={() => setChartMode('equity')}
                className={`rounded-sm px-gutter-sm py-gutter-xs font-body text-label-sm whitespace-nowrap transition-colors ${
                  chartMode === 'equity'
                    ? 'bg-dark-surface-container-lowest text-dark-on-surface shadow-sm'
                    : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                }`}
              >
                Equity Curve
              </button>
            </div>
          </header>

          <div className="w-full bg-dark-surface-container-low border border-dark-outline-variant rounded p-gutter-sm">
            <svg
              viewBox="0 0 520 180"
              className="w-full h-44"
              role="img"
              aria-label="Polymarket price vs AI fair probability"
              onMouseLeave={() => setHoveredIdx(null)}
            >
              {chartData.ticks.map((tick, i) => (
                <g key={`tick-${i}-${tick.label}`}>
                  <line
                    x1="36"
                    y1={tick.y}
                    x2="508"
                    y2={tick.y}
                    stroke="#564338"
                    strokeDasharray={i === chartData.ticks.length - 1 ? undefined : '3 3'}
                    strokeWidth="1"
                  />
                  <text
                    x="4"
                    y={tick.y + 4}
                    fill="#DDC1B3"
                    fontFamily="Geist Mono, monospace"
                    fontSize="10"
                  >
                    {tick.label}
                  </text>
                </g>
              ))}

              {inspectedPt && (
                <line
                  x1={inspectedPt.x}
                  y1={20}
                  x2={inspectedPt.x}
                  y2={156}
                  stroke="#A48C7F"
                  strokeDasharray="2 2"
                  strokeWidth="1"
                />
              )}

              <path
                d={secondaryPath}
                fill="none"
                stroke="#FFB68E"
                strokeWidth="2"
                strokeDasharray="5 4"
              />
              <path
                d={primaryPath}
                fill="none"
                stroke="#80D5CB"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              <circle cx={lastPt.x} cy={lastPt.secondaryY} r="4" fill="#FFB68E" />
              <circle cx={lastPt.x} cy={lastPt.primaryY} r="4" fill="#80D5CB" />

              {chartData.pts.map((pt, idx) => (
                <g key={`pt-${idx}-${pt.label}`}>
                  {hoveredIdx === idx && (
                    <>
                      <circle
                        cx={pt.x}
                        cy={pt.secondaryY}
                        r="4.5"
                        fill="#FFB68E"
                        stroke="#131412"
                        strokeWidth="1.5"
                      />
                      <circle
                        cx={pt.x}
                        cy={pt.primaryY}
                        r="4.5"
                        fill="#80D5CB"
                        stroke="#131412"
                        strokeWidth="1.5"
                      />
                    </>
                  )}
                  <rect
                    x={pt.x - 28}
                    y={12}
                    width={56}
                    height={156}
                    fill="transparent"
                    className="cursor-crosshair"
                    onMouseEnter={() => setHoveredIdx(idx)}
                  />
                </g>
              ))}
            </svg>

            <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-xs px-gutter-xs font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
              <div className="flex flex-wrap items-center gap-gutter-md">
                <span className="inline-flex items-center gap-gutter-xs">
                  <span className="w-3 h-0.5 bg-dark-secondary inline-block" />
                  {chartData.primaryLabel}
                </span>
                <span className="inline-flex items-center gap-gutter-xs">
                  <span className="w-3 h-0.5 bg-dark-primary inline-block" />
                  {chartData.secondaryLabel}
                </span>
              </div>
              <span>
                {inspectedPt
                  ? `${inspectedPt.label}: ${chartData.formatVal(inspectedPt.primaryVal)} / ${chartData.formatVal(
                      inspectedPt.secondaryVal
                    )}`
                  : 'Hover curve to inspect'}
              </span>
            </div>
          </div>

          {/* Clear Bot Decision + Actions Bar */}
          <div className="bg-dark-surface-container-low border border-dark-outline-variant rounded-md p-gutter-md flex flex-col gap-gutter-sm">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <div className="flex flex-col gap-gutter-xs">
                <span className="font-mono text-mono-sm text-dark-on-surface-variant">
                  Cycle #{cycleNumber} · Provider: {pipelineConfig.primaryProvider} ({pipelineConfig.modelIdentifier})
                </span>
                <p className="font-body text-body-md text-dark-on-surface">{arbiterText}</p>
              </div>
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <button
                  type="button"
                  disabled={isRunningCycle}
                  onClick={() => onRunAgentCycle(false)}
                  className="inline-flex items-center gap-gutter-xs bg-dark-surface-container-high border border-dark-outline-variant hover:border-dark-primary text-dark-on-surface rounded px-gutter-md py-gutter-sm font-body text-label-lg whitespace-nowrap transition-colors disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    psychology
                  </span>
                  <span>{isRunningCycle ? 'Analyzing…' : 'Analyze Market'}</span>
                </button>
                <button
                  type="button"
                  disabled={isRunningCycle}
                  onClick={() => onRunAgentCycle(true)}
                  className="inline-flex items-center gap-gutter-xs bg-dark-secondary text-dark-on-secondary hover:opacity-90 rounded px-gutter-md py-gutter-sm font-body text-label-lg whitespace-nowrap transition-opacity disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    add_task
                  </span>
                  <span>Queue Paper Trade</span>
                </button>
              </div>
            </div>

            {matchingCycle?.llmError && (
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm bg-dark-surface-variant/30 border border-dark-outline-variant rounded px-gutter-sm py-gutter-xs font-mono text-mono-sm text-dark-primary">
                <span>AI Note: {matchingCycle.llmError}</span>
                <button
                  type="button"
                  onClick={onNavigateToIntegrations}
                  className="underline hover:text-dark-on-surface shrink-0"
                >
                  Configure AI Endpoint →
                </button>
              </div>
            )}
          </div>
        </article>

        {/* Quantitative Math + Agent Signals */}
        <article className="bg-dark-surface-container-lowest border border-dark-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-md">
          <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-headline text-headline-md text-dark-on-surface">
                Bayesian Math &amp; Live Catalysts
              </h2>
              <p className="font-body text-body-sm text-dark-on-surface-variant">
                Orderbook imbalance + Top trader flow + GDELT/Reddit + Risk limits
              </p>
            </div>
            <button
              type="button"
              onClick={onNavigateToIntegrations}
              className="font-mono text-mono-sm text-dark-on-surface-variant hover:text-dark-primary transition-colors"
            >
              API &amp; AI Settings →
            </button>
          </header>

          {matchingCycle?.quantMath && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm font-mono text-mono-sm tabular-nums">
              <div className="bg-dark-surface-container-low border border-dark-outline-variant rounded p-gutter-sm">
                <span className="block text-dark-on-surface-variant">Prior → Posterior</span>
                <span className="text-dark-on-surface">
                  ${matchingCycle.quantMath.priorMidProb.toFixed(2)} →{' '}
                  <strong className="text-dark-secondary">
                    ${matchingCycle.quantMath.posteriorProb.toFixed(3)}
                  </strong>
                </span>
              </div>
              <div className="bg-dark-surface-container-low border border-dark-outline-variant rounded p-gutter-sm">
                <span className="block text-dark-on-surface-variant">Net EV (after slip)</span>
                <span
                  className={
                    matchingCycle.quantMath.netEvCents > 0 ? 'text-dark-secondary' : 'text-dark-error'
                  }
                >
                  {matchingCycle.quantMath.netEvCents >= 0 ? '+' : ''}
                  {matchingCycle.quantMath.netEvCents.toFixed(2)}¢
                </span>
              </div>
              <div className="bg-dark-surface-container-low border border-dark-outline-variant rounded p-gutter-sm">
                <span className="block text-dark-on-surface-variant">0.25x Kelly Size</span>
                <span className="text-dark-secondary">
                  {(matchingCycle.quantMath.quarterKellyFraction * 100).toFixed(2)}%
                </span>
              </div>
              <div className="bg-dark-surface-container-low border border-dark-outline-variant rounded p-gutter-sm">
                <span className="block text-dark-on-surface-variant">Whale Bias</span>
                <span className="text-dark-on-surface">
                  {matchingCycle.quantMath.whaleDeltaLogOdds >= 0 ? '+' : ''}
                  {matchingCycle.quantMath.whaleDeltaLogOdds.toFixed(2)} log-odds
                </span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-sm">
            <div className="bg-dark-surface-container-low border border-dark-outline-variant rounded p-gutter-sm flex flex-col gap-gutter-xs">
              <span className="font-title text-label-lg text-dark-secondary">1. Signal &amp; Book</span>
              <p className="font-body text-body-sm text-dark-on-surface">{signalText}</p>
            </div>
            <div className="bg-dark-surface-container-low border border-dark-outline-variant rounded p-gutter-sm flex flex-col gap-gutter-xs">
              <span className="font-title text-label-lg text-dark-primary">2. News &amp; Social</span>
              <p className="font-body text-body-sm text-dark-on-surface">{osintText}</p>
            </div>
            <div className="bg-dark-surface-container-low border border-dark-outline-variant rounded p-gutter-sm flex flex-col gap-gutter-xs">
              <span className="font-title text-label-lg text-dark-on-surface">3. Risk Guardrail</span>
              <p className="font-body text-body-sm text-dark-on-surface">{riskText}</p>
            </div>
          </div>

          {matchingCycle?.socialCatalysts && matchingCycle.socialCatalysts.length > 0 && (
            <div className="bg-dark-surface-container-low border border-dark-outline-variant rounded p-gutter-sm flex flex-col gap-gutter-xs">
              <span className="font-title text-label-sm text-dark-on-surface-variant">
                Scraped Catalysts (GDELT &amp; Reddit)
              </span>
              {matchingCycle.socialCatalysts.slice(0, 3).map((item, idx) => {
                const safeUrl =
                  item.url && /^https?:\/\//i.test(item.url) ? item.url : undefined;
                return (
                  <div
                    key={`${item.source}-${idx}`}
                    className="flex items-baseline justify-between gap-gutter-sm text-body-sm"
                  >
                    <span className="font-body text-dark-on-surface truncate">
                      <span className="font-mono text-mono-sm text-dark-primary mr-gutter-xs">
                        [{item.source}]
                      </span>
                      {safeUrl ? (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:underline"
                        >
                          {item.title}
                        </a>
                      ) : (
                        item.title
                      )}
                    </span>
                    <span className="font-mono text-mono-sm text-dark-on-surface-variant shrink-0">
                      {item.domain}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </article>

        {/* Recent Paper Trades */}
        <article className="bg-dark-surface-container-lowest border border-dark-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-sm">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h3 className="font-title text-title-md text-dark-on-surface">Paper Trade Ledger</h3>
              <p className="font-body text-body-sm text-dark-on-surface-variant">
                Live fills start OPEN at $0 edge until Polymarket prices move or resolve
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-gutter-xs">
              <button
                type="button"
                disabled={isRefreshingTrades}
                onClick={onRefreshPaperTrades}
                className="font-mono text-mono-sm bg-dark-surface-container-low border border-dark-outline-variant hover:border-dark-primary text-dark-on-surface rounded px-gutter-sm py-gutter-xs transition-colors disabled:opacity-50"
              >
                {isRefreshingTrades ? 'Refreshing…' : 'Refresh Prices'}
              </button>
              <button
                type="button"
                onClick={onResetPaperTrades}
                className="font-mono text-mono-sm bg-dark-surface-container-low border border-dark-outline-variant hover:border-dark-error text-dark-on-surface-variant hover:text-dark-error rounded px-gutter-sm py-gutter-xs transition-colors"
              >
                Clear Ledger
              </button>
              <button
                type="button"
                onClick={onNavigateToBacktest}
                className="font-mono text-mono-sm text-dark-on-surface-variant hover:text-dark-secondary transition-colors px-gutter-xs tabular-nums"
              >
                Backtest →
              </button>
            </div>
          </div>

          {paperTrades.length === 0 ? (
            <div className="bg-dark-surface-container-low border border-dark-outline-variant rounded p-gutter-md text-center font-body text-body-sm text-dark-on-surface-variant">
              Ledger is empty ($0.00). Select a live market above, click <strong>Analyze Market</strong>, then <strong>Queue Paper Trade</strong> to record real mark-to-market paper fills.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-dark-outline-variant font-body text-label-sm text-dark-on-surface-variant">
                    <th className="py-gutter-xs pr-gutter-sm">Market</th>
                    <th className="py-gutter-xs pr-gutter-sm">Status</th>
                    <th className="py-gutter-xs pr-gutter-sm">Side</th>
                    <th className="py-gutter-xs pr-gutter-sm text-right">Fill</th>
                    <th className="py-gutter-xs pr-gutter-sm text-right">Mark</th>
                    <th className="py-gutter-xs text-right">PnL (MTM)</th>
                  </tr>
                </thead>
                <tbody className="font-mono text-mono-sm tabular-nums divide-y divide-dark-outline-variant/50">
                  {paperTrades.slice(0, 6).map((trade) => {
                    const statusLabel =
                      trade.status === 'SETTLED_WIN'
                        ? 'WON'
                        : trade.status === 'SETTLED_LOSS'
                        ? 'LOST'
                        : trade.status === 'OPEN'
                        ? 'OPEN'
                        : 'SAMPLE';
                    const statusColor =
                      trade.status === 'SETTLED_WIN'
                        ? 'text-dark-secondary'
                        : trade.status === 'SETTLED_LOSS'
                        ? 'text-dark-error'
                        : trade.status === 'OPEN'
                        ? 'text-dark-primary'
                        : 'text-dark-on-surface-variant';
                    return (
                      <tr key={trade.id} className="hover:bg-dark-surface-container-low/60 transition-colors">
                        <td className="py-gutter-xs pr-gutter-sm font-body text-body-sm text-dark-on-surface">
                          {trade.contract}
                        </td>
                        <td className={`py-gutter-xs pr-gutter-sm ${statusColor}`}>{statusLabel}</td>
                        <td
                          className={`py-gutter-xs pr-gutter-sm ${
                            trade.side === 'YES' ? 'text-dark-secondary' : 'text-dark-error'
                          }`}
                        >
                          {trade.side}
                        </td>
                        <td className="py-gutter-xs pr-gutter-sm text-right">
                          ${trade.fillPrice.toFixed(3)}
                        </td>
                        <td className="py-gutter-xs pr-gutter-sm text-right">
                          ${(trade.markPrice ?? trade.fillPrice).toFixed(3)}
                        </td>
                        <td
                          className={`py-gutter-xs text-right ${
                            trade.pnlUsd >= 0 ? 'text-dark-secondary' : 'text-dark-error'
                          }`}
                        >
                          {trade.pnlUsd >= 0
                            ? `+$${trade.pnlUsd.toFixed(2)}`
                            : `-$${Math.abs(trade.pnlUsd).toFixed(2)}`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </article>
      </section>
    </main>
  );
};
