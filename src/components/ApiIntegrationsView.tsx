import React, { useEffect, useState } from 'react';
import { DEFAULT_PIPELINE_CONFIG, PROVIDER_PRESETS } from '@/src/data/polyquantData';
import type {
  ComplianceStatus,
  IntegrationSecretStatus,
  LlmProviderPreset,
  PipelineConfig,
} from '@/src/types/polyquant';

interface ApiIntegrationsViewProps {
  config: PipelineConfig;
  onSaveConfig: (next: PipelineConfig) => Promise<{ ok: boolean; error?: string }>;
  compliance: ComplianceStatus | null;
  onRecheckCompliance: () => void;
  marketsSource: 'POLYMARKET_LIVE_API' | 'REPLAY_SNAPSHOT';
  tradersSource: 'POLYMARKET_DATA_API' | 'SNAPSHOT';
  secretStatus: IntegrationSecretStatus;
}

interface LlmTestResult {
  ok: boolean;
  provider: string;
  model: string;
  latencyMs: number;
  message: string;
}

const PROVIDER_LIST: LlmProviderPreset[] = [
  'Built-in AI Proxy',
  'NVIDIA NIM (OpenAI-Compatible)',
  'OmniRoute (OpenAI-Compatible)',
  'OpenRouter (OpenAI-Compatible)',
  'Custom OpenAI Endpoint',
];

export const ApiIntegrationsView: React.FC<ApiIntegrationsViewProps> = ({
  config,
  onSaveConfig,
  compliance,
  onRecheckCompliance,
  marketsSource,
  tradersSource,
  secretStatus,
}) => {
  const [draft, setDraft] = useState<PipelineConfig>(config);
  const [saveMessage, setSaveMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<LlmTestResult | null>(null);

  useEffect(() => {
    setDraft(config);
  }, [config]);

  const isBuiltInGemini = draft.primaryProvider === 'Built-in AI Proxy';
  const presetInfo = PROVIDER_PRESETS[draft.primaryProvider];

  const handleProviderChange = (nextProvider: LlmProviderPreset) => {
    const preset = PROVIDER_PRESETS[nextProvider];
    setDraft({
      ...draft,
      primaryProvider: nextProvider,
      customBaseUrl: preset.baseUrl,
      modelIdentifier: preset.defaultModel,
    });
    setTestResult(null);
    setSaveMessage(null);
  };

  const handleSave = async () => {
    setSaveMessage(null);
    const res = await onSaveConfig(draft);
    if (res.ok) {
      const now = new Date().toLocaleTimeString('en-US', {
        hour12: false,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      setSaveMessage({ ok: true, text: `Saved (${now})` });
    } else {
      setSaveMessage({ ok: false, text: res.error ?? 'Failed to save configuration' });
    }
  };

  const handleSaveAndTest = async () => {
    setSaveMessage(null);
    setTestResult(null);
    const saved = await onSaveConfig(draft);
    if (!saved.ok) {
      setSaveMessage({ ok: false, text: saved.error ?? 'Invalid configuration' });
      return;
    }

    setIsTesting(true);
    try {
      const res = await fetch('/api/integrations/test-llm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft),
      });
      const data = (await res.json()) as LlmTestResult;
      setTestResult(data);
    } catch {
      setTestResult({
        ok: false,
        provider: draft.primaryProvider,
        model: draft.modelIdentifier,
        latencyMs: 0,
        message: 'Could not reach server verification endpoint.',
      });
    } finally {
      setIsTesting(false);
    }
  };

  const handleReset = async () => {
    setDraft(DEFAULT_PIPELINE_CONFIG);
    setTestResult(null);
    const res = await onSaveConfig(DEFAULT_PIPELINE_CONFIG);
    setSaveMessage(
      res.ok
        ? { ok: true, text: 'Reset to defaults' }
        : { ok: false, text: res.error ?? 'Reset failed' }
    );
  };

  return (
    <main className="flex-1 w-full max-w-[1440px] mx-auto p-gutter-md flex flex-col gap-gutter-md">
      {/* 2-Column Integration Grid: OpenAI-Compatible AI (left) + Polymarket API & Limits (right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md items-start">
        {/* LEFT (7 cols): Custom OpenAI-Compatible AI Integration */}
        <article className="lg:col-span-7 bg-dark-surface-container-lowest border border-dark-outline-variant rounded-md p-gutter-md flex flex-col gap-gutter-md">
          <header className="flex flex-wrap items-start justify-between gap-gutter-sm">
            <div>
              <h2 className="font-headline text-headline-md text-dark-on-surface">
                AI Model &amp; OpenAI-Compatible API
              </h2>
              <p className="font-body text-body-sm text-dark-on-surface-variant">
                Connect NVIDIA NIM, OmniRoute, OpenRouter, or any custom HTTPS OpenAI endpoint
              </p>
            </div>
            <span
              className={`font-mono text-mono-sm rounded-full px-gutter-sm py-gutter-xs whitespace-nowrap ${
                isBuiltInGemini
                  ? secretStatus.geminiKeyConfigured
                    ? 'bg-dark-secondary-container text-dark-on-secondary-container'
                    : 'bg-dark-surface-variant text-dark-on-surface-variant'
                  : secretStatus.customLlmKeyConfigured
                  ? 'bg-dark-secondary-container text-dark-on-secondary-container'
                  : 'bg-dark-error-container text-dark-on-error-container'
              }`}
            >
              {isBuiltInGemini
                ? secretStatus.geminiKeyConfigured
                  ? 'GEMINI_API_KEY: SET'
                  : 'GEMINI_API_KEY: NOT SET'
                : secretStatus.customLlmKeyConfigured
                ? 'CUSTOM_LLM_API_KEY: SET'
                : 'CUSTOM_LLM_API_KEY: REQUIRED'}
            </span>
          </header>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
            <label className="flex flex-col gap-gutter-xs sm:col-span-2">
              <span className="font-body text-label-sm text-dark-on-surface-variant">
                Provider Preset
              </span>
              <select
                value={draft.primaryProvider}
                onChange={(e) => handleProviderChange(e.target.value as LlmProviderPreset)}
                className="bg-dark-surface-container-low border border-dark-outline-variant rounded px-gutter-sm py-gutter-sm font-mono text-mono-md text-dark-on-surface focus:outline-none focus:border-dark-primary focus:ring-1 focus:ring-dark-primary"
              >
                {PROVIDER_LIST.map((provider) => (
                  <option key={provider} value={provider}>
                    {provider}
                  </option>
                ))}
              </select>
            </label>

            {!isBuiltInGemini && (
              <label className="flex flex-col gap-gutter-xs sm:col-span-2">
                <span className="font-body text-label-sm text-dark-on-surface-variant">
                  OpenAI-Compatible Base URL (HTTPS only, ending in /v1)
                </span>
                <input
                  type="url"
                  value={draft.customBaseUrl}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      customBaseUrl: e.target.value,
                    })
                  }
                  placeholder="https://api.omniroute.io/v1"
                  className="bg-dark-surface-container-low border border-dark-outline-variant rounded px-gutter-sm py-gutter-sm font-mono text-mono-md text-dark-on-surface placeholder:text-dark-outline focus:outline-none focus:border-dark-primary focus:ring-1 focus:ring-dark-primary"
                />
              </label>
            )}

            <label className="flex flex-col gap-gutter-xs sm:col-span-2">
              <span className="font-body text-label-sm text-dark-on-surface-variant">
                Model Name / ID
              </span>
              <input
                type="text"
                value={draft.modelIdentifier}
                disabled={isBuiltInGemini}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    modelIdentifier: e.target.value,
                  })
                }
                placeholder="meta/llama-3.1-70b-instruct"
                className="bg-dark-surface-container-low border border-dark-outline-variant rounded px-gutter-sm py-gutter-sm font-mono text-mono-md text-dark-on-surface placeholder:text-dark-outline disabled:opacity-60 focus:outline-none focus:border-dark-primary focus:ring-1 focus:ring-dark-primary"
              />
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-body text-label-sm text-dark-on-surface-variant">
                Timeout (ms)
              </span>
              <input
                type="number"
                value={draft.timeoutMs}
                min={500}
                max={30000}
                step={250}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    timeoutMs: Math.max(500, Number(e.target.value) || 6000),
                  })
                }
                className="bg-dark-surface-container-low border border-dark-outline-variant rounded px-gutter-sm py-gutter-xs font-mono text-mono-md text-dark-on-surface tabular-nums focus:outline-none focus:border-dark-primary focus:ring-1 focus:ring-dark-primary"
              />
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-body text-label-sm text-dark-on-surface-variant">
                Fallback Behavior
              </span>
              <select
                value={draft.fallbackBehavior}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    fallbackBehavior: e.target.value as PipelineConfig['fallbackBehavior'],
                  })
                }
                className="bg-dark-surface-container-low border border-dark-outline-variant rounded px-gutter-sm py-gutter-xs font-mono text-mono-md text-dark-on-surface focus:outline-none focus:border-dark-primary focus:ring-1 focus:ring-dark-primary"
              >
                <option value="sklearn Predictor + HOLD">sklearn Predictor + HOLD</option>
                <option value="Strict HOLD">Strict HOLD</option>
              </select>
            </label>
          </div>

          <div className="bg-dark-surface-container-low border border-dark-outline-variant rounded p-gutter-sm flex flex-col gap-gutter-xs">
            <span className="font-title text-label-sm text-dark-primary">
              Where to put your API Key (Server-Side Secrets)
            </span>
            <p className="font-body text-body-sm text-dark-on-surface-variant">
              {presetInfo.notes} API keys are never entered in browser inputs or saved in client storage — add{' '}
              <code className="font-mono text-dark-on-surface">
                {isBuiltInGemini ? 'GEMINI_API_KEY' : 'CUSTOM_LLM_API_KEY'}
              </code>{' '}
              in <strong>Settings &gt; Secrets</strong>, then click <strong>Save &amp; Test Endpoint</strong>.
            </p>
          </div>

          {saveMessage && (
            <div
              className={`rounded px-gutter-sm py-gutter-xs font-mono text-mono-sm border ${
                saveMessage.ok
                  ? 'bg-dark-secondary-container/30 border-dark-secondary/40 text-dark-secondary'
                  : 'bg-dark-error-container/30 border-dark-error/40 text-dark-error'
              }`}
            >
              {saveMessage.text}
            </div>
          )}

          {testResult && (
            <div
              className={`rounded px-gutter-sm py-gutter-xs font-mono text-mono-sm border ${
                testResult.ok
                  ? 'bg-dark-secondary-container/30 border-dark-secondary/40 text-dark-secondary'
                  : 'bg-dark-error-container/30 border-dark-error/40 text-dark-error'
              }`}
            >
              {testResult.ok ? 'PASS' : 'FAIL'} ({testResult.latencyMs}ms): {testResult.message}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-gutter-sm">
            <button
              type="button"
              onClick={handleReset}
              className="bg-dark-surface-container-low border border-dark-outline-variant text-dark-on-surface-variant hover:text-dark-on-surface rounded px-gutter-md py-gutter-sm font-body text-label-lg whitespace-nowrap transition-colors"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="bg-dark-surface-container-high border border-dark-outline-variant hover:border-dark-primary text-dark-on-surface rounded px-gutter-md py-gutter-sm font-body text-label-lg whitespace-nowrap transition-colors"
            >
              Save Config
            </button>
            <button
              type="button"
              disabled={isTesting}
              onClick={handleSaveAndTest}
              className="inline-flex items-center gap-gutter-xs bg-dark-primary text-dark-on-primary hover:opacity-90 rounded px-gutter-md py-gutter-sm font-body text-label-lg whitespace-nowrap transition-opacity disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                bolt
              </span>
              <span>{isTesting ? 'Testing…' : 'Save & Test Endpoint'}</span>
            </button>
          </div>
        </article>

        {/* RIGHT (5 cols): Polymarket API Status + Compliance + Risk Guardrails */}
        <aside className="lg:col-span-5 flex flex-col gap-gutter-md">
          <article className="bg-dark-surface-container-lowest border border-dark-outline-variant rounded-md p-gutter-md flex flex-col gap-gutter-md">
            <header className="flex items-start justify-between gap-gutter-sm">
              <div>
                <h2 className="font-headline text-headline-md text-dark-on-surface">
                  Polymarket API Connection
                </h2>
                <p className="font-body text-body-sm text-dark-on-surface-variant">
                  Public Gamma, CLOB &amp; Data API feeds (no wallet key needed for read/paper mode)
                </p>
              </div>
              <span
                className={`font-mono text-mono-sm rounded-full px-gutter-sm py-gutter-xs whitespace-nowrap ${
                  compliance?.blocked
                    ? 'bg-dark-error-container text-dark-on-error-container'
                    : 'bg-dark-secondary-container text-dark-on-secondary-container'
                }`}
              >
                {compliance?.enforcementTier ?? 'CHECKING'}
              </span>
            </header>

            <div className="flex flex-col divide-y divide-dark-outline-variant/60 font-mono text-mono-sm">
              <div className="py-gutter-xs flex items-center justify-between">
                <span className="text-dark-on-surface-variant">Gamma + CLOB Book</span>
                <span className="text-dark-secondary">
                  {marketsSource === 'POLYMARKET_LIVE_API' ? 'LIVE CONNECTED' : 'SNAPSHOT FALLBACK'}
                </span>
              </div>
              <div className="py-gutter-xs flex items-center justify-between">
                <span className="text-dark-on-surface-variant">Data API Leaderboard</span>
                <span className="text-dark-secondary">
                  {tradersSource === 'POLYMARKET_DATA_API' ? 'LIVE CONNECTED' : 'SNAPSHOT FALLBACK'}
                </span>
              </div>
              <div className="py-gutter-xs flex items-center justify-between">
                <span className="text-dark-on-surface-variant">Geoblock Region</span>
                <span className="text-dark-on-surface">
                  {compliance ? `${compliance.country} / ${compliance.region}` : 'Checking…'}
                </span>
              </div>
              <div className="py-gutter-xs flex items-center justify-between">
                <span className="text-dark-on-surface-variant">Execution Safety</span>
                <span className="text-dark-primary">
                  PAPER MODE ({secretStatus.polymarketSigningConfigured ? 'KEY IGNORED' : 'NO WALLET'})
                </span>
              </div>
            </div>

            <p className="font-body text-body-sm text-dark-on-surface-variant">
              {compliance?.note ??
                'Polymarket market prices, order books, and top trader leaderboards stream over public HTTPS endpoints. Real order signing stays locked.'}
            </p>

            <button
              type="button"
              onClick={onRecheckCompliance}
              className="w-full bg-dark-surface-container-low border border-dark-outline-variant text-dark-on-surface hover:border-dark-primary rounded px-gutter-md py-gutter-sm font-body text-label-lg transition-colors"
            >
              Re-check Polymarket Geoblock
            </button>
          </article>

          {/* Deterministic Risk Guardrails */}
          <article className="bg-dark-surface-container-lowest border border-dark-outline-variant rounded-md p-gutter-md flex flex-col gap-gutter-md">
            <header className="flex items-center justify-between gap-gutter-sm">
              <div>
                <h2 className="font-headline text-headline-md text-dark-on-surface">
                  Risk Limits
                </h2>
                <p className="font-body text-body-sm text-dark-on-surface-variant">
                  Hard rules enforced in code before any signal is approved
                </p>
              </div>
              <span className="font-mono text-mono-sm bg-dark-error-container text-dark-on-error-container rounded-full px-gutter-sm py-gutter-xs whitespace-nowrap">
                HARD LIMITS
              </span>
            </header>

            <div className="grid grid-cols-2 gap-gutter-sm">
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-body text-label-sm text-dark-on-surface-variant">
                  Min Volume ($)
                </span>
                <input
                  type="number"
                  value={draft.minVolumeUsd}
                  min={1000}
                  step={1000}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      minVolumeUsd: Math.max(1000, Number(e.target.value) || 25000),
                    })
                  }
                  className="bg-dark-surface-container-low border border-dark-outline-variant rounded px-gutter-sm py-gutter-xs font-mono text-mono-md text-dark-on-surface tabular-nums focus:outline-none focus:border-dark-primary focus:ring-1 focus:ring-dark-primary"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-body text-label-sm text-dark-on-surface-variant">
                  Max Kelly Fraction
                </span>
                <input
                  type="number"
                  value={draft.maxKellyFraction}
                  min={0.005}
                  max={0.1}
                  step={0.005}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      maxKellyFraction: Math.min(
                        0.1,
                        Math.max(0.005, Number(e.target.value) || 0.025)
                      ),
                    })
                  }
                  className="bg-dark-surface-container-low border border-dark-outline-variant rounded px-gutter-sm py-gutter-xs font-mono text-mono-md text-dark-on-surface tabular-nums focus:outline-none focus:border-dark-primary focus:ring-1 focus:ring-dark-primary"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-body text-label-sm text-dark-on-surface-variant">
                  Max Spread (¢)
                </span>
                <input
                  type="number"
                  value={draft.maxSpreadCents}
                  min={0.5}
                  max={10}
                  step={0.5}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      maxSpreadCents: Math.min(10, Math.max(0.5, Number(e.target.value) || 3.0)),
                    })
                  }
                  className="bg-dark-surface-container-low border border-dark-outline-variant rounded px-gutter-sm py-gutter-xs font-mono text-mono-md text-dark-on-surface tabular-nums focus:outline-none focus:border-dark-primary focus:ring-1 focus:ring-dark-primary"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-body text-label-sm text-dark-on-surface-variant">
                  Daily Drawdown Halt (%)
                </span>
                <input
                  type="number"
                  value={draft.dailyDrawdownHaltPct}
                  min={1}
                  max={20}
                  step={0.5}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      dailyDrawdownHaltPct: Math.min(
                        20,
                        Math.max(1, Number(e.target.value) || 5.0)
                      ),
                    })
                  }
                  className="bg-dark-surface-container-low border border-dark-outline-variant rounded px-gutter-sm py-gutter-xs font-mono text-mono-md text-dark-on-surface tabular-nums focus:outline-none focus:border-dark-primary focus:ring-1 focus:ring-dark-primary"
                />
              </label>
            </div>
          </article>
        </aside>
      </div>
    </main>
  );
};
