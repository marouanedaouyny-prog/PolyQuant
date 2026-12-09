import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { evaluateMarketRisk } from '../data/polyquantData.ts';
import type {
  AgentCycleResult,
  ComplianceStatus,
  IntegrationSecretStatus,
  MarketContract,
  PaperTradeEntry,
  PipelineConfig,
  SimulationParams,
} from '../types/polyquant.ts';
import { computeBayesianQuantUpdate } from './quantMath.ts';
import { fetchMarketWhaleFlow } from './smartMoneyClient.ts';
import { scrapeSocialAndNewsCatalysts } from './socialScraper.ts';

interface LlmAgentAnalysis {
  estimatedProb: number;
  confidenceInterval: number;
  osintDivergence: number;
  signalSummary: string;
  osintSummary: string;
  reflectionSummary: string;
}

const PRIVATE_OR_LOCAL_HOST_REGEX =
  /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|169\.254\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+|0\.0\.0\.0|\[?::1\]?|\[?fe80:.*|\[?fc00:.*|.*\.local|.*\.internal)$/i;

export function validateOpenAiCompatibleBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new Error('Custom OpenAI-compatible Base URL is required');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid Base URL format');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Base URL must use https://');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Credentials in URL are not allowed');
  }
  if (PRIVATE_OR_LOCAL_HOST_REGEX.test(parsed.hostname)) {
    throw new Error('Private, loopback, and local network hosts are blocked');
  }
  return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
}

export function getIntegrationSecretStatus(): IntegrationSecretStatus {
  const gemini = process.env.GEMINI_API_KEY?.trim();
  const custom = process.env.CUSTOM_LLM_API_KEY?.trim();
  const polyKey = process.env.POLYMARKET_API_KEY?.trim();
  return {
    geminiKeyConfigured: Boolean(gemini && gemini !== 'MY_GEMINI_API_KEY'),
    customLlmKeyConfigured: Boolean(custom),
    polymarketSigningConfigured: Boolean(polyKey),
  };
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function runGeminiInference(args: {
  market: MarketContract;
  upgraded: boolean;
  timeoutMs: number;
  whaleSummary: string;
  scrapedHeadlines: string[];
  quantFormulaSummary: string;
}): Promise<LlmAgentAnalysis> {
  const { market, upgraded, timeoutMs, whaleSummary, scrapedHeadlines, quantFormulaSummary } = args;
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured in server Secrets');
  }

  const prompt = [
    `Evaluate this Polymarket binary contract for a Bayesian multi-agent trading pipeline (${
      upgraded ? 'v2.4-wf' : 'v2.3-wf'
    }):`,
    `Title: ${market.title}`,
    `Category: ${market.category}`,
    `CLOB Mid Price: $${market.midPrice.toFixed(3)} (Bid $${market.bestBid.toFixed(3)} / Ask $${market.bestAsk.toFixed(3)})`,
    `24h Volume: $${market.volumeUsd.toLocaleString('en-US')}, Spread: ${market.spreadCents.toFixed(1)} cents`,
    `Smart-Money Whale Flow: ${whaleSummary}`,
    `Bayesian Quant Math Anchor: ${quantFormulaSummary}`,
    `Scraped GDELT & Social Headlines (last 24h):\n${
      scrapedHeadlines.length > 0 ? scrapedHeadlines.map((h) => `- ${h}`).join('\n') : '- None available'
    }`,
    `Provide calibrated YES probability (0.05-0.95), uncertainty (+/-), social/news divergence (-0.25 to +0.25), concise Market Signal summary (<=25 words), OSINT/Social summary (<=25 words), and Reflection lesson (<=22 words).`,
  ].join('\n');

  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error(`Gemini timeout after ${timeoutMs}ms`)), Math.max(1500, timeoutMs))
  );

  const callPromise = ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction:
        'You are the Market Signal, Social/OSINT, and Reflection agents in PolyQuant Workstation. Ground every probability estimate in CLOB spread, whale flow, and scraped news catalysts. Never invent guaranteed win rates.',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          estimatedProb: { type: Type.NUMBER },
          confidenceInterval: { type: Type.NUMBER },
          osintDivergence: { type: Type.NUMBER },
          signalSummary: { type: Type.STRING },
          osintSummary: { type: Type.STRING },
          reflectionSummary: { type: Type.STRING },
        },
        required: [
          'estimatedProb',
          'confidenceInterval',
          'osintDivergence',
          'signalSummary',
          'osintSummary',
          'reflectionSummary',
        ],
      },
    },
  });

  const response = await Promise.race([callPromise, timeoutPromise]);
  const text = (response.text ?? '').trim();
  if (!text) {
    throw new Error('Empty JSON response from Gemini model');
  }

  return normalizeAnalysisJson(text, market);
}

async function runOpenAiCompatibleInference(args: {
  market: MarketContract;
  upgraded: boolean;
  config: PipelineConfig;
  whaleSummary: string;
  scrapedHeadlines: string[];
  quantFormulaSummary: string;
}): Promise<LlmAgentAnalysis> {
  const { market, upgraded, config, whaleSummary, scrapedHeadlines, quantFormulaSummary } = args;
  const apiKey = process.env.CUSTOM_LLM_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      `CUSTOM_LLM_API_KEY is not set in Settings > Secrets for ${config.primaryProvider}`
    );
  }

  const baseUrl = validateOpenAiCompatibleBaseUrl(
    config.customBaseUrl || process.env.CUSTOM_LLM_BASE_URL || ''
  );
  const endpoint = baseUrl.endsWith('/chat/completions') ? baseUrl : `${baseUrl}/chat/completions`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(2000, config.timeoutMs));

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: config.modelIdentifier,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'Return strictly valid JSON with keys: estimatedProb (number 0.05..0.95), confidenceInterval (number 0.02..0.15), osintDivergence (number -0.25..0.25), signalSummary (string), osintSummary (string), reflectionSummary (string).',
          },
          {
            role: 'user',
            content: [
              `Strategy: ${upgraded ? 'v2.4-wf' : 'v2.3-wf'}`,
              `Market: ${market.title} (${market.category})`,
              `Mid: $${market.midPrice.toFixed(3)}, Bid $${market.bestBid.toFixed(3)} / Ask $${market.bestAsk.toFixed(3)}, Vol $${market.volumeUsd.toLocaleString('en-US')}, Spread ${market.spreadCents.toFixed(1)}c`,
              `Whale Flow: ${whaleSummary}`,
              `Math Anchor: ${quantFormulaSummary}`,
              `News/Social:\n${scrapedHeadlines.slice(0, 5).join('\n') || 'None'}`,
            ].join('\n'),
          },
        ],
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`OpenAI-compatible endpoint HTTP ${res.status}: ${errText.slice(0, 120)}`);
    }

    const payload = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = payload.choices?.[0]?.message?.content?.trim() ?? '';
    if (!content) {
      throw new Error('Empty response from OpenAI-compatible chat/completions endpoint');
    }

    // Strip optional markdown code fences if a provider wraps JSON
    const cleaned = content.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    return normalizeAnalysisJson(cleaned, market);
  } finally {
    clearTimeout(timer);
  }
}

function normalizeAnalysisJson(rawJson: string, market: MarketContract): LlmAgentAnalysis {
  const parsed = JSON.parse(rawJson) as Partial<LlmAgentAnalysis>;
  const clamp = (val: unknown, min: number, max: number, fallback: number) =>
    typeof val === 'number' && Number.isFinite(val) ? Math.min(max, Math.max(min, val)) : fallback;

  return {
    estimatedProb: Number(clamp(parsed.estimatedProb, 0.05, 0.95, market.llmFair).toFixed(2)),
    confidenceInterval: Number(clamp(parsed.confidenceInterval, 0.02, 0.15, 0.05).toFixed(2)),
    osintDivergence: Number(
      clamp(parsed.osintDivergence, -0.25, 0.25, market.osintDivergence).toFixed(3)
    ),
    signalSummary: String(parsed.signalSummary || market.signalNote).slice(0, 240),
    osintSummary: String(parsed.osintSummary || market.osintNote).slice(0, 240),
    reflectionSummary: String(parsed.reflectionSummary || market.reflectionNote).slice(0, 220),
  };
}

export async function testLlmIntegrationConnection(config: PipelineConfig): Promise<{
  ok: boolean;
  provider: string;
  model: string;
  latencyMs: number;
  message: string;
}> {
  const startedAt = Date.now();
  if (config.primaryProvider === 'Built-in AI Proxy') {
    const ai = getGeminiClient();
    if (!ai) {
      return {
        ok: false,
        provider: config.primaryProvider,
        model: 'gemini-4-hydrogen',
        latencyMs: Date.now() - startedAt,
        message: 'GEMINI_API_KEY is not configured in Settings > Secrets.',
      };
    }
    const resp = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: 'Reply with exactly: OK',
      config: { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
    });
    return {
      ok: true,
      provider: config.primaryProvider,
      model: 'gemini-4-hydrogen',
      latencyMs: Date.now() - startedAt,
      message: `Connected (${(resp.text ?? 'OK').trim().slice(0, 40)})`,
    };
  }

  const apiKey = process.env.CUSTOM_LLM_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      provider: config.primaryProvider,
      model: config.modelIdentifier,
      latencyMs: Date.now() - startedAt,
      message: 'CUSTOM_LLM_API_KEY is not set in Settings > Secrets.',
    };
  }

  const baseUrl = validateOpenAiCompatibleBaseUrl(
    config.customBaseUrl || process.env.CUSTOM_LLM_BASE_URL || ''
  );
  const endpoint = baseUrl.endsWith('/chat/completions') ? baseUrl : `${baseUrl}/chat/completions`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(2000, config.timeoutMs));

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: config.modelIdentifier,
        max_tokens: 16,
        messages: [{ role: 'user', content: 'Reply with exactly: OK' }],
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return {
        ok: false,
        provider: config.primaryProvider,
        model: config.modelIdentifier,
        latencyMs: Date.now() - startedAt,
        message: `HTTP ${res.status}: ${txt.slice(0, 100)}`,
      };
    }
    return {
      ok: true,
      provider: config.primaryProvider,
      model: config.modelIdentifier,
      latencyMs: Date.now() - startedAt,
      message: `OpenAI-compatible endpoint verified (${endpoint})`,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function runAgentPipelineCycle(args: {
  market: MarketContract;
  config: PipelineConfig;
  simParams: SimulationParams;
  upgraded: boolean;
  compliance: ComplianceStatus;
  cycleNumber: number;
  queuePaperOrder?: boolean;
}): Promise<AgentCycleResult> {
  const { market, config, simParams, upgraded, compliance, cycleNumber, queuePaperOrder } = args;
  const startedAt = Date.now();

  const [whaleFlow, socialScrape] = await Promise.all([
    fetchMarketWhaleFlow(market.conditionId),
    scrapeSocialAndNewsCatalysts(market.title),
  ]);

  const orderbookImbalanceMatch = market.signalNote.match(/imbalance ([+-]?\d+(\.\d+)?)%/i);
  const orderbookImbalancePct = orderbookImbalanceMatch
    ? Number(orderbookImbalanceMatch[1])
    : Number(((market.llmFair - market.midPrice) * 180).toFixed(1));

  const preQuant = computeBayesianQuantUpdate({
    market,
    orderbookImbalancePct,
    whaleNetBias: whaleFlow.netBias,
    socialCatalystBias: socialScrape.sentimentBias,
  });

  let engineSource: AgentCycleResult['engineSource'] = 'DETERMINISTIC_FALLBACK';
  let llmError: string | undefined;
  let llmFairOverride: number | undefined;
  let confidenceInterval = 0.05;
  let osintDivergence = Number((socialScrape.sentimentBias * 0.15).toFixed(3));
  let signalSummary = `${market.signalNote} ${whaleFlow.summary}`;
  let osintSummary = `Scraped ${socialScrape.items.length} ${
    socialScrape.source === 'LIVE_GDELT_REDDIT' ? 'live GDELT/Reddit' : 'cached'
  } items for "${socialScrape.query}": ${socialScrape.items[0]?.title ?? market.osintNote}`;
  let reflectionSummary = market.reflectionNote;
  let signalLatencyMs = market.signalLatencyMs;
  let osintLatencyMs = market.osintLatencyMs;

  try {
    const analysis =
      config.primaryProvider === 'Built-in AI Proxy'
        ? await runGeminiInference({
            market,
            upgraded,
            timeoutMs: config.timeoutMs,
            whaleSummary: whaleFlow.summary,
            scrapedHeadlines: socialScrape.items.map((i) => `[${i.source}] ${i.title}`),
            quantFormulaSummary: preQuant.formulaSummary,
          })
        : await runOpenAiCompatibleInference({
            market,
            upgraded,
            config,
            whaleSummary: whaleFlow.summary,
            scrapedHeadlines: socialScrape.items.map((i) => `[${i.source}] ${i.title}`),
            quantFormulaSummary: preQuant.formulaSummary,
          });

    const elapsed = Math.max(45, Date.now() - startedAt);
    engineSource =
      config.primaryProvider === 'Built-in AI Proxy' ? 'GEMINI_4_HYDROGEN' : 'OPENAI_COMPATIBLE';
    llmFairOverride = analysis.estimatedProb;
    confidenceInterval = analysis.confidenceInterval;
    osintDivergence = analysis.osintDivergence;
    signalSummary = analysis.signalSummary;
    osintSummary = analysis.osintSummary;
    reflectionSummary = analysis.reflectionSummary;
    signalLatencyMs = Math.round(elapsed * 0.45);
    osintLatencyMs = Math.round(elapsed * 0.55);
  } catch (err) {
    llmError = err instanceof Error ? err.message : 'Upstream LLM inference error';
    engineSource =
      config.fallbackBehavior === 'Strict HOLD' ? 'STRICT_HOLD' : 'DETERMINISTIC_FALLBACK';
  }

  const quantMath = computeBayesianQuantUpdate({
    market,
    orderbookImbalancePct,
    whaleNetBias: whaleFlow.netBias,
    socialCatalystBias: socialScrape.sentimentBias,
    llmFairOverride,
  });

  const estimatedProb = quantMath.posteriorProb;

  const effectiveMarket: MarketContract = {
    ...market,
    llmFair: estimatedProb,
    osintDivergence,
  };
  const riskEval = evaluateMarketRisk(effectiveMarket, config, simParams, upgraded);

  let riskStatus = riskEval.status;
  let riskSummary = riskEval.riskSummary;
  let arbiterSummary = riskEval.arbiterSummary;

  if (engineSource === 'STRICT_HOLD') {
    riskStatus = 'HOLD';
    riskSummary = `Fallback policy Strict HOLD triggered (${llmError ?? 'LLM unavailable'}).`;
    arbiterSummary =
      'Emit HOLD. Deterministic safety policy forbids execution without primary LLM confirmation.';
  } else if (quantMath.netEvCents <= 0 || quantMath.highPriceTailWarning) {
    riskStatus = 'HOLD';
    riskSummary = `Quarter-Kelly (${(quantMath.quarterKellyFraction * 100).toFixed(
      2
    )}%) blocked: Net EV ${quantMath.netEvCents >= 0 ? '+' : ''}${quantMath.netEvCents.toFixed(
      2
    )}¢ after ${quantMath.modeledSlippageCents.toFixed(1)}¢ slippage${
      quantMath.highPriceTailWarning ? ' (High-Price Tail Trap >$0.80)' : ''
    }.`;
    arbiterSummary = `Emit HOLD. Positive mathematical EV after slippage is required before queuing a paper fill.`;
  } else {
    const qkUsd = Number(
      (simParams.capital * Math.min(quantMath.quarterKellyFraction, config.maxKellyFraction)).toFixed(2)
    );
    const qkShares = Math.max(1, Math.round(qkUsd / Math.max(0.05, market.midPrice)));
    if (riskStatus === 'APPROVED') {
      riskSummary = `Bayesian p=${estimatedProb.toFixed(3)}, Net EV +${quantMath.netEvCents.toFixed(
        1
      )}¢ (after ${quantMath.modeledSlippageCents.toFixed(1)}¢ slip). Quarter-Kelly $${qkUsd.toFixed(
        2
      )}. ${compliance.blocked ? `[${compliance.enforcementTier} · PAPER ONLY]` : 'APPROVED.'}`;
      arbiterSummary = `Emit BUY YES @ $${market.midPrice.toFixed(
        2
      )}, size ${qkShares} shares ($${(qkShares * market.midPrice).toFixed(
        2
      )}) via Quarter-Kelly. Paper order queued.`;
    }
  }

  let queuedTrade: PaperTradeEntry | null = null;
  if (queuePaperOrder && riskStatus === 'APPROVED') {
    const slippageBps = Math.max(6, Math.round(quantMath.modeledSlippageCents * 10));
    const fillPrice = Number((market.midPrice * (1 + slippageBps / 10_000)).toFixed(3));
    const qkUsd = simParams.capital * Math.min(quantMath.quarterKellyFraction, config.maxKellyFraction);
    const qkShares = Math.max(1, Math.round(qkUsd / Math.max(0.05, market.midPrice)));
    // Initial mark-to-market reflects entry vs mid spread only (no fabricated future win)
    const initialMtm = Number(((market.midPrice - fillPrice) * qkShares).toFixed(2));
    queuedTrade = {
      id: `tr-${Date.now()}`,
      marketId: market.id,
      clobTokenId: market.clobTokenId,
      contract: market.title,
      shortContract: market.shortTitle,
      side: 'YES',
      entryPrice: market.midPrice,
      fillPrice,
      shares: qkShares,
      markPrice: market.midPrice,
      status: 'OPEN',
      slippageBps,
      osintDivPct: Number((Math.abs(osintDivergence) * 100).toFixed(1)),
      pnlUsd: initialMtm,
      timestamp: new Date().toISOString(),
      strategyVersion: upgraded ? 'v2.4-wf' : 'v2.3-wf',
      isLivePaper: true,
    };
  }

  return {
    cycleNumber,
    marketId: market.id,
    marketTitle: market.title,
    timestamp: new Date().toISOString(),
    engineSource,
    llmError,
    estimatedProb,
    confidenceInterval,
    osintDivergence,
    signalLatencyMs,
    osintLatencyMs,
    signalSummary,
    osintSummary,
    riskStatus,
    riskSummary,
    arbiterSummary,
    reflectionSummary,
    queuedTrade,
    quantMath,
    whaleFlow,
    socialCatalysts: socialScrape.items,
  };
}
