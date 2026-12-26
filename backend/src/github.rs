use sqlx::SqlitePool;

use crate::{
    error::{AppError, AppResult},
    models::CachedGithubRepo,
};

/// Phase 2: Fetches public non-fork repos, languages, topics, and capped (~1,500 chars) README.md
/// from GitHub REST API and caches them in SQLite with a 24-hour TTL.
pub async fn sync_user_repos(
    _pool: &SqlitePool,
    _client: &reqwest::Client,
    _github_token: Option<&str>,
    _username: &str,
    _force_refresh: bool,
) -> AppResult<Vec<CachedGithubRepo>> {
    Err(AppError::NotImplemented(
        "GitHub repo sync will be implemented in Phase 2".to_string(),
    ))
}
