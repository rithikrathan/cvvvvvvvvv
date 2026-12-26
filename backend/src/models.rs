use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// Origin of an item inside a CV document so hallucination checks and UI badges stay explicit.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum DataSource {
    Base,
    Github,
    Extra,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[ts(export)]
pub struct LinkItem {
    pub label: String,
    pub display: String,
    pub url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[ts(export)]
pub struct Header {
    pub full_name: String,
    /// Short credential displayed next to the name on the underlined header (e.g., "B.tech (CSE)").
    pub degree_tag: Option<String>,
    pub location: Option<String>,
    pub email: Option<String>,
    pub phone: Option<String>,
    pub links: Vec<LinkItem>,
}

/// Core single-column CV contract locked 1:1 to Rithik Rathan's uploaded resume layout:
/// Header -> ABOUT ME -> CERTIFICATIONS -> SKILLS -> PROJECTS -> EDUCATION
/// -> EXPERIENCE / INTERNSHIPS -> LANGUAGES KNOWN (+ optional extra_sections).
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[ts(export)]
pub struct CvDocument {
    pub header: Header,
    /// Rendered under `ABOUT ME`.
    pub summary: Option<String>,
    /// Rendered under `CERTIFICATIONS`.
    pub certifications: Vec<CertificationItem>,
    /// Rendered under `SKILLS`.
    pub skills: Vec<SkillGroup>,
    /// Rendered under `PROJECTS`.
    pub projects: Vec<ProjectItem>,
    /// Rendered under `EDUCATION`.
    pub education: Vec<EducationItem>,
    /// Rendered under `EXPERIENCE / INTERNSHIPS`.
    pub experience: Vec<ExperienceItem>,
    /// Rendered under `LANGUAGES KNOWN` (2-column list).
    pub languages_known: Vec<SpokenLanguageItem>,
    /// Additional fixed headings (e.g., `OTHER NOTABLE CONTRIBUTIONS`).
    pub extra_sections: Vec<CustomSection>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[ts(export)]
pub struct CertificationItem {
    pub id: String,
    /// Issuer/prefix shown in bold (e.g., "NPTEL").
    pub issuer: String,
    /// Comma-separated or individual certification names.
    pub items: Vec<String>,
    pub source: DataSource,
    pub included: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[ts(export)]
pub struct SkillGroup {
    pub id: String,
    pub category: String,
    pub items: Vec<String>,
    pub included: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[ts(export)]
pub struct ProjectItem {
    pub id: String,
    pub name: String,
    /// Optional concise role/domain tag (e.g., "Backend", "AI", "Robotics").
    pub tag: Option<String>,
    pub url: Option<String>,
    pub description: String,
    pub tech_stack: Vec<String>,
    /// Optional expanded bullets when tailoring for specific JDs.
    pub bullets: Vec<String>,
    pub source: DataSource,
    pub included: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[ts(export)]
pub struct EducationItem {
    pub id: String,
    pub institution: String,
    pub degree: String,
    pub location: Option<String>,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
    pub note: Option<String>,
    pub highlights: Vec<String>,
    pub included: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[ts(export)]
pub struct ExperienceItem {
    pub id: String,
    pub company: String,
    pub role: String,
    pub location: Option<String>,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
    pub bullets: Vec<String>,
    pub source: DataSource,
    pub included: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[ts(export)]
pub struct SpokenLanguageItem {
    pub id: String,
    pub name: String,
    pub proficiency: Option<String>,
    pub included: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[ts(export)]
pub struct CustomSectionItem {
    pub id: String,
    pub title: String,
    pub subtitle: Option<String>,
    pub date: Option<String>,
    pub url: Option<String>,
    pub details: Vec<String>,
    pub source: DataSource,
    pub included: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[ts(export)]
pub struct CustomSection {
    pub id: String,
    pub heading: String,
    pub items: Vec<CustomSectionItem>,
    pub included: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[ts(export)]
pub struct BulletWarning {
    pub section: String,
    pub item_id: String,
    pub item_title: String,
    pub bullet_index: usize,
    pub word_count: usize,
    pub max_words: usize,
    pub preview: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[ts(export)]
pub struct AtsReport {
    pub match_percentage: f32,
    pub matched_keywords: Vec<String>,
    pub missing_keywords: Vec<String>,
    pub word_count: usize,
    pub word_budget: usize,
    pub over_word_budget: bool,
    pub bullet_length_warnings: Vec<BulletWarning>,
    pub unverified_additions: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct ExtraEntry {
    pub id: String,
    pub heading: String,
    pub payload_json: String,
    pub enabled: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct CachedGithubRepo {
    pub id: String,
    pub username: String,
    pub name: String,
    pub full_name: String,
    pub html_url: String,
    pub description: Option<String>,
    pub language: Option<String>,
    pub languages: Vec<String>,
    pub topics: Vec<String>,
    pub stars: i64,
    pub readme_excerpt: Option<String>,
    pub eligible: bool,
    pub pushed_at: Option<String>,
    pub fetched_at: String,
}

// --- API Request / Response Payloads ---

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct ParseCvRequest {
    pub raw_text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct CreateExtraRequest {
    pub heading: String,
    pub payload_json: String,
    pub enabled: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct GithubSyncRequest {
    pub username: String,
    pub force_refresh: Option<bool>,
}

/// Optional per-request LLM override supplied by an end-user from the Settings page
/// (so others can bring their own NVIDIA NIM / Gemini API key without editing server `.env`).
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct LlmOverride {
    /// "nvidia_nim" | "gemini" | "openai_compatible"
    pub provider: String,
    pub api_key: Option<String>,
    pub base_url: Option<String>,
    pub model: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct UpdateRepoEligibilityRequest {
    pub eligible: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct TailoredCvHistoryItem {
    pub id: String,
    pub job_title: Option<String>,
    pub company: Option<String>,
    pub job_description: String,
    pub document: CvDocument,
    pub ats_report: AtsReport,
    pub llm_provider: Option<String>,
    pub llm_model: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct TailorRequest {
    pub job_description: String,
    pub selected_repo_ids: Vec<String>,
    pub max_projects: Option<usize>,
    pub llm_override: Option<LlmOverride>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct TailorResponse {
    pub cv: CvDocument,
    pub ats_report: AtsReport,
    pub history_id: String,
    pub llm_provider: String,
    pub llm_model: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct AtsScoreRequest {
    pub cv: CvDocument,
    pub job_description: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct HealthResponse {
    pub status: String,
    pub llm_provider: String,
    pub llm_model: String,
    pub llm_configured: bool,
}
