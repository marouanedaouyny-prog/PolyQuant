import type { MarketContract } from '../types/polyquant.ts';

export interface QuantMathBreakdown {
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

const clampProb = (p: number) => Math.min(0.98, Math.max(0.02, p));

export function logit(p: number): number {
  const cp = clampProb(p);
  return Math.log(cp / (1 - cp));
}

export function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

export function computeBayesianQuantUpdate(args: {
  market: MarketContract;
  orderbookImbalancePct: number; // -100 to +100
  whaleNetBias: number; // -1 (all NO) to +1 (all YES)
  socialCatalystBias: number; // -1 (bearish YES) to +1 (bullish YES)
  llmFairOverride?: number;
}): QuantMathBreakdown {
  const { market, orderbookImbalancePct, whaleNetBias, socialCatalystBias, llmFairOverride } = args;

  const priorMidProb = clampProb(market.midPrice);
  const priorLogOdds = logit(priorMidProb);

  // Bounded log-odds updates (prevents overconfident runaway probabilities)
  const orderbookDeltaLogOdds = Number(
    Math.max(-0.22, Math.min(0.22, (orderbookImbalancePct / 100) * 0.28)).toFixed(4)
  );
  const whaleDeltaLogOdds = Number(
    Math.max(-0.30, Math.min(0.30, whaleNetBias * 0.30)).toFixed(4)
  );
  const socialDeltaLogOdds = Number(
    Math.max(-0.26, Math.min(0.26, socialCatalystBias * 0.26)).toFixed(4)
  );

  let posteriorProb = sigmoid(
    priorLogOdds + orderbookDeltaLogOdds + whaleDeltaLogOdds + socialDeltaLogOdds
  );

  // Blend gently with LLM structured fair probability if provided (70% math Bayesian, 30% LLM calibrated)
  if (typeof llmFairOverride === 'number' && Number.isFinite(llmFairOverride)) {
    posteriorProb = 0.7 * posteriorProb + 0.3 * clampProb(llmFairOverride);
  }
  posteriorProb = Number(clampProb(posteriorProb).toFixed(3));

  const grossEdgeCents = Number(((posteriorProb - priorMidProb) * 100).toFixed(2));

  // Modeled execution cost = half-spread + liquidity impact penalty
  const halfSpreadCents = market.spreadCents / 2;
  const liquidityPenaltyCents = market.volumeUsd < 25_000 ? 1.8 : market.volumeUsd < 100_000 ? 0.7 : 0.3;
  const modeledSlippageCents = Number((halfSpreadCents + liquidityPenaltyCents).toFixed(2));

  // Net EV per $1 share if buying YES (or |grossEdge| - slippage when directional)
  const netEvCents = Number((grossEdgeCents - modeledSlippageCents).toFixed(2));

  // Binary Kelly: f* = (p - c) / (1 - c) where c = effective entry cost
  const effectiveEntry = clampProb(priorMidProb + modeledSlippageCents / 100);
  const rawKelly =
    netEvCents > 0 ? (posteriorProb - effectiveEntry) / Math.max(0.05, 1 - effectiveEntry) : 0;
  const fullKellyFraction = Number(Math.max(0, Math.min(0.25, rawKelly)).toFixed(4));
  // Fractional Quarter-Kelly protects bankroll against parameter estimation error
  const quarterKellyFraction = Number((fullKellyFraction * 0.25).toFixed(4));

  const highPriceTailWarning = priorMidProb >= 0.8 && netEvCents < 3.0;

  const formulaSummary = `logit(${priorMidProb.toFixed(2)})=${priorLogOdds.toFixed(2)} + Δbook(${
    orderbookDeltaLogOdds >= 0 ? '+' : ''
  }${orderbookDeltaLogOdds.toFixed(2)}) + Δwhales(${
    whaleDeltaLogOdds >= 0 ? '+' : ''
  }${whaleDeltaLogOdds.toFixed(2)}) + Δsocial(${
    socialDeltaLogOdds >= 0 ? '+' : ''
  }${socialDeltaLogOdds.toFixed(2)}) → p=${posteriorProb.toFixed(3)} | Net EV ${
    netEvCents >= 0 ? '+' : ''
  }${netEvCents.toFixed(1)}¢`;

  return {
    priorMidProb,
    priorLogOdds: Number(priorLogOdds.toFixed(4)),
    orderbookDeltaLogOdds,
    whaleDeltaLogOdds,
    socialDeltaLogOdds,
    posteriorProb,
    grossEdgeCents,
    modeledSlippageCents,
    netEvCents,
    fullKellyFraction,
    quarterKellyFraction,
    highPriceTailWarning,
    formulaSummary,
  };
}
