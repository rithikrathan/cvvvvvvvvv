import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { useCvStore } from '../../store/useCvStore';
import type { ExtraEntry } from '../../types/ExtraEntry';

const HEADINGS = ['projects', 'skills', 'experience', 'certifications', 'contributions'];

interface ParsedExtraPayload {
  title?: string;
  tag?: string;
  details?: string;
  items?: string;
}

export function ExtrasTab() {
  const addProject = useCvStore((s) => s.addProject);
  const addSkillGroup = useCvStore((s) => s.addSkillGroup);
  const addCertification = useCvStore((s) => s.addCertification);
  const addExperience = useCvStore((s) => s.addExperience);
  const jumpToSection = useCvStore((s) => s.jumpToSection);
  const backendUrl = useCvStore((s) => s.settings.backendUrl);

  const [extras, setExtras] = useState<ExtraEntry[]>([]);
  const [filterHeading, setFilterHeading] = useState<string>('all');
  const [heading, setHeading] = useState('projects');
  const [title, setTitle] = useState('');
  const [tag, setTag] = useState('');
  const [details, setDetails] = useState('');
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .listExtras(undefined, backendUrl)
      .then((data) => {
        if (!cancelled) setExtras(data);
      })
      .catch(() => {
        // Backend may be offline in standalone preview mode
      });
    return () => {
      cancelled = true;
    };
  }, [backendUrl]);

  const handleAdd = async () => {
    if (!title.trim()) return;
    setStatus(null);
    const payload_json = JSON.stringify({
      title: title.trim(),
      tag: tag.trim() || undefined,
      details: details.trim(),
    });
    try {
      const created = await api.createExtra({ heading, payload_json, enabled: true }, backendUrl);
      setExtras((prev) => [created, ...prev]);
      setTitle('');
      setTag('');
      setDetails('');
      setStatus('Saved to SQLite extras bank.');
    } catch (err) {
      // Fallback: let the user add directly to the active CV when backend is offline
      const msg = err instanceof Error ? err.message : 'Backend offline';
      setStatus(`${msg} — use "Add directly to CV" below instead.`);
    }
  };

  const applyToActiveCv = (entryHeading: string, payload: ParsedExtraPayload) => {
    const t = payload.title?.trim() || 'Untitled';
    const d = payload.details?.trim() || '';
    if (entryHeading === 'projects') {
      addProject({
        name: t,
        tag: payload.tag?.trim() || null,
        description: d,
        tech_stack: [],
        source: 'extra',
        included: true,
      });
      jumpToSection('projects');
    } else if (entryHeading === 'skills') {
      const items = d
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      addSkillGroup({ category: t, items, included: true });
      jumpToSection('skills');
    } else if (entryHeading === 'certifications') {
      const items = d
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      addCertification({ issuer: t, items, source: 'extra', included: true });
      jumpToSection('certifications');
    } else if (entryHeading === 'experience') {
      addExperience({
        role: t,
        company: payload.tag?.trim() || 'Organization',
        bullets: d ? [d] : [],
        source: 'extra',
        included: true,
      });
      jumpToSection('experience');
    } else {
      jumpToSection('extras');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteExtra(id, backendUrl);
      setExtras((prev) => prev.filter((e) => e.id !== id));
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const visibleExtras =
    filterHeading === 'all' ? extras : extras.filter((e) => e.heading === filterHeading);

  return (
    <div className="tab-pane">
      <section className="panel-card">
        <h3 className="panel-title">Extras Bank</h3>
        <p className="panel-hint">
          Store extra projects, skills, certifications, or experience items in SQLite, or drop them
          straight into your active CV.
        </p>
        <div className="form-stack">
          <select
            className="field-input field-sm"
            value={heading}
            onChange={(e) => setHeading(e.target.value)}
          >
            {HEADINGS.map((h) => (
              <option key={h} value={h}>
                {h}
              </option>
            ))}
          </select>
          <div className="grid-2">
            <input
              className="field-input field-sm"
              placeholder={heading === 'experience' ? 'Role title' : 'Title / Category / Issuer'}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <input
              className="field-input field-sm"
              placeholder={heading === 'experience' ? 'Company' : 'Tag (optional)'}
              value={tag}
              onChange={(e) => setTag(e.target.value)}
            />
          </div>
          <textarea
            className="field-textarea field-sm"
            rows={2}
            placeholder={
              heading === 'skills' || heading === 'certifications'
                ? 'Comma-separated items...'
                : 'Description or bullet...'
            }
            value={details}
            onChange={(e) => setDetails(e.target.value)}
          />
          <div className="btn-group">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!title.trim()}
              onClick={() => void handleAdd()}
            >
              <Plus size={13} />
              Save to Bank
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={!title.trim()}
              onClick={() => {
                applyToActiveCv(heading, { title, tag, details });
                setTitle('');
                setTag('');
                setDetails('');
              }}
            >
              Add directly to CV
            </button>
          </div>
        </div>
        {status && <p className="status-note">{status}</p>}
      </section>

      <section className="panel-card">
        <div className="panel-head-row">
          <h3 className="panel-title">Saved Bank ({visibleExtras.length})</h3>
          <select
            className="field-input field-xs-select"
            value={filterHeading}
            onChange={(e) => setFilterHeading(e.target.value)}
          >
            <option value="all">All</option>
            {HEADINGS.map((h) => (
              <option key={h} value={h}>
                {h}
              </option>
            ))}
          </select>
        </div>
        {visibleExtras.length === 0 ? (
          <p className="panel-hint">No items saved in SQLite yet.</p>
        ) : (
          <div className="item-list">
            {visibleExtras.map((item) => {
              let parsed: ParsedExtraPayload = {};
              try {
                parsed = JSON.parse(item.payload_json) as ParsedExtraPayload;
              } catch {
                parsed = { title: item.payload_json };
              }
              return (
                <div key={item.id} className="editor-card">
                  <div className="editor-card-top">
                    <div className="toggle-header">
                      <span className="toggle-name">{parsed.title ?? 'Item'}</span>
                      <span className="source-badge">{item.heading}</span>
                    </div>
                    <div className="mini-actions">
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        onClick={() => applyToActiveCv(item.heading, parsed)}
                      >
                        + CV
                      </button>
                      <button
                        type="button"
                        className="icon-btn icon-btn-danger"
                        aria-label="Delete extra"
                        onClick={() => void handleDelete(item.id)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                  {parsed.details && <div className="toggle-sub">{parsed.details}</div>}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
