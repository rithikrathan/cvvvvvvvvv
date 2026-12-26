import { AlertTriangle, Check, Sparkles, X } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api/client';
import { useCvStore } from '../../store/useCvStore';

const QUICK_PROMPTS = [
  'Tailor everything for this JD without inventing facts',
  'Fit cleanly onto 1 A4 page (fold compact lists to 2 columns)',
  'Highlight mathematics, systems programming, and embedded work',
  'Tighten all bullets to <= 20 words with bold impact keywords',
  'Pull my most relevant Contributions Vault items into the CV',
];

export function AiDrawer() {
  const open = useCvStore((s) => s.aiDrawerOpen);
  const closeAiDrawer = useCvStore((s) => s.closeAiDrawer);
  const openAiDrawer = useCvStore((s) => s.openAiDrawer);
  const targetScope = useCvStore((s) => s.aiTargetScope);
  const targetSectionId = useCvStore((s) => s.aiTargetSectionId);
  const cv = useCvStore((s) => s.cv);
  const jobDescription = useCvStore((s) => s.jobDescription);
  const setJobDescription = useCvStore((s) => s.setJobDescription);
  const settings = useCvStore((s) => s.settings);
  const selectedRepoIds = useCvStore((s) => s.selectedRepoIds);
  const setActiveTab = useCvStore((s) => s.setActiveTab);

  const pendingDiff = useCvStore((s) => s.pendingAiDiff);
  const setPendingAiDiff = useCvStore((s) => s.setPendingAiDiff);
  const acceptPendingAll = useCvStore((s) => s.acceptPendingAll);
  const acceptPendingSection = useCvStore((s) => s.acceptPendingSection);
  const rejectPendingAll = useCvStore((s) => s.rejectPendingAll);

  const [instruction, setInstruction] = useState('');
  const [includeJd, setIncludeJd] = useState(true);
  const [includeGithub, setIncludeGithub] = useState(true);
  const [includeExtras, setIncludeExtras] = useState(true);
  const [includeContribs, setIncludeContribs] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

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

  const handleRun = async () => {
    if (!instruction.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const response = await api.aiEdit(
        {
          cv,
          scope: targetScope,
          target_section_id: targetScope === 'section' ? targetSectionId : null,
          instruction: instruction.trim(),
          job_description: includeJd && jobDescription.trim() ? jobDescription.trim() : null,
          include_github: includeGithub,
          include_extras: includeExtras,
          include_contributions: includeContribs,
          selected_repo_ids: selectedRepoIds,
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
      setPendingAiDiff({
        response,
        instruction: instruction.trim(),
        scope: targetScope,
        targetSectionId,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI edit failed.');
    } finally {
      setLoading(false);
    }
  };

  const changedDiffs = pendingDiff
    ? pendingDiff.response.diffs.filter((d) => d.change_kind !== 'unchanged')
    : [];

  return (
    <div className="ai-drawer-backdrop no-print" onClick={closeAiDrawer}>
      <div
        className="ai-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="AI CV Assistant"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ai-drawer-head">
          <div className="inline-icon-title">
            <Sparkles size={16} style={{ color: 'var(--ui-accent)' }} />
            <strong>AI Editor (Preview Mode)</strong>
          </div>
          <div className="row-actions">
            <button
              type="button"
              className="source-badge source-badge-btn"
              onClick={() => {
                closeAiDrawer();
                setActiveTab('settings');
              }}
            >
              {activeKey.trim() ? `${settings.llmProvider} · key set` : 'Set API key →'}
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={closeAiDrawer}
              aria-label="Close AI drawer"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="ai-drawer-body">
          {!pendingDiff ? (
            <>
              <label className="field-group">
                <span className="field-label">Target Scope (Header is always protected)</span>
                <select
                  className="field-input field-sm"
                  value={targetScope === 'body' ? '__BODY__' : (targetSectionId ?? '__BODY__')}
                  onChange={(e) => {
                    if (e.target.value === '__BODY__') openAiDrawer('body', null);
                    else openAiDrawer('section', e.target.value);
                  }}
                >
                  <option value="__BODY__">Everything under Header (all sections)</option>
                  {cv.sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      Section: {s.heading}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field-group">
                <span className="field-label">Instruction</span>
                <textarea
                  className="field-textarea"
                  rows={3}
                  placeholder={
                    targetScope === 'body'
                      ? 'Ask AI to rewrite, reorder, fold lists into 2 cols, add headings, or tailor everything under the header...'
                      : 'Ask AI how to improve this section...'
                  }
                  value={instruction}
                  onChange={(e) => setInstruction(e.target.value)}
                />
              </label>

              <div className="chip-list">
                {QUICK_PROMPTS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    className="quick-chip"
                    onClick={() => setInstruction(chip)}
                  >
                    {chip}
                  </button>
                ))}
              </div>

              <div className="context-checks">
                <span className="field-label">Context sent to AI</span>
                <div className="check-grid">
                  <label className="inline-check">
                    <input
                      type="checkbox"
                      checked={includeJd}
                      onChange={(e) => setIncludeJd(e.target.checked)}
                    />
                    <span>Target JD</span>
                  </label>
                  <label className="inline-check">
                    <input
                      type="checkbox"
                      checked={includeGithub}
                      onChange={(e) => setIncludeGithub(e.target.checked)}
                    />
                    <span>GitHub cache</span>
                  </label>
                  <label className="inline-check">
                    <input
                      type="checkbox"
                      checked={includeContribs}
                      onChange={(e) => setIncludeContribs(e.target.checked)}
                    />
                    <span>Contributions Vault</span>
                  </label>
                  <label className="inline-check">
                    <input
                      type="checkbox"
                      checked={includeExtras}
                      onChange={(e) => setIncludeExtras(e.target.checked)}
                    />
                    <span>Extras bank</span>
                  </label>
                </div>
              </div>

              {includeJd && (
                <label className="field-group">
                  <span className="field-label">Target Job Description (optional)</span>
                  <textarea
                    className="field-textarea field-sm"
                    rows={4}
                    placeholder="Paste JD here for keyword matching & tailoring..."
                    value={jobDescription}
                    onChange={(e) => setJobDescription(e.target.value)}
                  />
                </label>
              )}

              {error && (
                <div className="ats-alert ats-alert-danger" role="alert">
                  <AlertTriangle size={14} />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="button"
                className="btn btn-primary"
                disabled={loading || !instruction.trim()}
                onClick={() => void handleRun()}
              >
                <Sparkles size={14} />
                {loading ? 'Generating proposed diff…' : 'Preview AI Changes'}
              </button>
            </>
          ) : (
            <div className="diff-review">
              <div className="diff-summary-bar">
                <span>
                  Proposed by <strong>{pendingDiff.response.llm_provider}</strong> (
                  {pendingDiff.response.ats_report.word_count}w ·{' '}
                  {Math.round(pendingDiff.response.ats_report.match_percentage)}% ATS)
                </span>
              </div>

              {pendingDiff.response.ats_report.unverified_additions.length > 0 && (
                <div className="ats-alert ats-alert-warn">
                  <AlertTriangle size={14} />
                  <span>
                    Unverified additions:{' '}
                    {pendingDiff.response.ats_report.unverified_additions.join(', ')}
                  </span>
                </div>
              )}

              <div className="item-list">
                {changedDiffs.length === 0 ? (
                  <p className="panel-hint">AI proposed no changes.</p>
                ) : (
                  changedDiffs.map((diff) => (
                    <div key={diff.section_id} className={`diff-card diff-${diff.change_kind}`}>
                      <div className="editor-card-top">
                        <div>
                          <div className="toggle-name">{diff.heading}</div>
                          <div className="toggle-sub">
                            <span className="diff-kind-tag">{diff.change_kind}</span> {diff.summary}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs"
                          onClick={() => acceptPendingSection(diff.section_id)}
                        >
                          <Check size={12} />
                          Accept
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="diff-actions">
                <button type="button" className="btn btn-ghost" onClick={rejectPendingAll}>
                  Reject All
                </button>
                <button type="button" className="btn btn-primary" onClick={acceptPendingAll}>
                  <Check size={14} />
                  Accept All Changes
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
