-- Flat JD / CV entries: lightweight metadata (title, company, icon, JD, contact_info)
-- stored directly alongside each CV document and optional cached ATS report.
CREATE TABLE IF NOT EXISTS cv_entries (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    company TEXT,
    icon TEXT NOT NULL DEFAULT 'file-text',
    job_description TEXT NOT NULL DEFAULT '',
    contact_info TEXT,
    document_json TEXT NOT NULL,
    ats_report_json TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_cv_entries_updated_at ON cv_entries (updated_at DESC);
