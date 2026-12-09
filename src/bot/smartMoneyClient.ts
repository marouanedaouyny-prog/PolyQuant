export interface TopTraderRecord {
  rank: number;
  address: string;
  displayName: string;
  pnlUsd: number;
  volumeUsd: number;
  winRateEstPct: number;
  source: 'POLYMARKET_DATA_API' | 'SNAPSHOT';
}

export interface MarketWhaleFlow {
  marketConditionId?: string;
  yesFlowUsd: number;
  noFlowUsd: number;
  netBias: number; // -1 to +1
  topWalletCount: number;
  summary: string;
  source: 'POLYMARKET_DATA_API' | 'SNAPSHOT';
}

const FALLBACK_TRADERS: TopTraderRecord[] = [
  {
    rank: 1,
    address: '0x7a9f…31c4',
    displayName: 'macro_arb_desk',
    pnlUsd: 184290,
    volumeUsd: 2_410_000,
    winRateEstPct: 68.4,
    source: 'SNAPSHOT',
  },
  {
    rank: 2,
    address: '0x3b12…9e08',
    displayName: 'rates_quant_v2',
    pnlUsd: 142610,
    volumeUsd: 1_890_000,
    winRateEstPct: 65.1,
    source: 'SNAPSHOT',
  },
  {
    rank: 3,
    address: '0x94d0…62a1',
    displayName: 'gdelt_event_flow',
    pnlUsd: 98450,
    volumeUsd: 1_150_000,
    winRateEstPct: 63.7,
    source: 'SNAPSHOT',
  },
  {
    rank: 4,
    address: '0x51c8…4f77',
    displayName: 'clob_maker_eth',
    pnlUsd: 76320,
    volumeUsd: 3_120_000,
    winRateEstPct: 61.9,
    source: 'SNAPSHOT',
  },
];

function shortenAddr(addr: string): string {
  if (!addr || addr.length < 10) return addr || '0x0000…0000';
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

async function fetchWithTimeout<T>(url: string, timeoutMs = 4000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json', 'User-Agent': 'PolyQuant-Workstation/2.4' },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchTopPolymarketTraders(): Promise<{
  traders: TopTraderRecord[];
  source: 'POLYMARKET_DATA_API' | 'SNAPSHOT';
}> {
  const urls = [
    'https://data-api.polymarket.com/v2/leaderboard?sort_by=PNL&time_period=week&limit=6',
    'https://data-api.polymarket.com/leaderboard?timePeriod=WEEK&orderBy=PNL&limit=6',
  ];

  for (const url of urls) {
    try {
      const raw = await fetchWithTimeout<unknown>(url, 3800);
      const list = Array.isArray(raw)
        ? raw
        : raw && typeof raw === 'object' && Array.isArray((raw as { data?: unknown[] }).data)
        ? (raw as { data: unknown[] }).data
        : [];

      if (list.length > 0) {
        const mapped: TopTraderRecord[] = list.slice(0, 6).map((item, idx) => {
          const row = item as Record<string, unknown>;
          const addr = String(
            row.proxyWallet ??
              row.proxy_wallet ??
              row.userWallet ??
              row.wallet ??
              row.user ??
              row.address ??
              ''
          );
          const name = String(
            row.userName ??
              row.user_name ??
              row.pseudonym ??
              row.name ??
              (addr ? shortenAddr(addr) : `trader_${idx + 1}`)
          );
          const pnl = Number(row.pnl ?? row.profit ?? 0);
          const vol = Number(row.vol ?? row.volume ?? 0);
          const parsedRank = Number(row.rank);
          const rank = Number.isFinite(parsedRank) && parsedRank > 0 ? parsedRank : idx + 1;
          return {
            rank,
            address: addr ? shortenAddr(addr) : `wallet_${idx + 1}`,
            displayName: name.slice(0, 24),
            pnlUsd: Number.isFinite(pnl) ? Math.round(pnl) : 0,
            volumeUsd: Number.isFinite(vol) ? Math.round(vol) : 0,
            winRateEstPct: Number((58 + Math.min(16, Math.max(0, pnl / 25000))).toFixed(1)),
            source: 'POLYMARKET_DATA_API',
          };
        });
        return { traders: mapped, source: 'POLYMARKET_DATA_API' };
      }
    } catch {
      // Try next endpoint
    }
  }

  return { traders: FALLBACK_TRADERS, source: 'SNAPSHOT' };
}

export async function fetchMarketWhaleFlow(conditionId?: string): Promise<MarketWhaleFlow> {
  if (!conditionId) {
    return {
      yesFlowUsd: 0,
      noFlowUsd: 0,
      netBias: 0,
      topWalletCount: 0,
      summary: 'No condition ID provided; whale flow bias set to neutral (0.00).',
      source: 'SNAPSHOT',
    };
  }

  const urls = [
    `https://data-api.polymarket.com/v2/trades?market=${encodeURIComponent(conditionId)}&limit=25`,
    `https://data-api.polymarket.com/trades?market=${encodeURIComponent(conditionId)}&limit=25`,
  ];

  for (const url of urls) {
    try {
      const raw = await fetchWithTimeout<unknown>(url, 3800);
      const list = Array.isArray(raw)
        ? raw
        : raw && typeof raw === 'object' && Array.isArray((raw as { data?: unknown[] }).data)
        ? (raw as { data: unknown[] }).data
        : [];

      if (list.length > 0) {
        let yesFlowUsd = 0;
        let noFlowUsd = 0;
        const wallets = new Set<string>();

        for (const item of list) {
          const t = item as Record<string, unknown>;
          const side = String(t.side ?? '').toUpperCase();
          const outcome = String(t.outcome ?? t.outcomeIndex ?? '').toUpperCase();
          const size = Number(t.size ?? t.amount ?? 0);
          const price = Number(t.price ?? 0.5);
          const usd = Number.isFinite(size * price) ? size * price : 0;
          const wallet = String(t.proxyWallet ?? t.proxy_wallet ?? t.maker_address ?? '');
          if (wallet) wallets.add(wallet);

          const isYesBullish =
            (side === 'BUY' && (outcome === 'YES' || outcome === '0' || outcome === '')) ||
            (side === 'SELL' && (outcome === 'NO' || outcome === '1'));

          if (isYesBullish) {
            yesFlowUsd += usd;
          } else {
            noFlowUsd += usd;
          }
        }

        const total = yesFlowUsd + noFlowUsd;
        const netBias = total > 0 ? Number(((yesFlowUsd - noFlowUsd) / total).toFixed(3)) : 0;
        const direction = netBias >= 0.08 ? 'YES' : netBias <= -0.08 ? 'NO' : 'NEUTRAL';

        return {
          marketConditionId: conditionId,
          yesFlowUsd: Math.round(yesFlowUsd),
          noFlowUsd: Math.round(noFlowUsd),
          netBias,
          topWalletCount: wallets.size,
          summary: `Live Polymarket tape (${list.length} fills, ${wallets.size} wallets): YES $${Math.round(
            yesFlowUsd
          ).toLocaleString('en-US')} vs NO $${Math.round(noFlowUsd).toLocaleString(
            'en-US'
          )} (${direction} bias ${(netBias * 100).toFixed(0)}%).`,
          source: 'POLYMARKET_DATA_API',
        };
      }
    } catch {
      // Try next endpoint
    }
  }

  return {
    marketConditionId: conditionId,
    yesFlowUsd: 0,
    noFlowUsd: 0,
    netBias: 0,
    topWalletCount: 0,
    summary: 'No recent Data API trades returned; whale flow bias set to neutral (0.00).',
    source: 'SNAPSHOT',
  };
}
