import { Plus, RefreshCw, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { useCvStore } from '../../store/useCvStore';
import type { CachedGithubRepo } from '../../types/CachedGithubRepo';

export function GithubTab() {
  const addProject = useCvStore((s) => s.addProject);
  const jumpToSection = useCvStore((s) => s.jumpToSection);

  const [username, setUsername] = useState('rithikrathan');
  const [forceRefresh, setForceRefresh] = useState(false);
  const [query, setQuery] = useState('');
  const [repos, setRepos] = useState<CachedGithubRepo[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .listGithubRepos()
      .then((data) => {
        if (!cancelled) setRepos(data);
      })
      .catch(() => {
        // Offline mode
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSync = async () => {
    setLoading(true);
    setStatus(null);
    try {
      const data = await api.syncGithub(username.trim(), forceRefresh);
      setRepos(data);
      setStatus(`Synced ${data.length} repos into SQLite.`);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setLoading(false);
    }
  };

  const handleInsertRepo = (repo: CachedGithubRepo) => {
    addProject({
      name: repo.name,
      url: repo.html_url,
      description: repo.description ?? 'Public GitHub project.',
      tech_stack: repo.languages.length > 0 ? repo.languages : repo.language ? [repo.language] : [],
      source: 'github',
      included: true,
    });
    jumpToSection('projects');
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
          Sync public non-fork repos, languages, topics, and capped (~1,500 chars) README excerpts
          into SQLite (24h TTL) via <code>POST /api/github/sync</code>.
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
              onClick={handleSync}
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
          <p className="panel-hint">
            No cached repos yet. Once Phase 2 is active, synced repos appear here with a one-click{' '}
            <strong>Add to CV</strong> action.
          </p>
        ) : (
          <div className="item-list">
            {filtered.map((repo) => (
              <div key={repo.id} className="editor-card">
                <div className="editor-card-top">
                  <div className="toggle-name">{repo.name}</div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    onClick={() => handleInsertRepo(repo)}
                  >
                    <Plus size={12} />
                    Add to CV
                  </button>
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
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
