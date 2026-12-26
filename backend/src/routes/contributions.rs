use axum::{
    extract::{Path, Query, State},
    Json,
};
use serde::Deserialize;

use crate::{
    db,
    error::{AppError, AppResult},
    models::{ContributionEntry, UpsertContributionRequest},
    AppState,
};

#[derive(Debug, Deserialize)]
pub struct ContributionQuery {
    pub category: Option<String>,
}

/// GET /api/contributions — List Contributions / Evidence Vault entries.
pub async fn list_contributions(
    State(state): State<AppState>,
    Query(query): Query<ContributionQuery>,
) -> AppResult<Json<Vec<ContributionEntry>>> {
    let items = db::list_contributions(&state.pool, query.category.as_deref()).await?;
    Ok(Json(items))
}

/// POST /api/contributions — Create a new Contribution Vault entry.
pub async fn create_contribution(
    State(state): State<AppState>,
    Json(req): Json<UpsertContributionRequest>,
) -> AppResult<Json<ContributionEntry>> {
    if req.title.trim().is_empty() {
        return Err(AppError::BadRequest("title cannot be empty".to_string()));
    }
    let created = db::create_contribution(&state.pool, &req).await?;
    Ok(Json(created))
}

/// PUT /api/contributions/{id} — Update an existing Contribution Vault entry.
pub async fn update_contribution(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(req): Json<UpsertContributionRequest>,
) -> AppResult<Json<ContributionEntry>> {
    if req.title.trim().is_empty() {
        return Err(AppError::BadRequest("title cannot be empty".to_string()));
    }
    let updated = db::update_contribution(&state.pool, &id, &req)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("Contribution '{id}' not found")))?;
    Ok(Json(updated))
}

/// DELETE /api/contributions/{id} — Delete a Contribution Vault entry.
pub async fn delete_contribution(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let deleted = db::delete_contribution(&state.pool, &id).await?;
    if !deleted {
        return Err(AppError::NotFound(format!("Contribution '{id}' not found")));
    }
    Ok(Json(serde_json::json!({ "deleted": true, "id": id })))
}
