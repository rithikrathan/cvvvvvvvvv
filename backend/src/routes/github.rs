use axum::{
    extract::{Path, State},
    Json,
};

use crate::{
    db,
    error::{AppError, AppResult},
    github,
    models::{CachedGithubRepo, GithubSyncRequest, UpdateRepoEligibilityRequest},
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

/// PATCH /api/github/repos/{id}/eligible — Persist whether a cached repo is eligible for tailoring.
pub async fn update_repo_eligibility(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(req): Json<UpdateRepoEligibilityRequest>,
) -> AppResult<Json<CachedGithubRepo>> {
    let updated = db::set_github_repo_eligible(&state.pool, &id, req.eligible)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("GitHub repo '{id}' not found")))?;
    Ok(Json(updated))
}
