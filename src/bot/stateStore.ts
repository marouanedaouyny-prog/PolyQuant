import fs from 'fs';
import path from 'path';
import { DEFAULT_PIPELINE_CONFIG } from '../data/polyquantData.ts';
import type {
  AgentCycleResult,
  PaperTradeEntry,
  PipelineConfig,
  RealBacktestSummary,
  SimulationParams,
} from '../types/polyquant.ts';

export interface BotPersistedStore {
  upgraded: boolean;
  simParams: SimulationParams;
  pipelineConfig: PipelineConfig;
  runIdCounter: number;
  cycleNumber: number;
  paperTrades: PaperTradeEntry[];
  lastCycleResult: AgentCycleResult | null;
  realBacktest: RealBacktestSummary | null;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'polyquant_store.json');

function ensureSafeStorePath(): string {
  if (!STORE_PATH.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid store path outside data directory');
  }
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  return STORE_PATH;
}

const DEFAULT_STORE: BotPersistedStore = {
  upgraded: true,
  simParams: { capital: 1000, maxPosPct: 2.5, minEdgePct: 5.0 },
  pipelineConfig: DEFAULT_PIPELINE_CONFIG,
  runIdCounter: 42,
  cycleNumber: 418,
  paperTrades: [],
  lastCycleResult: null,
  realBacktest: null,
};

export function readBotStore(): BotPersistedStore {
  try {
    const filePath = ensureSafeStorePath();
    if (!fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, JSON.stringify(DEFAULT_STORE, null, 2), 'utf8');
      return structuredClone(DEFAULT_STORE);
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<BotPersistedStore>;
    const rawCfg: PipelineConfig = {
      ...DEFAULT_STORE.pipelineConfig,
      ...(parsed.pipelineConfig ?? {}),
    };
    const legacyProvider = String(rawCfg.primaryProvider);
    if (legacyProvider === 'Gemini API (Server Proxy)' || legacyProvider === 'Ollama (Local :11434)') {
      rawCfg.primaryProvider = 'Built-in AI Proxy';
    } else if (legacyProvider === 'OpenRouter API') {
      rawCfg.primaryProvider = 'OpenRouter (OpenAI-Compatible)';
      if (!rawCfg.customBaseUrl) {
        rawCfg.customBaseUrl = 'https://openrouter.ai/api/v1';
      }
    }
    const trades = Array.isArray(parsed.paperTrades)
      ? parsed.paperTrades.map((t) => ({
          ...t,
          status: t.status ?? (t.isLivePaper ? 'OPEN' : 'BENCHMARK'),
        }))
      : DEFAULT_STORE.paperTrades;

    return {
      upgraded: Boolean(parsed.upgraded),
      simParams: parsed.simParams ?? DEFAULT_STORE.simParams,
      pipelineConfig: rawCfg,
      runIdCounter: typeof parsed.runIdCounter === 'number' ? parsed.runIdCounter : 42,
      cycleNumber: typeof parsed.cycleNumber === 'number' ? parsed.cycleNumber : 418,
      paperTrades: trades,
      lastCycleResult: parsed.lastCycleResult ?? null,
      realBacktest: parsed.realBacktest ?? null,
    };
  } catch {
    return structuredClone(DEFAULT_STORE);
  }
}

export function writeBotStore(next: BotPersistedStore): BotPersistedStore {
  const filePath = ensureSafeStorePath();
  const tempPath = `${filePath}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(next, null, 2), 'utf8');
  fs.renameSync(tempPath, filePath);
  return next;
}
