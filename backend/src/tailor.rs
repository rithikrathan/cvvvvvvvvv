use std::collections::HashSet;

use reqwest::header::{AUTHORIZATION, CONTENT_TYPE};
use serde_json::{json, Value};

use crate::{
    ats,
    config::{LlmConfig, LlmProvider},
    error::{AppError, AppResult},
    models::{
        AiEditRequest, AiEditScope, AtsReport, CachedGithubRepo, ContributionEntry, CvDocument,
        CvNode, CvSection, ExtraEntry, LlmOverride, SectionDiffSummary, SectionKind, TailorRequest,
    },
};

const MAX_CANDIDATE_REPOS: usize = 10;
const MAX_CANDIDATE_EXTRAS: usize = 10;
const MAX_CANDIDATE_CONTRIBS: usize = 12;
const MAX_BULLETS_PER_NODE: usize = 3;
const MAX_TREE_DEPTH: usize = 3;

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
2. You may rewrite wording with inline Markdown (`**bold**`, `*italic*`, `` `code` ``, `[label](url)`), reorder sections/entries, toggle `included`, fold lists to `layout.columns: 2`, or add/rename/merge section headings to match the JD.
3. Keep at most {max_projects} included entries inside the `projects` section.
4. Keep tree nesting depth <= {MAX_TREE_DEPTH} (`entry -> sub-bullet -> detail`) and bullets <= 22 words.
5. Set `source` accurately (`"base"`, `"github"`, `"extra"`, `"contribution"`, or `"ai"`).
6. Do NOT include markdown fences or any text outside the JSON object."#
    );

    let user_prompt = serde_json::to_string_pretty(&json!({
        "max_included_projects": max_projects,
        "job_description": req.job_description,
        "current_sections": base_cv.sections,
        "candidate_github_repos": candidate_repos,
        "candidate_extras": candidate_extras,
        "candidate_contributions": candidate_contribs,
    }))
    .unwrap_or_default();

    let raw_text = invoke_llm(client, &llm, api_key, &system_prompt, &user_prompt).await?;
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
    let provider_name = provider_label(&llm.provider).to_string();
    let api_key = require_api_key(&llm, &provider_name)?;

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

            let schema = serde_json::to_value(schemars::schema_for!(CvSection))
                .expect("section schema should serialize");
            let system_prompt = format!(
                r#"You are a precise resume editor updating ONE single CV section.
Return ONLY a valid JSON object matching this `CvSection` schema:
{schema}

Hard rules:
1. Keep the section's `id` unchanged (`"{target_id}"`).
2. Follow the user's instruction faithfully without fabricating facts not in the section or provided context.
3. You may use inline Markdown (`**bold**`, `*italic*`, `` `code` ``, `[label](url)`), reorder entries, toggle `included`, fold lists to `layout.columns: 2`, toggle `layout.page_break_before`, or edit heading/nodes.
4. Keep tree nesting depth <= {MAX_TREE_DEPTH} and bullets <= 22 words.
5. Output raw JSON only — no markdown fences or commentary."#
            );

            let user_prompt = serde_json::to_string_pretty(&json!({
                "instruction": req.instruction,
                "job_description": req.job_description,
                "target_section": target_section,
                "candidate_github_repos": candidate_repos,
                "candidate_extras": candidate_extras,
                "candidate_contributions": candidate_contribs,
            }))
            .unwrap_or_default();

            let raw_text = invoke_llm(client, &llm, api_key, &system_prompt, &user_prompt).await?;
            let slice = extract_json_object(&raw_text).ok_or_else(|| {
                AppError::Internal(anyhow::anyhow!("LLM did not return a JSON section object"))
            })?;
            let mut updated_section: CvSection = serde_json::from_str(slice).map_err(|e| {
                AppError::Internal(anyhow::anyhow!("Invalid CvSection JSON from LLM: {e}"))
            })?;
            updated_section.id = target_id.to_string();
            clamp_section_layout(&mut updated_section);
            clamp_node_depth(&mut updated_section.nodes, 0);
            proposed_cv.sections[idx] = updated_section;
        }
        AiEditScope::Body => {
            let schema = serde_json::to_value(schemars::schema_for!(Vec<CvSection>))
                .expect("sections schema should serialize");
            let system_prompt = format!(
                r#"You are a precise resume editor with full control over all `sections` UNDER the fixed header.
Return ONLY a JSON object with a single key `"sections"` matching this schema:
{schema}

Hard rules:
1. Follow the user's instruction faithfully without fabricating companies, degrees, metrics, skills, or projects not in the current CV or provided context.
2. You may rewrite wording with inline Markdown (`**bold**`, `*italic*`, `` `code` ``, `[label](url)`), reorder sections/entries, toggle `included`, fold lists to `layout.columns: 2`, set `layout.page_break_before`, pull relevant items from GitHub/Extras/Contributions, or add/rename/merge section headings.
3. Keep tree nesting depth <= {MAX_TREE_DEPTH} (`entry -> sub-bullet -> detail`).
4. Output raw JSON only — no markdown fences or commentary."#
            );

            let user_prompt = serde_json::to_string_pretty(&json!({
                "instruction": req.instruction,
                "job_description": req.job_description,
                "current_sections": req.cv.sections,
                "candidate_github_repos": candidate_repos,
                "candidate_extras": candidate_extras,
                "candidate_contributions": candidate_contribs,
            }))
            .unwrap_or_default();

            let raw_text = invoke_llm(client, &llm, api_key, &system_prompt, &user_prompt).await?;
            let mut new_sections = parse_sections_response(&raw_text)?;
            post_validate_sections(&mut new_sections, None);
            proposed_cv.sections = new_sections;
        }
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
    })
}

pub fn compute_section_diffs(before: &[CvSection], after: &[CvSection]) -> Vec<SectionDiffSummary> {
    let mut diffs = Vec::new();
    let after_ids: HashSet<&str> = after.iter().map(|s| s.id.as_str()).collect();

    for sec_after in after {
        if let Some(sec_before) = before.iter().find(|s| s.id == sec_after.id) {
            let b_json = serde_json::to_string(sec_before).unwrap_or_default();
            let a_json = serde_json::to_string(sec_after).unwrap_or_default();
            if b_json == a_json {
                diffs.push(SectionDiffSummary {
                    section_id: sec_after.id.clone(),
                    heading: sec_after.heading.clone(),
                    change_kind: "unchanged".to_string(),
                    summary: "No changes".to_string(),
                });
            } else {
                let mut notes = Vec::new();
                if sec_before.heading != sec_after.heading {
                    notes.push(format!("renamed from {}", sec_before.heading));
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

fn parse_sections_response(raw_text: &str) -> AppResult<Vec<CvSection>> {
    let slice = extract_json_object(raw_text).ok_or_else(|| {
        AppError::Internal(anyhow::anyhow!("LLM did not return a valid JSON object"))
    })?;
    let val: Value = serde_json::from_str(slice)
        .map_err(|e| AppError::Internal(anyhow::anyhow!("Invalid JSON from LLM: {e}")))?;

    if let Some(sections_val) = val.get("sections") {
        serde_json::from_value(sections_val.clone())
            .map_err(|e| AppError::Internal(anyhow::anyhow!("Invalid sections array JSON: {e}")))
    } else {
        Err(AppError::Internal(anyhow::anyhow!(
            "LLM JSON response is missing the 'sections' key"
        )))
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

async fn invoke_llm(
    client: &reqwest::Client,
    llm: &LlmConfig,
    api_key: &str,
    system_prompt: &str,
    user_prompt: &str,
) -> AppResult<String> {
    match llm.provider {
        LlmProvider::Gemini => {
            call_gemini(client, &llm.base_url, &llm.model, api_key, system_prompt, user_prompt)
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
            )
            .await
        }
    }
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
        LlmProvider::NvidiaNim => "meta/llama-3.3-70b-instruct",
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

async fn call_openai_compatible(
    client: &reqwest::Client,
    base_url: &str,
    model: &str,
    api_key: &str,
    system_prompt: &str,
    user_prompt: &str,
) -> AppResult<String> {
    let url = format!("{}/chat/completions", base_url.trim_end_matches('/'));
    let body = json!({
        "model": model,
        "temperature": 0.2,
        "response_format": { "type": "json_object" },
        "messages": [
            { "role": "system", "content": system_prompt },
            { "role": "user", "content": user_prompt }
        ]
    });

    let resp = client
        .post(&url)
        .header(AUTHORIZATION, format!("Bearer {api_key}"))
        .header(CONTENT_TYPE, "application/json")
        .json(&body)
        .send()
        .await?;

    if !resp.status().is_success() {
        let status = resp.status();
        let err_text = resp.text().await.unwrap_or_default();
        return Err(AppError::BadRequest(format!(
            "LLM provider returned {status}: {}",
            crate::github::truncate_chars(&err_text, 400)
        )));
    }

    let data: Value = resp.json().await?;
    data.pointer("/choices/0/message/content")
        .and_then(Value::as_str)
        .map(str::to_string)
        .ok_or_else(|| {
            AppError::Internal(anyhow::anyhow!(
                "Unexpected response format from OpenAI-compatible LLM endpoint"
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
) -> AppResult<String> {
    let url = format!(
        "{}/models/{model}:generateContent?key={api_key}",
        base_url.trim_end_matches('/')
    );
    let body = json!({
        "systemInstruction": {
            "parts": [{ "text": system_prompt }]
        },
        "contents": [{
            "role": "user",
            "parts": [{ "text": user_prompt }]
        }],
        "generationConfig": {
            "temperature": 0.2,
            "responseMimeType": "application/json"
        }
    });

    let resp = client
        .post(&url)
        .header(CONTENT_TYPE, "application/json")
        .json(&body)
        .send()
        .await?;

    if !resp.status().is_success() {
        let status = resp.status();
        let err_text = resp.text().await.unwrap_or_default();
        return Err(AppError::BadRequest(format!(
            "Gemini API returned {status}: {}",
            crate::github::truncate_chars(&err_text, 400)
        )));
    }

    let data: Value = resp.json().await?;
    data.pointer("/candidates/0/content/parts/0/text")
        .and_then(Value::as_str)
        .map(str::to_string)
        .ok_or_else(|| {
            AppError::Internal(anyhow::anyhow!(
                "Unexpected response format from Gemini API"
            ))
        })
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
        after.sections[0].layout.columns = 2;
        after.sections[1].layout.page_break_before = true;

        let diffs = compute_section_diffs(&base.sections, &after.sections);
        assert!(diffs[0].summary.contains("1 col → 2 col"));
        assert!(diffs[1].summary.contains("added page break"));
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
            children: vec![CvNode {
                id: "l2".into(),
                kind: NodeKind::Bullet,
                label: None,
                text: "2".into(),
                meta: NodeMeta::default(),
                source: DataSource::Base,
                included: true,
                children: vec![CvNode {
                    id: "l3".into(),
                    kind: NodeKind::Detail,
                    label: None,
                    text: "3".into(),
                    meta: NodeMeta::default(),
                    source: DataSource::Base,
                    included: true,
                    children: vec![CvNode {
                        id: "l4".into(),
                        kind: NodeKind::Detail,
                        label: None,
                        text: "too deep".into(),
                        meta: NodeMeta::default(),
                        source: DataSource::Base,
                        included: true,
                        children: vec![],
                    }],
                }],
            }],
        };

        let mut nodes = vec![deep];
        clamp_node_depth(&mut nodes, 0);
        assert_eq!(nodes[0].children[0].children[0].children.len(), 0);
    }
}
