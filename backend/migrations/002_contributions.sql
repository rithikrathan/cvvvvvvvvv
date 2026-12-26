-- Contributions / Evidence Vault for non-GitHub CV-relevant work
-- (open-source PRs, hardware builds, hackathons, research, leadership, writing, etc.)
CREATE TABLE IF NOT EXISTS contributions (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'other',
    summary TEXT NOT NULL DEFAULT '',
    highlights_json TEXT NOT NULL DEFAULT '[]',
    tags_json TEXT NOT NULL DEFAULT '[]',
    url TEXT,
    date TEXT,
    eligible INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_contributions_category ON contributions (category);
CREATE INDEX IF NOT EXISTS idx_contributions_eligible ON contributions (eligible);
