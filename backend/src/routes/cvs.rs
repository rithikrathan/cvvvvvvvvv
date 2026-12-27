use axum::{
    extract::{Path, State},
    Json,
};

use crate::{
    ats, db,
    error::{AppError, AppResult},
    models::{CreateCvEntryRequest, CvDocument, CvEntry, Header, UpdateCvEntryRequest},
    AppState,
};

fn empty_cv_document() -> CvDocument {
    CvDocument {
        schema_version: 2,
        header: Header {
            full_name: String::new(),
            degree_tag: None,
            location: None,
            email: None,
            phone: None,
            links: Vec::new(),
        },
        sections: Vec::new(),
    }
}

/// GET /api/cvs — List all flat JD/CV entries ordered by most recently updated.
pub async fn list_cv_entries(State(state): State<AppState>) -> AppResult<Json<Vec<CvEntry>>> {
    let entries = db::list_cv_entries(&state.pool).await?;
    Ok(Json(entries))
}

/// GET /api/cvs/{id} — Fetch a single CV entry by id.
pub async fn get_cv_entry(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> AppResult<Json<CvEntry>> {
    let entry = db::get_cv_entry(&state.pool, &id)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("CV entry '{id}' not found")))?;
    Ok(Json(entry))
}

/// POST /api/cvs — Create a new CV entry, optionally cloning the saved Base CV.
pub async fn create_cv_entry(
    State(state): State<AppState>,
    Json(req): Json<CreateCvEntryRequest>,
) -> AppResult<Json<CvEntry>> {
    if req.title.trim().is_empty() {
        return Err(AppError::BadRequest("title cannot be empty".to_string()));
    }

    let document = match req.document.clone() {
        Some(doc) => doc,
        None if req.clone_from_base.unwrap_or(true) => db::get_base_cv(&state.pool)
            .await?
            .unwrap_or_else(empty_cv_document),
        None => empty_cv_document(),
    };

    let jd = req.job_description.as_deref().unwrap_or("");
    let ats_report = if jd.trim().is_empty() {
        None
    } else {
        Some(ats::score_cv(&document, jd))
    };

    let created = db::create_cv_entry(&state.pool, &req, &document, ats_report.as_ref()).await?;
    Ok(Json(created))
}

/// PUT /api/cvs/{id} — Update CV entry metadata, document, or ATS report.
pub async fn update_cv_entry(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(req): Json<UpdateCvEntryRequest>,
) -> AppResult<Json<CvEntry>> {
    if let Some(title) = &req.title {
        if title.trim().is_empty() {
            return Err(AppError::BadRequest("title cannot be empty".to_string()));
        }
    }

    let updated = db::update_cv_entry(&state.pool, &id, &req)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("CV entry '{id}' not found")))?;
    Ok(Json(updated))
}

/// DELETE /api/cvs/{id} — Delete a CV entry by id.
pub async fn delete_cv_entry(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let deleted = db::delete_cv_entry(&state.pool, &id).await?;
    if !deleted {
        return Err(AppError::NotFound(format!("CV entry '{id}' not found")));
    }
    Ok(Json(serde_json::json!({ "deleted": true, "id": id })))
}
