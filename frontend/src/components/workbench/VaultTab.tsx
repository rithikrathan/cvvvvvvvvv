import { Award, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { useCvStore } from '../../store/useCvStore';
import type { ContributionEntry } from '../../types/ContributionEntry';

const CATEGORIES = [
  'open_source',
  'hardware',
  'hackathon',
  'research',
  'leadership',
  'community',
  'writing',
  'other',
];

export function VaultTab() {
  const contributions = useCvStore((s) => s.contributions);
  const setContributions = useCvStore((s) => s.setContributions);
  const addLocalContribution = useCvStore((s) => s.addLocalContribution);
  const updateLocalContribution = useCvStore((s) => s.updateLocalContribution);
  const removeLocalContribution = useCvStore((s) => s.removeLocalContribution);
  const addNode = useCvStore((s) => s.addNode);
  const cv = useCvStore((s) => s.cv);
  const addSection = useCvStore((s) => s.addSection);
  const jumpToSection = useCvStore((s) => s.jumpToSection);
  const backendUrl = useCvStore((s) => s.settings.backendUrl);
  const backendHealth = useCvStore((s) => s.backendHealth);

  const [filterCat, setFilterCat] = useState('all');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('open_source');
  const [summary, setSummary] = useState('');
  const [highlightsText, setHighlightsText] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [url, setUrl] = useState('');
  const [date, setDate] = useState('');
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!backendHealth) return;
    let cancelled = false;
    api
      .listContributions(undefined, backendUrl)
      .then((items) => {
        if (!cancelled && items.length > 0) setContributions(items);
      })
      .catch(() => {
        // Keep local vault if offline
      });
    return () => {
      cancelled = true;
    };
  }, [backendHealth, backendUrl, setContributions]);

  const handleCreate = async () => {
    if (!title.trim()) return;
    setStatus(null);
    const highlights = highlightsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const tags = tagsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const payload = {
      title: title.trim(),
      category,
      summary: summary.trim(),
      highlights,
      tags,
      url: url.trim() || null,
      date: date.trim() || null,
      eligible: true,
    };

    try {
      if (backendHealth) {
        const created = await api.createContribution(payload, backendUrl);
        addLocalContribution(created);
        setStatus('Saved to SQLite Contributions Vault.');
      } else {
        throw new Error('offline');
      }
    } catch {
      const now = new Date().toISOString();
      addLocalContribution({
        id: `vault-${Date.now().toString(36)}`,
        ...payload,
        eligible: true,
        created_at: now,
        updated_at: now,
      });
      setStatus('Saved locally in browser storage.');
    }

    setTitle('');
    setSummary('');
    setHighlightsText('');
    setTagsText('');
    setUrl('');
    setDate('');
  };

  const handleToggleEligible = async (item: ContributionEntry) => {
    const nextEligible = !item.eligible;
    updateLocalContribution(item.id, { eligible: nextEligible });
    if (backendHealth) {
      try {
        await api.updateContribution(
          item.id,
          {
            title: item.title,
            category: item.category,
            summary: item.summary,
            highlights: item.highlights,
            tags: item.tags,
            url: item.url,
            date: item.date,
            eligible: nextEligible,
          },
          backendUrl
        );
      } catch {
        // Keep local toggle
      }
    }
  };

  const handleDelete = async (id: string) => {
    removeLocalContribution(id);
    if (backendHealth) {
      try {
        await api.deleteContribution(id, backendUrl);
      } catch {
        // Already removed locally
      }
    }
  };

  const handleInsertIntoCv = (item: ContributionEntry) => {
    let targetSec = cv.sections.find((s) => s.kind === 'contributions');
    if (!targetSec) {
      addSection('OTHER NOTABLE CONTRIBUTIONS', 'contributions');
      targetSec = useCvStore.getState().cv.sections.find((s) => s.kind === 'contributions');
    }
    if (!targetSec) return;
    addNode(targetSec.id, null, {
      kind: 'entry',
      label: item.title,
      text: item.summary,
      source: 'contribution',
      included: true,
      meta: {
        tag: item.category.replace('_', ' '),
        url: item.url,
        start_date: item.date,
        end_date: null,
        subtitle: null,
        location: null,
        note: null,
        proficiency: null,
        tech_stack: item.tags,
      },
      children: item.highlights.map((h, i) => ({
        id: `cb-${Date.now().toString(36)}-${i}`,
        kind: 'bullet',
        label: null,
        text: h,
        meta: {
          tag: null,
          subtitle: null,
          location: null,
          start_date: null,
          end_date: null,
          note: null,
          url: null,
          proficiency: null,
          tech_stack: [],
        },
        source: 'contribution',
        included: true,
        children: [],
      })),
    });
    jumpToSection(targetSec.id);
  };

  const visible =
    filterCat === 'all'
      ? contributions
      : contributions.filter((c) => c.category === filterCat);

  return (
    <div className="tab-pane">
      <section className="panel-card">
        <div className="panel-head-row">
          <h3 className="panel-title">
            <span className="inline-icon-title">
              <Award size={14} />
              Contributions Vault
            </span>
          </h3>
        </div>
        <p className="panel-hint">
          Document open-source PRs, hardware builds, hackathons, papers, leadership, or anything
          CV-relevant. Both the AI pre-filter and hallucination auditor treat checked Vault items as
          verified evidence.
        </p>

        <div className="form-stack">
          <div className="grid-2">
            <input
              className="field-input field-sm"
              placeholder="Title (e.g. PX4 Quaternion PR)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <select
              className="field-input field-sm"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c.replace('_', ' ')}
                </option>
              ))}
            </select>
          </div>
          <textarea
            className="field-textarea field-sm"
            rows={2}
            placeholder="Summary (supports inline **bold**, *italic*, `code`, [link](url))..."
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
          />
          <textarea
            className="field-textarea field-sm"
            rows={2}
            placeholder="Highlights / sub-bullets (one per line, optional)..."
            value={highlightsText}
            onChange={(e) => setHighlightsText(e.target.value)}
          />
          <div className="grid-2">
            <input
              className="field-input field-sm"
              placeholder="Tags (comma-separated, e.g. Rust, ROS2)"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
            />
            <input
              className="field-input field-sm"
              placeholder="Date (e.g. 2025)"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
          <input
            className="field-input field-sm"
            placeholder="URL (optional, https://...)"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!title.trim()}
            onClick={() => void handleCreate()}
          >
            <Plus size={14} />
            Save to Vault
          </button>
        </div>
        {status && <p className="status-note">{status}</p>}
      </section>

      <section className="panel-card">
        <div className="panel-head-row">
          <h3 className="panel-title">Evidence Entries ({visible.length})</h3>
          <select
            className="field-input field-xs-select"
            value={filterCat}
            onChange={(e) => setFilterCat(e.target.value)}
          >
            <option value="all">All</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c.replace('_', ' ')}
              </option>
            ))}
          </select>
        </div>

        {visible.length === 0 ? (
          <p className="panel-hint">No contributions documented in this category yet.</p>
        ) : (
          <div className="item-list">
            {visible.map((item) => (
              <div key={item.id} className={`editor-card ${item.eligible ? '' : 'is-off'}`}>
                <div className="editor-card-top">
                  <label className="toggle-header" title="Allow AI to pick this contribution">
                    <input
                      type="checkbox"
                      checked={item.eligible}
                      onChange={() => void handleToggleEligible(item)}
                    />
                    <span className="toggle-name">{item.title}</span>
                  </label>
                  <div className="mini-actions">
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      onClick={() => handleInsertIntoCv(item)}
                    >
                      + CV
                    </button>
                    <button
                      type="button"
                      className="icon-btn icon-btn-danger"
                      aria-label="Delete contribution"
                      onClick={() => void handleDelete(item.id)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
                {item.summary && <div className="toggle-sub">{item.summary}</div>}
                <div className="chip-list">
                  <span className="source-badge source-contribution">
                    {item.category.replace('_', ' ')}
                  </span>
                  {item.date && <span className="count-pill">{item.date}</span>}
                  {item.tags.slice(0, 4).map((t) => (
                    <span key={t} className="count-pill">
                      {t}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
