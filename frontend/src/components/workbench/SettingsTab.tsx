import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../../api/client';
import {
  isNvidiaKeyAutofilled,
  type LlmProviderChoice,
  type UserSettings,
  useCvStore,
} from '../../store/useCvStore';
import { DENSITY_PRESETS } from '../../utils/cvTemplates';

const NVIDIA_MODEL_PRESETS = [
  'nvidia/nemotron-3.5-lightning-30b-a3b',
  'nvidia/nemotron-3-ultra-550b-a55b',
  'nvidia/nemotron-3.5-bolt-e4b',
  'nvidia/nemotron-3.5-super-vl-120b-a12b',
  'qwen/qwen4-35b-a3b',
  'z-ai/glm-5.3-flash',
  'moonshotai/kimi-k3.1-pro',
];
const GEMINI_MODEL_PRESETS = ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'];
const CUSTOM_MODEL_PRESETS = ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'claude-3-5-sonnet-latest'];

const PROVIDERS: Array<{ id: LlmProviderChoice; label: string }> = [
  { id: 'nvidia_nim', label: 'NVIDIA' },
  { id: 'gemini', label: 'Gemini' },
  { id: 'openai_compatible', label: 'Custom' },
];

type DensityPresetKey = keyof typeof DENSITY_PRESETS;

const DENSITY_PRESET_OPTIONS: Array<{ id: DensityPresetKey; label: string }> = [
  { id: 'compact', label: 'Compact' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'spacious', label: 'Spacious' },
];

interface NumberSettingInputProps {
  id: string;
  value: number;
  min: number;
  max: number;
  step: number;
  integer?: boolean;
  onChange: (value: number) => void;
}

function NumberSettingInput({
  id,
  value,
  min,
  max,
  step,
  integer = false,
  onChange,
}: NumberSettingInputProps) {
  const [draft, setDraft] = useState(String(value));
  const focusedRef = useRef(false);

  useEffect(() => {
    if (!focusedRef.current) setDraft(String(value));
  }, [value]);

  const clamp = (raw: number) => {
    const bounded = Math.min(max, Math.max(min, raw));
    return integer ? Math.round(bounded) : bounded;
  };

  return (
    <input
      id={id}
      className="field-input mono tabular"
      type="number"
      inputMode="decimal"
      min={min}
      max={max}
      step={step}
      value={draft}
      onFocus={() => {
        focusedRef.current = true;
      }}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        if (raw.trim() === '') return;
        const parsed = Number(raw);
        if (!Number.isFinite(parsed) || parsed < min || parsed > max) return;
        const next = integer ? Math.round(parsed) : parsed;
        if (next !== value) onChange(next);
      }}
      onBlur={() => {
        focusedRef.current = false;
        const parsed = Number(draft);
        const next = draft.trim() !== '' && Number.isFinite(parsed) ? clamp(parsed) : value;
        setDraft(String(next));
        if (next !== value) onChange(next);
      }}
    />
  );
}

interface DensityRangeProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (value: number) => void;
}

function DensityRange({
  id,
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: DensityRangeProps) {
  return (
    <div className="setting-row">
      <div className="setting-label-line">
        <label className="setting-label" htmlFor={id}>
          {label}
        </label>
        <span className="field-hint tabular">{display}</span>
      </div>
      <input
        id={id}
        className="density-range-input"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

export function SettingsTab() {
  const settings = useCvStore((s) => s.settings);
  const updateSettings = useCvStore((s) => s.updateSettings);
  const resetSettings = useCvStore((s) => s.resetSettings);
  const pageMode = useCvStore((s) => s.pageMode);
  const setPageMode = useCvStore((s) => s.setPageMode);
  const setBackendHealth = useCvStore((s) => s.setBackendHealth);
  const applyDefaultContactToCv = useCvStore((s) => s.applyDefaultContactToCv);

  const [showKey, setShowKey] = useState(false);
  const [apiOpen, setApiOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [densityOpen, setDensityOpen] = useState(false);
  const [fineTuneOpen, setFineTuneOpen] = useState(settings.cvDensity.preset === 'custom');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [fetchedModels, setFetchedModels] = useState<string[]>([]);
  const [modelsFetching, setModelsFetching] = useState(false);
  const [modelsNote, setModelsNote] = useState('');
  const modelsFetchSeqRef = useRef(0);
  const modelsSigRef = useRef('');

  const activeKey =
    settings.llmProvider === 'nvidia_nim'
      ? settings.nvidiaApiKey
      : settings.llmProvider === 'gemini'
        ? settings.geminiApiKey
        : settings.customApiKey;
  const activeModel =
    settings.llmProvider === 'nvidia_nim'
      ? settings.nvidiaModel
      : settings.llmProvider === 'gemini'
        ? settings.geminiModel
        : settings.customModel;
  const modelPresets =
    settings.llmProvider === 'nvidia_nim'
      ? NVIDIA_MODEL_PRESETS
      : settings.llmProvider === 'gemini'
        ? GEMINI_MODEL_PRESETS
        : CUSTOM_MODEL_PRESETS;
  const modelOptions = Array.from(
    new Set([...fetchedModels, ...modelPresets, ...(activeModel ? [activeModel] : [])])
  );

  const updateKey = (value: string) => {
    if (settings.llmProvider === 'nvidia_nim') updateSettings({ nvidiaApiKey: value });
    else if (settings.llmProvider === 'gemini') updateSettings({ geminiApiKey: value });
    else updateSettings({ customApiKey: value });
  };

  const updateModel = (value: string) => {
    if (settings.llmProvider === 'nvidia_nim') updateSettings({ nvidiaModel: value });
    else if (settings.llmProvider === 'gemini') updateSettings({ geminiModel: value });
    else updateSettings({ customModel: value });
  };

  const baseUrlValue =
    settings.llmProvider === 'nvidia_nim'
      ? settings.nvidiaBaseUrl
      : settings.llmProvider === 'openai_compatible'
        ? settings.customBaseUrl
        : '';
  const updateBaseUrl = (value: string) => {
    if (settings.llmProvider === 'nvidia_nim') updateSettings({ nvidiaBaseUrl: value });
    else if (settings.llmProvider === 'openai_compatible') updateSettings({ customBaseUrl: value });
  };

  const fetchModels = async () => {
    const key = activeKey.trim();
    if (!key) {
      setFetchedModels([]);
      setModelsNote('Add an API key to load models.');
      return;
    }
    const seq = ++modelsFetchSeqRef.current;
    setModelsFetching(true);
    setModelsNote('Fetching models…');
    try {
      const models = await api.listModels(
        {
          provider: settings.llmProvider,
          base_url:
            settings.llmProvider === 'gemini' ? null : baseUrlValue.trim() || null,
          api_key: key,
        },
        settings.backendUrl
      );
      if (modelsFetchSeqRef.current !== seq) return;
      setFetchedModels(models);
      setModelsNote(
        models.length
          ? `${models.length} models available — start typing to filter.`
          : 'No models returned by this endpoint.'
      );
    } catch (err) {
      if (modelsFetchSeqRef.current !== seq) return;
      setModelsNote(
        `Could not fetch models: ${err instanceof Error ? err.message : 'request failed'}`
      );
    } finally {
      if (modelsFetchSeqRef.current === seq) setModelsFetching(false);
    }
  };

  // Automatically (re)fetch the model list when provider, key, or endpoint changes.
  useEffect(() => {
    const key = activeKey.trim();
    const sig = `${settings.llmProvider}|${key}|${baseUrlValue.trim()}|${settings.backendUrl}`;
    if (!key || modelsSigRef.current === sig) return;
    modelsSigRef.current = sig;
    const timer = window.setTimeout(() => {
      void fetchModels();
    }, 600);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.llmProvider, activeKey, baseUrlValue, settings.backendUrl]);

  const handleTestBackend = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const health = await api.health(settings.backendUrl);
      setBackendHealth(health, null);
      setTestResult({ ok: true, msg: `Connected · ${health.llm_provider} / ${health.llm_model}` });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not reach backend.';
      setBackendHealth(null, message);
      setTestResult({ ok: false, msg: message });
    } finally {
      setTesting(false);
    }
  };

  const updateDefaultContact = (patch: Partial<typeof settings.defaultContact>) => {
    updateSettings({ defaultContact: { ...settings.defaultContact, ...patch } });
  };

  const addContactLink = () => {
    updateDefaultContact({
      links: [...settings.defaultContact.links, { label: '', display: '', url: '' }],
    });
  };

  const updateContactLink = (index: number, patch: Partial<(typeof settings.defaultContact.links)[number]>) => {
    updateDefaultContact({
      links: settings.defaultContact.links.map((link, i) =>
        i === index ? { ...link, ...patch } : link
      ),
    });
  };

  const removeContactLink = (index: number) => {
    updateDefaultContact({
      links: settings.defaultContact.links.filter((_, i) => i !== index),
    });
  };

  const applyDensityPreset = (preset: DensityPresetKey) => {
    updateSettings({ cvDensity: { ...DENSITY_PRESETS[preset], preset } });
  };

  const updateDensity = (patch: Partial<typeof settings.cvDensity>) => {
    updateSettings({
      cvDensity: { ...settings.cvDensity, ...patch, preset: 'custom' },
    });
  };

  const autofilled = isNvidiaKeyAutofilled(settings);
  const apiSummary = `${settings.maxTokens} tok · ${settings.reasoningEnabled ? 'Reasoning on' : 'Off'}`;
  const contactName = settings.defaultContact.full_name.trim();
  const linkCount = settings.defaultContact.links.length;
  const contactSummary = `${contactName || 'Unset'} · ${linkCount} ${linkCount === 1 ? 'link' : 'links'}`;
  const presetLabel =
    DENSITY_PRESET_OPTIONS.find((preset) => preset.id === settings.cvDensity.preset)?.label ??
    'Custom';
  const densitySummary = `${pageMode === 'single' ? '1 Page' : 'Multi'} · ${presetLabel}`;

  return (
    <div className="tab-pane settings-pane">
      <section className="settings-card" aria-label="AI">
        <div className="setting-row">
          <span className="setting-label">AI Provider</span>
          <div className="segmented segmented-3" role="group" aria-label="AI provider">
            {PROVIDERS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`seg-btn ${settings.llmProvider === p.id ? 'is-active' : ''}`}
                aria-pressed={settings.llmProvider === p.id}
                onClick={() => updateSettings({ llmProvider: p.id })}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="setting-row">
          <div className="setting-label-line">
            <label className="setting-label" htmlFor="settings-api-key">
              API Key
            </label>
            <span className={`tag ${autofilled ? 'tag-autofill' : 'tag-local'}`}>
              {autofilled ? 'Autofilled' : 'Local only'}
            </span>
          </div>
          <div className="secret-row">
            <input
              id="settings-api-key"
              className="field-input mono"
              type={showKey ? 'text' : 'password'}
              autoComplete="off"
              placeholder="Paste API key"
              aria-label="API key"
              value={activeKey}
              onChange={(e) => updateKey(e.target.value)}
            />
            <button
              type="button"
              className="icon-btn"
              onClick={() => setShowKey((v) => !v)}
              aria-label={showKey ? 'Hide API key' : 'Show API key'}
              title={showKey ? 'Hide API key' : 'Show API key'}
            >
              {showKey ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
            <button
              type="button"
              className="icon-btn"
              disabled={!activeKey}
              onClick={() => updateKey('')}
              aria-label="Clear API key"
              title="Clear API key"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="setting-row">
          <div className="setting-label-line">
            <label className="setting-label" htmlFor="settings-model">
              Model
            </label>
            <button
              type="button"
              className="btn btn-ghost btn-snug"
              disabled={!activeKey.trim() || modelsFetching}
              onClick={() => {
                modelsSigRef.current = '';
                void fetchModels();
              }}
            >
              <RefreshCw size={14} aria-hidden="true" />
              {modelsFetching ? 'Fetching…' : 'Fetch models'}
            </button>
          </div>
          <input
            id="settings-model"
            className="field-input mono"
            list="model-presets"
            placeholder={modelPresets[0]}
            value={activeModel}
            onChange={(e) => updateModel(e.target.value)}
          />
          <datalist id="model-presets">
            {modelOptions.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
          {modelsNote && (
            <p className="field-hint" role="status">
              {modelsNote}
            </p>
          )}
        </div>

        <div className="settings-subaccordion">
          <button
            type="button"
            className="accordion-trigger accordion-trigger-sub"
            aria-expanded={apiOpen}
            onClick={() => setApiOpen((v) => !v)}
          >
            <span className="accordion-title">API &amp; Connection</span>
            <span className="accordion-meta">
              <span>{apiSummary}</span>
              {apiOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
            </span>
          </button>

          {apiOpen && (
            <div className="accordion-body">
              <div className="setting-label-line">
                <span className="setting-label" id="settings-reasoning-label">
                  Reasoning
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.reasoningEnabled}
                  aria-labelledby="settings-reasoning-label"
                  className={`toggle-switch ${settings.reasoningEnabled ? 'is-on' : ''}`}
                  onClick={() => updateSettings({ reasoningEnabled: !settings.reasoningEnabled })}
                >
                  <span className="toggle-switch-thumb" aria-hidden="true" />
                </button>
              </div>

              <div className="grid-2">
                <div className="field-group">
                  <label className="field-label" htmlFor="settings-max-tokens">
                    Max tokens
                  </label>
                  <NumberSettingInput
                    id="settings-max-tokens"
                    value={settings.maxTokens}
                    min={512}
                    max={16384}
                    step={256}
                    integer
                    onChange={(maxTokens) => updateSettings({ maxTokens })}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="settings-temperature">
                    Temperature
                  </label>
                  <NumberSettingInput
                    id="settings-temperature"
                    value={settings.temperature}
                    min={0}
                    max={1.5}
                    step={0.05}
                    onChange={(temperature) => updateSettings({ temperature })}
                  />
                </div>
              </div>

              <div className="setting-row">
                <label className="setting-label" htmlFor="settings-base-url">
                  Base URL
                </label>
                <input
                  id="settings-base-url"
                  className="field-input mono"
                  disabled={settings.llmProvider === 'gemini'}
                  placeholder={
                    settings.llmProvider === 'gemini'
                      ? 'Gemini default endpoint'
                      : 'https://api.example.com/v1'
                  }
                  value={baseUrlValue}
                  onChange={(e) => updateBaseUrl(e.target.value)}
                />
              </div>

              <div className="setting-row">
                <label className="setting-label" htmlFor="settings-backend-url">
                  Backend URL
                </label>
                <div className="inline-row">
                  <input
                    id="settings-backend-url"
                    className="field-input mono"
                    value={settings.backendUrl}
                    placeholder="http://127.0.0.1:3001"
                    onChange={(e) => updateSettings({ backendUrl: e.target.value })}
                  />
                  <button
                    type="button"
                    className="btn btn-ghost btn-snug"
                    disabled={testing}
                    onClick={() => void handleTestBackend()}
                  >
                    <RefreshCw size={15} />
                    {testing ? 'Testing…' : 'Test'}
                  </button>
                </div>
                {testResult && (
                  <p className={`status-note ${testResult.ok ? 'status-ok' : 'status-error'}`}>
                    {testResult.ok && <CheckCircle2 size={15} aria-hidden="true" />}
                    {testResult.msg}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="settings-card" aria-label="Contact profile">
        <button
          type="button"
          className="accordion-trigger"
          aria-expanded={contactOpen}
          onClick={() => setContactOpen((v) => !v)}
        >
          <span className="accordion-title">Contact Profile</span>
          <span className="accordion-meta">
            <span>{contactSummary}</span>
            {contactOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
          </span>
        </button>

        {contactOpen && (
          <div className="accordion-body">
            <div className="form-stack">
              <label className="field-group">
                <span className="field-label">Full Name</span>
                <input
                  className="field-input"
                  value={settings.defaultContact.full_name}
                  onChange={(e) => updateDefaultContact({ full_name: e.target.value })}
                />
              </label>
              <label className="field-group">
                <span className="field-label">Degree / Tag</span>
                <input
                  className="field-input"
                  placeholder="B.Tech (CSE)"
                  value={settings.defaultContact.degree_tag ?? ''}
                  onChange={(e) => updateDefaultContact({ degree_tag: e.target.value || null })}
                />
              </label>
              <div className="grid-2">
                <label className="field-group">
                  <span className="field-label">Phone</span>
                  <input
                    className="field-input"
                    value={settings.defaultContact.phone ?? ''}
                    onChange={(e) => updateDefaultContact({ phone: e.target.value || null })}
                  />
                </label>
                <label className="field-group">
                  <span className="field-label">Location</span>
                  <input
                    className="field-input"
                    value={settings.defaultContact.location ?? ''}
                    onChange={(e) => updateDefaultContact({ location: e.target.value || null })}
                  />
                </label>
              </div>
              <label className="field-group">
                <span className="field-label">Email</span>
                <input
                  className="field-input"
                  type="email"
                  value={settings.defaultContact.email ?? ''}
                  onChange={(e) => updateDefaultContact({ email: e.target.value || null })}
                />
              </label>
            </div>

            <div className="field-group">
              <div className="setting-label-line">
                <span className="setting-label">Links</span>
                <button type="button" className="btn btn-ghost btn-snug" onClick={addContactLink}>
                  <Plus size={15} />
                  Add link
                </button>
              </div>
              <div className="contact-links-list">
                {settings.defaultContact.links.map((link, index) => (
                  <div key={index} className="contact-link-item">
                    <div className="grid-2">
                      <input
                        className="field-input"
                        aria-label={`Link ${index + 1} label`}
                        placeholder="Label"
                        value={link.label}
                        onChange={(e) => updateContactLink(index, { label: e.target.value })}
                      />
                      <input
                        className="field-input"
                        aria-label={`Link ${index + 1} display text`}
                        placeholder="Display text"
                        value={link.display}
                        onChange={(e) => updateContactLink(index, { display: e.target.value })}
                      />
                    </div>
                    <div className="inline-row">
                      <input
                        className="field-input mono"
                        aria-label={`Link ${index + 1} URL`}
                        placeholder="https://..."
                        value={link.url}
                        onChange={(e) => updateContactLink(index, { url: e.target.value })}
                      />
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Remove link ${index + 1}`}
                        title="Remove link"
                        onClick={() => removeContactLink(index)}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="settings-card-actions">
              <button
                type="button"
                className="btn btn-add-soft btn-snug"
                onClick={applyDefaultContactToCv}
              >
                <Check size={15} />
                Apply to current CV
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="settings-card" aria-label="Page and density">
        <button
          type="button"
          className="accordion-trigger"
          aria-expanded={densityOpen}
          onClick={() => setDensityOpen((v) => !v)}
        >
          <span className="accordion-title">Page &amp; Density</span>
          <span className="accordion-meta">
            <span>{densitySummary}</span>
            {densityOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
          </span>
        </button>

        {densityOpen && (
          <div className="accordion-body">
            <div className="setting-row">
              <span className="setting-label">Layout</span>
              <div className="segmented segmented-2" role="group" aria-label="Layout">
                <button
                  type="button"
                  className={`seg-btn ${pageMode === 'single' ? 'is-active' : ''}`}
                  aria-pressed={pageMode === 'single'}
                  onClick={() => setPageMode('single')}
                >
                  1 Page
                </button>
                <button
                  type="button"
                  className={`seg-btn ${pageMode === 'multi' ? 'is-active' : ''}`}
                  aria-pressed={pageMode === 'multi'}
                  onClick={() => setPageMode('multi')}
                >
                  Multi-Page
                </button>
              </div>
            </div>

            <div className="setting-row">
              <span className="setting-label">Density preset</span>
              <div className="segmented segmented-3" role="group" aria-label="CV density preset">
                {DENSITY_PRESET_OPTIONS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className={`seg-btn ${settings.cvDensity.preset === preset.id ? 'is-active' : ''}`}
                    aria-pressed={settings.cvDensity.preset === preset.id}
                    onClick={() => applyDensityPreset(preset.id)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              className="details-toggle"
              aria-expanded={fineTuneOpen}
              onClick={() => setFineTuneOpen((v) => !v)}
            >
              {fineTuneOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
              <span>Fine-tune</span>
            </button>

            {fineTuneOpen && (
              <div className="density-sliders">
                <DensityRange
                  id="density-font-scale"
                  label="Font scale"
                  value={settings.cvDensity.fontScale}
                  min={0.85}
                  max={1.15}
                  step={0.01}
                  display={settings.cvDensity.fontScale.toFixed(2)}
                  onChange={(fontScale) => updateDensity({ fontScale })}
                />
                <DensityRange
                  id="density-line-height"
                  label="Line height"
                  value={settings.cvDensity.lineHeight}
                  min={1.15}
                  max={1.55}
                  step={0.01}
                  display={settings.cvDensity.lineHeight.toFixed(2)}
                  onChange={(lineHeight) => updateDensity({ lineHeight })}
                />
                <DensityRange
                  id="density-margin"
                  label="Margin"
                  value={settings.cvDensity.marginMm}
                  min={6}
                  max={18}
                  step={0.5}
                  display={`${settings.cvDensity.marginMm} mm`}
                  onChange={(marginMm) => updateDensity({ marginMm })}
                />
                <DensityRange
                  id="density-section-gap"
                  label="Section gap"
                  value={settings.cvDensity.sectionGapPx}
                  min={6}
                  max={20}
                  step={1}
                  display={`${settings.cvDensity.sectionGapPx} px`}
                  onChange={(sectionGapPx) => updateDensity({ sectionGapPx })}
                />
              </div>
            )}
          </div>
        )}
      </section>

      <div className="settings-foot">
        <button
          type="button"
          className="btn btn-ghost btn-snug"
          onClick={() => {
            resetSettings();
            setFineTuneOpen(false);
            setTestResult(null);
          }}
        >
          <RotateCcw size={15} />
          Reset defaults
        </button>
      </div>
    </div>
  );
}

export type { UserSettings };
