use std::path::Path;

use sqlx::{sqlite::SqliteConnectOptions, sqlite::SqlitePoolOptions, Row, SqlitePool};
use uuid::Uuid;

use crate::{
    ats,
    error::{AppError, AppResult},
    models::{
        parse_cv_json_lossless, AtsReport, CachedGithubRepo, ContributionEntry,
        CreateCvEntryRequest, CreateExtraRequest, CvDocument, CvEntry, ExtraEntry,
        TailoredCvHistoryItem, UpdateCvEntryRequest, UpsertContributionRequest,
    },
};

pub async fn init_pool(database_url: &str) -> AppResult<SqlitePool> {
    let pool = SqlitePoolOptions::new()
        .max_connections(5)
        .connect(database_url)
        .await?;

    migrate(&pool).await?;

    Ok(pool)
}

/// Open (or create) the SQLite database at a filesystem path.
/// Used by the embedded mobile/desktop backend where URL encoding of app paths is fragile.
pub async fn init_pool_at(path: &Path) -> AppResult<SqlitePool> {
    let options = SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(true);

    let pool = SqlitePoolOptions::new()
        .max_connections(5)
        .connect_with(options)
        .await?;

    migrate(&pool).await?;

    Ok(pool)
}

async fn migrate(pool: &SqlitePool) -> AppResult<()> {
    sqlx::migrate!("./migrations")
        .run(pool)
        .await
        .map_err(|e| AppError::Internal(e.into()))?;
    Ok(())
}

pub async fn get_base_cv(pool: &SqlitePool) -> AppResult<Option<CvDocument>> {
    let row = sqlx::query("SELECT document_json FROM base_cv WHERE id = 'default'")
        .fetch_optional(pool)
        .await?;

    match row {
        Some(row) => {
            let json: String = row.get("document_json");
            let doc = parse_cv_json_lossless(&json)?;
            Ok(Some(doc))
        }
        None => Ok(None),
    }
}

pub async fn upsert_base_cv(
    pool: &SqlitePool,
    raw_text: &str,
    document: &CvDocument,
) -> AppResult<()> {
    let json = serde_json::to_string(document)?;
    sqlx::query(
        r#"
        INSERT INTO base_cv (id, raw_text, document_json, updated_at)
        VALUES ('default', ?1, ?2, datetime('now'))
        ON CONFLICT(id) DO UPDATE SET
            raw_text = excluded.raw_text,
            document_json = excluded.document_json,
            updated_at = datetime('now')
        "#,
    )
    .bind(raw_text)
    .bind(json)
    .execute(pool)
    .await?;

    Ok(())
}

// =========================================================================
// Extras Bank CRUD
// =========================================================================

pub async fn list_extras(pool: &SqlitePool, heading: Option<&str>) -> AppResult<Vec<ExtraEntry>> {
    let rows = match heading {
        Some(h) => {
            sqlx::query(
                r#"
                SELECT id, heading, payload_json, enabled, created_at, updated_at
                FROM extras
                WHERE heading = ?1
                ORDER BY created_at DESC
                "#,
            )
            .bind(h)
            .fetch_all(pool)
            .await?
        }
        None => {
            sqlx::query(
                r#"
                SELECT id, heading, payload_json, enabled, created_at, updated_at
                FROM extras
                ORDER BY heading ASC, created_at DESC
                "#,
            )
            .fetch_all(pool)
            .await?
        }
    };

    Ok(rows
        .into_iter()
        .map(|row| ExtraEntry {
            id: row.get("id"),
            heading: row.get("heading"),
            payload_json: row.get("payload_json"),
            enabled: row.get::<i64, _>("enabled") != 0,
            created_at: row.get("created_at"),
            updated_at: row.get("updated_at"),
        })
        .collect())
}

pub async fn create_extra(pool: &SqlitePool, req: &CreateExtraRequest) -> AppResult<ExtraEntry> {
    let id = Uuid::new_v4().to_string();
    let enabled = req.enabled.unwrap_or(true);

    sqlx::query(
        r#"
        INSERT INTO extras (id, heading, payload_json, enabled, created_at, updated_at)
        VALUES (?1, ?2, ?3, ?4, datetime('now'), datetime('now'))
        "#,
    )
    .bind(&id)
    .bind(req.heading.trim())
    .bind(&req.payload_json)
    .bind(if enabled { 1_i64 } else { 0_i64 })
    .execute(pool)
    .await?;

    let row = sqlx::query(
        "SELECT id, heading, payload_json, enabled, created_at, updated_at FROM extras WHERE id = ?1",
    )
    .bind(&id)
    .fetch_one(pool)
    .await?;

    Ok(ExtraEntry {
        id: row.get("id"),
        heading: row.get("heading"),
        payload_json: row.get("payload_json"),
        enabled: row.get::<i64, _>("enabled") != 0,
        created_at: row.get("created_at"),
        updated_at: row.get("updated_at"),
    })
}

pub async fn delete_extra(pool: &SqlitePool, id: &str) -> AppResult<bool> {
    let res = sqlx::query("DELETE FROM extras WHERE id = ?1")
        .bind(id)
        .execute(pool)
        .await?;
    Ok(res.rows_affected() > 0)
}

// =========================================================================
// Contributions / Evidence Vault CRUD
// =========================================================================

pub async fn list_contributions(
    pool: &SqlitePool,
    category: Option<&str>,
) -> AppResult<Vec<ContributionEntry>> {
    let rows = match category {
        Some(cat) if !cat.trim().is_empty() && cat != "all" => {
            sqlx::query(
                r#"
                SELECT id, title, category, summary, highlights_json, tags_json, url, date,
                       eligible, created_at, updated_at
                FROM contributions
                WHERE LOWER(category) = LOWER(?1)
                ORDER BY updated_at DESC
                "#,
            )
            .bind(cat)
            .fetch_all(pool)
            .await?
        }
        _ => {
            sqlx::query(
                r#"
                SELECT id, title, category, summary, highlights_json, tags_json, url, date,
                       eligible, created_at, updated_at
                FROM contributions
                ORDER BY updated_at DESC
                "#,
            )
            .fetch_all(pool)
            .await?
        }
    };

    Ok(rows.into_iter().map(row_to_contribution).collect())
}

pub async fn create_contribution(
    pool: &SqlitePool,
    req: &UpsertContributionRequest,
) -> AppResult<ContributionEntry> {
    let id = Uuid::new_v4().to_string();
    let highlights_json = serde_json::to_string(&req.highlights)?;
    let tags_json = serde_json::to_string(&req.tags)?;
    let eligible = if req.eligible.unwrap_or(true) { 1_i64 } else { 0_i64 };

    sqlx::query(
        r#"
        INSERT INTO contributions (
            id, title, category, summary, highlights_json, tags_json, url, date,
            eligible, created_at, updated_at
        )
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, datetime('now'), datetime('now'))
        "#,
    )
    .bind(&id)
    .bind(req.title.trim())
    .bind(req.category.trim())
    .bind(req.summary.trim())
    .bind(highlights_json)
    .bind(tags_json)
    .bind(&req.url)
    .bind(&req.date)
    .bind(eligible)
    .execute(pool)
    .await?;

    let row = sqlx::query(
        r#"
        SELECT id, title, category, summary, highlights_json, tags_json, url, date,
               eligible, created_at, updated_at
        FROM contributions
        WHERE id = ?1
        "#,
    )
    .bind(&id)
    .fetch_one(pool)
    .await?;

    Ok(row_to_contribution(row))
}

pub async fn update_contribution(
    pool: &SqlitePool,
    id: &str,
    req: &UpsertContributionRequest,
) -> AppResult<Option<ContributionEntry>> {
    let highlights_json = serde_json::to_string(&req.highlights)?;
    let tags_json = serde_json::to_string(&req.tags)?;
    let eligible = if req.eligible.unwrap_or(true) { 1_i64 } else { 0_i64 };

    let res = sqlx::query(
        r#"
        UPDATE contributions
        SET title = ?2, category = ?3, summary = ?4, highlights_json = ?5,
            tags_json = ?6, url = ?7, date = ?8, eligible = ?9,
            updated_at = datetime('now')
        WHERE id = ?1
        "#,
    )
    .bind(id)
    .bind(req.title.trim())
    .bind(req.category.trim())
    .bind(req.summary.trim())
    .bind(highlights_json)
    .bind(tags_json)
    .bind(&req.url)
    .bind(&req.date)
    .bind(eligible)
    .execute(pool)
    .await?;

    if res.rows_affected() == 0 {
        return Ok(None);
    }

    let row = sqlx::query(
        r#"
        SELECT id, title, category, summary, highlights_json, tags_json, url, date,
               eligible, created_at, updated_at
        FROM contributions
        WHERE id = ?1
        "#,
    )
    .bind(id)
    .fetch_one(pool)
    .await?;

    Ok(Some(row_to_contribution(row)))
}

pub async fn delete_contribution(pool: &SqlitePool, id: &str) -> AppResult<bool> {
    let res = sqlx::query("DELETE FROM contributions WHERE id = ?1")
        .bind(id)
        .execute(pool)
        .await?;
    Ok(res.rows_affected() > 0)
}

fn row_to_contribution(row: sqlx::sqlite::SqliteRow) -> ContributionEntry {
    let highlights_json: String = row.get("highlights_json");
    let tags_json: String = row.get("tags_json");
    ContributionEntry {
        id: row.get("id"),
        title: row.get("title"),
        category: row.get("category"),
        summary: row.get("summary"),
        highlights: serde_json::from_str(&highlights_json).unwrap_or_default(),
        tags: serde_json::from_str(&tags_json).unwrap_or_default(),
        url: row.get("url"),
        date: row.get("date"),
        eligible: row.get::<i64, _>("eligible") != 0,
        created_at: row.get("created_at"),
        updated_at: row.get("updated_at"),
    }
}

// =========================================================================
// GitHub Repo Cache
// =========================================================================

pub async fn list_github_repos(pool: &SqlitePool) -> AppResult<Vec<CachedGithubRepo>> {
    let rows = sqlx::query(
        r#"
        SELECT id, username, name, full_name, html_url, description, language,
               languages_json, topics_json, stars, readme_excerpt, eligible,
               pushed_at, fetched_at
        FROM github_repos
        ORDER BY stars DESC, pushed_at DESC
        "#,
    )
    .fetch_all(pool)
    .await?;

    Ok(rows.into_iter().map(row_to_github_repo).collect())
}

pub async fn list_github_repos_for_user(
    pool: &SqlitePool,
    username: &str,
) -> AppResult<Vec<CachedGithubRepo>> {
    let rows = sqlx::query(
        r#"
        SELECT id, username, name, full_name, html_url, description, language,
               languages_json, topics_json, stars, readme_excerpt, eligible,
               pushed_at, fetched_at
        FROM github_repos
        WHERE LOWER(username) = LOWER(?1)
        ORDER BY stars DESC, pushed_at DESC
        "#,
    )
    .bind(username)
    .fetch_all(pool)
    .await?;

    Ok(rows.into_iter().map(row_to_github_repo).collect())
}

pub async fn is_github_cache_fresh(pool: &SqlitePool, username: &str) -> AppResult<bool> {
    let row = sqlx::query(
        r#"
        SELECT COUNT(*) as fresh_count
        FROM github_repos
        WHERE LOWER(username) = LOWER(?1)
          AND fetched_at >= datetime('now', '-24 hours')
        "#,
    )
    .bind(username)
    .fetch_one(pool)
    .await?;

    let count: i64 = row.get("fresh_count");
    Ok(count > 0)
}

pub async fn upsert_github_repos(pool: &SqlitePool, repos: &[CachedGithubRepo]) -> AppResult<()> {
    let mut tx = pool.begin().await?;

    for repo in repos {
        let languages_json = serde_json::to_string(&repo.languages)?;
        let topics_json = serde_json::to_string(&repo.topics)?;

        sqlx::query(
            r#"
            INSERT INTO github_repos (
                id, username, name, full_name, html_url, description, language,
                languages_json, topics_json, stars, readme_excerpt, eligible,
                pushed_at, fetched_at
            )
            VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, datetime('now'))
            ON CONFLICT(id) DO UPDATE SET
                username = excluded.username,
                name = excluded.name,
                full_name = excluded.full_name,
                html_url = excluded.html_url,
                description = excluded.description,
                language = excluded.language,
                languages_json = excluded.languages_json,
                topics_json = excluded.topics_json,
                stars = excluded.stars,
                readme_excerpt = excluded.readme_excerpt,
                pushed_at = excluded.pushed_at,
                fetched_at = datetime('now')
            "#,
        )
        .bind(&repo.id)
        .bind(&repo.username)
        .bind(&repo.name)
        .bind(&repo.full_name)
        .bind(&repo.html_url)
        .bind(&repo.description)
        .bind(&repo.language)
        .bind(languages_json)
        .bind(topics_json)
        .bind(repo.stars)
        .bind(&repo.readme_excerpt)
        .bind(if repo.eligible { 1_i64 } else { 0_i64 })
        .bind(&repo.pushed_at)
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;
    Ok(())
}

pub async fn set_github_repo_eligible(
    pool: &SqlitePool,
    id: &str,
    eligible: bool,
) -> AppResult<Option<CachedGithubRepo>> {
    let res = sqlx::query("UPDATE github_repos SET eligible = ?1 WHERE id = ?2")
        .bind(if eligible { 1_i64 } else { 0_i64 })
        .bind(id)
        .execute(pool)
        .await?;

    if res.rows_affected() == 0 {
        return Ok(None);
    }

    let row = sqlx::query(
        r#"
        SELECT id, username, name, full_name, html_url, description, language,
               languages_json, topics_json, stars, readme_excerpt, eligible,
               pushed_at, fetched_at
        FROM github_repos
        WHERE id = ?1
        "#,
    )
    .bind(id)
    .fetch_one(pool)
    .await?;

    Ok(Some(row_to_github_repo(row)))
}

// =========================================================================
// Tailored CV History
// =========================================================================

pub async fn save_tailored_cv(
    pool: &SqlitePool,
    job_description: &str,
    document: &CvDocument,
    ats_report: &AtsReport,
    llm_provider: &str,
    llm_model: &str,
) -> AppResult<String> {
    let id = Uuid::new_v4().to_string();
    let document_json = serde_json::to_string(document)?;
    let ats_report_json = serde_json::to_string(ats_report)?;
    let (job_title, company) = infer_job_meta(job_description);

    sqlx::query(
        r#"
        INSERT INTO tailored_cvs (
            id, job_title, company, job_description, document_json,
            ats_report_json, llm_provider, llm_model, created_at
        )
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, datetime('now'))
        "#,
    )
    .bind(&id)
    .bind(job_title)
    .bind(company)
    .bind(job_description)
    .bind(document_json)
    .bind(ats_report_json)
    .bind(llm_provider)
    .bind(llm_model)
    .execute(pool)
    .await?;

    Ok(id)
}

pub async fn list_tailored_cvs(
    pool: &SqlitePool,
    limit: i64,
) -> AppResult<Vec<TailoredCvHistoryItem>> {
    let rows = sqlx::query(
        r#"
        SELECT id, job_title, company, job_description, document_json,
               ats_report_json, llm_provider, llm_model, created_at
        FROM tailored_cvs
        ORDER BY created_at DESC
        LIMIT ?1
        "#,
    )
    .bind(limit)
    .fetch_all(pool)
    .await?;

    let mut out = Vec::with_capacity(rows.len());
    for row in rows {
        let doc_json: String = row.get("document_json");
        let report_json: String = row.get("ats_report_json");
        let Ok(document) = parse_cv_json_lossless(&doc_json) else {
            continue;
        };
        let Ok(ats_report) = serde_json::from_str::<AtsReport>(&report_json) else {
            continue;
        };
        out.push(TailoredCvHistoryItem {
            id: row.get("id"),
            job_title: row.get("job_title"),
            company: row.get("company"),
            job_description: row.get("job_description"),
            document,
            ats_report,
            llm_provider: row.get("llm_provider"),
            llm_model: row.get("llm_model"),
            created_at: row.get("created_at"),
        });
    }
    Ok(out)
}

pub async fn delete_tailored_cv(pool: &SqlitePool, id: &str) -> AppResult<bool> {
    let res = sqlx::query("DELETE FROM tailored_cvs WHERE id = ?1")
        .bind(id)
        .execute(pool)
        .await?;
    Ok(res.rows_affected() > 0)
}

fn row_to_github_repo(row: sqlx::sqlite::SqliteRow) -> CachedGithubRepo {
    let languages_json: String = row.get("languages_json");
    let topics_json: String = row.get("topics_json");
    CachedGithubRepo {
        id: row.get("id"),
        username: row.get("username"),
        name: row.get("name"),
        full_name: row.get("full_name"),
        html_url: row.get("html_url"),
        description: row.get("description"),
        language: row.get("language"),
        languages: serde_json::from_str(&languages_json).unwrap_or_default(),
        topics: serde_json::from_str(&topics_json).unwrap_or_default(),
        stars: row.get("stars"),
        readme_excerpt: row.get("readme_excerpt"),
        eligible: row.get::<i64, _>("eligible") != 0,
        pushed_at: row.get("pushed_at"),
        fetched_at: row.get("fetched_at"),
    }
}

fn infer_job_meta(jd: &str) -> (Option<String>, Option<String>) {
    let first_line = jd
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .map(|s| {
            let truncated: String = s.chars().take(72).collect();
            if s.chars().count() > 72 {
                format!("{truncated}…")
            } else {
                truncated
            }
        });
    (first_line, None)
}

// =========================================================================
// Flat JD / CV Entries CRUD
// =========================================================================

fn normalize_opt_text(value: &str) -> Option<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}

fn row_to_cv_entry(row: sqlx::sqlite::SqliteRow) -> AppResult<CvEntry> {
    let doc_json: String = row.get("document_json");
    let document = parse_cv_json_lossless(&doc_json)?;
    let ats_report_json: Option<String> = row.get("ats_report_json");
    let ats_report = ats_report_json.and_then(|raw| serde_json::from_str::<AtsReport>(&raw).ok());

    Ok(CvEntry {
        id: row.get("id"),
        title: row.get("title"),
        company: row.get("company"),
        icon: row.get("icon"),
        job_description: row.get("job_description"),
        contact_info: row.get("contact_info"),
        document,
        ats_report,
        created_at: row.get("created_at"),
        updated_at: row.get("updated_at"),
    })
}

pub async fn list_cv_entries(pool: &SqlitePool) -> AppResult<Vec<CvEntry>> {
    let rows = sqlx::query(
        r#"
        SELECT id, title, company, icon, job_description, contact_info,
               document_json, ats_report_json, created_at, updated_at
        FROM cv_entries
        ORDER BY updated_at DESC, created_at DESC
        "#,
    )
    .fetch_all(pool)
    .await?;

    let mut entries = Vec::with_capacity(rows.len());
    for row in rows {
        entries.push(row_to_cv_entry(row)?);
    }
    Ok(entries)
}

pub async fn get_cv_entry(pool: &SqlitePool, id: &str) -> AppResult<Option<CvEntry>> {
    let row = sqlx::query(
        r#"
        SELECT id, title, company, icon, job_description, contact_info,
               document_json, ats_report_json, created_at, updated_at
        FROM cv_entries
        WHERE id = ?1
        "#,
    )
    .bind(id)
    .fetch_optional(pool)
    .await?;

    row.map(row_to_cv_entry).transpose()
}

pub async fn create_cv_entry(
    pool: &SqlitePool,
    req: &CreateCvEntryRequest,
    document: &CvDocument,
    ats_report: Option<&AtsReport>,
) -> AppResult<CvEntry> {
    let id = Uuid::new_v4().to_string();
    let title = req.title.trim();
    let company = req.company.as_deref().and_then(normalize_opt_text);
    let icon = req
        .icon
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("file-text");
    let job_description = req.job_description.as_deref().unwrap_or("");
    let contact_info = req.contact_info.as_deref().and_then(normalize_opt_text);
    let document_json = serde_json::to_string(document)?;
    let ats_report_json = ats_report.map(serde_json::to_string).transpose()?;

    sqlx::query(
        r#"
        INSERT INTO cv_entries (
            id, title, company, icon, job_description, contact_info,
            document_json, ats_report_json, created_at, updated_at
        )
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, datetime('now'), datetime('now'))
        "#,
    )
    .bind(&id)
    .bind(title)
    .bind(company)
    .bind(icon)
    .bind(job_description)
    .bind(contact_info)
    .bind(document_json)
    .bind(ats_report_json)
    .execute(pool)
    .await?;

    get_cv_entry(pool, &id)
        .await?
        .ok_or_else(|| AppError::Internal(anyhow::anyhow!("Inserted CV entry '{id}' missing")))
}

pub async fn update_cv_entry(
    pool: &SqlitePool,
    id: &str,
    req: &UpdateCvEntryRequest,
) -> AppResult<Option<CvEntry>> {
    let Some(existing) = get_cv_entry(pool, id).await? else {
        return Ok(None);
    };

    let title = req
        .title
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(&existing.title)
        .to_string();
    let company = match &req.company {
        Some(c) => normalize_opt_text(c),
        None => existing.company,
    };
    let icon = req
        .icon
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(&existing.icon)
        .to_string();
    let job_description = req
        .job_description
        .as_deref()
        .unwrap_or(&existing.job_description)
        .to_string();
    let contact_info = match &req.contact_info {
        Some(c) => normalize_opt_text(c),
        None => existing.contact_info,
    };
    let document = req.document.clone().unwrap_or(existing.document);

    let ats_report = if let Some(report) = &req.ats_report {
        Some(report.clone())
    } else if req.document.is_some() || req.job_description.is_some() {
        if !job_description.trim().is_empty() {
            Some(ats::score_cv(&document, &job_description))
        } else if req.job_description.is_some() {
            None
        } else {
            existing.ats_report
        }
    } else {
        existing.ats_report
    };

    let document_json = serde_json::to_string(&document)?;
    let ats_report_json = ats_report.as_ref().map(serde_json::to_string).transpose()?;

    let res = sqlx::query(
        r#"
        UPDATE cv_entries
        SET title = ?2,
            company = ?3,
            icon = ?4,
            job_description = ?5,
            contact_info = ?6,
            document_json = ?7,
            ats_report_json = ?8,
            updated_at = datetime('now')
        WHERE id = ?1
        "#,
    )
    .bind(id)
    .bind(title)
    .bind(company)
    .bind(icon)
    .bind(job_description)
    .bind(contact_info)
    .bind(document_json)
    .bind(ats_report_json)
    .execute(pool)
    .await?;

    if res.rows_affected() == 0 {
        return Ok(None);
    }

    get_cv_entry(pool, id).await
}

pub async fn delete_cv_entry(pool: &SqlitePool, id: &str) -> AppResult<bool> {
    let res = sqlx::query("DELETE FROM cv_entries WHERE id = ?1")
        .bind(id)
        .execute(pool)
        .await?;
    Ok(res.rows_affected() > 0)
}
