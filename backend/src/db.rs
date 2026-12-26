use sqlx::{sqlite::SqlitePoolOptions, Row, SqlitePool};
use uuid::Uuid;

use crate::{
    error::{AppError, AppResult},
    models::{CachedGithubRepo, CreateExtraRequest, CvDocument, ExtraEntry},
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

    rows.into_iter()
        .map(|row| {
            let languages_json: String = row.get("languages_json");
            let topics_json: String = row.get("topics_json");
            Ok(CachedGithubRepo {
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
            })
        })
        .collect()
}
