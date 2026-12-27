use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// Origin of an entry inside a CV document so hallucination checks and UI badges stay explicit.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum DataSource {
    Base,
    Github,
    Extra,
    Contribution,
    Ai,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[ts(export)]
pub struct LinkItem {
    pub label: String,
    pub display: String,
    pub url: String,
}

/// Fixed & anchored contact header. Fully editable by the user, NEVER mutated by AI.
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

// =========================================================================
// v2 Hybrid Recursive Tree Model
// =========================================================================

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum SectionKind {
    About,
    Certifications,
    Skills,
    Projects,
    Education,
    Experience,
    Languages,
    Contributions,
    Custom,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum DisplayStyle {
    Paragraph,
    BulletList,
    TwoColumnList,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[ts(export)]
pub struct SectionLayout {
    pub display: DisplayStyle,
    /// 1 or 2 balanced columns (folds long lists into halves so 2 entries fit per line).
    pub columns: u8,
    /// Forces an explicit manual page break before this section in multi-page exports.
    pub page_break_before: bool,
}

impl Default for SectionLayout {
    fn default() -> Self {
        Self {
            display: DisplayStyle::BulletList,
            columns: 1,
            page_break_before: false,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum NodeKind {
    Entry,
    Group,
    Project,
    Role,
    Education,
    Cert,
    Language,
    Bullet,
    Detail,
}

/// Optional typed metadata carried by any node in the hybrid tree.
#[derive(Debug, Clone, Default, Serialize, Deserialize, JsonSchema, TS)]
#[ts(export)]
pub struct NodeMeta {
    #[serde(default)]
    pub tag: Option<String>,
    #[serde(default)]
    pub subtitle: Option<String>,
    #[serde(default)]
    pub location: Option<String>,
    #[serde(default)]
    pub start_date: Option<String>,
    #[serde(default)]
    pub end_date: Option<String>,
    #[serde(default)]
    pub note: Option<String>,
    #[serde(default)]
    pub url: Option<String>,
    #[serde(default)]
    pub proficiency: Option<String>,
    #[serde(default)]
    pub tech_stack: Vec<String>,
}

/// Recursive CV tree node (max UI/validation depth = 3 below each section:
/// Entry -> Sub-bullet -> Detail).
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[ts(export)]
pub struct CvNode {
    pub id: String,
    pub kind: NodeKind,
    #[serde(default)]
    pub label: Option<String>,
    /// Inline Markdown (**bold**, *italic*, `code`, [label](url)).
    #[serde(default)]
    pub text: String,
    #[serde(default)]
    pub meta: NodeMeta,
    pub source: DataSource,
    pub included: bool,
    #[serde(default)]
    pub page_break_before: bool,
    #[serde(default)]
    pub children: Vec<CvNode>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[ts(export)]
pub struct CvSection {
    pub id: String,
    pub heading: String,
    pub kind: SectionKind,
    #[serde(default)]
    pub layout: SectionLayout,
    pub included: bool,
    #[serde(default)]
    pub nodes: Vec<CvNode>,
}

/// Unified v2 CV contract: fixed `header` + ordered recursive `sections`.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[ts(export)]
pub struct CvDocument {
    pub schema_version: u32,
    pub header: Header,
    pub sections: Vec<CvSection>,
}

// =========================================================================
// Legacy v1 structs kept strictly for lossless v1 -> v2 deserialization
// =========================================================================

#[derive(Debug, Clone, Deserialize)]
pub struct LegacyCvDocumentV1 {
    pub header: Header,
    #[serde(default)]
    pub summary: Option<String>,
    #[serde(default)]
    pub certifications: Vec<LegacyCertV1>,
    #[serde(default)]
    pub skills: Vec<LegacySkillGroupV1>,
    #[serde(default)]
    pub projects: Vec<LegacyProjectV1>,
    #[serde(default)]
    pub education: Vec<LegacyEducationV1>,
    #[serde(default)]
    pub experience: Vec<LegacyExperienceV1>,
    #[serde(default)]
    pub languages_known: Vec<LegacyLanguageV1>,
    #[serde(default)]
    pub extra_sections: Vec<LegacyCustomSectionV1>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct LegacyCertV1 {
    pub id: String,
    pub issuer: String,
    #[serde(default)]
    pub items: Vec<String>,
    pub source: DataSource,
    pub included: bool,
}

#[derive(Debug, Clone, Deserialize)]
pub struct LegacySkillGroupV1 {
    pub id: String,
    pub category: String,
    #[serde(default)]
    pub items: Vec<String>,
    pub included: bool,
}

#[derive(Debug, Clone, Deserialize)]
pub struct LegacyProjectV1 {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub tag: Option<String>,
    #[serde(default)]
    pub url: Option<String>,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub tech_stack: Vec<String>,
    #[serde(default)]
    pub bullets: Vec<String>,
    pub source: DataSource,
    pub included: bool,
}

#[derive(Debug, Clone, Deserialize)]
pub struct LegacyEducationV1 {
    pub id: String,
    pub institution: String,
    pub degree: String,
    #[serde(default)]
    pub location: Option<String>,
    #[serde(default)]
    pub start_date: Option<String>,
    #[serde(default)]
    pub end_date: Option<String>,
    #[serde(default)]
    pub note: Option<String>,
    #[serde(default)]
    pub highlights: Vec<String>,
    pub included: bool,
}

#[derive(Debug, Clone, Deserialize)]
pub struct LegacyExperienceV1 {
    pub id: String,
    pub company: String,
    pub role: String,
    #[serde(default)]
    pub location: Option<String>,
    #[serde(default)]
    pub start_date: Option<String>,
    #[serde(default)]
    pub end_date: Option<String>,
    #[serde(default)]
    pub bullets: Vec<String>,
    pub source: DataSource,
    pub included: bool,
}

#[derive(Debug, Clone, Deserialize)]
pub struct LegacyLanguageV1 {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub proficiency: Option<String>,
    pub included: bool,
}

#[derive(Debug, Clone, Deserialize)]
pub struct LegacyCustomSectionItemV1 {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub subtitle: Option<String>,
    #[serde(default)]
    pub date: Option<String>,
    #[serde(default)]
    pub url: Option<String>,
    #[serde(default)]
    pub details: Vec<String>,
    pub source: DataSource,
    pub included: bool,
}

#[derive(Debug, Clone, Deserialize)]
pub struct LegacyCustomSectionV1 {
    pub id: String,
    pub heading: String,
    #[serde(default)]
    pub items: Vec<LegacyCustomSectionItemV1>,
    pub included: bool,
}

impl From<LegacyCvDocumentV1> for CvDocument {
    fn from(v1: LegacyCvDocumentV1) -> Self {
        let mut sections = Vec::new();

        if let Some(summary) = v1.summary {
            sections.push(CvSection {
                id: "sec-about".to_string(),
                heading: "ABOUT ME".to_string(),
                kind: SectionKind::About,
                layout: SectionLayout {
                    display: DisplayStyle::Paragraph,
                    columns: 1,
                    page_break_before: false,
                },
                included: !summary.trim().is_empty(),
                nodes: vec![CvNode {
                    id: "node-about".to_string(),
                    kind: NodeKind::Entry,
                    label: None,
                    text: summary,
                    meta: NodeMeta::default(),
                    source: DataSource::Base,
                    included: true,
                    page_break_before: false,
                    children: Vec::new(),
                }],
            });
        }

        sections.push(CvSection {
            id: "sec-certifications".to_string(),
            heading: "CERTIFICATIONS".to_string(),
            kind: SectionKind::Certifications,
            layout: SectionLayout::default(),
            included: true,
            nodes: v1
                .certifications
                .into_iter()
                .map(|c| CvNode {
                    id: c.id,
                    kind: NodeKind::Cert,
                    label: Some(c.issuer),
                    text: c.items.join(", "),
                    meta: NodeMeta::default(),
                    source: c.source,
                    included: c.included,
                    page_break_before: false,
                    children: Vec::new(),
                })
                .collect(),
        });

        sections.push(CvSection {
            id: "sec-skills".to_string(),
            heading: "SKILLS".to_string(),
            kind: SectionKind::Skills,
            layout: SectionLayout::default(),
            included: true,
            nodes: v1
                .skills
                .into_iter()
                .map(|g| CvNode {
                    id: g.id,
                    kind: NodeKind::Group,
                    label: Some(g.category),
                    text: g.items.join(", "),
                    meta: NodeMeta::default(),
                    source: DataSource::Base,
                    included: g.included,
                    page_break_before: false,
                    children: Vec::new(),
                })
                .collect(),
        });

        sections.push(CvSection {
            id: "sec-projects".to_string(),
            heading: "PROJECTS".to_string(),
            kind: SectionKind::Projects,
            layout: SectionLayout::default(),
            included: true,
            nodes: v1
                .projects
                .into_iter()
                .map(|p| {
                    let children = p
                        .bullets
                        .into_iter()
                        .enumerate()
                        .map(|(i, b)| CvNode {
                            id: format!("{}-b{i}", p.id),
                            kind: NodeKind::Bullet,
                            label: None,
                            text: b,
                            meta: NodeMeta::default(),
                            source: p.source.clone(),
                            included: true,
                            page_break_before: false,
                            children: Vec::new(),
                        })
                        .collect();
                    CvNode {
                        id: p.id,
                        kind: NodeKind::Project,
                        label: Some(p.name),
                        text: p.description,
                        meta: NodeMeta {
                            tag: p.tag,
                            url: p.url,
                            tech_stack: p.tech_stack,
                            ..NodeMeta::default()
                        },
                        source: p.source,
                        included: p.included,
                        page_break_before: false,
                        children,
                    }
                })
                .collect(),
        });

        sections.push(CvSection {
            id: "sec-education".to_string(),
            heading: "EDUCATION".to_string(),
            kind: SectionKind::Education,
            layout: SectionLayout::default(),
            included: true,
            nodes: v1
                .education
                .into_iter()
                .map(|e| {
                    let children = e
                        .highlights
                        .into_iter()
                        .enumerate()
                        .map(|(i, h)| CvNode {
                            id: format!("{}-h{i}", e.id),
                            kind: NodeKind::Bullet,
                            label: None,
                            text: h,
                            meta: NodeMeta::default(),
                            source: DataSource::Base,
                            included: true,
                            page_break_before: false,
                            children: Vec::new(),
                        })
                        .collect();
                    CvNode {
                        id: e.id,
                        kind: NodeKind::Education,
                        label: Some(e.institution),
                        text: e.degree,
                        meta: NodeMeta {
                            location: e.location,
                            start_date: e.start_date,
                            end_date: e.end_date,
                            note: e.note,
                            ..NodeMeta::default()
                        },
                        source: DataSource::Base,
                        included: e.included,
                        page_break_before: false,
                        children,
                    }
                })
                .collect(),
        });

        sections.push(CvSection {
            id: "sec-experience".to_string(),
            heading: "EXPERIENCE / INTERNSHIPS".to_string(),
            kind: SectionKind::Experience,
            layout: SectionLayout::default(),
            included: true,
            nodes: v1
                .experience
                .into_iter()
                .map(|e| {
                    let children = e
                        .bullets
                        .into_iter()
                        .enumerate()
                        .map(|(i, b)| CvNode {
                            id: format!("{}-b{i}", e.id),
                            kind: NodeKind::Bullet,
                            label: None,
                            text: b,
                            meta: NodeMeta::default(),
                            source: e.source.clone(),
                            included: true,
                            page_break_before: false,
                            children: Vec::new(),
                        })
                        .collect();
                    CvNode {
                        id: e.id,
                        kind: NodeKind::Role,
                        label: Some(e.role),
                        text: e.company,
                        meta: NodeMeta {
                            location: e.location,
                            start_date: e.start_date,
                            end_date: e.end_date,
                            ..NodeMeta::default()
                        },
                        source: e.source,
                        included: e.included,
                        page_break_before: false,
                        children,
                    }
                })
                .collect(),
        });

        sections.push(CvSection {
            id: "sec-languages".to_string(),
            heading: "LANGUAGES KNOWN".to_string(),
            kind: SectionKind::Languages,
            layout: SectionLayout {
                display: DisplayStyle::TwoColumnList,
                columns: 2,
                page_break_before: false,
            },
            included: true,
            nodes: v1
                .languages_known
                .into_iter()
                .map(|l| CvNode {
                    id: l.id,
                    kind: NodeKind::Language,
                    label: Some(l.name),
                    text: String::new(),
                    meta: NodeMeta {
                        proficiency: l.proficiency,
                        ..NodeMeta::default()
                    },
                    source: DataSource::Base,
                    included: l.included,
                    page_break_before: false,
                    children: Vec::new(),
                })
                .collect(),
        });

        for sec in v1.extra_sections {
            sections.push(CvSection {
                id: sec.id,
                heading: sec.heading,
                kind: SectionKind::Custom,
                layout: SectionLayout::default(),
                included: sec.included,
                nodes: sec
                    .items
                    .into_iter()
                    .map(|it| {
                        let children = it
                            .details
                            .into_iter()
                            .enumerate()
                            .map(|(i, d)| CvNode {
                                id: format!("{}-d{i}", it.id),
                                kind: NodeKind::Detail,
                                label: None,
                                text: d,
                                meta: NodeMeta::default(),
                                source: it.source.clone(),
                                included: true,
                                page_break_before: false,
                                children: Vec::new(),
                            })
                            .collect();
                        CvNode {
                            id: it.id,
                            kind: NodeKind::Entry,
                            label: Some(it.title),
                            text: it.subtitle.unwrap_or_default(),
                            meta: NodeMeta {
                                start_date: it.date,
                                url: it.url,
                                ..NodeMeta::default()
                            },
                            source: it.source,
                            included: it.included,
                            page_break_before: false,
                            children,
                        }
                    })
                    .collect(),
            });
        }

        CvDocument {
            schema_version: 2,
            header: v1.header,
            sections,
        }
    }
}

/// Parses either a v2 `CvDocument` or a legacy v1 JSON string into a v2 `CvDocument`.
pub fn parse_cv_json_lossless(raw_json: &str) -> Result<CvDocument, serde_json::Error> {
    let val: serde_json::Value = serde_json::from_str(raw_json)?;
    if val.get("sections").is_some() {
        serde_json::from_value(val)
    } else {
        let v1: LegacyCvDocumentV1 = serde_json::from_value(val)?;
        Ok(v1.into())
    }
}

// =========================================================================
// Contributions / Evidence Vault
// =========================================================================

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[ts(export)]
pub struct ContributionEntry {
    pub id: String,
    pub title: String,
    /// e.g. "open_source" | "hardware" | "hackathon" | "research" | "leadership" | "community" | "writing" | "other"
    pub category: String,
    pub summary: String,
    pub highlights: Vec<String>,
    pub tags: Vec<String>,
    pub url: Option<String>,
    pub date: Option<String>,
    pub eligible: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct UpsertContributionRequest {
    pub title: String,
    pub category: String,
    pub summary: String,
    pub highlights: Vec<String>,
    pub tags: Vec<String>,
    pub url: Option<String>,
    pub date: Option<String>,
    pub eligible: Option<bool>,
}

// =========================================================================
// ATS Report, GitHub Cache & Extras
// =========================================================================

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

// =========================================================================
// API Request / Response Payloads
// =========================================================================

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

/// Optional per-request LLM override supplied by an end-user from the Settings page.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct LlmOverride {
    /// "nvidia_nim" | "gemini" | "openai_compatible"
    pub provider: String,
    pub api_key: Option<String>,
    pub base_url: Option<String>,
    pub model: Option<String>,
    #[serde(default)]
    pub max_tokens: Option<u32>,
    #[serde(default)]
    pub temperature: Option<f32>,
    #[serde(default)]
    pub reasoning_enabled: Option<bool>,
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

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum AiEditScope {
    Section,
    Body,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct AiEditRequest {
    pub cv: CvDocument,
    pub scope: AiEditScope,
    /// Required when `scope == Section`.
    pub target_section_id: Option<String>,
    pub instruction: String,
    pub job_description: Option<String>,
    pub include_github: bool,
    pub include_extras: bool,
    pub include_contributions: bool,
    pub selected_repo_ids: Vec<String>,
    pub llm_override: Option<LlmOverride>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct SectionDiffSummary {
    pub section_id: String,
    pub heading: String,
    /// "added" | "removed" | "modified" | "unchanged"
    pub change_kind: String,
    pub summary: String,
}

fn default_reply_mode() -> String {
    "edit".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct AiEditResponse {
    pub proposed_cv: CvDocument,
    pub diffs: Vec<SectionDiffSummary>,
    pub ats_report: AtsReport,
    pub llm_provider: String,
    pub llm_model: String,
    #[serde(default = "default_reply_mode")]
    pub reply_mode: String,
    #[serde(default)]
    pub assistant_message: Option<String>,
    #[serde(default)]
    pub created_vault_entries: Vec<ContributionEntry>,
    /// Provider reasoning/thinking text, when the model returned any.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reasoning_content: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct ListModelsRequest {
    pub provider: String,
    #[serde(default)]
    pub base_url: Option<String>,
    #[serde(default)]
    pub api_key: Option<String>,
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

// =========================================================================
// Flat JD / CV Entries
// =========================================================================

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct CvEntry {
    pub id: String,
    pub title: String,
    pub company: Option<String>,
    pub icon: String,
    pub job_description: String,
    pub contact_info: Option<String>,
    pub document: CvDocument,
    pub ats_report: Option<AtsReport>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct CreateCvEntryRequest {
    pub title: String,
    pub company: Option<String>,
    pub icon: Option<String>,
    pub job_description: Option<String>,
    pub contact_info: Option<String>,
    pub document: Option<CvDocument>,
    pub clone_from_base: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct UpdateCvEntryRequest {
    pub title: Option<String>,
    pub company: Option<String>,
    pub icon: Option<String>,
    pub job_description: Option<String>,
    pub contact_info: Option<String>,
    pub document: Option<CvDocument>,
    pub ats_report: Option<AtsReport>,
}
