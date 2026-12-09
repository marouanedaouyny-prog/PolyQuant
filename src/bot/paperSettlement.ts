import type { PaperTradeEntry } from '../types/polyquant.ts';

interface GammaSingleMarket {
  closed?: boolean;
  outcomePrices?: string | string[];
  bestBid?: number;
  bestAsk?: number;
}

interface ClobBook {
  bids?: Array<{ price: string }>;
}

function parsePrices(raw: string | string[] | undefined): number[] {
  if (!raw) return [];
  const arr = Array.isArray(raw)
    ? raw
    : (() => {
        try {
          const parsed = JSON.parse(raw);
          return Array.isArray(parsed) ? parsed : [];
        } catch {
          return [];
        }
      })();
  return arr.map((v) => Number(v)).filter(Number.isFinite);
}

async function fetchJson<T>(url: string, timeoutMs = 3500): Promise<T> {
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

export async function refreshPaperTradesMarkToMarket(trades: PaperTradeEntry[]): Promise<{
  trades: PaperTradeEntry[];
  updatedCount: number;
  settledCount: number;
}> {
  let updatedCount = 0;
  let settledCount = 0;

  const updated = await Promise.all(
    trades.map(async (trade): Promise<PaperTradeEntry> => {
      if (trade.status !== 'OPEN' || !trade.marketId) {
        return trade;
      }
      // Skip replay snapshot IDs that do not exist on live Gamma
      if (!/^\d+$/.test(trade.marketId)) {
        return trade;
      }

      const shares = trade.shares && trade.shares > 0 ? trade.shares : 10;

      try {
        const marketData = await fetchJson<GammaSingleMarket>(
          `https://gamma-api.polymarket.com/markets/${encodeURIComponent(trade.marketId)}`
        );
        const prices = parsePrices(marketData.outcomePrices);
        const yesPrice = prices[0];

        if (marketData.closed && typeof yesPrice === 'number' && (yesPrice >= 0.99 || yesPrice <= 0.01)) {
          const yesWon = yesPrice >= 0.99;
          const payout = trade.side === 'YES' ? (yesWon ? 1 : 0) : yesWon ? 0 : 1;
          const pnlUsd = Number(((payout - trade.fillPrice) * shares).toFixed(2));
          updatedCount += 1;
          settledCount += 1;
          return {
            ...trade,
            markPrice: payout,
            pnlUsd,
            status: payout === 1 ? 'SETTLED_WIN' : 'SETTLED_LOSS',
          };
        }

        let liveMark = typeof yesPrice === 'number' && yesPrice > 0 && yesPrice < 1 ? yesPrice : trade.markPrice ?? trade.entryPrice;

        if (trade.clobTokenId && trade.side === 'YES') {
          try {
            const book = await fetchJson<ClobBook>(
              `https://clob.polymarket.com/book?token_id=${encodeURIComponent(trade.clobTokenId)}`,
              2500
            );
            const bids = (book.bids ?? []).map((b) => Number(b.price)).filter(Number.isFinite);
            if (bids.length > 0) {
              liveMark = Math.max(...bids);
            }
          } catch {
            // Keep Gamma price if CLOB book call times out
          }
        } else if (trade.side === 'NO' && typeof yesPrice === 'number') {
          liveMark = Number((1 - yesPrice).toFixed(3));
        }

        const pnlUsd = Number(((liveMark - trade.fillPrice) * shares).toFixed(2));
        updatedCount += 1;
        return {
          ...trade,
          markPrice: Number(liveMark.toFixed(3)),
          pnlUsd,
        };
      } catch {
        return trade;
      }
    })
  );

  return { trades: updated, updatedCount, settledCount };
}
