use crate::{
    config::LlmConfig,
    error::{AppError, AppResult},
    models::{CachedGithubRepo, CvDocument, ExtraEntry, TailorRequest, TailorResponse},
};

/// Phase 3: Anti-noise JD tailoring pipeline:
/// 1. Pre-filter cached GitHub repos & extras via token overlap (top 8-10 candidates).
/// 2. Generate JSON Schema from `CvDocument` using `schemars::schema_for!`.
/// 3. Call configured LLM provider (`Gemini`, `NvidiaNim`, or `OpenAiCompatible`).
/// 4. Post-validate hard caps (projects, bullets, word count) and hallucination check.
pub async fn tailor_cv(
    _client: &reqwest::Client,
    _llm: &LlmConfig,
    _base_cv: &CvDocument,
    _repos: &[CachedGithubRepo],
    _extras: &[ExtraEntry],
    _req: &TailorRequest,
) -> AppResult<TailorResponse> {
    Err(AppError::NotImplemented(
        "LLM tailoring pipeline will be implemented in Phase 3".to_string(),
    ))
}

/// Helper verifying `schemars` generates valid strict JSON Schema for `CvDocument`.
#[allow(dead_code)]
pub fn cv_json_schema() -> serde_json::Value {
    let schema = schemars::schema_for!(CvDocument);
    serde_json::to_value(schema).expect("CvDocument schema should serialize")
}
