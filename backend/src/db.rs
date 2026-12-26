use sqlx::{sqlite::SqlitePoolOptions, Row, SqlitePool};
use uuid::Uuid;

use crate::{
    error::{AppError, AppResult},
    models::{
        AtsReport, CachedGithubRepo, CreateExtraRequest, CvDocument, ExtraEntry,
        TailoredCvHistoryItem,
    },
};

pub async fn init_pool(database_url: &str) -> AppResult<SqlitePool> {
    let pool = SqlitePoolOptions::new()
        .max_connections(5)
        .connect(database_url)
        .await?;

    sqlx::migrate!("./migrations")
        .run(&pool)
        .await
        .map_err(|e| AppError::Internal(e.into()))?;

    Ok(pool)
}

pub async fn get_base_cv(pool: &SqlitePool) -> AppResult<Option<CvDocument>> {
    let row = sqlx::query("SELECT document_json FROM base_cv WHERE id = 'default'")
        .fetch_optional(pool)
        .await?;

    match row {
        Some(row) => {
            let json: String = row.get("document_json");
            let doc: CvDocument = serde_json::from_str(&json)?;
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

/// Returns true if the user has cached GitHub repos fetched within the last 24 hours.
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

pub async fn upsert_github_repos(
    pool: &SqlitePool,
    repos: &[CachedGithubRepo],
) -> AppResult<()> {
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

pub async fn list_tailored_cvs(pool: &SqlitePool, limit: i64) -> AppResult<Vec<TailoredCvHistoryItem>> {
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
        let Ok(document) = serde_json::from_str::<CvDocument>(&doc_json) else {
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
