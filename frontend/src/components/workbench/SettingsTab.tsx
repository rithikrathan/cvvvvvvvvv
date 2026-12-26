import { CheckCircle2, Eye, EyeOff, KeyRound, RefreshCw, RotateCcw, ShieldCheck, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api/client';
import { type LlmProviderChoice, useCvStore } from '../../store/useCvStore';

const NVIDIA_MODEL_PRESETS = [
  'meta/llama-3.3-70b-instruct',
  'nvidia/llama-3.1-nemotron-70b-instruct',
  'qwen/qwen2.5-72b-instruct',
  'deepseek-ai/deepseek-r1',
  'mistralai/mixtral-8x22b-instruct-v0.1',
];

export function SettingsTab() {
  const settings = useCvStore((s) => s.settings);
  const updateSettings = useCvStore((s) => s.updateSettings);
  const resetSettings = useCvStore((s) => s.resetSettings);
  const pageMode = useCvStore((s) => s.pageMode);
  const setPageMode = useCvStore((s) => s.setPageMode);
  const setBackendHealth = useCvStore((s) => s.setBackendHealth);

  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);

  const handleTestBackend = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const health = await api.health(settings.backendUrl);
      setBackendHealth(health, null);
      setTestResult({
        ok: true,
        msg: `Connected to ${settings.backendUrl} (server default: ${health.llm_provider} / ${health.llm_model})`,
      });
    } catch (err) {
      setBackendHealth(null, err instanceof Error ? err.message : 'Offline');
      setTestResult({
        ok: false,
        msg: err instanceof Error ? err.message : 'Could not reach backend API.',
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="tab-pane">
      {/* Bring Your Own API Key (NVIDIA NIM / Gemini / Custom) */}
      <section className="panel-card">
        <div className="panel-head-row">
          <h3 className="panel-title">
            <span className="inline-icon-title">
              <KeyRound size={14} />
              AI Provider &amp; API Key (BYOK)
            </span>
          </h3>
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={resetSettings}
            title="Reset settings to defaults"
          >
            <RotateCcw size={12} />
            Defaults
          </button>
        </div>

        <div className="privacy-callout">
          <ShieldCheck size={14} />
          <span>
            Stored <strong>only on this device</strong> (`localStorage` in web / app storage in
            Tauri). Other users can enter their own NVIDIA NIM or Gemini key without touching any
            server <code>.env</code> file.
          </span>
        </div>

        <div className="form-stack">
          <label className="field-group">
            <span className="field-label">Active Provider</span>
            <div className="segmented-3">
              {(
                [
                  { id: 'nvidia_nim', label: 'NVIDIA NIM' },
                  { id: 'gemini', label: 'Gemini' },
                  { id: 'openai_compatible', label: 'Custom' },
                ] as Array<{ id: LlmProviderChoice; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`seg-btn ${settings.llmProvider === opt.id ? 'is-active' : ''}`}
                  onClick={() => updateSettings({ llmProvider: opt.id })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </label>

          {settings.llmProvider === 'nvidia_nim' && (
            <>
              <label className="field-group">
                <span className="field-label">NVIDIA NIM API Key</span>
                <div className="secret-row">
                  <input
                    className="field-input field-sm mono"
                    type={showKey ? 'text' : 'password'}
                    autoComplete="off"
                    placeholder="nvapi-..."
                    value={settings.nvidiaApiKey}
                    onChange={(e) => updateSettings({ nvidiaApiKey: e.target.value })}
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => setShowKey((v) => !v)}
                    aria-label={showKey ? 'Hide API key' : 'Show API key'}
                  >
                    {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                  {settings.nvidiaApiKey && (
                    <button
                      type="button"
                      className="icon-btn icon-btn-danger"
                      onClick={() => updateSettings({ nvidiaApiKey: '' })}
                      aria-label="Clear API key"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
                <span className="field-hint">
                  Starts with <code>nvapi-</code>. Passed per-request when tailoring a CV.
                </span>
              </label>

              <label className="field-group">
                <span className="field-label">Model Preset</span>
                <select
                  className="field-input field-sm"
                  value={
                    NVIDIA_MODEL_PRESETS.includes(settings.nvidiaModel)
                      ? settings.nvidiaModel
                      : ''
                  }
                  onChange={(e) => {
                    if (e.target.value) updateSettings({ nvidiaModel: e.target.value });
                  }}
                >
                  {NVIDIA_MODEL_PRESETS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                  <option value="">Custom model ID…</option>
                </select>
              </label>

              <label className="field-group">
                <span className="field-label">Model ID</span>
                <input
                  className="field-input field-sm mono"
                  value={settings.nvidiaModel}
                  onChange={(e) => updateSettings({ nvidiaModel: e.target.value })}
                  placeholder="meta/llama-3.3-70b-instruct"
                />
              </label>

              <label className="field-group">
                <span className="field-label">NVIDIA NIM Base URL</span>
                <input
                  className="field-input field-sm mono"
                  value={settings.nvidiaBaseUrl}
                  onChange={(e) => updateSettings({ nvidiaBaseUrl: e.target.value })}
                  placeholder="https://integrate.api.nvidia.com/v1"
                />
              </label>
            </>
          )}

          {settings.llmProvider === 'gemini' && (
            <>
              <label className="field-group">
                <span className="field-label">Google Gemini API Key</span>
                <div className="secret-row">
                  <input
                    className="field-input field-sm mono"
                    type={showKey ? 'text' : 'password'}
                    autoComplete="off"
                    placeholder="AIza..."
                    value={settings.geminiApiKey}
                    onChange={(e) => updateSettings({ geminiApiKey: e.target.value })}
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => setShowKey((v) => !v)}
                    aria-label={showKey ? 'Hide API key' : 'Show API key'}
                  >
                    {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                  {settings.geminiApiKey && (
                    <button
                      type="button"
                      className="icon-btn icon-btn-danger"
                      onClick={() => updateSettings({ geminiApiKey: '' })}
                      aria-label="Clear API key"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </label>
              <label className="field-group">
                <span className="field-label">Gemini Model</span>
                <input
                  className="field-input field-sm mono"
                  value={settings.geminiModel}
                  onChange={(e) => updateSettings({ geminiModel: e.target.value })}
                  placeholder="gemini-2.5-flash"
                />
              </label>
            </>
          )}

          {settings.llmProvider === 'openai_compatible' && (
            <>
              <label className="field-group">
                <span className="field-label">API Key</span>
                <div className="secret-row">
                  <input
                    className="field-input field-sm mono"
                    type={showKey ? 'text' : 'password'}
                    autoComplete="off"
                    placeholder="sk-..."
                    value={settings.customApiKey}
                    onChange={(e) => updateSettings({ customApiKey: e.target.value })}
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => setShowKey((v) => !v)}
                    aria-label={showKey ? 'Hide API key' : 'Show API key'}
                  >
                    {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </label>
              <label className="field-group">
                <span className="field-label">Base URL</span>
                <input
                  className="field-input field-sm mono"
                  value={settings.customBaseUrl}
                  onChange={(e) => updateSettings({ customBaseUrl: e.target.value })}
                  placeholder="https://api.openai.com/v1"
                />
              </label>
              <label className="field-group">
                <span className="field-label">Model ID</span>
                <input
                  className="field-input field-sm mono"
                  value={settings.customModel}
                  onChange={(e) => updateSettings({ customModel: e.target.value })}
                  placeholder="gpt-4o-mini"
                />
              </label>
            </>
          )}
        </div>
      </section>

      {/* Page Mode */}
      <section className="panel-card">
        <h3 className="panel-title">Pagination Mode</h3>
        <p className="panel-hint">
          Choose whether to enforce a strict 1-page resume or allow clean multi-page A4 flow with
          page-break guides and anti-split print rules.
        </p>
        <div className="segmented-2">
          <button
            type="button"
            className={`seg-btn ${pageMode === 'single' ? 'is-active' : ''}`}
            onClick={() => setPageMode('single')}
          >
            1-Page Strict
          </button>
          <button
            type="button"
            className={`seg-btn ${pageMode === 'multi' ? 'is-active' : ''}`}
            onClick={() => setPageMode('multi')}
          >
            Multi-Page A4
          </button>
        </div>
      </section>

      {/* Backend API Endpoint */}
      <section className="panel-card">
        <h3 className="panel-title">Backend API Connection</h3>
        <p className="panel-hint">
          Point this UI or Tauri app at your local Rust server or a hosted instance.
        </p>
        <div className="inline-add-row">
          <input
            className="field-input field-sm mono"
            value={settings.backendUrl}
            onChange={(e) => updateSettings({ backendUrl: e.target.value })}
            placeholder="http://127.0.0.1:3001"
          />
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={testing}
            onClick={() => void handleTestBackend()}
          >
            <RefreshCw size={13} />
            {testing ? 'Testing…' : 'Test'}
          </button>
        </div>
        {testResult && (
          <p className={`status-note ${testResult.ok ? 'status-ok' : 'status-err'}`}>
            {testResult.ok && <CheckCircle2 size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} />}
            {testResult.msg}
          </p>
        )}
      </section>
    </div>
  );
}
