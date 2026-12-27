import {
  Award,
  Check,
  Copy,
  FileCode2,
  FileText,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { EMPTY_NODE_META } from '../../data/mockCv';
import { type SourcesView, useCvStore } from '../../store/useCvStore';
import type { CachedGithubRepo } from '../../types/CachedGithubRepo';
import type { ContributionEntry } from '../../types/ContributionEntry';
import type { CvDocument } from '../../types/CvDocument';
import type { GithubSourceGroup } from '../../types/GithubSourceGroup';
import { useBackHandler } from '../../utils/backStack';
import { ExpandableTextarea } from '../ui/ExpandableTextarea';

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

function VaultView() {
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

  const [sheetOpen, setSheetOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('open_source');
  const [summary, setSummary] = useState('');
  const [highlightsText, setHighlightsText] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [url, setUrl] = useState('');
  const [date, setDate] = useState('');
  const [status, setStatus] = useState<string | null>(null);

  useBackHandler(sheetOpen, () => {
    setSheetOpen(false);
    return true;
  });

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
      if (!backendHealth) throw new Error('offline');
      const created = await api.createContribution(payload, backendUrl);
      addLocalContribution(created);
    } catch {
      const now = new Date().toISOString();
      addLocalContribution({
        id: `vault-${Date.now().toString(36)}`,
        ...payload,
        eligible: true,
        created_at: now,
        updated_at: now,
      });
    }

    setTitle('');
    setSummary('');
    setHighlightsText('');
    setTagsText('');
    setUrl('');
    setDate('');
    setSheetOpen(false);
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

  return (
    <div className="source-view">
      <div className="source-head">
        <span
          className="source-count"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <Award size={16} />
          Vault <span className="count-pill tabular">{contributions.length}</span>
        </span>
        <button
          type="button"
          className="btn btn-primary btn-snug"
          onClick={() => {
            setStatus(null);
            setSheetOpen(true);
          }}
        >
          <Plus size={16} />
          New
        </button>
      </div>

      {status && <p className="status-note">{status}</p>}

      {contributions.length === 0 ? (
        <div className="empty-state">No vault entries.</div>
      ) : (
        <div className="flat-list">
          {contributions.map((item) => (
            <div key={item.id} className={`list-row ${item.eligible ? '' : 'is-off'}`}>
              <label className="row-check" title="Let AI use this entry">
                <input
                  type="checkbox"
                  checked={item.eligible}
                  onChange={() => void handleToggleEligible(item)}
                  aria-label={`Toggle ${item.title}`}
                />
              </label>
              <div className="list-row-main">
                <div className="list-row-title">{item.title}</div>
                {item.summary && <div className="list-row-sub">{item.summary}</div>}
                <div className="row-tags">
                  <span className="tag">{item.category.replace('_', ' ')}</span>
                  {item.date && <span className="tag tabular">{item.date}</span>}
                  {item.tags.slice(0, 4).map((t) => (
                    <span key={t} className="tag">
                      {t}
                    </span>
                  ))}
                </div>
              </div>
              <div className="list-row-actions">
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => handleInsertIntoCv(item)}
                  aria-label={`Add ${item.title} to CV`}
                  title="Add to CV"
                >
                  <Plus size={19} />
                </button>
                <button
                  type="button"
                  className="icon-btn btn-danger"
                  onClick={() => void handleDelete(item.id)}
                  aria-label={`Delete ${item.title}`}
                  title="Delete"
                >
                  <Trash2 size={19} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {sheetOpen && (
        <div className="sheet-backdrop" onClick={() => setSheetOpen(false)}>
          <div
            className="sheet-panel"
            role="dialog"
            aria-modal="true"
            aria-label="New vault entry"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sheet-panel-head">
              <h3 className="sheet-panel-title">New Vault Entry</h3>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setSheetOpen(false)}
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>
            <div className="sheet-panel-body form-stack">
              <label className="field-group">
                <span className="field-label">Title</span>
                <input
                  className="field-input"
                  placeholder="e.g. PX4 Quaternion PR"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>
              <label className="field-group">
                <span className="field-label">Category</span>
                <select
                  className="field-input"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c.replace('_', ' ')}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field-group">
                <span className="field-label">Summary</span>
                <ExpandableTextarea
                  className="field-textarea"
                  title="Summary"
                  enableMarkdown
                  rows={2}
                  placeholder="Short description"
                  value={summary}
                  onChange={setSummary}
                />
              </label>
              <label className="field-group">
                <span className="field-label">Highlights (one per line)</span>
                <ExpandableTextarea
                  className="field-textarea"
                  title="Highlights (one per line)"
                  rows={2}
                  placeholder="Optional sub-bullets"
                  value={highlightsText}
                  onChange={setHighlightsText}
                />
              </label>
              <div className="grid-2">
                <label className="field-group">
                  <span className="field-label">Tags</span>
                  <input
                    className="field-input"
                    placeholder="Rust, ROS2"
                    value={tagsText}
                    onChange={(e) => setTagsText(e.target.value)}
                  />
                </label>
                <label className="field-group">
                  <span className="field-label">Date</span>
                  <input
                    className="field-input"
                    placeholder="2025"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </label>
              </div>
              <label className="field-group">
                <span className="field-label">URL</span>
                <input
                  className="field-input mono"
                  placeholder="https://..."
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                />
              </label>
            </div>
            <div className="sheet-panel-foot">
              <button type="button" className="btn btn-ghost" onClick={() => setSheetOpen(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary btn-block"
                disabled={!title.trim()}
                onClick={() => void handleCreate()}
              >
                Save to Vault
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function repoOwnerKey(repo: CachedGithubRepo): string {
  const fromFullName = repo.full_name.split('/')[0] ?? '';
  return (fromFullName || repo.username || '').trim().toLowerCase();
}

function repoMatchesOwner(repo: CachedGithubRepo, owner: string): boolean {
  const needle = owner.trim().toLowerCase();
  if (!needle) return false;
  const fullName = repo.full_name.trim().toLowerCase();
  const username = repo.username.trim().toLowerCase();
  return fullName.startsWith(needle) || username.startsWith(needle);
}

function mergeUniqueRepos(...groups: CachedGithubRepo[][]): CachedGithubRepo[] {
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const merged: CachedGithubRepo[] = [];
  for (const group of groups) {
    for (const repo of group) {
      const nameKey = repo.full_name.trim().toLowerCase();
      if (repo.id && seenIds.has(repo.id)) continue;
      if (nameKey && seenNames.has(nameKey)) continue;
      if (repo.id) seenIds.add(repo.id);
      if (nameKey) seenNames.add(nameKey);
      merged.push(repo);
    }
  }
  return merged;
}

function GithubView() {
  const cv = useCvStore((s) => s.cv);
  const addNode = useCvStore((s) => s.addNode);
  const addSection = useCvStore((s) => s.addSection);
  const jumpToSection = useCvStore((s) => s.jumpToSection);
  const settings = useCvStore((s) => s.settings);
  const selectedRepoIds = useCvStore((s) => s.selectedRepoIds);
  const toggleSelectedRepoId = useCvStore((s) => s.toggleSelectedRepoId);
  const repos = useCvStore((s) => s.githubRepos);
  const setGithubRepos = useCvStore((s) => s.setGithubRepos);
  const addGithubSource = useCvStore((s) => s.addGithubSource);
  const removeGithubSource = useCvStore((s) => s.removeGithubSource);
  const sources = settings.githubSources ?? [];

  const [newLabel, setNewLabel] = useState('');
  const [newOwner, setNewOwner] = useState('');
  const [activeGroupId, setActiveGroupId] = useState('all');
  const [forceRefresh, setForceRefresh] = useState(false);
  const [query, setQuery] = useState('');
  const [readmeRepo, setReadmeRepo] = useState<CachedGithubRepo | null>(null);
  const [manageOpen, setManageOpen] = useState(() => sources.length === 0);
  const [status, setStatus] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);
  const loading = syncingAll || syncingId !== null;
  const showManage = manageOpen || sources.length === 0;
  const readmePinned = readmeRepo ? selectedRepoIds.includes(readmeRepo.id) : false;

  useBackHandler(readmeRepo !== null, () => {
    setReadmeRepo(null);
    return true;
  });

  useEffect(() => {
    let cancelled = false;
    api
      .listGithubRepos(settings.backendUrl)
      .then((data) => {
        if (!cancelled) setGithubRepos(data);
      })
      .catch(() => {
        // Offline mode
      });
    return () => {
      cancelled = true;
    };
  }, [settings.backendUrl, setGithubRepos]);

  const handleAddSource = () => {
    const label = newLabel.trim();
    const owner = newOwner.trim();
    if (!label || !owner) return;
    addGithubSource(label, owner);
    setNewLabel('');
    setNewOwner('');
    setStatus(null);
  };

  const handleRemoveSource = (id: string) => {
    removeGithubSource(id);
    if (activeGroupId === id) setActiveGroupId('all');
    setStatus(null);
  };

  const handleSyncSource = async (source: GithubSourceGroup) => {
    const owner = source.owner.trim();
    if (!owner) return;
    setSyncingId(source.id);
    setStatus(null);
    try {
      const data = await api.syncGithub(owner, forceRefresh, settings.backendUrl);
      const ownerKey = owner.toLowerCase();
      const existing = useCvStore
        .getState()
        .githubRepos.filter((r) => repoOwnerKey(r) !== ownerKey);
      setGithubRepos(mergeUniqueRepos(existing, data));
      setStatus(`Synced ${source.label}: ${data.length} repos.`);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setSyncingId(null);
    }
  };

  const handleSyncAll = async () => {
    if (sources.length === 0) return;
    setSyncingAll(true);
    setStatus(null);
    const collected: CachedGithubRepo[] = [];
    const failedOwners = new Set<string>();
    const failures: string[] = [];
    for (const source of sources) {
      const owner = source.owner.trim();
      if (!owner) continue;
      try {
        const data = await api.syncGithub(owner, forceRefresh, settings.backendUrl);
        collected.push(...data);
      } catch (err) {
        failedOwners.add(owner.toLowerCase());
        failures.push(`${source.label}: ${err instanceof Error ? err.message : 'failed'}`);
      }
    }
    if (collected.length > 0 || failedOwners.size === 0) {
      const preserved =
        failedOwners.size > 0
          ? useCvStore
              .getState()
              .githubRepos.filter((r) => failedOwners.has(repoOwnerKey(r)))
          : [];
      const merged = mergeUniqueRepos(preserved, collected);
      setGithubRepos(merged);
      if (failures.length > 0) {
        setStatus(`Synced ${merged.length} repos. ${failures.join(' · ')}`);
      } else {
        setStatus(`Synced ${merged.length} repos.`);
      }
    } else {
      setStatus(failures.join(' · '));
    }
    setSyncingAll(false);
  };

  const handleToggleEligible = async (repo: CachedGithubRepo) => {
    try {
      const updated = await api.setGithubRepoEligible(
        repo.id,
        !repo.eligible,
        settings.backendUrl
      );
      setGithubRepos(
        useCvStore.getState().githubRepos.map((r) => (r.id === repo.id ? updated : r))
      );
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Failed to update repo');
    }
  };

  const handleInsertRepo = (repo: CachedGithubRepo) => {
    let projSec = cv.sections.find((s) => s.kind === 'projects');
    if (!projSec) {
      addSection('PROJECTS', 'projects');
      projSec = useCvStore.getState().cv.sections.find((s) => s.kind === 'projects');
    }
    if (!projSec) return;
    addNode(projSec.id, null, {
      kind: 'project',
      label: repo.name,
      text: repo.description ?? 'Public GitHub project.',
      source: 'github',
      included: true,
      meta: {
        ...EMPTY_NODE_META,
        url: repo.html_url,
        tech_stack:
          repo.languages.length > 0 ? repo.languages : repo.language ? [repo.language] : [],
      },
      children: [],
    });
    jumpToSection(projSec.id);
  };

  const activeSource =
    activeGroupId === 'all'
      ? null
      : sources.find((s) => s.id === activeGroupId) ?? null;
  const effectiveGroupId = activeSource?.id ?? 'all';

  const filtered = repos.filter((r) => {
    if (activeSource && !repoMatchesOwner(r, activeSource.owner)) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      r.name.toLowerCase().includes(q) ||
      r.full_name.toLowerCase().includes(q) ||
      (r.description ?? '').toLowerCase().includes(q) ||
      r.topics.some((t) => t.toLowerCase().includes(q)) ||
      (r.language ?? '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="source-view">
      <div className="source-head">
        <span className="source-count">
          GitHub <span className="count-pill tabular">{repos.length}</span>
        </span>
        <div className="row-actions">
          <button
            type="button"
            className={`chip-btn ${showManage ? 'is-active' : ''}`}
            aria-expanded={showManage}
            onClick={() => setManageOpen((open) => !open)}
          >
            <Settings2 size={14} aria-hidden="true" />
            Manage
            <span className="count-pill tabular">{sources.length}</span>
          </button>
          <button
            type="button"
            className="btn btn-primary btn-snug"
            disabled={loading || sources.length === 0}
            onClick={() => void handleSyncAll()}
          >
            <RefreshCw size={16} />
            {syncingAll ? 'Syncing…' : 'Sync All'}
          </button>
        </div>
      </div>

      {showManage && (
        <div className="source-manage-panel">
          <div className="inline-row">
            <input
              className="field-input"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="Label"
              aria-label="Source label"
            />
            <input
              className="field-input"
              value={newOwner}
              onChange={(e) => setNewOwner(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddSource();
              }}
              placeholder="GitHub owner"
              aria-label="GitHub owner"
            />
            <button
              type="button"
              className="btn btn-primary btn-snug"
              disabled={loading || !newLabel.trim() || !newOwner.trim()}
              onClick={handleAddSource}
            >
              <Plus size={16} />
              Add
            </button>
          </div>

          <label className="inline-check">
            <input
              type="checkbox"
              checked={forceRefresh}
              onChange={(e) => setForceRefresh(e.target.checked)}
            />
            <span>Force refresh</span>
          </label>

          {sources.length > 0 && (
            <div className="flat-list">
              {sources.map((source) => {
                const count = repos.filter((r) => repoMatchesOwner(r, source.owner)).length;
                const busy = syncingId === source.id;
                return (
                  <div key={source.id} className="list-row">
                    <div className="list-row-main">
                      <div className="list-row-title">
                        {source.label} <span className="count-pill tabular">{count}</span>
                      </div>
                      <div className="list-row-sub">@{source.owner}</div>
                    </div>
                    <div className="list-row-actions">
                      <button
                        type="button"
                        className="icon-btn"
                        disabled={loading}
                        aria-busy={busy}
                        onClick={() => void handleSyncSource(source)}
                        aria-label={`Sync ${source.label}`}
                        title={`Sync ${source.label}`}
                      >
                        <RefreshCw size={17} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn btn-danger"
                        disabled={loading}
                        onClick={() => handleRemoveSource(source.id)}
                        aria-label={`Remove ${source.label}`}
                        title={`Remove ${source.label}`}
                      >
                        <Trash2 size={17} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {status && <p className="status-note">{status}</p>}

      {sources.length > 0 && (
        <div className="ol-chip-bar" role="group" aria-label="Filter repos by source">
          <button
            type="button"
            className={`ol-chip ${effectiveGroupId === 'all' ? 'is-on' : ''}`}
            aria-pressed={effectiveGroupId === 'all'}
            onClick={() => setActiveGroupId('all')}
          >
            All
          </button>
          {sources.map((source) => (
            <button
              key={source.id}
              type="button"
              className={`ol-chip ${effectiveGroupId === source.id ? 'is-on' : ''}`}
              aria-pressed={effectiveGroupId === source.id}
              onClick={() => setActiveGroupId(source.id)}
            >
              {source.label}
            </button>
          ))}
        </div>
      )}

      {repos.length > 0 && (
        <div className="search-wrap">
          <Search size={17} className="search-icon" />
          <input
            className="field-input search-input"
            placeholder="Filter repos"
            aria-label="Filter repositories"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      )}

      {selectedRepoIds.length > 0 && (
        <div className="source-meta">
          <span className="count-pill tabular">{selectedRepoIds.length} pinned</span>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="empty-state">
          {repos.length === 0 ? 'No repos cached.' : 'No matching repos.'}
        </div>
      ) : (
        <div className="flat-list">
          {filtered.map((repo) => {
            const pinned = selectedRepoIds.includes(repo.id);
            const hasReadme = Boolean(repo.readme_excerpt);
            const subtitle = repo.description?.trim() || repo.full_name;
            return (
              <div key={repo.id} className={`list-row list-row-wrap ${repo.eligible ? '' : 'is-off'}`}>
                <label className="row-check" title="Include in AI context">
                  <input
                    type="checkbox"
                    checked={repo.eligible}
                    onChange={() => void handleToggleEligible(repo)}
                    aria-label={`Include ${repo.name}`}
                  />
                </label>
                <div
                  className={`list-row-main ${hasReadme ? 'list-row-clickable' : ''}`}
                  role={hasReadme ? 'button' : undefined}
                  tabIndex={hasReadme ? 0 : undefined}
                  onClick={hasReadme ? () => setReadmeRepo(repo) : undefined}
                  onKeyDown={
                    hasReadme
                      ? (e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setReadmeRepo(repo);
                          }
                        }
                      : undefined
                  }
                >
                  <div className="list-row-title">{repo.name}</div>
                  <div className="list-row-sub">{subtitle}</div>
                  <div className="row-tags">
                    {repo.language && <span className="tag">{repo.language}</span>}
                    <span className="tag tabular">★ {String(repo.stars)}</span>
                    {repo.topics.slice(0, 2).map((t) => (
                      <span key={t} className="tag">
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="list-row-actions">
                  {hasReadme && (
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => setReadmeRepo(repo)}
                      aria-label={`View ${repo.name} README`}
                      title="View README"
                    >
                      <FileText size={19} />
                    </button>
                  )}
                  <button
                    type="button"
                    className={`icon-btn ${pinned ? 'is-pinned' : ''}`}
                    onClick={() => toggleSelectedRepoId(repo.id)}
                    aria-label={pinned ? `Unpin ${repo.name}` : `Pin ${repo.name}`}
                    aria-pressed={pinned}
                    title={pinned ? 'Pinned' : 'Pin'}
                  >
                    {pinned ? <Check size={19} /> : <Pin size={19} />}
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => handleInsertRepo(repo)}
                    aria-label={`Add ${repo.name} to CV`}
                    title="Add to CV"
                  >
                    <Plus size={19} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {readmeRepo && (
        <div className="sheet-backdrop" onClick={() => setReadmeRepo(null)}>
          <div
            className="sheet-panel readme-sheet"
            role="dialog"
            aria-modal="true"
            aria-label={`${readmeRepo.name} README`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sheet-panel-head">
              <div className="list-row-main">
                <h3 className="sheet-panel-title">{readmeRepo.name}</h3>
                <div className="list-row-sub">{readmeRepo.full_name}</div>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setReadmeRepo(null)}
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>
            <div className="sheet-panel-body readme-sheet-body">
              {readmeRepo.description && (
                <div className="list-row-sub">{readmeRepo.description}</div>
              )}
              <div className="row-tags">
                {readmeRepo.language && <span className="tag">{readmeRepo.language}</span>}
                <span className="tag tabular">★ {String(readmeRepo.stars)}</span>
                {readmeRepo.topics.map((t) => (
                  <span key={t} className="tag">
                    {t}
                  </span>
                ))}
              </div>
              <pre className="readme-pre">{readmeRepo.readme_excerpt}</pre>
            </div>
            <div className="sheet-panel-foot">
              <button
                type="button"
                className={`btn ${readmePinned ? 'btn-add-soft' : 'btn-ghost'}`}
                aria-pressed={readmePinned}
                onClick={() => toggleSelectedRepoId(readmeRepo.id)}
              >
                {readmePinned ? <Check size={16} /> : <Pin size={16} />}
                {readmePinned ? 'Pinned' : 'Pin'}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  handleInsertRepo(readmeRepo);
                  setReadmeRepo(null);
                }}
              >
                <Plus size={16} />
                Add to CV
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function serializeToDelimited(cv: CvDocument): string {
  const lines: string[] = [
    `NAME__${cv.header.full_name}`,
    `DEGREE__${cv.header.degree_tag ?? ''}`,
    `PHONE__${cv.header.phone ?? ''}`,
    `EMAIL__${cv.header.email ?? ''}`,
    `LOCATION__${cv.header.location ?? ''}`,
    ...cv.header.links.map((l) => `LINK__${l.label}__${l.display}__${l.url}`),
    '',
  ];

  for (const sec of cv.sections) {
    if (sec.kind === 'about') {
      lines.push(`ABOUT ME__${sec.nodes.map((n) => n.text).join(' ')}`);
    } else if (sec.kind === 'certifications') {
      for (const n of sec.nodes) lines.push(`CERTIFICATION__${n.label ?? ''}__${n.text}`);
    } else if (sec.kind === 'skills') {
      for (const n of sec.nodes) lines.push(`SKILL__${n.label ?? ''}__${n.text}`);
    } else if (sec.kind === 'projects') {
      for (const n of sec.nodes) {
        lines.push(
          `PROJECT__${n.label ?? ''}__${n.meta.tag ?? ''}__${n.text}__${n.meta.tech_stack.join(', ')}__${n.meta.url ?? ''}`
        );
      }
    } else if (sec.kind === 'education') {
      for (const n of sec.nodes) {
        lines.push(
          `EDUCATION__${n.label ?? ''}__${n.text}__${n.meta.location ?? ''}__${n.meta.start_date ?? ''}-${n.meta.end_date ?? ''}__${n.meta.note ?? ''}`
        );
      }
    } else if (sec.kind === 'experience') {
      for (const n of sec.nodes) {
        lines.push(
          `EXPERIENCE__${n.label ?? ''}__${n.text}__${n.meta.location ?? ''}__${n.children.map((c) => c.text).join(' | ')}__${n.meta.start_date ?? ''}-${n.meta.end_date ?? ''}`
        );
      }
    } else if (sec.kind === 'languages') {
      for (const n of sec.nodes) lines.push(`LANGUAGE__${n.label ?? ''}__${n.meta.proficiency ?? ''}`);
    } else {
      for (const n of sec.nodes) {
        lines.push(
          `SECTION__${sec.heading}__${n.label ?? ''}__${n.text}__${n.meta.start_date ?? ''}__${n.meta.url ?? ''}`
        );
      }
    }
    lines.push('');
  }
  return lines.join('\n').trim();
}

function RawView() {
  const cv = useCvStore((s) => s.cv);
  const setCv = useCvStore((s) => s.setCv);
  const backendUrl = useCvStore((s) => s.settings.backendUrl);
  const [rawText, setRawText] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [statusOk, setStatusOk] = useState(true);
  const [loading, setLoading] = useState(false);

  const handleLoadFromActive = () => {
    setRawText(serializeToDelimited(cv));
    setStatus('Loaded from current CV.');
    setStatusOk(true);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(rawText || serializeToDelimited(cv));
      setStatus('Copied to clipboard.');
      setStatusOk(true);
    } catch {
      setStatus('Clipboard access denied.');
      setStatusOk(false);
    }
  };

  const handleParse = async () => {
    setLoading(true);
    setStatus(null);
    try {
      const parsed = await api.parseCv(rawText, backendUrl);
      setCv(parsed);
      setStatus('Parsed into the CV.');
      setStatusOk(true);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Request failed');
      setStatusOk(false);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="source-view">
      <div className="source-head">
        <span
          className="source-count"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <FileCode2 size={16} />
          Base CV
        </span>
        <div className="row-actions">
          <button type="button" className="btn btn-ghost btn-snug" onClick={handleLoadFromActive}>
            <FileCode2 size={16} />
            From CV
          </button>
          <button type="button" className="btn btn-ghost btn-snug" onClick={() => void handleCopy()}>
            <Copy size={16} />
            Copy
          </button>
        </div>
      </div>

      <ExpandableTextarea
        className="field-textarea mono raw-editor"
        title="Raw CV"
        mono
        rows={16}
        placeholder="PROJECT__RoguePM__Backend__Project manager in Rust…__sshfs, mDNS"
        ariaLabel="Raw base CV text"
        value={rawText}
        onChange={setRawText}
      />

      <button
        type="button"
        className="btn btn-primary"
        disabled={loading || !rawText.trim()}
        onClick={() => void handleParse()}
      >
        {loading ? 'Parsing…' : 'Parse'}
      </button>

      {status && <p className={`status-note ${statusOk ? 'status-ok' : 'status-error'}`}>{status}</p>}
    </div>
  );
}

export function SourcesTab() {
  const [view, setView] = useState<SourcesView>('vault');
  const views: Array<{ id: SourcesView; label: string }> = [
    { id: 'vault', label: 'Vault' },
    { id: 'github', label: 'GitHub' },
    { id: 'raw', label: 'Raw' },
  ];

  return (
    <div className="sources-pane">
      <div className="segmented segmented-3 sources-switch" role="tablist" aria-label="Sources">
        {views.map((v) => (
          <button
            key={v.id}
            type="button"
            role="tab"
            aria-selected={view === v.id}
            className={`seg-btn ${view === v.id ? 'is-active' : ''}`}
            onClick={() => setView(v.id)}
          >
            {v.label}
          </button>
        ))}
      </div>
      {view === 'vault' && <VaultView />}
      {view === 'github' && <GithubView />}
      {view === 'raw' && <RawView />}
    </div>
  );
}
