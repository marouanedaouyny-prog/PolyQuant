import type {
  PipelineConfig,
  RealBacktestMarketResult,
  RealBacktestSummary,
  SimulationParams,
} from '../types/polyquant.ts';
import { logit, sigmoid } from './quantMath.ts';

interface GammaClosedMarket {
  id?: string;
  question?: string;
  volumeNum?: number;
  volume?: number | string;
  outcomePrices?: string | string[];
  clobTokenIds?: string | string[];
  closed?: boolean;
}

interface ClobHistory {
  history?: Array<{ t: number; p: number }>;
}

function parseJsonList(raw: string | string[] | undefined): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map(String);
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

async function fetchJson<T>(url: string, timeoutMs = 4500): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'PolyQuant-Workstation/2.4' },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function runRealPolymarketBacktest(args: {
  simParams: SimulationParams;
  config: PipelineConfig;
  upgraded: boolean;
}): Promise<RealBacktestSummary> {
  const { simParams, config, upgraded } = args;
  const effectiveMinVol = upgraded ? Math.max(config.minVolumeUsd, 25_000) : config.minVolumeUsd;

  try {
    const closedMarkets = await fetchJson<GammaClosedMarket[]>(
      'https://gamma-api.polymarket.com/markets?closed=true&limit=36&order=volumeNum&ascending=false',
      5000
    );

    const binaryResolved = closedMarkets
      .filter((m) => {
        const prices = parseJsonList(m.outcomePrices).map(Number);
        const tokens = parseJsonList(m.clobTokenIds);
        return (
          Boolean(m.question) &&
          tokens.length >= 1 &&
          prices.length >= 2 &&
          ((prices[0] >= 0.99 && prices[1] <= 0.01) || (prices[0] <= 0.01 && prices[1] >= 0.99))
        );
      })
      .slice(0, 14);

    if (binaryResolved.length === 0) {
      return {
        ranAt: new Date().toISOString(),
        source: 'OFFLINE_FALLBACK',
        marketsEvaluated: 0,
        tradesTaken: 0,
        wins: 0,
        losses: 0,
        winRatePct: 0,
        profitFactor: 0,
        netPnlUsd: 0,
        maxDrawdownPct: 0,
        brierScore: 0,
        results: [],
        note: 'No closed binary markets returned by Polymarket Gamma API.',
      };
    }

    const evaluated = await Promise.all(
      binaryResolved.map(async (m, idx): Promise<RealBacktestMarketResult | null> => {
        const tokenIds = parseJsonList(m.clobTokenIds);
        const yesTokenId = tokenIds[0];
        const prices = parseJsonList(m.outcomePrices).map(Number);
        const outcome: 'YES' | 'NO' = prices[0] >= 0.99 ? 'YES' : 'NO';
        const outcomeVal = outcome === 'YES' ? 1 : 0;
        const volumeUsd = Number(m.volumeNum ?? m.volume ?? 0);

        try {
          const hist = await fetchJson<ClobHistory>(
            `https://clob.polymarket.com/prices-history?market=${encodeURIComponent(
              yesTokenId
            )}&interval=all&fidelity=1440`,
            3800
          );
          const pts = (hist.history ?? []).filter(
            (pt) => Number.isFinite(pt.p) && pt.p >= 0.02 && pt.p <= 0.98
          );
          if (pts.length < 4) return null;

          // Sample a pre-resolution point around ~55% through the contract's life where market is still undecided
          const candidateSlice = pts.slice(2, Math.max(3, Math.floor(pts.length * 0.72)));
          const undecidedIdx = candidateSlice.findIndex((pt) => pt.p >= 0.14 && pt.p <= 0.86);
          const pick =
            undecidedIdx >= 0
              ? candidateSlice[undecidedIdx]
              : candidateSlice[Math.floor(candidateSlice.length / 2)];
          const pickRealIdx = pts.indexOf(pick);
          const prevPt = pts[Math.max(0, pickRealIdx - 3)];

          const entryMidPrice = Number(pick.p.toFixed(3));
          const momentumDelta = pick.p - prevPt.p;
          // Out-of-sample causal momentum log-odds update (uses only prior price points <= t)
          const deltaLogOdds = Math.max(-0.35, Math.min(0.35, momentumDelta * 2.2));
          const estimatedFairProb = Number(
            Math.min(0.95, Math.max(0.05, sigmoid(logit(entryMidPrice) + deltaLogOdds))).toFixed(3)
          );

          const yesEdgeCents = (estimatedFairProb - entryMidPrice) * 100;
          const noEdgeCents = -yesEdgeCents;
          const modeledSpreadCents = volumeUsd >= 100_000 ? 1.2 : volumeUsd >= 25_000 ? 2.0 : 4.2;

          let action: RealBacktestMarketResult['action'] = 'SKIPPED';
          let pnlUsd = 0;

          const passesVolume = volumeUsd >= effectiveMinVol;
          const passesSpread = modeledSpreadCents <= config.maxSpreadCents;

          if (passesVolume && passesSpread) {
            if (yesEdgeCents >= simParams.minEdgePct && entryMidPrice < 0.85) {
              action = 'BUY_YES';
              const slip = modeledSpreadCents / 200;
              const fill = Math.min(0.98, entryMidPrice + slip);
              const rawKelly = (estimatedFairProb - fill) / Math.max(0.05, 1 - fill);
              const frac = Math.min(
                Math.max(0.005, rawKelly * 0.25),
                config.maxKellyFraction,
                simParams.maxPosPct / 100
              );
              const stake = simParams.capital * frac;
              const shares = stake / fill;
              pnlUsd = Number(((outcomeVal - fill) * shares).toFixed(2));
            } else if (noEdgeCents >= simParams.minEdgePct && 1 - entryMidPrice < 0.85) {
              action = 'BUY_NO';
              const noEntry = 1 - entryMidPrice;
              const slip = modeledSpreadCents / 200;
              const fill = Math.min(0.98, noEntry + slip);
              const noFair = 1 - estimatedFairProb;
              const rawKelly = (noFair - fill) / Math.max(0.05, 1 - fill);
              const frac = Math.min(
                Math.max(0.005, rawKelly * 0.25),
                config.maxKellyFraction,
                simParams.maxPosPct / 100
              );
              const stake = simParams.capital * frac;
              const shares = stake / fill;
              pnlUsd = Number((((1 - outcomeVal) - fill) * shares).toFixed(2));
            }
          }

          const brierTerm = Number(Math.pow(estimatedFairProb - outcomeVal, 2).toFixed(4));

          return {
            id: m.id ?? `closed-${idx}`,
            title: (m.question ?? 'Resolved Contract').slice(0, 88),
            volumeUsd: Math.round(volumeUsd),
            entryMidPrice,
            estimatedFairProb,
            outcome,
            action,
            pnlUsd,
            brierTerm,
          };
        } catch {
          return null;
        }
      })
    );

    const results = evaluated.filter((r): r is RealBacktestMarketResult => r !== null);
    if (results.length === 0) {
      return {
        ranAt: new Date().toISOString(),
        source: 'OFFLINE_FALLBACK',
        marketsEvaluated: 0,
        tradesTaken: 0,
        wins: 0,
        losses: 0,
        winRatePct: 0,
        profitFactor: 0,
        netPnlUsd: 0,
        maxDrawdownPct: 0,
        brierScore: 0,
        results: [],
        note: 'CLOB price histories for closed markets were unavailable; no simulated numbers fabricated.',
      };
    }

    const executed = results.filter((r) => r.action !== 'SKIPPED');
    const wins = executed.filter((r) => r.pnlUsd > 0).length;
    const losses = executed.filter((r) => r.pnlUsd <= 0).length;
    const grossWin = executed.filter((r) => r.pnlUsd > 0).reduce((s, r) => s + r.pnlUsd, 0);
    const grossLoss = Math.abs(
      executed.filter((r) => r.pnlUsd < 0).reduce((s, r) => s + r.pnlUsd, 0)
    );
    const netPnlUsd = Number(executed.reduce((s, r) => s + r.pnlUsd, 0).toFixed(2));
    const profitFactor =
      grossLoss > 0 ? Number((grossWin / grossLoss).toFixed(2)) : grossWin > 0 ? 9.99 : 0;
    const winRatePct =
      executed.length > 0 ? Number(((wins / executed.length) * 100).toFixed(1)) : 0;
    const brierScore = Number(
      (results.reduce((s, r) => s + r.brierTerm, 0) / results.length).toFixed(3)
    );

    let eq = simParams.capital;
    let peak = eq;
    let maxDd = 0;
    for (const r of executed) {
      eq += r.pnlUsd;
      if (eq > peak) peak = eq;
      const dd = ((eq - peak) / peak) * 100;
      if (dd < maxDd) maxDd = dd;
    }

    return {
      ranAt: new Date().toISOString(),
      source: 'POLYMARKET_GAMMA_CLOSED',
      marketsEvaluated: results.length,
      tradesTaken: executed.length,
      wins,
      losses,
      winRatePct,
      profitFactor,
      netPnlUsd,
      maxDrawdownPct: Number(maxDd.toFixed(1)),
      brierScore,
      results,
      note: `Graded ${results.length} real resolved Polymarket contracts using pre-settlement CLOB midpoint histories (causal lookback only).`,
    };
  } catch (err) {
    return {
      ranAt: new Date().toISOString(),
      source: 'OFFLINE_FALLBACK',
      marketsEvaluated: 0,
      tradesTaken: 0,
      wins: 0,
      losses: 0,
      winRatePct: 0,
      profitFactor: 0,
      netPnlUsd: 0,
      maxDrawdownPct: 0,
      brierScore: 0,
      results: [],
      note: err instanceof Error ? err.message : 'Unable to reach Polymarket closed markets API.',
    };
  }
}
