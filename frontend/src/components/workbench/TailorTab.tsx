import { AlertCircle, AlertTriangle, CheckCircle2, History, Sparkles, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { useCvStore } from '../../store/useCvStore';
import type { TailoredCvHistoryItem } from '../../types/TailoredCvHistoryItem';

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
  const selectedRepoIds = useCvStore((s) => s.selectedRepoIds);
  const clearSelectedRepoIds = useCvStore((s) => s.clearSelectedRepoIds);

  const [maxProjects, setMaxProjects] = useState(3);
  const [history, setHistory] = useState<TailoredCvHistoryItem[]>([]);
  const [status, setStatus] = useState<{ kind: 'ok' | 'info' | 'err'; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .listTailorHistory(settings.backendUrl)
      .then((items) => {
        if (!cancelled) setHistory(items);
      })
      .catch(() => {
        // Offline mode
      });
    return () => {
      cancelled = true;
    };
  }, [settings.backendUrl]);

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
      // Ensure the backend has the latest base CV saved before running tailoring
      await api.saveCv(cv, settings.backendUrl);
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
      setStatus({
        kind: 'ok',
        text: `Tailored with ${res.llm_provider} (${res.llm_model}) and saved to history.`,
      });
      const updatedHistory = await api.listTailorHistory(settings.backendUrl);
      setHistory(updatedHistory);
    } catch (err) {
      setStatus({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Tailoring request failed.',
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
      setStatus({ kind: 'ok', text: 'Synced deterministic ATS report from Rust backend.' });
    } catch (err) {
      setStatus({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Backend offline — showing local score.',
      });
    }
  };

  const handleRestoreHistory = (item: TailoredCvHistoryItem) => {
    setJobDescription(item.job_description);
    setCv(item.document);
    setAtsReport(item.ats_report);
    setStatus({ kind: 'info', text: `Restored "${item.job_title ?? 'Saved run'}".` });
  };

  const handleDeleteHistory = async (id: string) => {
    try {
      await api.deleteTailorHistory(id, settings.backendUrl);
      setHistory((prev) => prev.filter((h) => h.id !== id));
    } catch (err) {
      setStatus({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to delete history entry.',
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
              : backendHealth?.llm_configured
                ? `${backendHealth.llm_provider} · server`
                : 'Set API key →'}
          </button>
        </div>
        <p className="panel-hint">
          Pre-filters your top GitHub repos &amp; extras, sends strict <code>CvDocument</code> JSON
          Schema to your configured LLM, and runs Rust post-validation + hallucination checks.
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
              onClick={() => void handleBackendScore()}
            >
              Recheck API
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={loading || !hasJd}
              onClick={() => void handleTailor()}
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

      {atsReport.unverified_additions.length > 0 && (
        <section className="panel-card warn-card">
          <div className="kw-heading kw-miss">
            <AlertTriangle size={14} />
            Unverified Additions Flagged ({atsReport.unverified_additions.length})
          </div>
          <p className="panel-hint">
            These items were not found in your base CV, cached GitHub repos, or extras bank. Remove
            or verify them before exporting.
          </p>
          <div className="keyword-row">
            {atsReport.unverified_additions.map((u) => (
              <span key={u} className="keyword-pill">
                {u}
              </span>
            ))}
          </div>
        </section>
      )}

      <section className="panel-card">
        <div className="panel-head-row">
          <h3 className="panel-title">Live ATS Snapshot</h3>
          <span className="count-pill">{Math.round(atsReport.match_percentage)}% match</span>
        </div>

        {hasJd ? (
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
        ) : (
          <p className="panel-hint">Paste a job description above to score keyword overlap.</p>
        )}

        {atsReport.bullet_length_warnings.length > 0 && (
          <div className="bullet-warn-box">
            <div className="kw-heading" style={{ color: '#92400e' }}>
              <AlertTriangle size={13} />
              Bullets over 22 words ({atsReport.bullet_length_warnings.length})
            </div>
            {atsReport.bullet_length_warnings.map((w, i) => (
              <div key={i} className="toggle-sub">
                <strong>{w.item_title}</strong> ({w.word_count}w): {w.preview}
              </div>
            ))}
          </div>
        )}

        <div className="repo-selection-note">
          <span className="field-label">
            Pinned GitHub repos: {selectedRepoIds.length}
          </span>
          {selectedRepoIds.length > 0 && (
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              onClick={clearSelectedRepoIds}
            >
              Clear
            </button>
          )}
        </div>
      </section>

      <section className="panel-card">
        <div className="panel-head-row">
          <h3 className="panel-title">
            <span className="inline-icon-title">
              <History size={14} />
              Tailored History ({history.length})
            </span>
          </h3>
        </div>
        {history.length === 0 ? (
          <p className="panel-hint">Saved tailoring runs from SQLite will appear here.</p>
        ) : (
          <div className="item-list">
            {history.map((item) => (
              <div key={item.id} className="editor-card">
                <div className="editor-card-top">
                  <span className="card-kicker">{item.job_title ?? 'Tailored CV'}</span>
                  <div className="mini-actions">
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      onClick={() => handleRestoreHistory(item)}
                    >
                      Load
                    </button>
                    <button
                      type="button"
                      className="icon-btn icon-btn-danger"
                      aria-label="Delete history entry"
                      onClick={() => void handleDeleteHistory(item.id)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
                <div className="toggle-sub">
                  {Math.round(item.ats_report.match_percentage)}% ATS ·{' '}
                  {item.ats_report.word_count}w · {item.llm_provider ?? 'llm'}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
