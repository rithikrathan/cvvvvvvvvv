import { Check, Plus, RefreshCw, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { EMPTY_NODE_META } from '../../data/mockCv';
import { useCvStore } from '../../store/useCvStore';
import type { CachedGithubRepo } from '../../types/CachedGithubRepo';

export function GithubTab() {
  const cv = useCvStore((s) => s.cv);
  const addNode = useCvStore((s) => s.addNode);
  const addSection = useCvStore((s) => s.addSection);
  const jumpToSection = useCvStore((s) => s.jumpToSection);
  const settings = useCvStore((s) => s.settings);
  const selectedRepoIds = useCvStore((s) => s.selectedRepoIds);
  const toggleSelectedRepoId = useCvStore((s) => s.toggleSelectedRepoId);

  const [username, setUsername] = useState('rithikrathan');
  const [forceRefresh, setForceRefresh] = useState(false);
  const [query, setQuery] = useState('');
  const [repos, setRepos] = useState<CachedGithubRepo[]>([]);
  const [expandedReadme, setExpandedReadme] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .listGithubRepos(settings.backendUrl)
      .then((data) => {
        if (!cancelled) setRepos(data);
      })
      .catch(() => {
        // Offline mode
      });
    return () => {
      cancelled = true;
    };
  }, [settings.backendUrl]);

  const handleSync = async () => {
    setLoading(true);
    setStatus(null);
    try {
      const data = await api.syncGithub(username.trim(), forceRefresh, settings.backendUrl);
      setRepos(data);
      setStatus(`Synced ${data.length} repos (24h SQLite cache updated).`);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleEligible = async (repo: CachedGithubRepo) => {
    try {
      const updated = await api.setGithubRepoEligible(
        repo.id,
        !repo.eligible,
        settings.backendUrl
      );
      setRepos((prev) => prev.map((r) => (r.id === repo.id ? updated : r)));
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Failed to update repo eligibility');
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
        tech_stack: repo.languages.length > 0 ? repo.languages : repo.language ? [repo.language] : [],
      },
      children: [],
    });
    jumpToSection(projSec.id);
  };

  const filtered = repos.filter((r) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      r.name.toLowerCase().includes(q) ||
      (r.description ?? '').toLowerCase().includes(q) ||
      r.topics.some((t) => t.toLowerCase().includes(q)) ||
      (r.language ?? '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="tab-pane">
      <section className="panel-card">
        <h3 className="panel-title">GitHub Repo Cache</h3>
        <p className="panel-hint">
          Syncs public non-fork repos, languages, topics, and capped (~1,500 chars) README excerpts
          into SQLite (24h TTL). Pin repos to force-include them in AI edits.
        </p>
        <div className="form-stack">
          <div className="inline-add-row">
            <input
              className="field-input field-sm"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="GitHub username"
            />
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={loading || !username.trim()}
              onClick={() => void handleSync()}
            >
              <RefreshCw size={13} />
              {loading ? 'Syncing…' : 'Sync'}
            </button>
          </div>
          <label className="inline-check">
            <input
              type="checkbox"
              checked={forceRefresh}
              onChange={(e) => setForceRefresh(e.target.checked)}
            />
            <span>Force refresh (bypass 24h SQLite TTL)</span>
          </label>
        </div>
        {status && <p className="status-note">{status}</p>}
      </section>

      <section className="panel-card">
        <div className="panel-head-row">
          <h3 className="panel-title">Cached Repos ({filtered.length})</h3>
          {selectedRepoIds.length > 0 && (
            <span className="count-pill">{selectedRepoIds.length} pinned</span>
          )}
        </div>
        {repos.length > 0 && (
          <div className="search-wrap">
            <Search size={13} className="search-icon" />
            <input
              className="field-input field-sm search-input"
              placeholder="Filter repos by name, language, topic..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        )}
        {filtered.length === 0 ? (
          <p className="panel-hint">No cached repos yet. Click Sync with the backend running.</p>
        ) : (
          <div className="item-list">
            {filtered.map((repo) => {
              const pinned = selectedRepoIds.includes(repo.id);
              const showReadme = expandedReadme === repo.id;
              return (
                <div key={repo.id} className={`editor-card ${repo.eligible ? '' : 'is-off'}`}>
                  <div className="editor-card-top">
                    <label className="toggle-header" title="Include in AI pre-filtering">
                      <input
                        type="checkbox"
                        checked={repo.eligible}
                        onChange={() => void handleToggleEligible(repo)}
                      />
                      <span className="toggle-name">{repo.name}</span>
                    </label>
                    <div className="mini-actions">
                      <button
                        type="button"
                        className={`btn btn-xs ${pinned ? 'btn-primary' : 'btn-ghost'}`}
                        onClick={() => toggleSelectedRepoId(repo.id)}
                      >
                        {pinned && <Check size={11} />}
                        {pinned ? 'Pinned' : 'Pin'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        onClick={() => handleInsertRepo(repo)}
                      >
                        <Plus size={12} />
                        CV
                      </button>
                    </div>
                  </div>
                  <div className="toggle-sub">{repo.description ?? 'No description'}</div>
                  <div className="chip-list">
                    {repo.language && <span className="source-badge">{repo.language}</span>}
                    <span className="count-pill">★ {repo.stars}</span>
                    {repo.topics.slice(0, 4).map((t) => (
                      <span key={t} className="count-pill">
                        {t}
                      </span>
                    ))}
                    {repo.readme_excerpt && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        onClick={() => setExpandedReadme(showReadme ? null : repo.id)}
                      >
                        {showReadme ? 'Hide README' : 'README'}
                      </button>
                    )}
                  </div>
                  {showReadme && repo.readme_excerpt && (
                    <pre className="readme-preview">{repo.readme_excerpt}</pre>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
