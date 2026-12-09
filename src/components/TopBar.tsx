import React from 'react';
import type {
  ComplianceStatus,
  ComputedSimulationMetrics,
  WorkstationTab,
} from '@/src/types/polyquant';

interface TopBarProps {
  activeTab: WorkstationTab;
  onSelectTab: (tab: WorkstationTab) => void;
  metrics: ComputedSimulationMetrics;
  upgraded: boolean;
  isSyncing: boolean;
  onSyncOrderBook: () => void;
  marketsSource: 'POLYMARKET_LIVE_API' | 'REPLAY_SNAPSHOT';
  compliance: ComplianceStatus | null;
}

const NAV_ITEMS: { id: WorkstationTab; label: string }[] = [
  { id: 'terminal', label: 'Markets & Bot' },
  { id: 'backtest', label: 'Backtest & Math' },
  { id: 'integrations', label: 'API Integrations' },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  metrics,
  upgraded,
  isSyncing,
  onSyncOrderBook,
  marketsSource,
  compliance,
}) => {
  const versionLabel = upgraded ? 'v2.4-wf' : 'v2.3-wf';
  const feedLabel = marketsSource === 'POLYMARKET_LIVE_API' ? 'CLOB LIVE' : 'CLOB REPLAY';
  const geoLabel = compliance ? ` · GEO:${compliance.country}` : '';

  // Compute dynamic sparkline path from equity series
  const series = metrics.equitySeries;
  const minVal = Math.min(...series) * 0.985;
  const maxVal = Math.max(...series) * 1.005;
  const span = Math.max(1, maxVal - minVal);
  const points = series.map((val, idx) => {
    const x = 2 + (idx / Math.max(1, series.length - 1)) * 92;
    const y = 28 - ((val - minVal) / span) * 24;
    return `${x.toFixed(1)} ${y.toFixed(1)}`;
  });
  const linePath = `M${points.join(' L')}`;
  const areaPath = `${linePath} L94 32 L2 32 Z`;

  return (
    <header className="sticky top-0 z-20 bg-dark-surface-container-lowest border-b border-dark-outline-variant px-gutter-lg py-gutter-sm">
      <div className="max-w-[1440px] mx-auto flex flex-col gap-gutter-sm">
        <div className="flex flex-wrap items-center justify-between gap-gutter-md">
          {/* Brand + Safety Mode + Nav */}
          <div className="flex items-center gap-gutter-lg">
            <div className="flex items-center gap-gutter-sm">
              <span className="inline-flex items-center justify-center w-8 h-8 rounded bg-dark-primary text-dark-on-primary shrink-0">
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  candlestick_chart
                </span>
              </span>
              <div>
                <div className="flex items-center gap-gutter-sm">
                  <h1 className="font-headline text-headline-md text-dark-on-surface whitespace-nowrap">
                    PolyQuant Workstation
                  </h1>
                  <span
                    role="status"
                    className="inline-flex items-center gap-gutter-xs bg-dark-surface-variant text-dark-on-surface-variant rounded-full px-gutter-sm py-gutter-xs font-body text-label-sm whitespace-nowrap shrink-0"
                  >
                    <span>PAPER MODE</span>
                  </span>
                </div>
                <p className="font-mono text-mono-sm text-dark-on-surface-variant flex items-center gap-gutter-xs whitespace-nowrap">
                  <span
                    className={`inline-block w-2 h-2 rounded-full bg-dark-secondary ${
                      isSyncing ? 'animate-pulse' : ''
                    }`}
                    aria-hidden="true"
                  />
                  <span>
                    {feedLabel} · LangGraph {versionLabel} · Disk Store{geoLabel}
                  </span>
                </p>
              </div>
            </div>

            <nav
              aria-label="Workstation views"
              className="hidden xl:flex items-center gap-gutter-xs bg-dark-surface-container-low border border-dark-outline-variant rounded p-gutter-xs"
            >
              {NAV_ITEMS.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectTab(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`rounded-sm px-gutter-sm py-gutter-xs font-body text-label-sm whitespace-nowrap shrink-0 transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary ${
                      isActive
                        ? 'bg-dark-surface-container-high text-dark-on-surface'
                        : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Live KPIs + Sparkline */}
          <div className="flex flex-wrap items-center gap-gutter-lg">
            <div className="flex items-center gap-gutter-md pr-gutter-md border-r border-dark-outline-variant">
              <div>
                <span className="block font-body text-label-sm text-dark-on-surface-variant whitespace-nowrap">
                  Simulated Equity
                </span>
                <div className="flex items-baseline gap-gutter-sm">
                  <span className="font-mono text-headline-md text-dark-on-surface tabular-nums">
                    ${metrics.equity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                  <span className="font-mono text-mono-sm text-dark-secondary tabular-nums">
                    +{(metrics.returnPct * 100).toFixed(1)}%
                  </span>
                </div>
              </div>
              <svg width="96" height="32" viewBox="0 0 96 32" fill="none" aria-label="Equity sparkline" className="shrink-0">
                <path
                  d={linePath}
                  stroke="#80D5CB"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path d={areaPath} fill="#007068" fillOpacity="0.35" />
              </svg>
            </div>

            <div className="flex items-center gap-gutter-lg">
              <div>
                <span className="block font-body text-label-sm text-dark-on-surface-variant whitespace-nowrap">
                  Win Rate
                </span>
                <span className="font-mono text-title-md text-dark-on-surface tabular-nums">
                  {metrics.winRatePct.toFixed(1)}%
                </span>
              </div>
              <div>
                <span className="block font-body text-label-sm text-dark-on-surface-variant whitespace-nowrap">
                  Profit Factor
                </span>
                <span className="font-mono text-title-md text-dark-secondary tabular-nums">
                  {metrics.profitFactor.toFixed(2)}
                </span>
              </div>
              <div>
                <span className="block font-body text-label-sm text-dark-on-surface-variant whitespace-nowrap">
                  Rolling Sharpe
                </span>
                <span className="font-mono text-title-md text-dark-on-surface tabular-nums">
                  {metrics.sharpe.toFixed(2)}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onSyncOrderBook}
              aria-label="Sync live order book"
              title="Sync live order book & advance LangGraph cycle"
              className="inline-flex items-center justify-center w-9 h-9 bg-dark-surface-container-low text-dark-on-surface-variant border border-dark-outline-variant hover:bg-dark-surface-container-high hover:text-dark-on-surface rounded transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary"
            >
              <span
                className={`material-symbols-outlined text-[18px] transition-transform duration-300 ${
                  isSyncing ? 'animate-spin text-dark-secondary' : ''
                }`}
                aria-hidden="true"
              >
                refresh
              </span>
            </button>
          </div>
        </div>

        {/* Responsive Navigation Bar for < xl screens */}
        <nav
          aria-label="Workstation views mobile"
          className="flex xl:hidden items-center gap-gutter-xs bg-dark-surface-container-low border border-dark-outline-variant rounded p-gutter-xs overflow-x-auto"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`rounded-sm px-gutter-sm py-gutter-xs font-body text-label-sm whitespace-nowrap shrink-0 transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary ${
                  isActive
                    ? 'bg-dark-surface-container-high text-dark-on-surface'
                    : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
};
