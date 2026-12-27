use axum::{
    extract::{Path, State},
    Json,
};

use crate::{
    ats, db,
    error::{AppError, AppResult},
    models::{
        AiEditRequest, AiEditResponse, AtsReport, AtsScoreRequest, ListModelsRequest,
        TailorRequest, TailorResponse, TailoredCvHistoryItem,
    },
    tailor, AppState,
};

/// POST /api/tailor — Run LLM tailoring pass against a JD and persist history.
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
        .ok_or_else(|| AppError::NotFound("No base CV found; save or parse one first".to_string()))?;
    let repos = db::list_github_repos(&state.pool).await?;
    let extras = db::list_extras(&state.pool, None).await?;
    let contributions = db::list_contributions(&state.pool, None).await?;

    let output = tailor::tailor_cv(
        &state.http,
        &state.config.llm,
        &base_cv,
        &repos,
        &extras,
        &contributions,
        &req,
    )
    .await?;

    let history_id = db::save_tailored_cv(
        &state.pool,
        &req.job_description,
        &output.cv,
        &output.ats_report,
        &output.provider_name,
        &output.model_name,
    )
    .await?;

    Ok(Json(TailorResponse {
        cv: output.cv,
        ats_report: output.ats_report,
        history_id,
        llm_provider: output.provider_name,
        llm_model: output.model_name,
    }))
}

/// POST /api/ai/edit — Preview-tab scoped (`section`) or global (`body`) AI editing with diffs.
pub async fn ai_edit(
    State(state): State<AppState>,
    Json(req): Json<AiEditRequest>,
) -> AppResult<Json<AiEditResponse>> {
    if req.instruction.trim().is_empty() {
        return Err(AppError::BadRequest(
            "instruction cannot be empty".to_string(),
        ));
    }

    let repos = if req.include_github {
        db::list_github_repos(&state.pool).await?
    } else {
        Vec::new()
    };
    let extras = if req.include_extras {
        db::list_extras(&state.pool, None).await?
    } else {
        Vec::new()
    };
    let contributions = if req.include_contributions {
        db::list_contributions(&state.pool, None).await?
    } else {
        Vec::new()
    };

    let output = tailor::ai_edit_cv(
        &state.http,
        &state.config.llm,
        &repos,
        &extras,
        &contributions,
        &req,
    )
    .await?;

    let mut created_vault_entries = Vec::with_capacity(output.vault_entries_to_create.len());
    for item in &output.vault_entries_to_create {
        created_vault_entries.push(db::create_contribution(&state.pool, item).await?);
    }

    Ok(Json(AiEditResponse {
        proposed_cv: output.proposed_cv,
        diffs: output.diffs,
        ats_report: output.ats_report,
        llm_provider: output.provider_name,
        llm_model: output.model_name,
        reply_mode: output.reply_mode,
        assistant_message: output.assistant_message,
        created_vault_entries,
        reasoning_content: output.reasoning_content,
    }))
}

/// POST /api/llm/models — Proxy the provider model list for Settings autocomplete.
pub async fn list_llm_models(
    State(state): State<AppState>,
    Json(req): Json<ListModelsRequest>,
) -> AppResult<Json<Vec<String>>> {
    let models = tailor::list_llm_models(&state.http, &req).await?;
    Ok(Json(models))
}

/// GET /api/tailor/history — List recent tailored CV runs from SQLite.
pub async fn list_history(
    State(state): State<AppState>,
) -> AppResult<Json<Vec<TailoredCvHistoryItem>>> {
    let items = db::list_tailored_cvs(&state.pool, 25).await?;
    Ok(Json(items))
}

/// DELETE /api/tailor/history/{id} — Remove a saved tailored CV history entry.
pub async fn delete_history(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let deleted = db::delete_tailored_cv(&state.pool, &id).await?;
    if !deleted {
        return Err(AppError::NotFound(format!("History entry '{id}' not found")));
    }
    Ok(Json(serde_json::json!({ "deleted": true, "id": id })))
}

/// POST /api/ats/score — Pure Rust deterministic ATS scoring without any LLM call.
pub async fn score_ats(Json(req): Json<AtsScoreRequest>) -> AppResult<Json<AtsReport>> {
    let report = ats::score_cv(&req.cv, &req.job_description);
    Ok(Json(report))
}
