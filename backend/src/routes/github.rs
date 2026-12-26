use axum::{extract::State, Json};

use crate::{
    db,
    error::{AppError, AppResult},
    github,
    models::{CachedGithubRepo, GithubSyncRequest},
    AppState,
};

/// GET /api/github/repos — List cached GitHub repositories from SQLite.
pub async fn list_repos(State(state): State<AppState>) -> AppResult<Json<Vec<CachedGithubRepo>>> {
    let repos = db::list_github_repos(&state.pool).await?;
    Ok(Json(repos))
}

/// POST /api/github/sync — Sync public non-fork repos & README excerpts into SQLite cache.
pub async fn sync_repos(
    State(state): State<AppState>,
    Json(req): Json<GithubSyncRequest>,
) -> AppResult<Json<Vec<CachedGithubRepo>>> {
    let username = req.username.trim();
    if username.is_empty() {
        return Err(AppError::BadRequest("username cannot be empty".to_string()));
    }

    let repos = github::sync_user_repos(
        &state.pool,
        &state.http,
        state.config.github_token.as_deref(),
        username,
        req.force_refresh.unwrap_or(false),
    )
    .await?;

    Ok(Json(repos))
}
