-- Base CV profile (single active row with id = 'default')
CREATE TABLE IF NOT EXISTS base_cv (
    id TEXT PRIMARY KEY,
    raw_text TEXT NOT NULL,
    document_json TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Extras bank keyed by fixed CV section heading
-- e.g. heading: 'skills' | 'experience' | 'projects' | 'education' | 'certifications' | custom
CREATE TABLE IF NOT EXISTS extras (
    id TEXT PRIMARY KEY,
    heading TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_extras_heading ON extras (heading);

-- Cached GitHub public repositories + truncated README.md (24h TTL enforced in app layer)
CREATE TABLE IF NOT EXISTS github_repos (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    name TEXT NOT NULL,
    full_name TEXT NOT NULL,
    html_url TEXT NOT NULL,
    description TEXT,
    language TEXT,
    languages_json TEXT NOT NULL DEFAULT '[]',
    topics_json TEXT NOT NULL DEFAULT '[]',
    stars INTEGER NOT NULL DEFAULT 0,
    readme_excerpt TEXT,
    eligible INTEGER NOT NULL DEFAULT 1,
    pushed_at TEXT,
    fetched_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_github_repos_username ON github_repos (username);

-- Tailored CV history for comparing iterations per job description
CREATE TABLE IF NOT EXISTS tailored_cvs (
    id TEXT PRIMARY KEY,
    job_title TEXT,
    company TEXT,
    job_description TEXT NOT NULL,
    document_json TEXT NOT NULL,
    ats_report_json TEXT NOT NULL,
    llm_provider TEXT,
    llm_model TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_tailored_cvs_created_at ON tailored_cvs (created_at DESC);
