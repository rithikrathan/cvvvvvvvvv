use axum::{
    extract::{Path, Query, State},
    Json,
};
use serde::Deserialize;

use crate::{
    db,
    error::{AppError, AppResult},
    models::{CreateExtraRequest, CvDocument, ExtraEntry, ParseCvRequest},
    parser, AppState,
};

#[derive(Debug, Deserialize)]
pub struct ExtrasQuery {
    pub heading: Option<String>,
}

/// GET /api/cv — Retrieve the saved base CV document (or null if none saved yet).
pub async fn get_base_cv(State(state): State<AppState>) -> AppResult<Json<Option<CvDocument>>> {
    let doc = db::get_base_cv(&state.pool).await?;
    Ok(Json(doc))
}

/// POST /api/cv/save — Persist the active edited CvDocument directly as the base profile.
pub async fn save_base_cv(
    State(state): State<AppState>,
    Json(doc): Json<CvDocument>,
) -> AppResult<Json<CvDocument>> {
    let raw = serde_json::to_string_pretty(&doc)?;
    db::upsert_base_cv(&state.pool, &raw, &doc).await?;
    Ok(Json(doc))
}

/// POST /api/cv/parse — Parse raw `__`-delimited pure-text CV and save as base profile.
pub async fn parse_cv(
    State(state): State<AppState>,
    Json(req): Json<ParseCvRequest>,
) -> AppResult<Json<CvDocument>> {
    if req.raw_text.trim().is_empty() {
        return Err(AppError::BadRequest("raw_text cannot be empty".to_string()));
    }
    let doc = parser::parse_raw_cv(&req.raw_text)?;
    db::upsert_base_cv(&state.pool, &req.raw_text, &doc).await?;
    Ok(Json(doc))
}

/// GET /api/extras — List extra items, optionally filtered by heading.
pub async fn list_extras(
    State(state): State<AppState>,
    Query(query): Query<ExtrasQuery>,
) -> AppResult<Json<Vec<ExtraEntry>>> {
    let extras = db::list_extras(&state.pool, query.heading.as_deref()).await?;
    Ok(Json(extras))
}

/// POST /api/extras — Add a new extra item under a heading.
pub async fn create_extra(
    State(state): State<AppState>,
    Json(req): Json<CreateExtraRequest>,
) -> AppResult<Json<ExtraEntry>> {
    if req.heading.trim().is_empty() {
        return Err(AppError::BadRequest("heading cannot be empty".to_string()));
    }
    serde_json::from_str::<serde_json::Value>(&req.payload_json)
        .map_err(|e| AppError::BadRequest(format!("payload_json must be valid JSON: {e}")))?;

    let created = db::create_extra(&state.pool, &req).await?;
    Ok(Json(created))
}

/// DELETE /api/extras/:id — Remove an extra item by id.
pub async fn delete_extra(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let deleted = db::delete_extra(&state.pool, &id).await?;
    if !deleted {
        return Err(AppError::NotFound(format!("Extra '{id}' not found")));
    }
    Ok(Json(serde_json::json!({ "deleted": true, "id": id })))
}
