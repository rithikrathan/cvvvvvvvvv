import { Sparkles } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api/client';
import { useCvStore } from '../../store/useCvStore';

export function TailorTab() {
  const jobDescription = useCvStore((s) => s.jobDescription);
  const setJobDescription = useCvStore((s) => s.setJobDescription);
  const backendHealth = useCvStore((s) => s.backendHealth);
  const [maxProjects, setMaxProjects] = useState(3);
  const [status, setStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleTailor = async () => {
    setLoading(true);
    setStatus(null);
    try {
      await api.tailor({
        job_description: jobDescription,
        selected_repo_ids: [],
        max_projects: maxProjects,
      });
      setStatus('Tailoring completed.');
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="tab-pane">
      <section className="panel-card">
        <div className="panel-head-row">
          <h3 className="panel-title">Job Description</h3>
          <span className="source-badge">
            {backendHealth
              ? `${backendHealth.llm_provider} · ${backendHealth.llm_model}`
              : 'NVIDIA NIM / Gemini'}
          </span>
        </div>
        <p className="panel-hint">
          Paste the target JD below. Phase 3 will run token pre-filtering, strict JSON-Schema LLM
          tailoring, and Rust post-validation (word budget, bullet caps, hallucination check).
        </p>
        <textarea
          className="field-textarea"
          rows={11}
          placeholder="Paste the job description here..."
          value={jobDescription}
          onChange={(e) => setJobDescription(e.target.value)}
        />
        <div className="controls-row">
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
          <button
            type="button"
            className="btn btn-primary"
            disabled={loading || !jobDescription.trim()}
            onClick={handleTailor}
          >
            <Sparkles size={14} />
            {loading ? 'Tailoring…' : 'Tailor CV (Phase 3)'}
          </button>
        </div>
        {status && <p className="status-note">{status}</p>}
      </section>
    </div>
  );
}
