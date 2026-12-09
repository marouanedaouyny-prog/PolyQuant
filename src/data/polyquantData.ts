import type {
  CalibrationBin,
  ComputedSimulationMetrics,
  FailureTaxonomyItem,
  LangGraphNodeSpec,
  MarketContract,
  PaperTradeEntry,
  PipelineConfig,
  PriceTierStat,
  SimulationParams,
  StrategyVersion,
  WalkForwardFold,
} from '../types/polyquant.ts';

export const INITIAL_MARKETS: MarketContract[] = [
  {
    id: 'fed-jan',
    source: 'REPLAY_SNAPSHOT',
    category: 'MACRO · RATES',
    title: 'Fed Rate Cut ≥25bps in Jan?',
    shortTitle: 'Fed Jan Cut',
    badgeLabel: 'CONF 78%',
    badgeVariant: 'success',
    midPrice: 0.64,
    llmFair: 0.71,
    bestBid: 0.634,
    bestAsk: 0.646,
    volumeUsd: 1_420_000,
    volumeLabel: '$1.42M',
    spreadCents: 1.2,
    osintDivergence: 0.12,
    signalLatencyMs: 142,
    osintLatencyMs: 318,
    signalNote:
      'Order-book bid imbalance +14% at $0.63–$0.64; 4h momentum slope +0.021. Estimated probability 0.71 ± 0.06.',
    osintNote:
      '3 dovish Fed governor remarks in last 4h; media narrative implies 76% cut odds vs 64% Polymarket mid (+12% divergence).',
    reflectionNote:
      'Prior low-volume crypto contracts (<$25k) suffered 4.5¢ slippage. Proposing MIN_VOLUME patch v2.4-wf.',
    series: [
      { label: '-24h', mid: 0.51, fair: 0.57 },
      { label: '-20h', mid: 0.52, fair: 0.59 },
      { label: '-16h', mid: 0.54, fair: 0.60 },
      { label: '-12h', mid: 0.56, fair: 0.64 },
      { label: '-8h', mid: 0.59, fair: 0.66 },
      { label: '-6h', mid: 0.60, fair: 0.68 },
      { label: '-3h', mid: 0.63, fair: 0.70 },
      { label: 'Now', mid: 0.64, fair: 0.71 },
    ],
  },
  {
    id: 'cpi-dec',
    source: 'REPLAY_SNAPSHOT',
    category: 'MACRO · CPI',
    title: 'US CPI YoY ≤ 2.6% in Dec?',
    shortTitle: 'US CPI ≤2.6%',
    badgeLabel: 'CONF 65%',
    badgeVariant: 'success',
    midPrice: 0.51,
    llmFair: 0.58,
    bestBid: 0.501,
    bestAsk: 0.519,
    volumeUsd: 680_000,
    volumeLabel: '$680K',
    spreadCents: 1.8,
    osintDivergence: 0.084,
    signalLatencyMs: 128,
    osintLatencyMs: 284,
    signalNote:
      'Cleveland Fed nowcast tracks 2.54% YoY; CLOB depth skewed 1.6x to YES bids at $0.50–$0.51. Estimated probability 0.58 ± 0.05.',
    osintNote:
      'Energy & shelter sub-index reports show cooling momentum; GDELT macro tone implies 59.4% print odds (+8.4% divergence).',
    reflectionNote:
      'Macro inflation releases exhibit crisp next-tick convergence when OSINT divergence exceeds 8%.',
    series: [
      { label: '-24h', mid: 0.48, fair: 0.53 },
      { label: '-20h', mid: 0.50, fair: 0.55 },
      { label: '-16h', mid: 0.49, fair: 0.56 },
      { label: '-12h', mid: 0.52, fair: 0.58 },
      { label: '-8h', mid: 0.54, fair: 0.59 },
      { label: '-6h', mid: 0.55, fair: 0.61 },
      { label: '-3h', mid: 0.56, fair: 0.62 },
      { label: 'Now', mid: 0.51, fair: 0.58 },
    ],
  },
  {
    id: 'btc-105k',
    source: 'REPLAY_SNAPSHOT',
    category: 'CRYPTO · BTC',
    title: 'BTC > $105k by Dec 31?',
    shortTitle: 'BTC > $105k',
    badgeLabel: 'RISK VETO',
    badgeVariant: 'error',
    midPrice: 0.38,
    llmFair: 0.41,
    bestBid: 0.358,
    bestAsk: 0.403,
    volumeUsd: 18_400,
    volumeLabel: '$18.4K',
    spreadCents: 4.5,
    osintDivergence: 0.022,
    signalLatencyMs: 164,
    osintLatencyMs: 342,
    signalNote:
      'Deribit 25-delta skew neutral; thin CLOB top-of-book depth ($1,240 within 2¢). Estimated probability 0.41 ± 0.09.',
    osintNote:
      'Mixed ETF flow commentary; GDELT crypto sentiment +2.2% above mid — insufficient catalyst confirmation.',
    reflectionNote:
      'Thin crypto binaries with >3¢ spread accounted for 38% of historical drawdown in v2.3-wf.',
    series: [
      { label: '-24h', mid: 0.46, fair: 0.47 },
      { label: '-20h', mid: 0.42, fair: 0.46 },
      { label: '-16h', mid: 0.47, fair: 0.48 },
      { label: '-12h', mid: 0.44, fair: 0.47 },
      { label: '-8h', mid: 0.49, fair: 0.48 },
      { label: '-6h', mid: 0.45, fair: 0.48 },
      { label: '-3h', mid: 0.47, fair: 0.49 },
      { label: 'Now', mid: 0.38, fair: 0.41 },
    ],
  },
  {
    id: 'eth-etf',
    source: 'REPLAY_SNAPSHOT',
    category: 'CRYPTO · ETF',
    title: 'ETH ETF Net Inflow > $1B?',
    shortTitle: 'ETH ETF >$1B',
    badgeLabel: 'HOLD 52%',
    badgeVariant: 'warning',
    midPrice: 0.47,
    llmFair: 0.49,
    bestBid: 0.46,
    bestAsk: 0.481,
    volumeUsd: 410_000,
    volumeLabel: '$410K',
    spreadCents: 2.1,
    osintDivergence: 0.031,
    signalLatencyMs: 136,
    osintLatencyMs: 295,
    signalNote:
      'Steady passive liquidity near $0.47; realized volatility compressed. Estimated probability 0.49 ± 0.04 (+2.0¢ edge).',
    osintNote:
      'Institutional custody inflows steady; +3.1% news divergence remains below the 5.0% high-conviction threshold.',
    reflectionNote:
      'Edge < 5.0% min filter avoids churn; v2.4-wf also halves Kelly sizing whenever OSINT divergence < 5%.',
    series: [
      { label: '-24h', mid: 0.53, fair: 0.54 },
      { label: '-20h', mid: 0.52, fair: 0.55 },
      { label: '-16h', mid: 0.54, fair: 0.56 },
      { label: '-12h', mid: 0.53, fair: 0.56 },
      { label: '-8h', mid: 0.55, fair: 0.56 },
      { label: '-6h', mid: 0.54, fair: 0.57 },
      { label: '-3h', mid: 0.55, fair: 0.57 },
      { label: 'Now', mid: 0.47, fair: 0.49 },
    ],
  },
];

export const INITIAL_PAPER_TRADES: PaperTradeEntry[] = [
  {
    id: 'tr-1',
    contract: 'Fed Rate Cut ≥25bps',
    shortContract: 'Fed Jan Cut',
    side: 'YES',
    entryPrice: 0.64,
    fillPrice: 0.641,
    slippageBps: 9,
    osintDivPct: 12.0,
    pnlUsd: 24.8,
  },
  {
    id: 'tr-2',
    contract: 'US CPI YoY ≤ 2.6%',
    shortContract: 'US CPI ≤2.6%',
    side: 'YES',
    entryPrice: 0.51,
    fillPrice: 0.512,
    slippageBps: 12,
    osintDivPct: 8.4,
    pnlUsd: 16.4,
  },
  {
    id: 'tr-3',
    contract: 'ETH ETF Inflow > $1B',
    shortContract: 'ETH ETF >$1B',
    side: 'NO',
    entryPrice: 0.53,
    fillPrice: 0.534,
    slippageBps: 14,
    osintDivPct: 3.1,
    pnlUsd: -11.2,
  },
  {
    id: 'tr-4',
    contract: 'BoJ Hold Rate Dec Meeting',
    shortContract: 'BoJ Dec Hold',
    side: 'YES',
    entryPrice: 0.68,
    fillPrice: 0.681,
    slippageBps: 8,
    osintDivPct: 9.6,
    pnlUsd: 19.5,
  },
  {
    id: 'tr-5',
    contract: 'US Unemployment ≤ 4.2%',
    shortContract: 'US Unemp ≤4.2%',
    side: 'YES',
    entryPrice: 0.58,
    fillPrice: 0.582,
    slippageBps: 11,
    osintDivPct: 7.2,
    pnlUsd: 14.1,
  },
  {
    id: 'tr-6',
    contract: 'SOL Flip BNB Market Cap',
    shortContract: 'SOL > BNB Cap',
    side: 'NO',
    entryPrice: 0.74,
    fillPrice: 0.745,
    slippageBps: 18,
    osintDivPct: 2.4,
    pnlUsd: -9.2,
  },
];

export const BASE_FOLDS: WalkForwardFold[] = [
  { id: 'f1', windowLabel: 'Fold 1 · Aug–Sep', split: 'OOS', trades: 34, winRatePct: 61.8, profitFactor: 1.71, maxDrawdownPct: -5.8, sharpe: 1.29 },
  { id: 'f2', windowLabel: 'Fold 2 · Sep–Oct', split: 'OOS', trades: 38, winRatePct: 65.8, profitFactor: 1.89, maxDrawdownPct: -4.6, sharpe: 1.48 },
  { id: 'f3', windowLabel: 'Fold 3 · Oct–Nov', split: 'OOS', trades: 36, winRatePct: 63.9, profitFactor: 1.78, maxDrawdownPct: -6.4, sharpe: 1.35 },
  { id: 'f4', windowLabel: 'Fold 4 · Nov–Dec', split: 'OOS', trades: 34, winRatePct: 67.6, profitFactor: 1.98, maxDrawdownPct: -3.9, sharpe: 1.56 },
];

export const BASE_PRICE_TIERS: PriceTierStat[] = [
  { tier: '$0.10 – $0.30', trades: 18, winRatePct: 33.3, netEvUsd: 38.2 },
  { tier: '$0.30 – $0.50', trades: 46, winRatePct: 58.7, netEvUsd: 74.5 },
  { tier: '$0.50 – $0.70', trades: 54, winRatePct: 72.2, netEvUsd: 81.1 },
  { tier: '$0.70 – $0.90', trades: 24, winRatePct: 83.3, netEvUsd: -9.2 },
];

export const BASE_CALIBRATION_BINS: CalibrationBin[] = [
  { predictedPct: 0, actualPct: 0, samples: 12, label: '0% Tail' },
  { predictedPct: 20, actualPct: 16.5, samples: 18, label: '10–30%' },
  { predictedPct: 40, actualPct: 38.0, samples: 29, label: '30–50%' },
  { predictedPct: 60, actualPct: 58.5, samples: 36, label: '50–70%' },
  { predictedPct: 80, actualPct: 78.6, samples: 31, label: '70–90%' },
  { predictedPct: 100, actualPct: 95.2, samples: 16, label: '90–100%' },
];

export const STRATEGY_VERSIONS: StrategyVersion[] = [
  {
    id: 'v2.4-wf',
    label: 'v2.4-wf',
    statusTag: 'Proposed',
    summary: 'MIN_VOLUME + OSINT damping',
    profitFactor: 2.03,
    winRatePct: 66.2,
    maxDrawdownPct: -4.9,
    brierScore: 0.128,
    ecePct: 3.4,
    sharpe: 1.61,
    promptHash: '#a94e2b',
  },
  {
    id: 'v2.3-wf',
    label: 'v2.3-wf',
    statusTag: 'Active',
    summary: 'Added Kelly 2.5% cap',
    profitFactor: 1.84,
    winRatePct: 64.8,
    maxDrawdownPct: -6.4,
    brierScore: 0.142,
    ecePct: 4.1,
    sharpe: 1.42,
    promptHash: '#8f3a1c',
  },
  {
    id: 'v2.2-wf',
    label: 'v2.2-wf',
    statusTag: 'Archived',
    summary: 'Baseline ML + GDELT',
    profitFactor: 1.52,
    winRatePct: 59.1,
    maxDrawdownPct: -9.8,
    brierScore: 0.169,
    ecePct: 6.3,
    sharpe: 1.04,
    promptHash: '#5c210e',
  },
];

export const FAILURE_TAXONOMY: FailureTaxonomyItem[] = [
  {
    id: 'illiquid-tail',
    title: 'Illiquid Tail Slippage (<$25k vol)',
    lossSharePct: 38,
    description: '4.5¢ average spread eroded theoretical edge on thin crypto binaries.',
    severity: 'error',
  },
  {
    id: 'low-osint',
    title: 'Low-OSINT Divergence (<5%)',
    lossSharePct: 29,
    description: 'Signal Agent traded order-book noise without news catalyst confirmation.',
    severity: 'primary',
  },
  {
    id: 'high-price-reversal',
    title: 'High-Price Tail Reversals ($0.80+)',
    lossSharePct: 19,
    description: 'Asymmetric 1:4 risk/reward wiped out 4 small wins on single surprise prints.',
    severity: 'neutral',
  },
];

export const PROVIDER_PRESETS: Record<
  PipelineConfig['primaryProvider'],
  { baseUrl: string; defaultModel: string; notes: string }
> = {
  'Built-in AI Proxy': {
    baseUrl: '',
    defaultModel: 'gemini-4-hydrogen',
    notes: 'Uses GEMINI_API_KEY configured on the server.',
  },
  'NVIDIA NIM (OpenAI-Compatible)': {
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    defaultModel: 'meta/llama-3.1-70b-instruct',
    notes: 'NVIDIA NIM OpenAI-compatible endpoint. Set CUSTOM_LLM_API_KEY in Settings > Secrets.',
  },
  'OmniRoute (OpenAI-Compatible)': {
    baseUrl: 'https://api.omniroute.io/v1',
    defaultModel: 'openai/gpt-4o-mini',
    notes: 'OmniRoute unified OpenAI-compatible gateway. Set CUSTOM_LLM_API_KEY in Settings > Secrets.',
  },
  'OpenRouter (OpenAI-Compatible)': {
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'anthropic/claude-3.5-sonnet',
    notes: 'OpenRouter OpenAI-compatible gateway. Set CUSTOM_LLM_API_KEY in Settings > Secrets.',
  },
  'Custom OpenAI Endpoint': {
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    notes: 'Any public HTTPS OpenAI-compatible /v1 endpoint. Set CUSTOM_LLM_API_KEY in Settings > Secrets.',
  },
};

export const DEFAULT_PIPELINE_CONFIG: PipelineConfig = {
  primaryProvider: 'Built-in AI Proxy',
  customBaseUrl: '',
  modelIdentifier: 'gemini-4-hydrogen',
  timeoutMs: 6000,
  fallbackBehavior: 'sklearn Predictor + HOLD',
  minVolumeUsd: 25000,
  maxKellyFraction: 0.025,
  maxSpreadCents: 3.0,
  dailyDrawdownHaltPct: 5.0,
};

export const LANGGRAPH_NODES: LangGraphNodeSpec[] = [
  {
    id: 'signal',
    stepNumber: '1. SIGNAL',
    tag: 'Market Signal',
    title: 'Market Signal',
    subtitle: 'Orderbook + momentum → ProbabilityEstimate',
    accent: 'secondary',
    inputModel: 'CLOBOrderBookTick + GammaMarketMeta',
    outputModel: 'ProbabilityEstimate(p_fair: float, ci_low: float, ci_high: float)',
    runtime: 'Server Proxy (/api/pipeline/cycle) · Structured JSON',
    description:
      'Ingests live Polymarket Gamma/CLOB bid/ask imbalance, spread, 24h momentum slope, and calibration anchors.',
  },
  {
    id: 'osint',
    stepNumber: '2. OSINT',
    tag: 'News & GDELT',
    title: 'News & GDELT',
    subtitle: 'Media narrative → SentimentDivergenceScore',
    accent: 'primary',
    inputModel: 'MarketHeadline + CatalystContext',
    outputModel: 'SentimentDivergenceScore(implied_prob: float, divergence: float)',
    runtime: 'Async Catalyst Analyzer · Structured JSON',
    description:
      'Measures directional gap between news catalysts and Polymarket CLOB mid-price prior to full repricing.',
  },
  {
    id: 'guardrail',
    stepNumber: '3. GUARDRAIL',
    tag: 'Risk Agent',
    title: 'Risk Agent',
    subtitle: 'Pure Python/TS Kelly, Geoblock & volume veto',
    accent: 'error',
    inputModel: 'ProbabilityEstimate + ComplianceStatus + RiskPolicy',
    outputModel: 'RiskCheckResult(approved: bool, kelly_size_usd: float, veto_reason: str | None)',
    runtime: 'Pure Deterministic Guardrail · ~2ms',
    description:
      'Hard-codes Polymarket Geoblock compliance, MIN_VOLUME_USD, MAX_SPREAD_CENTS, MAX_KELLY_FRACTION, and DAILY_DRAWDOWN_HALT outside LLM control.',
  },
  {
    id: 'arbiter',
    stepNumber: '4. ARBITER',
    tag: 'Portfolio Arbiter',
    title: 'Portfolio Arbiter',
    subtitle: 'Synthesizes edge → TradeDecision',
    accent: 'secondary',
    inputModel: 'RiskCheckResult + PortfolioExposureState',
    outputModel: 'TradeDecision(action: BUY_YES | BUY_NO | HOLD, shares: int, stop_loss: float)',
    runtime: 'Paper Order Ledger · Atomic JSON Store',
    description:
      'Queues sized paper CLOB limit tickets when net edge clears min_edge and Risk + Compliance Guardrails approve.',
  },
  {
    id: 'memory',
    stepNumber: '5. MEMORY',
    tag: 'Reflection Agent',
    title: 'Reflection Agent',
    subtitle: 'Post-trade lesson → StrategyMemory',
    accent: 'neutral',
    inputModel: 'ResolvedTradeOutcome + ExecutionSlippageBps',
    outputModel: 'StrategyMemoryPatch(root_cause: str, diff_proposal: str)',
    runtime: 'Persistent StrategyStore · Post-Settlement',
    description:
      'Clusters losing trades into failure taxonomy buckets and validates walk-forward strategy patches (v2.3-wf → v2.4-wf).',
  },
];

export function computeSimulationMetrics(
  params: SimulationParams,
  upgraded: boolean,
  guardrails?: Pick<PipelineConfig, 'minVolumeUsd' | 'maxKellyFraction' | 'maxSpreadCents'>
): ComputedSimulationMetrics {
  const cap = Math.max(50, Number.isFinite(params.capital) ? params.capital : 1000);
  const maxPos = Math.min(10, Math.max(0.5, Number.isFinite(params.maxPosPct) ? params.maxPosPct : 2.5));
  const minEdge = Math.min(20, Math.max(1, Number.isFinite(params.minEdgePct) ? params.minEdgePct : 5.0));

  const basePf = upgraded ? 2.03 : 1.84;
  const baseWr = upgraded ? 66.2 : 64.8;
  const baseDd = upgraded ? -4.9 : -6.4;
  const baseRet = upgraded ? 0.214 : 0.1846;
  const baseSharpe = upgraded ? 1.61 : 1.42;
  const baseBrier = upgraded ? 0.128 : 0.142;
  const baseEce = upgraded ? 3.4 : 4.1;
  const baseTrades = upgraded ? 128 : 142;

  const posFactor = maxPos / 2.5;
  const edgeDelta = minEdge - 5.0;
  const volBonus = guardrails && guardrails.minVolumeUsd >= 25000 && !upgraded ? 0.04 : 0;

  const profitFactor = Number(
    Math.max(0.95, basePf + edgeDelta * 0.025 - Math.max(0, posFactor - 1.4) * 0.08 + volBonus).toFixed(2)
  );
  const winRatePct = Number(Math.min(78.5, Math.max(48, baseWr + edgeDelta * 0.45)).toFixed(1));
  const maxDrawdownPct = Number(
    Math.min(-2.1, baseDd * Math.pow(posFactor, 0.85) + edgeDelta * 0.12).toFixed(1)
  );
  const returnPct = Number(
    Math.max(0.02, baseRet * posFactor * (1 + edgeDelta * 0.015) + (volBonus > 0 ? 0.008 : 0)).toFixed(4)
  );

  const netPnl = Number((cap * returnPct).toFixed(2));
  const equity = Number((cap + netPnl).toFixed(2));
  const sharpe = Number(Math.max(0.6, baseSharpe + edgeDelta * 0.02 - Math.abs(posFactor - 1) * 0.05).toFixed(2));
  const totalTrades = Math.max(24, Math.round(baseTrades - edgeDelta * 7));

  const ratios = [0.04, 0.16, 0.12, 0.34, 0.46, 0.62, 0.82, 1.0];
  const equitySeries = ratios.map((r) => Number((cap + netPnl * r).toFixed(2)));

  return {
    capital: cap,
    equity,
    netPnl,
    returnPct,
    profitFactor,
    winRatePct,
    maxDrawdownPct,
    sharpe,
    brierScore: baseBrier,
    ecePct: baseEce,
    totalTrades,
    equitySeries,
  };
}

export function evaluateMarketRisk(
  market: MarketContract,
  config: PipelineConfig,
  simParams: SimulationParams,
  upgraded: boolean
) {
  const effectiveMinVolume = upgraded ? Math.max(config.minVolumeUsd, 25000) : config.minVolumeUsd;
  const edgeCents = Number(((market.llmFair - market.midPrice) * 100).toFixed(1));
  const volumeFailed = market.volumeUsd < effectiveMinVolume;
  const spreadFailed = market.spreadCents > config.maxSpreadCents;
  const edgeTooLow = edgeCents < simParams.minEdgePct;

  const rawKelly = Math.max(
    0.01,
    Math.min(0.12, ((market.llmFair - market.midPrice) / Math.max(0.05, 1 - market.midPrice)) * 0.43)
  );
  let cappedKelly = Math.min(rawKelly, config.maxKellyFraction, simParams.maxPosPct / 100);
  let osintDamped = false;

  if (upgraded && Math.abs(market.osintDivergence) < 0.05) {
    cappedKelly *= 0.5;
    osintDamped = true;
  }

  const bankrollUsd = simParams.capital;
  const allocatedUsd = Number((bankrollUsd * cappedKelly).toFixed(2));
  const shares = Math.max(1, Math.round(allocatedUsd / Math.max(0.05, market.midPrice)));

  if (volumeFailed || spreadFailed) {
    const reasons: string[] = [];
    if (volumeFailed) {
      reasons.push(`Volume ${market.volumeLabel} < $${(effectiveMinVolume / 1000).toFixed(0)}k floor`);
    }
    if (spreadFailed) {
      reasons.push(`Spread ${market.spreadCents.toFixed(1)}¢ > ${config.maxSpreadCents.toFixed(1)}¢ max`);
    }
    return {
      status: 'VETOED' as const,
      edgeCents,
      rawKelly,
      cappedKelly: 0,
      allocatedUsd: 0,
      shares: 0,
      osintDamped,
      riskSummary: `${reasons.join('; ')}. Deterministic guardrail blocked execution.`,
      arbiterSummary: `Emit HOLD (VETOED). No CLOB order queued. Capital preserved at $0.00 exposure.`,
    };
  }

  if (edgeTooLow) {
    return {
      status: 'HOLD' as const,
      edgeCents,
      rawKelly,
      cappedKelly,
      allocatedUsd,
      shares,
      osintDamped,
      riskSummary: `Kelly fraction ${rawKelly.toFixed(3)} → capped at ${(cappedKelly * 100).toFixed(1)}%${
        osintDamped ? ' (OSINT <5% 0.5x damped)' : ''
      }. Edge +${edgeCents.toFixed(1)}¢ < ${simParams.minEdgePct.toFixed(1)}% min threshold.`,
      arbiterSummary: `Emit HOLD. Net edge (+${edgeCents.toFixed(1)}¢) below ${simParams.minEdgePct.toFixed(
        1
      )}% threshold; monitoring CLOB mid $${market.midPrice.toFixed(2)}.`,
    };
  }

  const stopLoss = Math.max(0.05, Number((market.midPrice - 0.1).toFixed(2)));
  return {
    status: 'APPROVED' as const,
    edgeCents,
    rawKelly,
    cappedKelly,
    allocatedUsd,
    shares,
    osintDamped,
    riskSummary: `Kelly fraction ${rawKelly.toFixed(3)} → capped at ${(cappedKelly * 100).toFixed(
      1
    )}% bankroll ($${allocatedUsd.toFixed(2)}). Volume ${market.volumeLabel} clears $${(
      effectiveMinVolume / 1000
    ).toFixed(0)}k floor. APPROVED.`,
    arbiterSummary: `Emit BUY YES @ $${market.midPrice.toFixed(2)}, size ${shares} shares ($${(
      shares * market.midPrice
    ).toFixed(2)}). Stop-loss $${stopLoss.toFixed(2)}. Paper order queued.`,
  };
}
