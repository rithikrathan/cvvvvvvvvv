use std::collections::{HashMap, HashSet};

use reqwest::header::{AUTHORIZATION, CONTENT_TYPE};
use serde_json::{json, Value};

use crate::{
    ats,
    config::{LlmConfig, LlmProvider},
    error::{AppError, AppResult},
    models::{
        AiEditRequest, AiEditScope, AtsReport, CachedGithubRepo, ContributionEntry, CvDocument,
        CvNode, CvSection, DataSource, DisplayStyle, ExtraEntry, LlmOverride, NodeMeta,
        ListModelsRequest, SectionDiffSummary, SectionKind, TailorRequest,
        UpsertContributionRequest,
    },
};

const MAX_CANDIDATE_REPOS: usize = 10;
const MAX_CANDIDATE_EXTRAS: usize = 10;
const MAX_CANDIDATE_CONTRIBS: usize = 12;
const MAX_BULLETS_PER_NODE: usize = 3;
const MAX_TREE_DEPTH: usize = 3;
const DEFAULT_MAX_TOKENS: u32 = 4096;
const MIN_MAX_TOKENS: u32 = 512;
const MAX_MAX_TOKENS: u32 = 16384;
const DEFAULT_TEMPERATURE: f32 = 0.2;
const MIN_TEMPERATURE: f32 = 0.0;
const MAX_TEMPERATURE: f32 = 1.5;

const APP_HELP_DOC: &str = include_str!("help_doc.md");

/// Shared trigger->field table injected into every LLM prompt so small models
/// do not have to infer app behaviour from prose.
const LAYOUT_TRIGGERS: &str = r#"TRIGGERS (user words -> field change):
- "fit to 1 page" / "shorten" -> set included=false on lowest-priority entries/sections (never the header); restore with included=true when asked to lengthen.
- "2 columns" / "two columns" -> columns=2 AND display="two_column_list" TOGETHER. "1 column" -> columns=1 AND display="bullet_list".
- "page break before X" -> page_break_before=true on section X (or on node X for a single entry). "remove page break" -> false.
- "move X above/below Y" -> reorder the array so X sits at that position.
- "add a section/entry" -> create it with kind from: about, experience, projects, skills, education, certifications, contributions, languages, custom (sections) or entry, project, role, education, cert, language, bullet, detail, group (nodes).
- Layout/wording only: never edit the fixed header. Bullets <= 22 words, tree depth <= 3 (entry -> sub-bullet -> detail). Inline Markdown in text: **bold**, *italic*, `code`, [label](url).
- Set source accurately: "base" | "github" | "extra" | "contribution" | "ai".
"#;

/// Capability manifest for chat edits. The model returns patch ops instead of
/// regenerating the whole CV, which keeps output small and parseable for
/// low-reasoning models.
const CAPABILITY_MANIFEST: &str = r#"CAPABILITIES — output ONLY {"ops":[...]} JSON, no prose, no fences.
CHAT FIRST: if the user asks a question, wants details/a summary, or just wants to talk — and no CV change is needed — return {"ops":[],"assistant_message":"<answer>"} grounded ONLY in current_sections/target_section, job_description, and candidates. When you DO make changes you may also set "assistant_message" to briefly explain them.
Each op object has "op" plus the fields shown. Copy section_id/node_id EXACTLY from current_sections. Unknown ids are ignored, so never guess ids.
- {"op":"rewrite_node","section_id":"...","node_id":"...","text":"new wording","label":"optional rename"}
- {"op":"add_node","section_id":"...","node":{"kind":"bullet","label":"optional","text":"..."}} — only facts present in CV, candidates, or the user message. Never invent metrics, companies, degrees, links, or dates.
- {"op":"set_layout","section_id":"...","columns":2,"display":"two_column_list","page_break_before":false} — any subset of fields; columns/display must agree (see TRIGGERS).
- {"op":"set_included","section_id":"...","node_id":"optional","included":false}
- {"op":"set_page_break","section_id":"...","node_id":"optional","value":true}
- {"op":"move_section","section_id":"...","to_index":0} / {"op":"move_node","section_id":"...","node_id":"...","to_index":0}
- {"op":"rename_section","section_id":"...","heading":"New Heading"}
Prefer the smallest op that satisfies the instruction. Make no op when nothing should change.
EXAMPLE: {"ops":[{"op":"set_layout","section_id":"skills-1","columns":2,"display":"two_column_list"},{"op":"rewrite_node","section_id":"exp-1","node_id":"n7","text":"Built **Rust** services cutting p95 latency 40%"}]}
"#;

/// One LLM call result: visible text plus provider reasoning, when returned.
#[derive(Debug, Clone)]
pub struct LlmOutput {
    pub text: String,
    pub reasoning: Option<String>,
}

const MAX_REASONING_CHARS: usize = 12_000;
const MAX_DIAGNOSTIC_CHARS: usize = 12_000;

/// Keep the tail of a long string (most recent reasoning / failing output),
/// trimmed, capped at `max_chars` characters.
fn cap_tail_text(raw: &str, max_chars: usize) -> String {
    let trimmed = raw.trim();
    if trimmed.chars().count() <= max_chars {
        return trimmed.to_string();
    }
    trimmed.chars().rev().take(max_chars).collect::<String>().chars().rev().collect()
}

fn cap_reasoning(reasoning: Option<String>) -> Option<String> {
    reasoning
        .map(|r| cap_tail_text(&r, MAX_REASONING_CHARS))
        .filter(|r| !r.is_empty())
}

fn llm_parse_error(message: String, raw_text: &str) -> AppError {
    AppError::LlmParse {
        message,
        raw_response: cap_tail_text(raw_text, MAX_DIAGNOSTIC_CHARS),
    }
}


#[derive(Debug, Clone, Copy, PartialEq)]
pub struct LlmRequestOptions {
    pub max_tokens: u32,
    pub temperature: f32,
    pub reasoning_enabled: bool,
}

impl Default for LlmRequestOptions {
    fn default() -> Self {
        Self {
            max_tokens: DEFAULT_MAX_TOKENS,
            temperature: DEFAULT_TEMPERATURE,
            reasoning_enabled: false,
        }
    }
}

pub struct TailorOutput {
    pub cv: CvDocument,
    pub ats_report: AtsReport,
    pub provider_name: String,
    pub model_name: String,
}

pub struct AiEditOutput {
    pub proposed_cv: CvDocument,
    pub diffs: Vec<SectionDiffSummary>,
    pub ats_report: AtsReport,
    pub provider_name: String,
    pub model_name: String,
    pub reply_mode: String,
    pub assistant_message: Option<String>,
    pub vault_entries_to_create: Vec<UpsertContributionRequest>,
    pub reasoning_content: Option<String>,
}

/// Tailors the entire CV body under the fixed header against a target JD.
pub async fn tailor_cv(
    client: &reqwest::Client,
    server_llm: &LlmConfig,
    base_cv: &CvDocument,
    repos: &[CachedGithubRepo],
    extras: &[ExtraEntry],
    contributions: &[ContributionEntry],
    req: &TailorRequest,
) -> AppResult<TailorOutput> {
    let llm = resolve_llm_config(server_llm, req.llm_override.as_ref());
    let llm_options = resolve_llm_options(req.llm_override.as_ref());
    let provider_name = provider_label(&llm.provider).to_string();
    let api_key = require_api_key(&llm, &provider_name)?;

    let max_projects = req.max_projects.unwrap_or(3).clamp(1, 6);
    let candidate_repos = prefilter_repos(repos, &req.job_description, &req.selected_repo_ids);
    let candidate_extras = prefilter_extras(extras, &req.job_description);
    let candidate_contribs = prefilter_contributions(contributions, &req.job_description);

    let schema = serde_json::to_value(schemars::schema_for!(Vec<CvSection>))
        .expect("sections schema should serialize");
    let system_prompt = format!(
        r#"You are a strict, truthful resume tailoring engine operating ONLY on the `sections` array below the fixed header.
Return ONLY a JSON object with a single key `"sections"` conforming to this JSON Schema:
{schema}

Hard rules:
1. NEVER fabricate degrees, companies, metrics, projects, contributions, or skills not present in `base_cv`, `candidate_github_repos`, `candidate_extras`, or `candidate_contributions`.
2. Treat layout controls as first-class actions alongside wording edits. Reorder `sections`/`nodes` arrays for relevance and flow; add/rename/merge headings to match the JD.
{LAYOUT_TRIGGERS}
3. Keep at most {max_projects} included entries inside the `projects` section.
4. Keep tree nesting depth <= {MAX_TREE_DEPTH} (`entry -> sub-bullet -> detail`) and bullets <= 22 words.
5. Set `source` accurately (`"base"`, `"github"`, `"extra"`, `"contribution"`, or `"ai"`).
6. Do NOT include markdown fences or any text outside the JSON object."#
    );

    let user_prompt = serde_json::to_string_pretty(&json!({
        "max_included_projects": max_projects,
        "job_description": req.job_description,
        "current_sections": base_cv.sections,
        "candidate_github_repos": candidate_repos.iter().map(|r| slim_repo_value(r)).collect::<Vec<_>>(),
        "candidate_extras": candidate_extras.iter().map(|e| slim_extra_value(e)).collect::<Vec<_>>(),
        "candidate_contributions": candidate_contribs.iter().map(|c| slim_contribution_value(c)).collect::<Vec<_>>(),
    }))
    .unwrap_or_default();

    let output = invoke_llm(client, &llm, api_key, &system_prompt, &user_prompt, llm_options).await?;
    let raw_text = output.text;
    let mut new_sections = parse_sections_response(&raw_text)?;

    post_validate_sections(&mut new_sections, Some(max_projects));

    let tailored = CvDocument {
        schema_version: 2,
        header: base_cv.header.clone(),
        sections: new_sections,
    };

    let unverified =
        ats::find_unverified_additions(&tailored, base_cv, repos, extras, contributions);
    let ats_report = ats::score_cv_with_audit(&tailored, &req.job_description, unverified);

    Ok(TailorOutput {
        cv: tailored,
        ats_report,
        provider_name,
        model_name: llm.model,
    })
}

/// Scoped (`section`) or full-body (`body`) AI editing triggered from the Preview tab
/// or top-right global AI drawer. Always anchors `header` and returns structured diffs.
pub async fn ai_edit_cv(
    client: &reqwest::Client,
    server_llm: &LlmConfig,
    repos: &[CachedGithubRepo],
    extras: &[ExtraEntry],
    contributions: &[ContributionEntry],
    req: &AiEditRequest,
) -> AppResult<AiEditOutput> {
    let llm = resolve_llm_config(server_llm, req.llm_override.as_ref());
    let llm_options = resolve_llm_options(req.llm_override.as_ref());
    let provider_name = provider_label(&llm.provider).to_string();
    let api_key = require_api_key(&llm, &provider_name)?;

    if is_app_help_question(&req.instruction) {
        let help_system_prompt = format!(
            "You are the built-in CV Studio Help Assistant.\n\
             Answer the user's question clearly and concisely in plain text (short steps or bullets) \
             grounded ONLY in the CV Studio documentation below. Do NOT output JSON and do NOT invent UI features that are not documented.\n\n\
             {APP_HELP_DOC}"
        );
        let help_output = invoke_llm_text(
            client,
            &llm,
            api_key,
            &help_system_prompt,
            req.instruction.trim(),
            llm_options,
        )
        .await?;
        let answer = help_output.text;
        let help_reasoning = help_output.reasoning;
        let ats_report = ats::score_cv(&req.cv, req.job_description.as_deref().unwrap_or(""));
        return Ok(AiEditOutput {
            proposed_cv: req.cv.clone(),
            diffs: Vec::new(),
            ats_report,
            provider_name,
            model_name: llm.model,
            reply_mode: "help".to_string(),
            assistant_message: Some(answer),
            vault_entries_to_create: Vec::new(),
            reasoning_content: help_reasoning,
        });
    }

    if is_vault_add_request(&req.instruction) {
        let vault_system_prompt = r#"You extract new Vault contribution entries from a user's instruction for CV Studio.
Return ONLY a valid JSON object with this exact shape:
{
  "assistant_message": "short confirmation for the user",
  "entries": [
    {
      "title": "non-empty title",
      "category": "open_source" | "hardware" | "hackathon" | "research" | "leadership" | "community" | "writing" | "other",
      "summary": "one or two concise sentences",
      "highlights": ["concise fact or metric from the instruction"],
      "tags": ["lowercase tag"],
      "url": "https://... or null",
      "date": "date string or null",
      "eligible": true
    }
  ]
}

Hard rules:
1. Extract only entries explicitly stated by the user; never fabricate facts, metrics, links, or dates.
2. Use category "other" when none of the listed categories fits.
3. Set "eligible" to true unless the user explicitly says otherwise.
4. If the user asks to add multiple contributions, return one entry per item.
5. Output raw JSON only — no markdown fences or commentary."#;

        let vault_user_prompt = serde_json::to_string_pretty(&json!({
            "instruction": req.instruction,
            "existing_vault_contributions": contributions
                .iter()
                .map(|c| json!({ "title": c.title, "category": c.category }))
                .collect::<Vec<_>>(),
        }))
        .unwrap_or_default();

        let vault_output = invoke_llm(
            client,
            &llm,
            api_key,
            vault_system_prompt,
            &vault_user_prompt,
            llm_options,
        )
        .await?;
        let raw_text = vault_output.text;
        let vault_reasoning = vault_output.reasoning;
        let (assistant_message, vault_entries_to_create) =
            parse_vault_extraction_response(&raw_text)?;
        let fallback_message = if vault_entries_to_create.is_empty() {
            "I could not find a new Vault entry in that message. Try including a title and a short description."
                .to_string()
        } else {
            format!(
                "Added {} Vault {}.",
                vault_entries_to_create.len(),
                if vault_entries_to_create.len() == 1 {
                    "entry"
                } else {
                    "entries"
                }
            )
        };
        let ats_report = ats::score_cv(&req.cv, req.job_description.as_deref().unwrap_or(""));
        return Ok(AiEditOutput {
            proposed_cv: req.cv.clone(),
            diffs: Vec::new(),
            ats_report,
            provider_name,
            model_name: llm.model,
            reply_mode: "vault".to_string(),
            assistant_message: Some(assistant_message.unwrap_or(fallback_message)),
            vault_entries_to_create,
            reasoning_content: vault_reasoning,
        });
    }

    let query_text = format!(
        "{} {}",
        req.instruction,
        req.job_description.as_deref().unwrap_or("")
    );

    let candidate_repos = if req.include_github {
        prefilter_repos(repos, &query_text, &req.selected_repo_ids)
    } else {
        Vec::new()
    };
    let candidate_extras = if req.include_extras {
        prefilter_extras(extras, &query_text)
    } else {
        Vec::new()
    };
    let candidate_contribs = if req.include_contributions {
        prefilter_contributions(contributions, &query_text)
    } else {
        Vec::new()
    };

    let mut proposed_cv = req.cv.clone();

    let mut edit_reasoning: Option<String> = None;
    let mut chat_answer: Option<String> = None;
    let mut edit_explanation: Option<String> = None;

    match req.scope {
        AiEditScope::Section => {
            let target_id = req.target_section_id.as_deref().ok_or_else(|| {
                AppError::BadRequest("target_section_id is required for section scope".to_string())
            })?;
            let idx = req
                .cv
                .sections
                .iter()
                .position(|s| s.id == target_id)
                .ok_or_else(|| AppError::NotFound(format!("Section '{target_id}' not found")))?;
            let target_section = &req.cv.sections[idx];

            let system_prompt = format!(
                "You are a precise resume editor updating ONE single CV section.\n{CAPABILITY_MANIFEST}\nHard rule: every op section_id must be \"{target_id}\"."
            );

            let user_prompt = serde_json::to_string_pretty(&json!({
                "instruction": req.instruction,
                "job_description": req.job_description,
                "context_notes": ai_context_notes(req, candidate_repos.len(), candidate_extras.len(), candidate_contribs.len()),
                "target_section": slim_section_value(target_section),
                "candidate_github_repos": candidate_repos.iter().map(|r| slim_repo_value(r)).collect::<Vec<_>>(),
                "candidate_extras": candidate_extras.iter().map(|e| slim_extra_value(e)).collect::<Vec<_>>(),
                "candidate_contributions": candidate_contribs.iter().map(|c| slim_contribution_value(c)).collect::<Vec<_>>(),
            }))
            .unwrap_or_default();

            let (ops, message, reasoning) = invoke_ops_with_retry(
                client, &llm, api_key, &system_prompt, &user_prompt, llm_options,
            )
            .await?;
            edit_reasoning = reasoning;
            if ops.is_empty() {
                chat_answer = message;
            } else {
                edit_explanation = message;
                apply_ops(&mut proposed_cv, &ops)?;
            }
            if let Some(pos) = proposed_cv.sections.iter().position(|sec| sec.id == target_id) {
                let sec = &mut proposed_cv.sections[pos];
                clamp_section_layout(sec);
                clamp_node_depth(&mut sec.nodes, 0);
            }
        }
        AiEditScope::Body => {
            let system_prompt = format!(
                "You are a precise resume editor with full control over all sections UNDER the fixed header.\n{CAPABILITY_MANIFEST}"
            );

            let user_prompt = serde_json::to_string_pretty(&json!({
                "instruction": req.instruction,
                "job_description": req.job_description,
                "context_notes": ai_context_notes(req, candidate_repos.len(), candidate_extras.len(), candidate_contribs.len()),
                "current_sections": req.cv.sections.iter().map(slim_section_value).collect::<Vec<_>>(),
                "candidate_github_repos": candidate_repos.iter().map(|r| slim_repo_value(r)).collect::<Vec<_>>(),
                "candidate_extras": candidate_extras.iter().map(|e| slim_extra_value(e)).collect::<Vec<_>>(),
                "candidate_contributions": candidate_contribs.iter().map(|c| slim_contribution_value(c)).collect::<Vec<_>>(),
            }))
            .unwrap_or_default();

            let (ops, message, reasoning) = invoke_ops_with_retry(
                client, &llm, api_key, &system_prompt, &user_prompt, llm_options,
            )
            .await?;
            edit_reasoning = reasoning;
            if ops.is_empty() {
                chat_answer = message;
            } else {
                edit_explanation = message;
                apply_ops(&mut proposed_cv, &ops)?;
                post_validate_sections(&mut proposed_cv.sections, None);
            }
        }
    }

    if let Some(answer) = chat_answer {
        let ats_report = ats::score_cv(&req.cv, req.job_description.as_deref().unwrap_or(""));
        return Ok(AiEditOutput {
            proposed_cv: req.cv.clone(),
            diffs: Vec::new(),
            ats_report,
            provider_name: provider_name.clone(),
            model_name: llm.model.clone(),
            reply_mode: "help".to_string(),
            assistant_message: Some(answer),
            vault_entries_to_create: Vec::new(),
            reasoning_content: edit_reasoning,
        });
    }

    // Always anchor contact header to user's original header.
    proposed_cv.header = req.cv.header.clone();
    proposed_cv.schema_version = 2;

    let diffs = compute_section_diffs(&req.cv.sections, &proposed_cv.sections);
    let unverified =
        ats::find_unverified_additions(&proposed_cv, &req.cv, repos, extras, contributions);
    let ats_report = ats::score_cv_with_audit(
        &proposed_cv,
        req.job_description.as_deref().unwrap_or(""),
        unverified,
    );

    Ok(AiEditOutput {
        proposed_cv,
        diffs,
        ats_report,
        provider_name,
        model_name: llm.model,
        reply_mode: "edit".to_string(),
        assistant_message: edit_explanation,
        vault_entries_to_create: Vec::new(),
        reasoning_content: edit_reasoning,
    })
}

fn display_style_label(style: &DisplayStyle) -> &'static str {
    match style {
        DisplayStyle::Paragraph => "paragraph",
        DisplayStyle::BulletList => "bullet_list",
        DisplayStyle::TwoColumnList => "two_column_list",
    }
}

pub fn compute_section_diffs(before: &[CvSection], after: &[CvSection]) -> Vec<SectionDiffSummary> {
    let mut diffs = Vec::new();
    let before_ids: HashSet<&str> = before.iter().map(|s| s.id.as_str()).collect();
    let after_ids: HashSet<&str> = after.iter().map(|s| s.id.as_str()).collect();

    // Compare relative positions among shared sections so adding/removing neighbors does not mark others moved.
    let before_shared_pos: HashMap<&str, usize> = before
        .iter()
        .filter(|s| after_ids.contains(s.id.as_str()))
        .enumerate()
        .map(|(idx, s)| (s.id.as_str(), idx))
        .collect();
    let after_shared_pos: HashMap<&str, usize> = after
        .iter()
        .filter(|s| before_ids.contains(s.id.as_str()))
        .enumerate()
        .map(|(idx, s)| (s.id.as_str(), idx))
        .collect();

    for sec_after in after {
        if let Some(sec_before) = before.iter().find(|s| s.id == sec_after.id) {
            let moved = before_shared_pos.get(sec_after.id.as_str())
                != after_shared_pos.get(sec_after.id.as_str());
            let b_json = serde_json::to_string(sec_before).unwrap_or_default();
            let a_json = serde_json::to_string(sec_after).unwrap_or_default();
            if b_json == a_json && !moved {
                diffs.push(SectionDiffSummary {
                    section_id: sec_after.id.clone(),
                    heading: sec_after.heading.clone(),
                    change_kind: "unchanged".to_string(),
                    summary: "No changes".to_string(),
                });
            } else {
                let mut notes = Vec::new();
                if moved {
                    notes.push("moved".to_string());
                }
                if sec_before.heading != sec_after.heading {
                    notes.push(format!("renamed from {}", sec_before.heading));
                }
                if sec_before.layout.display != sec_after.layout.display {
                    notes.push(format!(
                        "display: {} → {}",
                        display_style_label(&sec_before.layout.display),
                        display_style_label(&sec_after.layout.display)
                    ));
                }
                if sec_before.layout.columns != sec_after.layout.columns {
                    notes.push(format!(
                        "{} col → {} col",
                        sec_before.layout.columns, sec_after.layout.columns
                    ));
                }
                if sec_before.layout.page_break_before != sec_after.layout.page_break_before {
                    notes.push(if sec_after.layout.page_break_before {
                        "added page break".to_string()
                    } else {
                        "removed page break".to_string()
                    });
                }
                if sec_before.included != sec_after.included {
                    notes.push(if sec_after.included {
                        "shown".to_string()
                    } else {
                        "hidden".to_string()
                    });
                }
                let node_delta = sec_after.nodes.len() as isize - sec_before.nodes.len() as isize;
                if node_delta > 0 {
                    notes.push(format!("+{node_delta} entries"));
                } else if node_delta < 0 {
                    notes.push(format!("{node_delta} entries"));
                }
                if notes.is_empty() {
                    notes.push("content updated".to_string());
                }
                diffs.push(SectionDiffSummary {
                    section_id: sec_after.id.clone(),
                    heading: sec_after.heading.clone(),
                    change_kind: "modified".to_string(),
                    summary: notes.join(" · "),
                });
            }
        } else {
            diffs.push(SectionDiffSummary {
                section_id: sec_after.id.clone(),
                heading: sec_after.heading.clone(),
                change_kind: "added".to_string(),
                summary: format!("New section ({} entries)", sec_after.nodes.len()),
            });
        }
    }

    for sec_before in before {
        if !after_ids.contains(sec_before.id.as_str()) {
            diffs.push(SectionDiffSummary {
                section_id: sec_before.id.clone(),
                heading: sec_before.heading.clone(),
                change_kind: "removed".to_string(),
                summary: "Section removed".to_string(),
            });
        }
    }

    diffs
}


// ---------------------------------------------------------------------------
// Slim prompt payloads + patch-op editing (small-model friendly)
// ---------------------------------------------------------------------------

fn slim_node_value(node: &CvNode) -> Value {
    let mut map = serde_json::Map::new();
    map.insert("id".into(), json!(node.id));
    map.insert("kind".into(), serde_json::to_value(&node.kind).unwrap_or_default());
    if let Some(label) = &node.label {
        if !label.is_empty() {
            map.insert("label".into(), json!(label));
        }
    }
    map.insert("text".into(), json!(node.text));
    map.insert("source".into(), serde_json::to_value(&node.source).unwrap_or_default());
    map.insert("included".into(), json!(node.included));
    if node.page_break_before {
        map.insert("page_break_before".into(), json!(true));
    }
    let meta = &node.meta;
    let mut meta_map = serde_json::Map::new();
    let mut put = |key: &str, val: &Option<String>| {
        if let Some(v) = val {
            if !v.is_empty() {
                meta_map.insert(key.into(), json!(v));
            }
        }
    };
    put("tag", &meta.tag);
    put("subtitle", &meta.subtitle);
    put("location", &meta.location);
    put("start_date", &meta.start_date);
    put("end_date", &meta.end_date);
    put("note", &meta.note);
    put("url", &meta.url);
    put("proficiency", &meta.proficiency);
    if !meta.tech_stack.is_empty() {
        meta_map.insert("tech_stack".into(), json!(meta.tech_stack));
    }
    if !meta_map.is_empty() {
        map.insert("meta".into(), Value::Object(meta_map));
    }
    if !node.children.is_empty() {
        map.insert(
            "children".into(),
            Value::Array(node.children.iter().map(slim_node_value).collect()),
        );
    }
    Value::Object(map)
}

fn slim_section_value(sec: &CvSection) -> Value {
    json!({
        "id": sec.id,
        "heading": sec.heading,
        "kind": serde_json::to_value(&sec.kind).unwrap_or_default(),
        "layout": {
            "display": serde_json::to_value(&sec.layout.display).unwrap_or_default(),
            "columns": sec.layout.columns,
            "page_break_before": sec.layout.page_break_before,
        },
        "included": sec.included,
        "nodes": sec.nodes.iter().map(slim_node_value).collect::<Vec<_>>(),
    })
}

fn slim_repo_value(repo: &CachedGithubRepo) -> Value {
    json!({
        "id": repo.id,
        "name": repo.name,
        "language": repo.language,
        "description": repo.description.as_deref().map(|d| crate::github::truncate_chars(d, 240)),
        "topics": repo.topics.iter().take(5).collect::<Vec<_>>(),
        "stars": repo.stars,
    })
}

fn slim_extra_value(extra: &ExtraEntry) -> Value {
    json!({
        "heading": extra.heading,
        "payload": crate::github::truncate_chars(&extra.payload_json, 600),
    })
}

fn slim_contribution_value(c: &ContributionEntry) -> Value {
    json!({
        "title": c.title,
        "category": c.category,
        "summary": crate::github::truncate_chars(&c.summary, 240),
        "highlights": c.highlights.iter().take(3).map(|h| crate::github::truncate_chars(h, 160)).collect::<Vec<_>>(),
        "tags": c.tags.iter().take(6).collect::<Vec<_>>(),
    })
}

fn ai_context_notes(req: &AiEditRequest, repos: usize, extras: usize, contribs: usize) -> String {
    let mut lines: Vec<String> = Vec::new();
    match req.scope {
        AiEditScope::Section => {
            let heading = req
                .target_section_id
                .as_deref()
                .and_then(|id| req.cv.sections.iter().find(|sec| sec.id == id))
                .map(|sec| sec.heading.clone())
                .unwrap_or_else(|| "target".to_string());
            lines.push(format!(
                "Scope: edit ONLY section '{heading}'. Other sections are not shown."
            ));
        }
        AiEditScope::Body => {
            lines.push("Scope: whole CV below the fixed header.".to_string());
        }
    }
    if req.job_description.as_deref().is_some_and(|jd| !jd.trim().is_empty()) {
        lines.push("job_description field is included when relevant to the instruction.".into());
    }
    lines.push(format!(
        "Candidates are pre-filtered for you: {repos} GitHub repos, {extras} extras, {contribs} Vault entries. @-mention tokens in the instruction are already resolved. Use facts only from CV, candidates, or the user message."
    ));
    lines.join("\n")
}

#[derive(Debug, Clone, Default, serde::Deserialize)]
struct RawOpsResponse {
    #[serde(default)]
    ops: Vec<RawOp>,
    #[serde(default)]
    assistant_message: Option<String>,
}

#[derive(Debug, Clone, Default, serde::Deserialize)]
struct RawOp {
    #[serde(default)]
    op: String,
    #[serde(default)]
    section_id: Option<String>,
    #[serde(default)]
    node_id: Option<String>,
    #[serde(default)]
    text: Option<String>,
    #[serde(default)]
    label: Option<String>,
    #[serde(default)]
    heading: Option<String>,
    #[serde(default)]
    included: Option<bool>,
    #[serde(default)]
    page_break_before: Option<bool>,
    #[serde(default)]
    value: Option<bool>,
    #[serde(default)]
    columns: Option<u8>,
    #[serde(default)]
    display: Option<String>,
    #[serde(default)]
    to_index: Option<usize>,
    #[serde(default)]
    node: Option<RawNewNode>,
}

#[derive(Debug, Clone, Default, serde::Deserialize)]
struct RawNewNode {
    #[serde(default)]
    kind: Option<String>,
    #[serde(default)]
    label: Option<String>,
    #[serde(default)]
    text: Option<String>,
}

fn parse_ops_response(raw_text: &str) -> AppResult<(Vec<RawOp>, Option<String>)> {
    let slice = extract_json_object(raw_text).ok_or_else(|| {
        llm_parse_error(
            "LLM did not return a valid JSON object".to_string(),
            raw_text,
        )
    })?;
    let parsed: RawOpsResponse = serde_json::from_str(slice).map_err(|e| {
        llm_parse_error(format!("Invalid JSON from LLM: {e}"), raw_text)
    })?;
    let message = parsed
        .assistant_message
        .map(|m| m.trim().to_string())
        .filter(|m| !m.is_empty());
    Ok((parsed.ops, message))
}

/// Invoke the LLM for a patch-ops reply, retrying once with the parse error
/// fed back when the first reply is not valid ops JSON.
async fn invoke_ops_with_retry(
    client: &reqwest::Client,
    llm: &LlmConfig,
    api_key: &str,
    system_prompt: &str,
    user_prompt: &str,
    options: LlmRequestOptions,
) -> AppResult<(Vec<RawOp>, Option<String>, Option<String>)> {
    let mut current_system = system_prompt.to_string();
    for attempt in 0..2 {
        let out = invoke_llm(client, llm, api_key, &current_system, user_prompt, options).await?;
        let correction = |current_system: &mut String, note: String| {
            *current_system = format!(
                "{system_prompt}\nCORRECTION: {note} Reply with JSON only: {{\"ops\":[...]}} plus optional \"assistant_message\" field."
            );
        };
        match parse_ops_response(&out.text) {
            Ok((ops, message)) => {
                if ops.is_empty() && message.is_none() {
                    if attempt == 1 {
                        return Err(AppError::BadRequest(
                            "LLM returned no changes and no message".to_string(),
                        ));
                    }
                    correction(
                        &mut current_system,
                        "previous reply had empty ops and no assistant_message.".to_string(),
                    );
                    continue;
                }
                return Ok((ops, message, cap_reasoning(out.reasoning)));
            }
            Err(e) => {
                if attempt == 1 {
                    return Err(e);
                }
                correction(
                    &mut current_system,
                    format!("previous reply was invalid ({e})."),
                );
            }
        }
    }
    unreachable!("retry loop always returns")
}

fn find_node_mut<'a>(nodes: &'a mut [CvNode], node_id: &str) -> Option<&'a mut CvNode> {
    for node in nodes.iter_mut() {
        if node.id == node_id {
            return Some(node);
        }
        if let Some(found) = find_node_mut(&mut node.children, node_id) {
            return Some(found);
        }
    }
    None
}

fn node_id_exists(nodes: &[CvNode], node_id: &str) -> bool {
    nodes.iter().any(|n| n.id == node_id || node_id_exists(&n.children, node_id))
}

fn parse_node_kind(raw: Option<&str>) -> crate::models::NodeKind {
    use crate::models::NodeKind;
    match raw.unwrap_or_default().trim().to_lowercase().as_str() {
        "group" => NodeKind::Group,
        "project" => NodeKind::Project,
        "role" => NodeKind::Role,
        "education" => NodeKind::Education,
        "cert" => NodeKind::Cert,
        "language" => NodeKind::Language,
        "bullet" => NodeKind::Bullet,
        "detail" => NodeKind::Detail,
        _ => NodeKind::Entry,
    }
}

fn parse_display(raw: Option<&str>) -> Option<DisplayStyle> {
    match raw?.trim().to_lowercase().as_str() {
        "paragraph" => Some(DisplayStyle::Paragraph),
        "bullet_list" => Some(DisplayStyle::BulletList),
        "two_column_list" => Some(DisplayStyle::TwoColumnList),
        _ => None,
    }
}

/// Apply patch ops to `cv`. Unknown ops/ids are skipped; an error is returned
/// only when no op could be applied at all.
fn apply_ops(cv: &mut CvDocument, ops: &[RawOp]) -> AppResult<usize> {
    let mut applied = 0usize;
    let mut added_nodes = 0usize;

    for op in ops {
        let section_idx = op
            .section_id
            .as_deref()
            .and_then(|sid| cv.sections.iter().position(|sec| sec.id == sid));

        match op.op.trim().to_lowercase().as_str() {
            "rewrite_node" => {
                let Some(node_id) = op.node_id.as_deref() else { continue };
                let target = match section_idx {
                    Some(idx) => find_node_mut(&mut cv.sections[idx].nodes, node_id),
                    None => cv
                        .sections
                        .iter_mut()
                        .find_map(|sec| find_node_mut(&mut sec.nodes, node_id)),
                };
                let Some(node) = target else { continue };
                if let Some(text) = &op.text {
                    node.text = text.clone();
                }
                if let Some(label) = &op.label {
                    node.label = Some(label.clone());
                }
                applied += 1;
            }
            "add_node" => {
                let (Some(idx), Some(new_node)) = (section_idx, &op.node) else { continue };
                added_nodes += 1;
                let mut new_id = format!("ai-added-{added_nodes}");
                while cv.sections.iter().any(|sec| node_id_exists(&sec.nodes, &new_id)) {
                    new_id.push('x');
                }
                cv.sections[idx].nodes.push(CvNode {
                    id: new_id,
                    kind: parse_node_kind(new_node.kind.as_deref()),
                    label: new_node.label.clone().filter(|v| !v.is_empty()),
                    text: new_node.text.clone().unwrap_or_default(),
                    meta: NodeMeta::default(),
                    source: DataSource::Ai,
                    included: true,
                    page_break_before: false,
                    children: Vec::new(),
                });
                applied += 1;
            }
            "set_layout" => {
                let Some(idx) = section_idx else { continue };
                let sec = &mut cv.sections[idx];
                if let Some(pb) = op.page_break_before {
                    sec.layout.page_break_before = pb;
                }
                let display = parse_display(op.display.as_deref());
                if let Some(columns) = op.columns {
                    sec.layout.columns = if columns >= 2 { 2 } else { 1 };
                    if display.is_none() {
                        // Keep columns/display coupled when only one was sent.
                        if sec.layout.columns == 2 {
                            sec.layout.display = DisplayStyle::TwoColumnList;
                        } else if sec.layout.display == DisplayStyle::TwoColumnList {
                            sec.layout.display = DisplayStyle::BulletList;
                        }
                    }
                }
                if let Some(display) = display {
                    sec.layout.display = display;
                    if sec.layout.columns < 2 && sec.layout.display == DisplayStyle::TwoColumnList {
                        sec.layout.columns = 2;
                    }
                    if sec.layout.columns >= 2 && sec.layout.display != DisplayStyle::TwoColumnList {
                        sec.layout.columns = 1;
                    }
                }
                clamp_section_layout(sec);
                applied += 1;
            }
            "set_included" => {
                let Some(included) = op.included else { continue };
                let done = match (section_idx, op.node_id.as_deref()) {
                    (Some(idx), Some(node_id)) => {
                        match find_node_mut(&mut cv.sections[idx].nodes, node_id) {
                            Some(node) => {
                                node.included = included;
                                true
                            }
                            None => false,
                        }
                    }
                    (Some(idx), None) => {
                        cv.sections[idx].included = included;
                        true
                    }
                    _ => false,
                };
                if done {
                    applied += 1;
                }
            }
            "set_page_break" => {
                let value = op.value.or(op.page_break_before);
                let Some(value) = value else { continue };
                let done = match (section_idx, op.node_id.as_deref()) {
                    (Some(idx), Some(node_id)) => {
                        match find_node_mut(&mut cv.sections[idx].nodes, node_id) {
                            Some(node) => {
                                node.page_break_before = value;
                                true
                            }
                            None => false,
                        }
                    }
                    (Some(idx), None) => {
                        cv.sections[idx].layout.page_break_before = value;
                        true
                    }
                    _ => false,
                };
                if done {
                    applied += 1;
                }
            }
            "move_section" => {
                let (Some(idx), Some(to)) = (section_idx, op.to_index) else { continue };
                let sec = cv.sections.remove(idx);
                let to = to.min(cv.sections.len());
                cv.sections.insert(to, sec);
                applied += 1;
            }
            "move_node" => {
                let (Some(idx), Some(node_id), Some(to)) =
                    (section_idx, op.node_id.as_deref(), op.to_index)
                else {
                    continue;
                };
                let nodes = &mut cv.sections[idx].nodes;
                let Some(pos) = nodes.iter().position(|n| n.id == node_id) else { continue };
                let node = nodes.remove(pos);
                let to = to.min(nodes.len());
                nodes.insert(to, node);
                applied += 1;
            }
            "rename_section" => {
                let Some(idx) = section_idx else { continue };
                let Some(heading) = op.heading.as_deref().map(str::trim).filter(|h| !h.is_empty())
                else {
                    continue;
                };
                cv.sections[idx].heading = heading.to_string();
                applied += 1;
            }
            _ => continue,
        }
    }

    if applied == 0 {
        return Err(AppError::BadRequest(
            "LLM proposed no applicable changes for this CV".to_string(),
        ));
    }
    Ok(applied)
}

fn parse_sections_response(raw_text: &str) -> AppResult<Vec<CvSection>> {
    let slice = extract_json_object(raw_text).ok_or_else(|| {
        llm_parse_error("LLM did not return a valid JSON object".to_string(), raw_text)
    })?;
    let val: Value = serde_json::from_str(slice)
        .map_err(|e| llm_parse_error(format!("Invalid JSON from LLM: {e}"), raw_text))?;

    if let Some(sections_val) = val.get("sections") {
        serde_json::from_value(sections_val.clone()).map_err(|e| {
            llm_parse_error(format!("Invalid sections array JSON: {e}"), raw_text)
        })
    } else {
        Err(llm_parse_error(
            "LLM JSON response is missing the 'sections' key".to_string(),
            raw_text,
        ))
    }
}

pub fn post_validate_sections(sections: &mut [CvSection], max_projects: Option<usize>) {
    for sec in sections.iter_mut() {
        clamp_section_layout(sec);
        clamp_node_depth(&mut sec.nodes, 0);

        if sec.kind == SectionKind::Projects {
            if let Some(cap) = max_projects {
                let mut count = 0usize;
                for node in &mut sec.nodes {
                    if node.included {
                        count += 1;
                        if count > cap {
                            node.included = false;
                        }
                    }
                }
            }
        }

        if matches!(sec.kind, SectionKind::Projects | SectionKind::Experience) {
            for node in &mut sec.nodes {
                if node.children.len() > MAX_BULLETS_PER_NODE {
                    node.children.truncate(MAX_BULLETS_PER_NODE);
                }
            }
        }
    }
}

fn clamp_section_layout(sec: &mut CvSection) {
    sec.layout.columns = if sec.layout.columns >= 2 { 2 } else { 1 };
    match sec.layout.columns {
        2 => sec.layout.display = DisplayStyle::TwoColumnList,
        1 if sec.layout.display == DisplayStyle::TwoColumnList => {
            sec.layout.display = DisplayStyle::BulletList
        }
        _ => {}
    }
}

fn clamp_node_depth(nodes: &mut Vec<CvNode>, depth: usize) {
    for node in nodes.iter_mut() {
        if depth + 1 >= MAX_TREE_DEPTH {
            node.children.clear();
        } else {
            clamp_node_depth(&mut node.children, depth + 1);
        }
    }
}

pub fn prefilter_repos<'a>(
    repos: &'a [CachedGithubRepo],
    query: &str,
    selected_ids: &[String],
) -> Vec<&'a CachedGithubRepo> {
    let q_tokens = ats::tokenize(query);
    let selected: HashSet<&str> = selected_ids.iter().map(String::as_str).collect();

    let mut scored: Vec<(usize, &'a CachedGithubRepo)> = repos
        .iter()
        .filter(|r| r.eligible || selected.contains(r.id.as_str()))
        .map(|repo| {
            let mut blob = format!("{} ", repo.name);
            if let Some(d) = &repo.description {
                blob.push_str(d);
                blob.push(' ');
            }
            if let Some(l) = &repo.language {
                blob.push_str(l);
                blob.push(' ');
            }
            for lang in &repo.languages {
                blob.push_str(lang);
                blob.push(' ');
            }
            for topic in &repo.topics {
                blob.push_str(topic);
                blob.push(' ');
            }
            if let Some(readme) = &repo.readme_excerpt {
                blob.push_str(readme);
            }
            let tokens = ats::tokenize(&blob);
            let mut score = q_tokens.intersection(&tokens).count();
            if selected.contains(repo.id.as_str()) {
                score += 1000;
            }
            (score, repo)
        })
        .collect();

    scored.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| b.1.stars.cmp(&a.1.stars)));
    scored
        .into_iter()
        .take(MAX_CANDIDATE_REPOS)
        .map(|(_, r)| r)
        .collect()
}

pub fn prefilter_extras<'a>(extras: &'a [ExtraEntry], query: &str) -> Vec<&'a ExtraEntry> {
    let q_tokens = ats::tokenize(query);
    let mut scored: Vec<(usize, &'a ExtraEntry)> = extras
        .iter()
        .filter(|e| e.enabled)
        .map(|entry| {
            let tokens = ats::tokenize(&format!("{} {}", entry.heading, entry.payload_json));
            let score = q_tokens.intersection(&tokens).count();
            (score, entry)
        })
        .collect();

    scored.sort_by(|a, b| b.0.cmp(&a.0));
    scored
        .into_iter()
        .take(MAX_CANDIDATE_EXTRAS)
        .map(|(_, e)| e)
        .collect()
}

pub fn prefilter_contributions<'a>(
    contributions: &'a [ContributionEntry],
    query: &str,
) -> Vec<&'a ContributionEntry> {
    let q_tokens = ats::tokenize(query);
    let mut scored: Vec<(usize, &'a ContributionEntry)> = contributions
        .iter()
        .filter(|c| c.eligible)
        .map(|c| {
            let blob = format!(
                "{} {} {} {} {}",
                c.title,
                c.category,
                c.summary,
                c.highlights.join(" "),
                c.tags.join(" ")
            );
            let score = q_tokens.intersection(&ats::tokenize(&blob)).count();
            (score, c)
        })
        .collect();

    scored.sort_by(|a, b| b.0.cmp(&a.0));
    scored
        .into_iter()
        .take(MAX_CANDIDATE_CONTRIBS)
        .map(|(_, c)| c)
        .collect()
}

fn provider_label(provider: &LlmProvider) -> &'static str {
    match provider {
        LlmProvider::Gemini => "gemini",
        LlmProvider::NvidiaNim => "nvidia_nim",
        LlmProvider::OpenAiCompatible => "openai_compatible",
    }
}

fn require_api_key<'a>(llm: &'a LlmConfig, provider_name: &str) -> AppResult<&'a str> {
    llm.api_key.as_deref().ok_or_else(|| {
        AppError::BadRequest(format!(
            "No API key configured for '{provider_name}'. Add one in Settings (NVIDIA NIM / Gemini) or backend/.env."
        ))
    })
}

/// Classifies whether an instruction is a clear CV Studio app-help / navigation /
/// feature / troubleshooting question that should be answered in plain text
/// without mutating CV content.
pub fn is_app_help_question(instruction: &str) -> bool {
    let trimmed = instruction.trim();
    if trimmed.is_empty() {
        return false;
    }
    let lower = trimmed.to_lowercase();

    let stripped_polite = lower
        .strip_prefix("please ")
        .or_else(|| lower.strip_prefix("can you please "))
        .or_else(|| lower.strip_prefix("could you please "))
        .or_else(|| lower.strip_prefix("would you "))
        .or_else(|| lower.strip_prefix("can you "))
        .or_else(|| lower.strip_prefix("could you "))
        .unwrap_or(&lower)
        .trim_start();

    const MUTATION_PREFIXES: &[&str] = &[
        "rewrite",
        "rephrase",
        "tailor",
        "edit",
        "update",
        "change",
        "modify",
        "shorten",
        "condense",
        "expand",
        "trim",
        "tighten",
        "polish",
        "improve",
        "fix ",
        "proofread",
        "summarize",
        "highlight",
        "emphasize",
        "remove",
        "delete",
        "drop",
        "hide",
        "show only",
        "move",
        "reorder",
        "swap",
        "insert",
        "add ",
        "make ",
        "put ",
        "set ",
        "split ",
        "merge ",
        "convert ",
        "format ",
        "break ",
        "compact ",
        "restore ",
        "include ",
        "exclude ",
    ];

    if MUTATION_PREFIXES
        .iter()
        .any(|p| stripped_polite.starts_with(p))
    {
        return false;
    }

    const EXPLICIT_CV_MUTATION_PHRASES: &[&str] = &[
        "tailor my cv",
        "tailor the cv",
        "tailor my resume",
        "rewrite my",
        "rewrite the ",
        "rephrase my",
        "update my cv",
        "edit my cv",
        "shorten my",
        "add a page break before",
        "remove the ",
        "move the ",
        "make my cv fit",
        "make it 1 page",
        "to this job description",
        "for this jd",
        "match this jd",
    ];
    if EXPLICIT_CV_MUTATION_PHRASES
        .iter()
        .any(|p| lower.contains(p))
    {
        return false;
    }

    const HELP_PREFIXES: &[&str] = &[
        "how do i ",
        "how to ",
        "how can i ",
        "how does ",
        "how do ",
        "how is ",
        "where do i ",
        "where can i ",
        "where is ",
        "where are ",
        "what is ",
        "what does ",
        "what are ",
        "why is ",
        "why isn't ",
        "why isnt ",
        "why does ",
        "why doesn't ",
        "why doesnt ",
        "why won't ",
        "why wont ",
        "why can't ",
        "why cant ",
        "why did ",
        "help:",
    ];

    const EXPLAIN_PREFIXES: &[&str] = &[
        "explain ",
        "tell me how ",
        "tell me where ",
        "tell me what ",
        "show me how ",
        "show me where ",
        "walk me through ",
    ];

    const APP_TOPIC_KEYWORDS: &[&str] = &[
        "cv studio",
        "this app",
        "the app",
        "ui",
        "tab",
        "button",
        "drawer",
        "sheet",
        "flap",
        "panel",
        "hub",
        "settings",
        "sources",
        "github",
        "sync",
        "@",
        "mention",
        "export",
        "pdf",
        "print",
        "density",
        "compact",
        "balanced",
        "spacious",
        "reasoning",
        "max_tokens",
        "max tokens",
        "temperature",
        "api key",
        "provider",
        "nvidia",
        "nim",
        "gemini",
        "openai",
        "ats",
        "score",
        "diff",
        "live",
        "preview",
        "drag",
        "handle",
        "duplicate",
        "template",
        "section",
        "page break",
        "margin",
        "font scale",
        "default contact",
        "contribution",
        "extra",
        "backup",
        "import",
        "shortcut",
        "back button",
        "localstorage",
        "navigate",
        "feature",
        "workflow",
        "getting started",
        "get started",
        "error",
        "fail",
        "broken",
        "not working",
    ];

    let starts_with_help = HELP_PREFIXES.iter().any(|p| lower.starts_with(p))
        || EXPLAIN_PREFIXES
            .iter()
            .any(|p| stripped_polite.starts_with(p));
    let mentions_app_topic = APP_TOPIC_KEYWORDS.iter().any(|k| lower.contains(k));

    if lower.starts_with("help:") {
        return true;
    }

    if starts_with_help && mentions_app_topic {
        return true;
    }

    if (lower.contains("cv studio") || lower.contains("this app"))
        && (lower.ends_with('?')
            || lower.contains("how")
            || lower.contains("where")
            || lower.contains("what")
            || lower.contains("why")
            || lower.contains("help"))
    {
        return true;
    }

    false
}

/// Classifies whether an instruction asks the assistant to add/save/log/store/remember
/// one or more contributions directly into the user's Vault.
pub fn is_vault_add_request(instruction: &str) -> bool {
    let trimmed = instruction.trim();
    if trimmed.is_empty() {
        return false;
    }

    let mut normalized = trimmed
        .trim_start_matches(|c: char| c.is_whitespace() || matches!(c, '"' | '\'' | '`'))
        .to_lowercase();

    const POLITE_PREFIXES: &[&str] = &[
        "please ",
        "can you please ",
        "could you please ",
        "would you please ",
        "can you ",
        "could you ",
        "would you ",
        "will you ",
        "i want you to ",
        "i'd like you to ",
        "i would like you to ",
        "i want to ",
        "i'd like to ",
        "i would like to ",
        "i need to ",
        "help me to ",
        "help me ",
    ];

    loop {
        let mut stripped = None;
        for prefix in POLITE_PREFIXES {
            if let Some(rest) = normalized.strip_prefix(prefix) {
                stripped = Some(rest.trim_start().to_string());
                break;
            }
        }
        match stripped {
            Some(rest) => normalized = rest,
            None => break,
        }
    }

    let tokens: Vec<&str> = normalized
        .split(|c: char| !c.is_ascii_alphanumeric() && c != '_')
        .filter(|token| !token.is_empty())
        .collect();
    if tokens.is_empty() {
        return false;
    }

    let targets_vault = tokens.windows(2).any(|w| {
        matches!(w[0], "to" | "in" | "into" | "inside") && w[1] == "vault"
    }) || tokens.windows(3).any(|w| {
        matches!(w[0], "to" | "in" | "into" | "inside")
            && matches!(w[1], "my" | "the" | "a" | "an" | "our")
            && w[2] == "vault"
    });
    if !targets_vault {
        return false;
    }

    const ADD_VERBS: &[&str] = &[
        "add", "save", "log", "store", "remember", "record", "create", "capture", "track",
        "put", "append", "write", "note", "keep", "file", "register", "enter",
    ];
    let clause_starts_with_add = |clause: &str| {
        let clause = clause.trim_start();
        ADD_VERBS.iter().any(|verb| {
            clause.strip_prefix(verb).is_some_and(|rest| {
                rest.is_empty() || !rest.chars().next().unwrap_or(' ').is_alphanumeric()
            })
        })
    };
    normalized
        .split(|c: char| matches!(c, ',' | ';' | '.' | '!' | '\n'))
        .any(clause_starts_with_add)
}

const VAULT_CATEGORIES: &[&str] = &[
    "open_source",
    "hardware",
    "hackathon",
    "research",
    "leadership",
    "community",
    "writing",
    "other",
];

#[derive(Debug, Default, serde::Deserialize)]
struct RawVaultExtraction {
    #[serde(default)]
    assistant_message: Option<String>,
    #[serde(default)]
    entries: Vec<RawVaultEntry>,
}

#[derive(Debug, Default, serde::Deserialize)]
struct RawVaultEntry {
    #[serde(default)]
    title: Option<String>,
    #[serde(default)]
    category: Option<String>,
    #[serde(default)]
    summary: Option<String>,
    #[serde(default)]
    highlights: Option<Vec<String>>,
    #[serde(default)]
    tags: Option<Vec<String>>,
    #[serde(default)]
    url: Option<String>,
    #[serde(default)]
    date: Option<String>,
    #[serde(default)]
    eligible: Option<bool>,
}

fn normalize_vault_category(raw: Option<&str>) -> String {
    let candidate = raw
        .unwrap_or_default()
        .trim()
        .to_lowercase()
        .replace(' ', "_")
        .replace('-', "_");
    if VAULT_CATEGORIES.contains(&candidate.as_str()) {
        candidate
    } else {
        "other".to_string()
    }
}

fn clean_optional_text(raw: Option<String>) -> Option<String> {
    raw.map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
}

fn parse_vault_extraction_response(
    raw_text: &str,
) -> AppResult<(Option<String>, Vec<UpsertContributionRequest>)> {
    let slice = extract_json_object(raw_text).ok_or_else(|| {
        llm_parse_error(
            "LLM did not return a valid JSON object for Vault extraction".to_string(),
            raw_text,
        )
    })?;
    let raw: RawVaultExtraction = serde_json::from_str(slice).map_err(|e| {
        llm_parse_error(format!("Invalid Vault extraction JSON from LLM: {e}"), raw_text)
    })?;

    let assistant_message = clean_optional_text(raw.assistant_message);
    let entries = raw
        .entries
        .into_iter()
        .filter_map(|entry| {
            let title = entry.title.unwrap_or_default().trim().to_string();
            if title.is_empty() {
                return None;
            }
            let summary = entry.summary.unwrap_or_default().trim().to_string();
            let highlights = entry
                .highlights
                .unwrap_or_default()
                .into_iter()
                .map(|item| item.trim().to_string())
                .filter(|item| !item.is_empty())
                .collect();
            let tags = entry
                .tags
                .unwrap_or_default()
                .into_iter()
                .map(|tag| tag.trim().to_string())
                .filter(|tag| !tag.is_empty())
                .collect();
            Some(UpsertContributionRequest {
                title,
                category: normalize_vault_category(entry.category.as_deref()),
                summary,
                highlights,
                tags,
                url: clean_optional_text(entry.url),
                date: clean_optional_text(entry.date),
                eligible: Some(entry.eligible.unwrap_or(true)),
            })
        })
        .collect();

    Ok((assistant_message, entries))
}

pub fn resolve_llm_options(override_cfg: Option<&LlmOverride>) -> LlmRequestOptions {
    let Some(ov) = override_cfg else {
        return LlmRequestOptions::default();
    };
    let max_tokens = ov
        .max_tokens
        .unwrap_or(DEFAULT_MAX_TOKENS)
        .clamp(MIN_MAX_TOKENS, MAX_MAX_TOKENS);
    let raw_temp = ov.temperature.unwrap_or(DEFAULT_TEMPERATURE);
    let temperature = if raw_temp.is_finite() {
        raw_temp.clamp(MIN_TEMPERATURE, MAX_TEMPERATURE)
    } else {
        DEFAULT_TEMPERATURE
    };
    let reasoning_enabled = ov.reasoning_enabled.unwrap_or(false);
    LlmRequestOptions {
        max_tokens,
        temperature,
        reasoning_enabled,
    }
}

async fn invoke_llm(
    client: &reqwest::Client,
    llm: &LlmConfig,
    api_key: &str,
    system_prompt: &str,
    user_prompt: &str,
    options: LlmRequestOptions,
) -> AppResult<LlmOutput> {
    invoke_llm_with_mode(client, llm, api_key, system_prompt, user_prompt, options, true).await
}

async fn invoke_llm_text(
    client: &reqwest::Client,
    llm: &LlmConfig,
    api_key: &str,
    system_prompt: &str,
    user_prompt: &str,
    options: LlmRequestOptions,
) -> AppResult<LlmOutput> {
    invoke_llm_with_mode(client, llm, api_key, system_prompt, user_prompt, options, false).await
}

async fn invoke_llm_with_mode(
    client: &reqwest::Client,
    llm: &LlmConfig,
    api_key: &str,
    system_prompt: &str,
    user_prompt: &str,
    options: LlmRequestOptions,
    json_mode: bool,
) -> AppResult<LlmOutput> {
    match llm.provider {
        LlmProvider::Gemini => {
            call_gemini(
                client,
                &llm.base_url,
                &llm.model,
                api_key,
                system_prompt,
                user_prompt,
                options,
                json_mode,
            )
            .await
        }
        LlmProvider::NvidiaNim | LlmProvider::OpenAiCompatible => {
            call_openai_compatible(
                client,
                &llm.base_url,
                &llm.model,
                api_key,
                system_prompt,
                user_prompt,
                options,
                json_mode,
            )
            .await
        }
    }
}

/// Fetch the provider's available model ids (OpenAI-compatible `/models`
/// or Gemini `models.list`) so the UI can offer autocomplete.
pub async fn list_llm_models(
    client: &reqwest::Client,
    req: &ListModelsRequest,
) -> AppResult<Vec<String>> {
    let provider = req.provider.trim().to_lowercase();
    let explicit_base = req
        .base_url
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty());
    let api_key = req
        .api_key
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty());

    if provider == "gemini" || provider == "google" {
        let base = explicit_base
            .unwrap_or("https://generativelanguage.googleapis.com/v1beta")
            .trim_end_matches('/');
        let mut request = client.get(format!("{base}/models"));
        if let Some(key) = api_key {
            request = request.header("x-goog-api-key", key);
        }
        let resp = request.send().await?;
        if !resp.status().is_success() {
            let status = resp.status();
            let err_text = resp.text().await.unwrap_or_default();
            return Err(AppError::BadRequest(format!(
                "Gemini models request failed ({status}): {}",
                crate::github::truncate_chars(&err_text, 300)
            )));
        }
        let data: Value = resp.json().await?;
        Ok(parse_model_list(true, &data))
    } else {
        let base = explicit_base
            .unwrap_or("https://integrate.api.nvidia.com/v1")
            .trim_end_matches('/');
        let mut request = client.get(format!("{base}/models"));
        if let Some(key) = api_key {
            request = request.header(AUTHORIZATION, format!("Bearer {key}"));
        }
        let resp = request.send().await?;
        if !resp.status().is_success() {
            let status = resp.status();
            let err_text = resp.text().await.unwrap_or_default();
            return Err(AppError::BadRequest(format!(
                "Models request failed ({status}): {}",
                crate::github::truncate_chars(&err_text, 300)
            )));
        }
        let data: Value = resp.json().await?;
        Ok(parse_model_list(false, &data))
    }
}

fn parse_model_list(is_gemini: bool, data: &Value) -> Vec<String> {
    let mut models: Vec<String> = Vec::new();
    let push_unique = |models: &mut Vec<String>, id: String| {
        let id = id.trim().to_string();
        if !id.is_empty() && !models.contains(&id) {
            models.push(id);
        }
    };
    if is_gemini {
        if let Some(items) = data.get("models").and_then(Value::as_array) {
            for item in items {
                if let Some(methods) = item.get("supportedGenerationMethods").and_then(Value::as_array) {
                    if !methods.iter().any(|m| m.as_str() == Some("generateContent")) {
                        continue;
                    }
                }
                if let Some(name) = item.get("name").and_then(Value::as_str) {
                    push_unique(&mut models, name.strip_prefix("models/").unwrap_or(name).to_string());
                }
            }
        }
    } else if let Some(items) = data.get("data").and_then(Value::as_array) {
        for item in items {
            if let Some(id) = item.get("id").and_then(Value::as_str) {
                push_unique(&mut models, id.to_string());
            }
        }
    }
    models.sort();
    models
}

pub fn resolve_llm_config(server: &LlmConfig, override_cfg: Option<&LlmOverride>) -> LlmConfig {
    let Some(ov) = override_cfg else {
        return server.clone();
    };

    let provider = match ov.provider.trim().to_lowercase().as_str() {
        "gemini" | "google" => LlmProvider::Gemini,
        "openai_compatible" | "openai" | "custom" => LlmProvider::OpenAiCompatible,
        _ => LlmProvider::NvidiaNim,
    };

    let default_base = match provider {
        LlmProvider::Gemini => "https://generativelanguage.googleapis.com/v1beta",
        LlmProvider::NvidiaNim => "https://integrate.api.nvidia.com/v1",
        LlmProvider::OpenAiCompatible => "https://api.openai.com/v1",
    };

    let default_model = match provider {
        LlmProvider::Gemini => "gemini-2.5-flash",
        LlmProvider::NvidiaNim => "nvidia/nemotron-3.5-lightning-30b-a3b",
        LlmProvider::OpenAiCompatible => "gpt-4o-mini",
    };

    let api_key = ov
        .api_key
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .or_else(|| {
            if provider == server.provider {
                server.api_key.clone()
            } else {
                None
            }
        });

    let base_url = ov
        .base_url
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(default_base)
        .trim_end_matches('/')
        .to_string();

    let model = ov
        .model
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(default_model)
        .to_string();

    LlmConfig {
        provider,
        api_key,
        base_url,
        model,
    }
}

fn rounded_temperature(temperature: f32) -> f64 {
    ((temperature as f64) * 1000.0).round() / 1000.0
}

pub fn build_openai_compatible_body(
    model: &str,
    system_prompt: &str,
    user_prompt: &str,
    options: LlmRequestOptions,
    json_mode: bool,
    include_reasoning_disable: bool,
) -> Value {
    let mut map = serde_json::Map::new();
    map.insert("model".to_string(), json!(model));
    map.insert(
        "temperature".to_string(),
        json!(rounded_temperature(options.temperature)),
    );
    map.insert("max_tokens".to_string(), json!(options.max_tokens));
    if json_mode {
        map.insert(
            "response_format".to_string(),
            json!({ "type": "json_object" }),
        );
    }
    if !options.reasoning_enabled && include_reasoning_disable {
        map.insert(
            "chat_template_kwargs".to_string(),
            json!({ "thinking": false, "enable_thinking": false }),
        );
    }
    map.insert(
        "messages".to_string(),
        json!([
            { "role": "system", "content": system_prompt },
            { "role": "user", "content": user_prompt }
        ]),
    );
    Value::Object(map)
}

fn should_retry_without_chat_template_kwargs(err_text: &str) -> bool {
    let lower = err_text.to_lowercase();
    lower.contains("chat_template_kwargs")
        && (lower.contains("unknown")
            || lower.contains("unsupported")
            || lower.contains("not supported")
            || lower.contains("unrecognized")
            || lower.contains("extra")
            || lower.contains("invalid")
            || lower.contains("unexpected")
            || lower.contains("not allowed")
            || lower.contains("not permitted"))
}

async fn call_openai_compatible(
    client: &reqwest::Client,
    base_url: &str,
    model: &str,
    api_key: &str,
    system_prompt: &str,
    user_prompt: &str,
    options: LlmRequestOptions,
    json_mode: bool,
) -> AppResult<LlmOutput> {
    let url = format!("{}/chat/completions", base_url.trim_end_matches('/'));
    let include_disable = !options.reasoning_enabled;
    let body = build_openai_compatible_body(
        model,
        system_prompt,
        user_prompt,
        options,
        json_mode,
        include_disable,
    );

    let resp = client
        .post(&url)
        .header(AUTHORIZATION, format!("Bearer {api_key}"))
        .header(CONTENT_TYPE, "application/json")
        .json(&body)
        .send()
        .await?;

    let resp = if !resp.status().is_success() {
        let status = resp.status();
        let err_text = resp.text().await.unwrap_or_default();
        if include_disable
            && matches!(
                status,
                reqwest::StatusCode::BAD_REQUEST | reqwest::StatusCode::UNPROCESSABLE_ENTITY
            )
            && should_retry_without_chat_template_kwargs(&err_text)
        {
            let retry_body = build_openai_compatible_body(
                model,
                system_prompt,
                user_prompt,
                options,
                json_mode,
                false,
            );
            let retry_resp = client
                .post(&url)
                .header(AUTHORIZATION, format!("Bearer {api_key}"))
                .header(CONTENT_TYPE, "application/json")
                .json(&retry_body)
                .send()
                .await?;
            if !retry_resp.status().is_success() {
                let retry_status = retry_resp.status();
                let retry_err = retry_resp.text().await.unwrap_or_default();
                return Err(AppError::BadRequest(format!(
                    "LLM provider returned {retry_status}: {}",
                    crate::github::truncate_chars(&retry_err, 400)
                )));
            }
            retry_resp
        } else {
            return Err(AppError::BadRequest(format!(
                "LLM provider returned {status}: {}",
                crate::github::truncate_chars(&err_text, 400)
            )));
        }
    } else {
        resp
    };

    let data: Value = resp.json().await?;
    parse_openai_compatible_response(model, &data)
}

fn parse_openai_compatible_response(model: &str, data: &Value) -> AppResult<LlmOutput> {
    let choice = data.pointer("/choices/0");
    let message = choice.and_then(|c| c.get("message"));
    let content = message
        .and_then(|m| m.get("content"))
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty());

    let reasoning = message
        .and_then(|m| {
            m.get("reasoning_content")
                .and_then(Value::as_str)
                .or_else(|| m.get("reasoning").and_then(Value::as_str))
        })
        .map(str::to_string);

    if let Some(content) = content {
        return Ok(LlmOutput {
            text: content.to_string(),
            reasoning: cap_reasoning(reasoning),
        });
    }

    let finish_reason = choice
        .and_then(|c| c.get("finish_reason"))
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty());

    let reasoning_only = reasoning
        .as_deref()
        .map(str::trim)
        .filter(|r| !r.is_empty())
        .is_some();

    if reasoning_only {
        let finish_note = finish_reason
            .map(|r| format!(" (finish_reason: {r})"))
            .unwrap_or_default();
        return Err(AppError::BadRequest(format!(
            "Reasoning model `{model}` ran out of output budget in `reasoning_content` before emitting JSON{finish_note}. Try a shorter instruction, a non-reasoning model, or increase max_tokens."
        )));
    }

    let finish_note = finish_reason
        .map(|r| format!(" (finish_reason: {r})"))
        .unwrap_or_default();
    Err(AppError::Internal(anyhow::anyhow!(
        "Unexpected response format from OpenAI-compatible LLM endpoint{finish_note}"
    )))
}

pub fn build_gemini_body(
    system_prompt: &str,
    user_prompt: &str,
    options: LlmRequestOptions,
    json_mode: bool,
    include_thinking_config: bool,
) -> Value {
    let mut gen_cfg = serde_json::Map::new();
    gen_cfg.insert(
        "temperature".to_string(),
        json!(rounded_temperature(options.temperature)),
    );
    gen_cfg.insert("maxOutputTokens".to_string(), json!(options.max_tokens));
    if json_mode {
        gen_cfg.insert(
            "responseMimeType".to_string(),
            json!("application/json"),
        );
    }
    if !options.reasoning_enabled && include_thinking_config {
        gen_cfg.insert(
            "thinkingConfig".to_string(),
            json!({ "thinkingBudget": 0 }),
        );
    }

    json!({
        "systemInstruction": {
            "parts": [{ "text": system_prompt }]
        },
        "contents": [{
            "role": "user",
            "parts": [{ "text": user_prompt }]
        }],
        "generationConfig": Value::Object(gen_cfg)
    })
}

fn should_retry_without_thinking_config(err_text: &str) -> bool {
    let lower = err_text.to_lowercase();
    lower.contains("thinkingconfig")
        || lower.contains("thinking_config")
        || lower.contains("thinkingbudget")
}

fn parse_gemini_response(data: &Value) -> AppResult<LlmOutput> {
    if let Some(parts) = data
        .pointer("/candidates/0/content/parts")
        .and_then(Value::as_array)
    {
        let thought_texts: Vec<&str> = parts
            .iter()
            .filter(|p| p.get("thought").and_then(Value::as_bool).unwrap_or(false))
            .filter_map(|p| p.get("text").and_then(Value::as_str))
            .filter(|t| !t.trim().is_empty())
            .collect();
        let reasoning = if thought_texts.is_empty() {
            None
        } else {
            Some(thought_texts.join("\n"))
        };
        if let Some(text) = parts
            .iter()
            .filter(|p| !p.get("thought").and_then(Value::as_bool).unwrap_or(false))
            .find_map(|p| p.get("text").and_then(Value::as_str))
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            return Ok(LlmOutput {
                text: text.to_string(),
                reasoning: cap_reasoning(reasoning),
            });
        }
    }

    data.pointer("/candidates/0/content/parts/0/text")
        .and_then(Value::as_str)
        .map(|text| LlmOutput {
            text: text.to_string(),
            reasoning: None,
        })
        .ok_or_else(|| {
            AppError::Internal(anyhow::anyhow!(
                "Unexpected response format from Gemini API"
            ))
        })
}

async fn call_gemini(
    client: &reqwest::Client,
    base_url: &str,
    model: &str,
    api_key: &str,
    system_prompt: &str,
    user_prompt: &str,
    options: LlmRequestOptions,
    json_mode: bool,
) -> AppResult<LlmOutput> {
    let url = format!(
        "{}/models/{model}:generateContent?key={api_key}",
        base_url.trim_end_matches('/')
    );
    let include_thinking_config = !options.reasoning_enabled;
    let body = build_gemini_body(
        system_prompt,
        user_prompt,
        options,
        json_mode,
        include_thinking_config,
    );

    let resp = client
        .post(&url)
        .header(CONTENT_TYPE, "application/json")
        .json(&body)
        .send()
        .await?;

    let resp = if !resp.status().is_success() {
        let status = resp.status();
        let err_text = resp.text().await.unwrap_or_default();
        if include_thinking_config
            && status == reqwest::StatusCode::BAD_REQUEST
            && should_retry_without_thinking_config(&err_text)
        {
            let retry_body =
                build_gemini_body(system_prompt, user_prompt, options, json_mode, false);
            let retry_resp = client
                .post(&url)
                .header(CONTENT_TYPE, "application/json")
                .json(&retry_body)
                .send()
                .await?;
            if !retry_resp.status().is_success() {
                let retry_status = retry_resp.status();
                let retry_err = retry_resp.text().await.unwrap_or_default();
                return Err(AppError::BadRequest(format!(
                    "Gemini API returned {retry_status}: {}",
                    crate::github::truncate_chars(&retry_err, 400)
                )));
            }
            retry_resp
        } else {
            return Err(AppError::BadRequest(format!(
                "Gemini API returned {status}: {}",
                crate::github::truncate_chars(&err_text, 400)
            )));
        }
    } else {
        resp
    };

    let data: Value = resp.json().await?;
    parse_gemini_response(&data)
}

pub fn extract_json_object(raw: &str) -> Option<&str> {
    let trimmed = raw.trim();
    let without_fence = trimmed
        .strip_prefix("```json")
        .or_else(|| trimmed.strip_prefix("```"))
        .map(|s| s.strip_suffix("```").unwrap_or(s))
        .unwrap_or(trimmed)
        .trim();

    let start = without_fence.find('{')?;
    let end = without_fence.rfind('}')?;
    if end >= start {
        Some(&without_fence[start..=end])
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{DataSource, NodeKind, NodeMeta};
    use crate::parser::parse_raw_cv;

    #[test]
    fn computes_structured_section_diffs() {
        let base = parse_raw_cv(
            r#"
NAME__Test User
SKILL__Languages__Rust, C
PROJECT__P1__AI__Desc__Rust
"#,
        )
        .unwrap();

        let mut after = base.clone();
        after.sections[0].layout.display = DisplayStyle::TwoColumnList;
        after.sections[0].layout.columns = 2;
        after.sections[1].layout.page_break_before = true;
        after.sections.swap(0, 1);

        let diffs = compute_section_diffs(&base.sections, &after.sections);
        assert_eq!(diffs[0].change_kind, "modified");
        assert!(diffs[0].summary.contains("moved"));
        assert!(diffs[0].summary.contains("added page break"));
        assert_eq!(diffs[1].change_kind, "modified");
        assert!(diffs[1].summary.contains("moved"));
        assert!(diffs[1]
            .summary
            .contains("display: bullet_list → two_column_list"));
        assert!(diffs[1].summary.contains("1 col → 2 col"));
    }

    #[test]
    fn reports_reasoning_budget_exhaustion_when_content_empty() {
        let payload = json!({
            "choices": [{
                "finish_reason": "length",
                "message": {
                    "content": "   ",
                    "reasoning_content": "Thinking through all CV sections..."
                }
            }]
        });

        let err = parse_openai_compatible_response("nvidia/nemotron-3.5-lightning-30b-a3b", &payload)
            .unwrap_err();
        match err {
            AppError::BadRequest(msg) => {
                assert!(msg.contains("reasoning_content"));
                assert!(msg.contains("output budget"));
                assert!(msg.contains("finish_reason: length"));
            }
            other => panic!("Expected BadRequest, got {other:?}"),
        }
    }

    #[test]
    fn extracts_fenced_json_object() {
        let raw = "```json\n{\"sections\": []}\n```";
        assert_eq!(extract_json_object(raw), Some("{\"sections\": []}"));
    }

    #[test]
    fn clamps_tree_depth_to_three_levels() {
        let deep = CvNode {
            id: "l1".into(),
            kind: NodeKind::Entry,
            label: None,
            text: "1".into(),
            meta: NodeMeta::default(),
            source: DataSource::Base,
            included: true,
            page_break_before: false,
            children: vec![CvNode {
                id: "l2".into(),
                kind: NodeKind::Bullet,
                label: None,
                text: "2".into(),
                meta: NodeMeta::default(),
                source: DataSource::Base,
                included: true,
                page_break_before: false,
                children: vec![CvNode {
                    id: "l3".into(),
                    kind: NodeKind::Detail,
                    label: None,
                    text: "3".into(),
                    meta: NodeMeta::default(),
                    source: DataSource::Base,
                    included: true,
                    page_break_before: false,
                    children: vec![CvNode {
                        id: "l4".into(),
                        kind: NodeKind::Detail,
                        label: None,
                        text: "too deep".into(),
                        meta: NodeMeta::default(),
                        source: DataSource::Base,
                        included: true,
                        page_break_before: false,
                        children: vec![],
                    }],
                }],
            }],
        };

        let mut nodes = vec![deep];
        clamp_node_depth(&mut nodes, 0);
        assert_eq!(nodes[0].children[0].children[0].children.len(), 0);
    }

    #[test]
    fn resolves_and_clamps_llm_override_options() {
        let defaults = resolve_llm_options(None);
        assert_eq!(defaults.max_tokens, 4096);
        assert!((defaults.temperature - 0.2).abs() < 1e-6);
        assert!(!defaults.reasoning_enabled);

        let low = LlmOverride {
            provider: "nvidia_nim".into(),
            api_key: None,
            base_url: None,
            model: None,
            max_tokens: Some(64),
            temperature: Some(-0.5),
            reasoning_enabled: Some(false),
        };
        let low_opts = resolve_llm_options(Some(&low));
        assert_eq!(low_opts.max_tokens, 512);
        assert!((low_opts.temperature - 0.0).abs() < 1e-6);
        assert!(!low_opts.reasoning_enabled);

        let high = LlmOverride {
            provider: "gemini".into(),
            api_key: None,
            base_url: None,
            model: None,
            max_tokens: Some(99_999),
            temperature: Some(2.8),
            reasoning_enabled: Some(true),
        };
        let high_opts = resolve_llm_options(Some(&high));
        assert_eq!(high_opts.max_tokens, 16384);
        assert!((high_opts.temperature - 1.5).abs() < 1e-6);
        assert!(high_opts.reasoning_enabled);

        let nan_temp = LlmOverride {
            provider: "openai_compatible".into(),
            api_key: None,
            base_url: None,
            model: None,
            max_tokens: None,
            temperature: Some(f32::NAN),
            reasoning_enabled: None,
        };
        let nan_opts = resolve_llm_options(Some(&nan_temp));
        assert!((nan_opts.temperature - 0.2).abs() < 1e-6);
    }

    #[test]
    fn builds_reasoning_toggle_and_mode_payloads() {
        let off = LlmRequestOptions {
            max_tokens: 2048,
            temperature: 0.4,
            reasoning_enabled: false,
        };
        let openai_off = build_openai_compatible_body("m", "sys", "usr", off, true, true);
        assert_eq!(openai_off["max_tokens"], 2048);
        assert_eq!(openai_off["temperature"], 0.4);
        assert_eq!(openai_off["response_format"]["type"], "json_object");
        assert_eq!(openai_off["chat_template_kwargs"]["thinking"], false);
        assert_eq!(openai_off["chat_template_kwargs"]["enable_thinking"], false);

        let gemini_off = build_gemini_body("sys", "usr", off, true, true);
        assert_eq!(gemini_off["generationConfig"]["maxOutputTokens"], 2048);
        assert_eq!(gemini_off["generationConfig"]["temperature"], 0.4);
        assert_eq!(
            gemini_off["generationConfig"]["responseMimeType"],
            "application/json"
        );
        assert_eq!(
            gemini_off["generationConfig"]["thinkingConfig"]["thinkingBudget"],
            0
        );

        let on = LlmRequestOptions {
            max_tokens: 8192,
            temperature: 0.7,
            reasoning_enabled: true,
        };
        let openai_help = build_openai_compatible_body("m", "sys", "usr", on, false, true);
        assert!(openai_help.get("response_format").is_none());
        assert!(openai_help.get("chat_template_kwargs").is_none());

        let gemini_help = build_gemini_body("sys", "usr", on, false, true);
        assert!(gemini_help["generationConfig"]
            .get("responseMimeType")
            .is_none());
        assert!(gemini_help["generationConfig"]
            .get("thinkingConfig")
            .is_none());

        assert!(should_retry_without_chat_template_kwargs(
            "Extra inputs are not permitted: chat_template_kwargs"
        ));
        assert!(should_retry_without_chat_template_kwargs(
            "Unknown field 'chat_template_kwargs'"
        ));
        assert!(!should_retry_without_chat_template_kwargs(
            "Invalid API key"
        ));
        assert!(should_retry_without_thinking_config(
            "Unknown name \"thinkingConfig\" at 'generation_config'"
        ));
    }

    #[test]
    fn classifies_app_help_questions_accurately() {
        // Positive cases: app navigation, features, troubleshooting
        assert!(is_app_help_question("How do I export my CV as a PDF?"));
        assert!(is_app_help_question(
            "Where do I change max_tokens and reasoning?"
        ));
        assert!(is_app_help_question(
            "How do I sync multiple GitHub accounts or use @mentions?"
        ));
        assert!(is_app_help_question(
            "What does the Live / Diff toggle do?"
        ));
        assert!(is_app_help_question(
            "Why is my preview showing multiple pages?"
        ));
        assert!(is_app_help_question("How do I add a page break?"));
        assert!(is_app_help_question(
            "Explain how ATS scoring works in CV Studio"
        ));
        assert!(is_app_help_question("Help: GitHub sync failed"));

        // Negative cases: CV content / layout edits or general career questions
        assert!(!is_app_help_question(
            "Rewrite my About Me summary to emphasize Rust"
        ));
        assert!(!is_app_help_question(
            "Tailor my CV to this job description"
        ));
        assert!(!is_app_help_question(
            "Add a page break before Education"
        ));
        assert!(!is_app_help_question(
            "Remove the oldest project and shorten the bullets"
        ));
        assert!(!is_app_help_question("Move Skills above Projects"));
        assert!(!is_app_help_question("Format Skills as 2 columns"));
        assert!(!is_app_help_question(
            "Can you add Rust and Tokio to my Skills?"
        ));
        assert!(!is_app_help_question(
            "Could you rewrite my experience bullets?"
        ));
        assert!(!is_app_help_question(
            "What skills should I highlight for a backend role?"
        ));
    }

    #[test]
    fn classifies_vault_add_requests_accurately() {
        assert!(is_vault_add_request(
            "Add my hackathon win to my Vault"
        ));
        assert!(is_vault_add_request("save this contribution to vault"));
        assert!(is_vault_add_request(
            "Can you log the open-source project in the vault?"
        ));
        assert!(is_vault_add_request("Remember this award in my vault"));
        assert!(is_vault_add_request(
            "Please store this project into my vault"
        ));
        assert!(is_vault_add_request(
            "Could you please save this achievement to the vault"
        ));

        assert!(!is_vault_add_request("Add Vault project to my Skills"));
        assert!(!is_vault_add_request("Save my CV as PDF"));
        assert!(!is_vault_add_request("How do I add entries to my vault?"));
        assert!(!is_vault_add_request(
            "Rewrite my summary and mention Vault"
        ));
        assert!(!is_vault_add_request(
            "Add this achievement to my CV"
        ));
        assert!(!is_vault_add_request(""));
    }

    #[test]
    fn parses_and_validates_vault_extraction_json() {
        let raw = r#"```json
{
  "assistant_message": "Saved to your Vault.",
  "entries": [
    {
      "title": "  Hackathon Winner  ",
      "category": "Hackathon",
      "summary": " Won first place ",
      "highlights": ["Built X", " "],
      "tags": ["AI", ""],
      "url": " https://example.com ",
      "date": "   ",
      "eligible": false
    },
    {
      "title": "   ",
      "category": "open_source",
      "summary": "ignored"
    },
    {
      "title": "OSS Tool",
      "category": "unknown",
      "summary": "desc",
      "highlights": null,
      "tags": null
    }
  ]
}
```"#;
        let (message, entries) = parse_vault_extraction_response(raw).unwrap();
        assert_eq!(message.as_deref(), Some("Saved to your Vault."));
        assert_eq!(entries.len(), 2);

        assert_eq!(entries[0].title, "Hackathon Winner");
        assert_eq!(entries[0].category, "hackathon");
        assert_eq!(entries[0].summary, "Won first place");
        assert_eq!(entries[0].highlights, vec!["Built X"]);
        assert_eq!(entries[0].tags, vec!["AI"]);
        assert_eq!(entries[0].url.as_deref(), Some("https://example.com"));
        assert_eq!(entries[0].date, None);
        assert_eq!(entries[0].eligible, Some(false));

        assert_eq!(entries[1].title, "OSS Tool");
        assert_eq!(entries[1].category, "other");
        assert_eq!(entries[1].eligible, Some(true));
        assert!(entries[1].highlights.is_empty());
        assert!(entries[1].tags.is_empty());

        assert!(parse_vault_extraction_response("not json").is_err());
    }

    #[test]
    fn manifest_covers_chat_layout_and_vault_triggers() {
        assert!(CAPABILITY_MANIFEST.contains("assistant_message"));
        assert!(CAPABILITY_MANIFEST.contains("two_column_list"));
        assert!(CAPABILITY_MANIFEST.contains("set_layout"));
        assert!(LAYOUT_TRIGGERS.contains("fit to 1 page"));
        assert!(LAYOUT_TRIGGERS.contains("page_break_before=true"));
    }

    #[test]
    fn parses_provider_model_lists() {
        let gemini = json!({
            "models": [
                { "name": "models/gemini-2.5-flash", "supportedGenerationMethods": ["generateContent"] },
                { "name": "models/text-embedding-004", "supportedGenerationMethods": ["embedContent"] },
                { "name": "models/gemini-2.5-pro" }
            ]
        });
        assert_eq!(
            parse_model_list(true, &gemini),
            vec!["gemini-2.5-flash".to_string(), "gemini-2.5-pro".to_string()]
        );
        let openai = json!({ "data": [{ "id": "gpt-4o-mini" }, { "id": "gpt-4o" }, { "id": "gpt-4o" }] });
        assert_eq!(
            parse_model_list(false, &openai),
            vec!["gpt-4o".to_string(), "gpt-4o-mini".to_string()]
        );
    }

    #[test]
    fn llm_parse_error_carries_raw_response() {
        let err = llm_parse_error("Invalid JSON from LLM: boom".to_string(), "  not json at all  ");
        match err {
            AppError::LlmParse { message, raw_response } => {
                assert_eq!(message, "Invalid JSON from LLM: boom");
                assert_eq!(raw_response, "not json at all");
            }
            other => panic!("expected LlmParse, got {other:?}"),
        }
    }

    fn sample_cv_for_ops() -> CvDocument {
        serde_json::from_value(json!({
            "schema_version": 2,
            "header": {
                "full_name": "Test User", "degree_tag": null, "phone": null,
                "email": null, "location": null, "links": []
            },
            "sections": [
                {
                    "id": "skills-1", "heading": "Skills", "kind": "skills",
                    "layout": { "display": "bullet_list", "columns": 1, "page_break_before": false },
                    "included": true,
                    "nodes": [
                        { "id": "n1", "kind": "bullet", "text": "Rust", "source": "base", "included": true }
                    ]
                },
                {
                    "id": "exp-1", "heading": "Experience", "kind": "experience",
                    "included": true,
                    "nodes": [
                        { "id": "n2", "kind": "role", "label": "Dev", "text": "Did things", "source": "base", "included": true,
                          "children": [
                            { "id": "n3", "kind": "bullet", "text": "Shipped X", "source": "base", "included": true }
                          ] }
                    ]
                }
            ]
        }))
        .expect("sample cv parses")
    }

    #[test]
    fn apply_ops_couples_layout_rewrites_and_adds() {
        let mut cv = sample_cv_for_ops();
        let raw = r#"{"ops":[
            {"op":"set_layout","section_id":"skills-1","columns":2},
            {"op":"rewrite_node","section_id":"exp-1","node_id":"n3","text":"Shipped **Y**"},
            {"op":"add_node","section_id":"skills-1","node":{"kind":"bullet","text":"Go"}},
            {"op":"bogus_op","section_id":"skills-1"},
            {"op":"rewrite_node","section_id":"skills-1","node_id":"missing","text":"nope"}
        ]}"#;
        let (ops, message) = parse_ops_response(raw).unwrap();
        assert_eq!(message, None);
        let applied = apply_ops(&mut cv, &ops).unwrap();
        assert_eq!(applied, 3);

        let skills = &cv.sections[0];
        assert_eq!(skills.layout.columns, 2);
        assert_eq!(skills.layout.display, DisplayStyle::TwoColumnList);
        assert_eq!(skills.nodes.len(), 2);
        assert_eq!(skills.nodes[1].id, "ai-added-1");
        assert_eq!(skills.nodes[1].source, DataSource::Ai);

        let exp = &cv.sections[1];
        assert_eq!(exp.nodes[0].children[0].text, "Shipped **Y**");
    }

    #[test]
    fn apply_ops_rejects_when_nothing_applies() {
        let mut cv = sample_cv_for_ops();
        let (ops, _) = parse_ops_response(r#"{"ops":[{"op":"rewrite_node","section_id":"skills-1","node_id":"nope","text":"x"}]}"#).unwrap();
        assert!(apply_ops(&mut cv, &ops).is_err());
    }

    #[test]
    fn parse_ops_response_reads_chat_message() {
        let (ops, message) = parse_ops_response(r#"{"ops":[],"assistant_message":"You list Rust and Go."}"#).unwrap();
        assert!(ops.is_empty());
        assert_eq!(message.as_deref(), Some("You list Rust and Go."));
    }
}
