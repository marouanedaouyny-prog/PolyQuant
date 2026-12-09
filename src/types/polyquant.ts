export type WorkstationTab = 'terminal' | 'backtest' | 'integrations';

export type MarketBadgeVariant = 'success' | 'warning' | 'error';

export interface MarketPoint {
  label: string;
  mid: number;
  fair: number;
}

export interface AgentReasoningStep {
  id: 'signal' | 'osint' | 'risk' | 'arbiter' | 'reflection';
  title: string;
  icon: string;
  meta: string;
  summary: string;
  highlight?: string;
  variant: 'default' | 'arbiter-approved' | 'arbiter-vetoed' | 'arbiter-hold' | 'reflection';
}

export interface MarketContract {
  id: string;
  conditionId?: string;
  clobTokenId?: string;
  slug?: string;
  source?: 'POLYMARKET_LIVE_API' | 'REPLAY_SNAPSHOT';
  category: string;
  title: string;
  shortTitle: string;
  badgeLabel: string;
  badgeVariant: MarketBadgeVariant;
  midPrice: number;
  llmFair: number;
  bestBid: number;
  bestAsk: number;
  volumeUsd: number;
  volumeLabel: string;
  spreadCents: number;
  osintDivergence: number;
  series: MarketPoint[];
  signalNote: string;
  signalLatencyMs: number;
  osintNote: string;
  osintLatencyMs: number;
  reflectionNote: string;
}

export interface PaperTradeEntry {
  id: string;
  marketId?: string;
  clobTokenId?: string;
  contract: string;
  shortContract: string;
  side: 'YES' | 'NO';
  entryPrice: number;
  fillPrice: number;
  shares?: number;
  markPrice?: number;
  status?: 'OPEN' | 'SETTLED_WIN' | 'SETTLED_LOSS' | 'BENCHMARK';
  slippageBps: number;
  osintDivPct: number;
  pnlUsd: number;
  timestamp?: string;
  strategyVersion?: string;
  isLivePaper?: boolean;
}

export interface RealBacktestMarketResult {
  id: string;
  title: string;
  volumeUsd: number;
  entryMidPrice: number;
  estimatedFairProb: number;
  outcome: 'YES' | 'NO';
  action: 'BUY_YES' | 'BUY_NO' | 'SKIPPED';
  pnlUsd: number;
  brierTerm: number;
}

export interface RealBacktestSummary {
  ranAt: string;
  source: 'POLYMARKET_GAMMA_CLOSED' | 'OFFLINE_FALLBACK';
  marketsEvaluated: number;
  tradesTaken: number;
  wins: number;
  losses: number;
  winRatePct: number;
  profitFactor: number;
  netPnlUsd: number;
  maxDrawdownPct: number;
  brierScore: number;
  results: RealBacktestMarketResult[];
  note: string;
}

export interface WalkForwardFold {
  id: string;
  windowLabel: string;
  split: 'OOS' | 'IS';
  trades: number;
  winRatePct: number;
  profitFactor: number;
  maxDrawdownPct: number;
  sharpe: number;
}

export interface PriceTierStat {
  tier: string;
  trades: number;
  winRatePct: number;
  netEvUsd: number;
}

export interface CalibrationBin {
  predictedPct: number;
  actualPct: number;
  samples: number;
  label: string;
}

export interface StrategyVersion {
  id: 'v2.4-wf' | 'v2.3-wf' | 'v2.2-wf';
  label: string;
  statusTag: string;
  summary: string;
  profitFactor: number;
  winRatePct: number;
  maxDrawdownPct: number;
  brierScore: number;
  ecePct: number;
  sharpe: number;
  promptHash: string;
}

export interface FailureTaxonomyItem {
  id: string;
  title: string;
  lossSharePct: number;
  description: string;
  severity: 'error' | 'primary' | 'neutral';
}

export type LlmProviderPreset =
  | 'Built-in AI Proxy'
  | 'NVIDIA NIM (OpenAI-Compatible)'
  | 'OmniRoute (OpenAI-Compatible)'
  | 'OpenRouter (OpenAI-Compatible)'
  | 'Custom OpenAI Endpoint';

export interface IntegrationSecretStatus {
  geminiKeyConfigured: boolean;
  customLlmKeyConfigured: boolean;
  polymarketSigningConfigured: boolean;
}

export interface PipelineConfig {
  primaryProvider: LlmProviderPreset;
  customBaseUrl: string;
  modelIdentifier: string;
  timeoutMs: number;
  fallbackBehavior: 'sklearn Predictor + HOLD' | 'Strict HOLD';
  minVolumeUsd: number;
  maxKellyFraction: number;
  maxSpreadCents: number;
  dailyDrawdownHaltPct: number;
}

export interface SimulationParams {
  capital: number;
  maxPosPct: number;
  minEdgePct: number;
}

export interface ComputedSimulationMetrics {
  capital: number;
  equity: number;
  netPnl: number;
  returnPct: number;
  profitFactor: number;
  winRatePct: number;
  maxDrawdownPct: number;
  sharpe: number;
  brierScore: number;
  ecePct: number;
  totalTrades: number;
  equitySeries: number[];
}

export interface LangGraphNodeSpec {
  id: string;
  stepNumber: string;
  tag: string;
  title: string;
  subtitle: string;
  accent: 'secondary' | 'primary' | 'error' | 'neutral';
  inputModel: string;
  outputModel: string;
  runtime: string;
  description: string;
}

export interface ComplianceStatus {
  checkedAt: string;
  blocked: boolean;
  country: string;
  region: string;
  enforcementTier: 'PERMITTED' | 'CLOSE_ONLY_RESTRICTED' | 'SANCTIONED_BLOCKED' | 'UNKNOWN';
  executionMode: 'PAPER_ONLY';
  source: 'POLYMARKET_GEOBLOCK_API' | 'FAIL_SAFE_FALLBACK';
  note: string;
}

export interface QuantMathResult {
  priorMidProb: number;
  priorLogOdds: number;
  orderbookDeltaLogOdds: number;
  whaleDeltaLogOdds: number;
  socialDeltaLogOdds: number;
  posteriorProb: number;
  grossEdgeCents: number;
  modeledSlippageCents: number;
  netEvCents: number;
  fullKellyFraction: number;
  quarterKellyFraction: number;
  highPriceTailWarning: boolean;
  formulaSummary: string;
}

export interface TopTraderSummary {
  rank: number;
  address: string;
  displayName: string;
  pnlUsd: number;
  volumeUsd: number;
  winRateEstPct: number;
  source: 'POLYMARKET_DATA_API' | 'SNAPSHOT';
}

export interface WhaleFlowSummary {
  yesFlowUsd: number;
  noFlowUsd: number;
  netBias: number;
  topWalletCount: number;
  summary: string;
  source: 'POLYMARKET_DATA_API' | 'SNAPSHOT';
}

export interface SocialCatalystSummary {
  source: 'GDELT' | 'REDDIT' | 'SNAPSHOT';
  title: string;
  domain: string;
  timestamp: string;
  url: string;
}

export interface AgentCycleResult {
  cycleNumber: number;
  marketId: string;
  marketTitle: string;
  timestamp: string;
  engineSource: 'GEMINI_4_HYDROGEN' | 'OPENAI_COMPATIBLE' | 'DETERMINISTIC_FALLBACK' | 'STRICT_HOLD';
  llmError?: string;
  estimatedProb: number;
  confidenceInterval: number;
  osintDivergence: number;
  signalLatencyMs: number;
  osintLatencyMs: number;
  signalSummary: string;
  osintSummary: string;
  riskStatus: 'APPROVED' | 'VETOED' | 'HOLD';
  riskSummary: string;
  arbiterSummary: string;
  reflectionSummary: string;
  queuedTrade?: PaperTradeEntry | null;
  quantMath?: QuantMathResult;
  whaleFlow?: WhaleFlowSummary;
  socialCatalysts?: SocialCatalystSummary[];
}

export interface BotBootstrapPayload {
  upgraded: boolean;
  simParams: SimulationParams;
  pipelineConfig: PipelineConfig;
  runIdCounter: number;
  cycleNumber: number;
  paperTrades: PaperTradeEntry[];
  markets: MarketContract[];
  marketsSource: 'POLYMARKET_LIVE_API' | 'REPLAY_SNAPSHOT';
  compliance: ComplianceStatus;
  metrics: ComputedSimulationMetrics;
  lastCycleResult: AgentCycleResult | null;
  topTraders: TopTraderSummary[];
  tradersSource: 'POLYMARKET_DATA_API' | 'SNAPSHOT';
  secretStatus: IntegrationSecretStatus;
  realBacktest?: RealBacktestSummary | null;
}
