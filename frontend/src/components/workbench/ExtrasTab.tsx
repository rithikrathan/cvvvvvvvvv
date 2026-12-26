import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import type { ExtraEntry } from '../../types/ExtraEntry';

const HEADINGS = ['projects', 'skills', 'experience', 'certifications', 'contributions'];

export function ExtrasTab() {
  const [extras, setExtras] = useState<ExtraEntry[]>([]);
  const [heading, setHeading] = useState('projects');
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .listExtras()
      .then((data) => {
        if (!cancelled) setExtras(data);
      })
      .catch(() => {
        // Backend may be offline in standalone preview mode
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleAdd = async () => {
    if (!title.trim()) return;
    setStatus(null);
    try {
      const payload_json = JSON.stringify({ title: title.trim(), details: details.trim() });
      const created = await api.createExtra({ heading, payload_json, enabled: true });
      setExtras((prev) => [created, ...prev]);
      setTitle('');
      setDetails('');
      setStatus('Saved to SQLite extras bank.');
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Backend offline');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteExtra(id);
      setExtras((prev) => prev.filter((e) => e.id !== id));
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  return (
    <div className="tab-pane">
      <section className="panel-card">
        <h3 className="panel-title">Extras Bank (SQLite)</h3>
        <p className="panel-hint">
          Store extra projects, skills, or achievements grouped by heading for the tailoring pass.
        </p>
        <div className="form-stack">
          <select
            className="field-input"
            value={heading}
            onChange={(e) => setHeading(e.target.value)}
          >
            {HEADINGS.map((h) => (
              <option key={h} value={h}>
                {h}
              </option>
            ))}
          </select>
          <input
            className="field-input"
            placeholder="Title (e.g. Submarine Controller)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <textarea
            className="field-textarea"
            rows={2}
            placeholder="Details, tech stack, or measurable outcomes..."
            value={details}
            onChange={(e) => setDetails(e.target.value)}
          />
          <button
            type="button"
            className="btn btn-primary"
            disabled={!title.trim()}
            onClick={handleAdd}
          >
            <Plus size={14} />
            Save Extra Item
          </button>
        </div>
        {status && <p className="status-note">{status}</p>}
      </section>

      <section className="panel-card">
        <h3 className="panel-title">Saved Items ({extras.length})</h3>
        {extras.length === 0 ? (
          <p className="panel-hint">No items saved in SQLite yet.</p>
        ) : (
          <div className="item-list">
            {extras.map((item) => (
              <div key={item.id} className="toggle-row is-on">
                <div className="extra-content">
                  <div className="toggle-name">
                    <span className="source-badge">{item.heading}</span>
                  </div>
                  <div className="toggle-sub mono">{item.payload_json}</div>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Delete extra"
                  onClick={() => void handleDelete(item.id)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
