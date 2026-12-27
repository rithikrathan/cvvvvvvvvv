use std::collections::BTreeSet;

use crate::models::{
    AtsReport, BulletWarning, CachedGithubRepo, ContributionEntry, CvDocument, CvNode, ExtraEntry,
    NodeKind, SectionKind,
};

pub const DEFAULT_WORD_BUDGET: usize = 500;
pub const MAX_BULLET_WORDS: usize = 22;

const TECH_DICTIONARY: &[&str] = &[
    // Languages & systems
    "rust", "c++", "c#", "c", "python", "python3", "java", "go", "golang", "bash", "shell",
    "typescript", "javascript", "html", "css", "sql", "verilog", "vhdl", "assembly",
    // Web & backend
    "react", "next.js", "vue", "node.js", "nodejs", "express", "axum", "tokio", "actix",
    "fastapi", "django", "flask", "spring", "graphql", "rest", "grpc", "websockets",
    "socket.io", "websocket", "http", "tls", "jwt", "oauth",
    // Data & databases
    "sqlite", "postgres", "postgresql", "mysql", "mongodb", "redis", "elasticsearch",
    "kafka", "pandas", "numpy", "scipy", "sympy", "eigen", "sqlx", "prisma", "drizzle",
    // AI / ML / CV
    "ai", "ml", "llm", "llms", "rag", "pytorch", "tensorflow", "scikit-learn", "opencv",
    "llama.cpp", "whisper.cpp", "cuda", "onnx", "transformers", "nlp", "computer vision",
    // Embedded / Robotics / Graphics / OS
    "embedded", "firmware", "rtos", "freertos", "arduino", "raspberry pi", "esp32", "stm32",
    "ros", "ros2", "robotics", "drone", "flight controller", "pid", "kalman", "uart",
    "spi", "i2c", "can", "pwm", "mqtt", "linux", "wayland", "x11", "cairo", "glfw",
    "raylib", "opengl", "vulkan", "godot", "unix sockets", "mdns", "sshfs", "posix",
    // Math & fundamentals
    "linear algebra", "calculus", "quaternions", "probability", "statistics",
    "differential equations", "dsa", "algorithms", "data structures", "networking",
    "ethical hacking", "cybersecurity", "security", "cryptography", "compilers", "lex", "yacc",
    // Infra & DevOps
    "docker", "kubernetes", "git", "github", "github actions", "ci/cd", "aws", "gcp",
    "azure", "cloud", "terraform", "prometheus", "grafana", "tauri", "vite", "zustand",
];

pub fn score_cv(cv: &CvDocument, job_description: &str) -> AtsReport {
    score_cv_with_audit(cv, job_description, Vec::new())
}

pub fn score_cv_with_audit(
    cv: &CvDocument,
    job_description: &str,
    unverified_additions: Vec<String>,
) -> AtsReport {
    let mut word_count = 0usize;
    let mut bullet_length_warnings = Vec::new();
    let mut corpus_parts: Vec<String> = Vec::new();

    push_text(&mut corpus_parts, &mut word_count, &cv.header.full_name);
    if let Some(degree_tag) = &cv.header.degree_tag {
        push_text(&mut corpus_parts, &mut word_count, degree_tag);
    }

    for section in cv.sections.iter().filter(|s| s.included) {
        push_text(&mut corpus_parts, &mut word_count, &section.heading);
        walk_nodes_for_score(
            &section.heading,
            &section.nodes,
            &mut corpus_parts,
            &mut word_count,
            &mut bullet_length_warnings,
            0,
        );
    }

    let cv_corpus = corpus_parts.join(" ").to_lowercase();
    let jd_keywords = extract_keywords(job_description);
    let mut matched_keywords = Vec::new();
    let mut missing_keywords = Vec::new();

    for kw in &jd_keywords {
        if contains_term(&cv_corpus, kw) {
            matched_keywords.push(kw.clone());
        } else {
            missing_keywords.push(kw.clone());
        }
    }

    let match_percentage = if jd_keywords.is_empty() {
        0.0
    } else {
        ((matched_keywords.len() as f32 / jd_keywords.len() as f32) * 1000.0).round() / 10.0
    };

    AtsReport {
        match_percentage,
        matched_keywords,
        missing_keywords,
        word_count,
        word_budget: DEFAULT_WORD_BUDGET,
        over_word_budget: word_count > DEFAULT_WORD_BUDGET,
        bullet_length_warnings,
        unverified_additions,
    }
}

fn walk_nodes_for_score(
    section_heading: &str,
    nodes: &[CvNode],
    corpus_parts: &mut Vec<String>,
    word_count: &mut usize,
    warnings: &mut Vec<BulletWarning>,
    depth: usize,
) {
    for (idx, node) in nodes.iter().enumerate() {
        if !node.included {
            continue;
        }
        if let Some(label) = &node.label {
            push_text(corpus_parts, word_count, label);
        }
        if let Some(tag) = &node.meta.tag {
            push_text(corpus_parts, word_count, tag);
        }
        if let Some(sub) = &node.meta.subtitle {
            push_text(corpus_parts, word_count, sub);
        }
        if let Some(prof) = &node.meta.proficiency {
            push_text(corpus_parts, word_count, prof);
        }
        for tech in &node.meta.tech_stack {
            push_text(corpus_parts, word_count, tech);
        }

        let clean_text = strip_markdown(&node.text);
        let bw = count_words(&clean_text);
        push_text(corpus_parts, word_count, &clean_text);

        if matches!(node.kind, NodeKind::Bullet | NodeKind::Detail) && bw > MAX_BULLET_WORDS {
            warnings.push(BulletWarning {
                section: section_heading.to_string(),
                item_id: node.id.clone(),
                item_title: node
                    .label
                    .clone()
                    .unwrap_or_else(|| format!("Level {} bullet", depth + 1)),
                bullet_index: idx,
                word_count: bw,
                max_words: MAX_BULLET_WORDS,
                preview: truncate_preview(&clean_text, 60),
            });
        }

        if !node.children.is_empty() {
            walk_nodes_for_score(
                section_heading,
                &node.children,
                corpus_parts,
                word_count,
                warnings,
                depth + 1,
            );
        }
    }
}

/// Strips inline Markdown symbols so word counts and keyword checks match rendered text.
pub fn strip_markdown(input: &str) -> String {
    input
        .replace("**", "")
        .replace("__", "")
        .replace(['*', '`'], "")
}

pub fn extract_keywords(job_description: &str) -> Vec<String> {
    if job_description.trim().is_empty() {
        return Vec::new();
    }

    let jd_lower = job_description.to_lowercase();
    let mut found: BTreeSet<String> = BTreeSet::new();

    for &term in TECH_DICTIONARY {
        if contains_term(&jd_lower, term) {
            found.insert(term.to_string());
        }
    }

    found.into_iter().collect()
}

/// Checks included skill tokens and project labels against verified sources
/// (`base_cv` + `github_repos` + `extras` + `contributions`).
pub fn find_unverified_additions(
    tailored: &CvDocument,
    base_cv: &CvDocument,
    repos: &[CachedGithubRepo],
    extras: &[ExtraEntry],
    contributions: &[ContributionEntry],
) -> Vec<String> {
    let mut source_parts = vec![serde_json::to_string(base_cv).unwrap_or_default()];
    for repo in repos {
        source_parts.push(repo.name.clone());
        if let Some(desc) = &repo.description {
            source_parts.push(desc.clone());
        }
        if let Some(lang) = &repo.language {
            source_parts.push(lang.clone());
        }
        source_parts.extend(repo.languages.iter().cloned());
        source_parts.extend(repo.topics.iter().cloned());
        if let Some(readme) = &repo.readme_excerpt {
            source_parts.push(readme.clone());
        }
    }
    for extra in extras {
        source_parts.push(extra.payload_json.clone());
    }
    for contrib in contributions {
        source_parts.push(contrib.title.clone());
        source_parts.push(contrib.summary.clone());
        source_parts.extend(contrib.highlights.iter().cloned());
        source_parts.extend(contrib.tags.iter().cloned());
    }

    let source_blob = source_parts.join(" ").to_lowercase();
    let mut flagged: BTreeSet<String> = BTreeSet::new();

    for sec in tailored.sections.iter().filter(|s| s.included) {
        match sec.kind {
            SectionKind::Skills => {
                for node in sec.nodes.iter().filter(|n| n.included) {
                    for skill in strip_markdown(&node.text)
                        .split(',')
                        .map(str::trim)
                        .filter(|s| !s.is_empty())
                    {
                        if !contains_term(&source_blob, &skill.to_lowercase()) {
                            flagged.insert(format!("skill: {skill}"));
                        }
                    }
                }
            }
            SectionKind::Projects => {
                for node in sec.nodes.iter().filter(|n| n.included) {
                    if let Some(label) = &node.label {
                        let name = strip_markdown(label);
                        let trimmed = name.trim();
                        if !trimmed.is_empty() && !source_blob.contains(&trimmed.to_lowercase()) {
                            flagged.insert(format!("project: {trimmed}"));
                        }
                    }
                }
            }
            _ => {}
        }
    }

    flagged.into_iter().collect()
}

pub fn tokenize(text: &str) -> BTreeSet<String> {
    text.split(|c: char| !c.is_alphanumeric() && c != '+' && c != '#' && c != '.')
        .map(|s| s.trim_matches('.').to_lowercase())
        .filter(|s| s.len() >= 2)
        .collect()
}

pub fn contains_term(haystack_lower: &str, needle_lower: &str) -> bool {
    if needle_lower.is_empty() {
        return false;
    }
    let bytes = haystack_lower.as_bytes();
    let nlen = needle_lower.len();
    let mut search_from = 0;

    while let Some(rel_idx) = haystack_lower[search_from..].find(needle_lower) {
        let idx = search_from + rel_idx;
        let end = idx + nlen;

        let left_ok = if idx == 0 {
            true
        } else {
            !is_term_char(bytes[idx - 1] as char)
        };
        let right_ok = if end >= bytes.len() {
            true
        } else {
            !is_term_char(bytes[end] as char)
        };

        if left_ok && right_ok {
            return true;
        }
        search_from = idx + 1;
        if search_from >= bytes.len() {
            break;
        }
    }
    false
}

fn is_term_char(c: char) -> bool {
    c.is_ascii_alphanumeric() || c == '+' || c == '#'
}

fn push_text(parts: &mut Vec<String>, word_count: &mut usize, text: &str) {
    *word_count += count_words(text);
    parts.push(text.to_string());
}

fn count_words(text: &str) -> usize {
    text.split_whitespace().count()
}

fn truncate_preview(text: &str, max_chars: usize) -> String {
    let chars: Vec<char> = text.chars().collect();
    if chars.len() <= max_chars {
        text.to_string()
    } else {
        let mut s: String = chars.into_iter().take(max_chars).collect();
        s.push('…');
        s
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::parser::parse_raw_cv;

    #[test]
    fn scores_recursive_v2_tree_and_boundaries() {
        let mut cv = parse_raw_cv(
            r#"
NAME__Test User
SKILL__Languages__**Rust**, C++, Python3
PROJECT__SyncTool__Backend__Daemon with `mDNS` and TLS__sshfs, tokio
"#,
        )
        .unwrap();

        cv.sections[1].nodes[0].children.push(CvNode {
            id: "b1".into(),
            kind: NodeKind::Bullet,
            label: None,
            text: "Optimized Linux socket loop to reduce latency".into(),
            meta: Default::default(),
            source: crate::models::DataSource::Base,
            included: true,
            page_break_before: false,
            children: vec![],
        });

        let report = score_cv(&cv, "Looking for Rust, C++, Linux, Docker, TLS, SQL");
        assert!(report.matched_keywords.contains(&"rust".to_string()));
        assert!(report.matched_keywords.contains(&"c++".to_string()));
        assert!(report.matched_keywords.contains(&"linux".to_string()));
        assert!(report.matched_keywords.contains(&"tls".to_string()));
        assert!(report.missing_keywords.contains(&"docker".to_string()));
        assert!(!report.matched_keywords.contains(&"c".to_string()));
    }

    #[test]
    fn accepts_contributions_as_verified_source() {
        let base = parse_raw_cv(
            r#"
NAME__Test User
SKILL__Languages__Rust
PROJECT__DroneOS__Robotics__Flight firmware__Rust
"#,
        )
        .unwrap();

        let contrib = ContributionEntry {
            id: "c1".into(),
            title: "PX4Nav".into(),
            category: "open_source".into(),
            summary: "Added quaternion filter".into(),
            highlights: vec![],
            tags: vec!["ROS2".into()],
            url: None,
            date: None,
            eligible: true,
            created_at: "".into(),
            updated_at: "".into(),
        };

        let mut tailored = base.clone();
        tailored.sections[1].nodes.push(CvNode {
            id: "p2".into(),
            kind: NodeKind::Project,
            label: Some("PX4Nav".into()),
            text: "Open-source PR".into(),
            meta: Default::default(),
            source: crate::models::DataSource::Contribution,
            included: true,
            page_break_before: false,
            children: vec![],
        });

        let flagged = find_unverified_additions(&tailored, &base, &[], &[], &[contrib]);
        assert!(flagged.is_empty());
    }
}
