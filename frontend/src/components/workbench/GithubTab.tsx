import { RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api/client';
import type { CachedGithubRepo } from '../../types/CachedGithubRepo';

export function GithubTab() {
  const [username, setUsername] = useState('rithikrathan');
  const [repos, setRepos] = useState<CachedGithubRepo[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSync = async () => {
    setLoading(true);
    setStatus(null);
    try {
      const data = await api.syncGithub(username.trim(), false);
      setRepos(data);
      setStatus(`Synced ${data.length} repos.`);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="tab-pane">
      <section className="panel-card">
        <h3 className="panel-title">GitHub Repo Cache</h3>
        <p className="panel-hint">
          Phase 2 will fetch public non-fork repos, languages, topics, and capped (~1,500 chars)
          README excerpts for <code>{username || 'username'}</code> and cache them in SQLite (24h
          TTL).
        </p>
        <div className="controls-row">
          <input
            className="field-input"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="GitHub username"
          />
          <button
            type="button"
            className="btn btn-primary"
            disabled={loading || !username.trim()}
            onClick={handleSync}
          >
            <RefreshCw size={14} />
            {loading ? 'Syncing…' : 'Sync (Phase 2)'}
          </button>
        </div>
        {status && <p className="status-note">{status}</p>}
        {repos.length > 0 && (
          <div className="item-list">
            {repos.map((r) => (
              <div key={r.id} className="toggle-row is-on">
                <div>
                  <div className="toggle-name">{r.name}</div>
                  <div className="toggle-sub">{r.description ?? 'No description'}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
