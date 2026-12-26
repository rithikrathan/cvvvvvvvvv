import { AlertCircle, CheckCircle2, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api/client';
import { useCvStore } from '../../store/useCvStore';

export function TailorTab() {
  const cv = useCvStore((s) => s.cv);
  const atsReport = useCvStore((s) => s.atsReport);
  const jobDescription = useCvStore((s) => s.jobDescription);
  const setJobDescription = useCvStore((s) => s.setJobDescription);
  const setCv = useCvStore((s) => s.setCv);
  const setAtsReport = useCvStore((s) => s.setAtsReport);
  const backendHealth = useCvStore((s) => s.backendHealth);
  const settings = useCvStore((s) => s.settings);
  const setActiveTab = useCvStore((s) => s.setActiveTab);

  const [maxProjects, setMaxProjects] = useState(3);
  const [selectedRepoIds, setSelectedRepoIds] = useState<string[]>([]);
  const [status, setStatus] = useState<{ kind: 'ok' | 'info' | 'err'; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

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
  const activeBaseUrl =
    settings.llmProvider === 'nvidia_nim'
      ? settings.nvidiaBaseUrl
      : settings.llmProvider === 'openai_compatible'
        ? settings.customBaseUrl
        : '';

  const handleTailor = async () => {
    setLoading(true);
    setStatus(null);
    try {
      const res = await api.tailor(
        {
          job_description: jobDescription,
          selected_repo_ids: selectedRepoIds,
          max_projects: maxProjects,
          llm_override: activeKey.trim()
            ? {
                provider: settings.llmProvider,
                api_key: activeKey.trim(),
                base_url: activeBaseUrl.trim() || null,
                model: activeModel.trim() || null,
              }
            : null,
        },
        settings.backendUrl
      );
      setCv(res.cv);
      setAtsReport(res.ats_report);
      setStatus({ kind: 'ok', text: 'Tailored CV applied and ATS report updated.' });
    } catch (err) {
      setStatus({
        kind: 'info',
        text: err instanceof Error ? err.message : 'Tailoring backend is not active yet.',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleBackendScore = async () => {
    setStatus(null);
    try {
      const report = await api.scoreAts(cv, jobDescription, settings.backendUrl);
      setAtsReport(report);
      setStatus({ kind: 'ok', text: 'Synced ATS word budget & warnings from Rust backend.' });
    } catch (err) {
      setStatus({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Backend offline — showing local score.',
      });
    }
  };

  const hasJd = jobDescription.trim().length > 0;

  return (
    <div className="tab-pane">
      <section className="panel-card">
        <div className="panel-head-row">
          <h3 className="panel-title">Target Job Description</h3>
          <button
            type="button"
            className="source-badge source-badge-btn"
            onClick={() => setActiveTab('settings')}
            title="Configure NVIDIA NIM or Gemini API key in Settings"
          >
            {activeKey.trim()
              ? `${settings.llmProvider} · key set`
              : backendHealth
                ? `${backendHealth.llm_provider} · server`
                : 'Set API key →'}
          </button>
        </div>
        <p className="panel-hint">
          Paste any JD below to see live keyword overlap immediately. When Phase 3 is wired up,{' '}
          <strong>Tailor CV</strong> runs pre-filtering → strict JSON schema LLM pass → Rust
          post-validation.
        </p>
        <textarea
          className="field-textarea"
          rows={9}
          placeholder="Paste the job description here (e.g. Rust, C++, Linux, embedded systems, robotics, SQL)..."
          value={jobDescription}
          onChange={(e) => setJobDescription(e.target.value)}
        />
        <div className="controls-row wrap-row">
          <label className="inline-label">
            Max projects:
            <input
              type="number"
              min={1}
              max={6}
              value={maxProjects}
              onChange={(e) => setMaxProjects(Number(e.target.value) || 3)}
              className="field-input field-num"
            />
          </label>
          <div className="btn-group">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={handleBackendScore}
            >
              Recheck API
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={loading || !hasJd}
              onClick={handleTailor}
            >
              <Sparkles size={14} />
              {loading ? 'Tailoring…' : 'Tailor CV'}
            </button>
          </div>
        </div>
        {status && (
          <p className={`status-note status-${status.kind}`}>
            {status.text}
          </p>
        )}
      </section>

      <section className="panel-card">
        <div className="panel-head-row">
          <h3 className="panel-title">Live ATS Snapshot</h3>
          <span className="count-pill">{Math.round(atsReport.match_percentage)}% match</span>
        </div>
        <p className="panel-hint">
          {hasJd
            ? 'Client-side preview based on common engineering terms found in your JD.'
            : 'Paste a job description above to preview matched and missing keywords.'}
        </p>

        {hasJd && (
          <div className="kw-groups">
            <div>
              <div className="kw-heading kw-ok">
                <CheckCircle2 size={13} />
                Matched ({atsReport.matched_keywords.length})
              </div>
              <div className="keyword-row">
                {atsReport.matched_keywords.length === 0 ? (
                  <span className="panel-hint">No matches yet.</span>
                ) : (
                  atsReport.matched_keywords.map((kw) => (
                    <span key={kw} className="keyword-pill keyword-pill-ok">
                      {kw}
                    </span>
                  ))
                )}
              </div>
            </div>

            <div>
              <div className="kw-heading kw-miss">
                <AlertCircle size={13} />
                Missing ({atsReport.missing_keywords.length})
              </div>
              <div className="keyword-row">
                {atsReport.missing_keywords.length === 0 ? (
                  <span className="panel-hint">All detected keywords covered!</span>
                ) : (
                  atsReport.missing_keywords.map((kw) => (
                    <span key={kw} className="keyword-pill">
                      {kw}
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        <div className="repo-selection-note">
          <span className="field-label">
            Selected GitHub repos for tailoring: {selectedRepoIds.length}
          </span>
          {selectedRepoIds.length > 0 && (
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              onClick={() => setSelectedRepoIds([])}
            >
              Clear
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
