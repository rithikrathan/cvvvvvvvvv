use axum::{extract::State, Json};

use crate::{
    ats, db,
    error::{AppError, AppResult},
    models::{AtsReport, AtsScoreRequest, TailorRequest, TailorResponse},
    tailor, AppState,
};

/// POST /api/tailor — Run LLM tailoring pass (Phase 3) against a job description.
pub async fn tailor_cv(
    State(state): State<AppState>,
    Json(req): Json<TailorRequest>,
) -> AppResult<Json<TailorResponse>> {
    if req.job_description.trim().is_empty() {
        return Err(AppError::BadRequest(
            "job_description cannot be empty".to_string(),
        ));
    }

    let base_cv = db::get_base_cv(&state.pool)
        .await?
        .ok_or_else(|| AppError::NotFound("No base CV found; parse one first".to_string()))?;
    let repos = db::list_github_repos(&state.pool).await?;
    let extras = db::list_extras(&state.pool, None).await?;

    let response = tailor::tailor_cv(
        &state.http,
        &state.config.llm,
        &base_cv,
        &repos,
        &extras,
        &req,
    )
    .await?;

    Ok(Json(response))
}

/// POST /api/ats/score — Pure Rust deterministic ATS scoring without any LLM call.
pub async fn score_ats(Json(req): Json<AtsScoreRequest>) -> AppResult<Json<AtsReport>> {
    let report = ats::score_cv(&req.cv, &req.job_description);
    Ok(Json(report))
}
