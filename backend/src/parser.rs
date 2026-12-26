use crate::{
    error::{AppError, AppResult},
    models::CvDocument,
};

/// Phase 2: Pure-text CV parser splitting on `__` delimiters and fixed section headings.
pub fn parse_raw_cv(_raw_text: &str) -> AppResult<CvDocument> {
    Err(AppError::NotImplemented(
        "Pure-text `__` CV parser will be implemented in Phase 2 once CV headings are finalized"
            .to_string(),
    ))
}
