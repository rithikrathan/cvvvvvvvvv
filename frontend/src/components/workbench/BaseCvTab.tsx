import { useState } from 'react';
import { api } from '../../api/client';

export function BaseCvTab() {
  const [rawText, setRawText] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleParse = async () => {
    setLoading(true);
    setStatus(null);
    try {
      await api.parseCv(rawText);
      setStatus('Base CV parsed and saved to SQLite.');
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="tab-pane">
      <section className="panel-card">
        <h3 className="panel-title">Pure-Text Base CV (`__` Delimited)</h3>
        <p className="panel-hint">
          Your uploaded PDF &amp; DOCX are already loaded into the live preview for Phase 1. In
          Phase 2, <code>POST /api/cv/parse</code> will parse raw <code>__</code>-delimited text
          directly into <code>CvDocument</code> and save it to SQLite.
        </p>
        <textarea
          className="field-textarea mono"
          rows={10}
          placeholder="Paste raw __-delimited CV text here..."
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
        />
        <div className="controls-row">
          <button
            type="button"
            className="btn btn-primary"
            disabled={loading || !rawText.trim()}
            onClick={handleParse}
          >
            {loading ? 'Parsing…' : 'Parse Base CV (Phase 2)'}
          </button>
        </div>
        {status && <p className="status-note">{status}</p>}
      </section>
    </div>
  );
}
