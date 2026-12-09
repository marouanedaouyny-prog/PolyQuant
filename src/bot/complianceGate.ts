import type { ComplianceStatus } from '../types/polyquant.ts';

interface GeoblockResponse {
  blocked?: boolean;
  ip?: string;
  country?: string;
  region?: string;
}

const RESTRICTED_CLOSE_ONLY_COUNTRIES = new Set([
  'US',
  'GB',
  'FR',
  'DE',
  'AU',
  'SG',
  'BR',
  'PL',
  'TH',
  'TW',
]);

const SANCTIONED_COUNTRIES = new Set(['IR', 'SY', 'CU', 'KP']);

let cachedCompliance: ComplianceStatus | null = null;
let lastCheckedMs = 0;
const CACHE_TTL_MS = 60_000;

export async function checkPolymarketCompliance(forceRefresh = false): Promise<ComplianceStatus> {
  const now = Date.now();
  if (!forceRefresh && cachedCompliance && now - lastCheckedMs < CACHE_TTL_MS) {
    return cachedCompliance;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);

  try {
    const res = await fetch('https://polymarket.com/api/geoblock', {
      method: 'GET',
      headers: { Accept: 'application/json', 'User-Agent': 'PolyQuant-Workstation/2.4' },
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`Geoblock HTTP ${res.status}`);
    }

    const data = (await res.json()) as GeoblockResponse;
    const country = String(data.country ?? 'UNKNOWN').toUpperCase();
    const region = String(data.region ?? 'UNKNOWN');
    const blocked = Boolean(data.blocked);

    let enforcementTier: ComplianceStatus['enforcementTier'] = 'PERMITTED';
    let note = `Server region (${country}/${region}) passed Polymarket geoblock endpoint. Paper mode active; live CLOB signing disabled without explicit wallet authorization.`;

    if (SANCTIONED_COUNTRIES.has(country)) {
      enforcementTier = 'SANCTIONED_BLOCKED';
      note = `Jurisdiction (${country}) is fully blocked under Polymarket sanctions policy. Live order routing locked; local simulation only.`;
    } else if (blocked || RESTRICTED_CLOSE_ONLY_COUNTRIES.has(country)) {
      enforcementTier = 'CLOSE_ONLY_RESTRICTED';
      note = `Jurisdiction (${country}/${region}) is restricted for new CLOB positions under Polymarket Terms of Use. Live execution locked to PAPER MODE.`;
    }

    cachedCompliance = {
      checkedAt: new Date().toISOString(),
      blocked: blocked || enforcementTier !== 'PERMITTED',
      country,
      region,
      enforcementTier,
      executionMode: 'PAPER_ONLY',
      source: 'POLYMARKET_GEOBLOCK_API',
      note,
    };
    lastCheckedMs = now;
    return cachedCompliance;
  } catch {
    const fallback: ComplianceStatus = {
      checkedAt: new Date().toISOString(),
      blocked: true,
      country: 'UNVERIFIED',
      region: 'SANDBOX',
      enforcementTier: 'UNKNOWN',
      executionMode: 'PAPER_ONLY',
      source: 'FAIL_SAFE_FALLBACK',
      note: 'Geoblock endpoint unreachable from runtime; fail-safe lock engaged (PAPER_ONLY).',
    };
    cachedCompliance = fallback;
    lastCheckedMs = now;
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}
