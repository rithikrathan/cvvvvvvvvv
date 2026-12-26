use std::collections::BTreeSet;

use crate::models::{AtsReport, BulletWarning, CachedGithubRepo, CvDocument, ExtraEntry};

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

/// Deterministic ATS evaluation without any LLM calls.
pub fn score_cv(cv: &CvDocument, job_description: &str) -> AtsReport {
    score_cv_with_audit(cv, job_description, Vec::new())
}

/// Deterministic ATS evaluation including an optional list of unverified LLM additions.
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
    if let Some(summary) = &cv.summary {
        push_text(&mut corpus_parts, &mut word_count, summary);
    }

    for cert in cv.certifications.iter().filter(|c| c.included) {
        push_text(&mut corpus_parts, &mut word_count, &cert.issuer);
        for item in &cert.items {
            push_text(&mut corpus_parts, &mut word_count, item);
        }
    }

    for group in cv.skills.iter().filter(|g| g.included) {
        push_text(&mut corpus_parts, &mut word_count, &group.category);
        for item in &group.items {
            push_text(&mut corpus_parts, &mut word_count, item);
        }
    }

    for proj in cv.projects.iter().filter(|p| p.included) {
        push_text(&mut corpus_parts, &mut word_count, &proj.name);
        if let Some(tag) = &proj.tag {
            push_text(&mut corpus_parts, &mut word_count, tag);
        }
        push_text(&mut corpus_parts, &mut word_count, &proj.description);
        for tech in &proj.tech_stack {
            push_text(&mut corpus_parts, &mut word_count, tech);
        }
        for (idx, bullet) in proj.bullets.iter().enumerate() {
            let bw = count_words(bullet);
            word_count += bw;
            corpus_parts.push(bullet.clone());
            if bw > MAX_BULLET_WORDS {
                bullet_length_warnings.push(BulletWarning {
                    section: "projects".to_string(),
                    item_id: proj.id.clone(),
                    item_title: proj.name.clone(),
                    bullet_index: idx,
                    word_count: bw,
                    max_words: MAX_BULLET_WORDS,
                    preview: truncate_preview(bullet, 60),
                });
            }
        }
    }

    for edu in cv.education.iter().filter(|e| e.included) {
        push_text(&mut corpus_parts, &mut word_count, &edu.institution);
        push_text(&mut corpus_parts, &mut word_count, &edu.degree);
        for h in &edu.highlights {
            push_text(&mut corpus_parts, &mut word_count, h);
        }
    }

    for exp in cv.experience.iter().filter(|e| e.included) {
        push_text(&mut corpus_parts, &mut word_count, &exp.company);
        push_text(&mut corpus_parts, &mut word_count, &exp.role);
        for (idx, bullet) in exp.bullets.iter().enumerate() {
            let bw = count_words(bullet);
            word_count += bw;
            corpus_parts.push(bullet.clone());
            if bw > MAX_BULLET_WORDS {
                bullet_length_warnings.push(BulletWarning {
                    section: "experience".to_string(),
                    item_id: exp.id.clone(),
                    item_title: format!("{} — {}", exp.role, exp.company),
                    bullet_index: idx,
                    word_count: bw,
                    max_words: MAX_BULLET_WORDS,
                    preview: truncate_preview(bullet, 60),
                });
            }
        }
    }

    for lang in cv.languages_known.iter().filter(|l| l.included) {
        push_text(&mut corpus_parts, &mut word_count, &lang.name);
        if let Some(prof) = &lang.proficiency {
            push_text(&mut corpus_parts, &mut word_count, prof);
        }
    }

    for sec in cv.extra_sections.iter().filter(|s| s.included) {
        push_text(&mut corpus_parts, &mut word_count, &sec.heading);
        for item in sec.items.iter().filter(|i| i.included) {
            push_text(&mut corpus_parts, &mut word_count, &item.title);
            if let Some(sub) = &item.subtitle {
                push_text(&mut corpus_parts, &mut word_count, sub);
            }
            for d in &item.details {
                push_text(&mut corpus_parts, &mut word_count, d);
            }
        }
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

/// Extracts deterministic hard-skill keywords from a job description.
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

/// Checks every included skill and project name in `tailored` against the union of verified
/// sources (`base_cv` + `github_repos` + `extras`). Returns anything the LLM fabricated.
pub fn find_unverified_additions(
    tailored: &CvDocument,
    base_cv: &CvDocument,
    repos: &[CachedGithubRepo],
    extras: &[ExtraEntry],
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

    let source_blob = source_parts.join(" ").to_lowercase();
    let mut flagged: BTreeSet<String> = BTreeSet::new();

    for group in tailored.skills.iter().filter(|g| g.included) {
        for skill in &group.items {
            let clean = skill.trim();
            if clean.is_empty() {
                continue;
            }
            if !contains_term(&source_blob, &clean.to_lowercase()) {
                flagged.insert(format!("skill: {clean}"));
            }
        }
    }

    for proj in tailored.projects.iter().filter(|p| p.included) {
        let name = proj.name.trim();
        if !name.is_empty() && !source_blob.contains(&name.to_lowercase()) {
            flagged.insert(format!("project: {name}"));
        }
    }

    flagged.into_iter().collect()
}

/// Tokenizes text into normalized lowercase words for overlap scoring (pre-filtering repos).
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
    fn computes_keyword_match_and_respects_boundaries() {
        let cv = parse_raw_cv(
            r#"
NAME__Test User
SKILL__Languages__Rust, C++, Python3
PROJECT__SyncTool__Backend__Daemon with mDNS and TLS__sshfs, tokio
"#,
        )
        .unwrap();

        let jd = "Looking for a Rust, C++, Linux, Docker, and TLS engineer who knows SQL.";
        let report = score_cv(&cv, jd);
        assert!(report.matched_keywords.contains(&"rust".to_string()));
        assert!(report.matched_keywords.contains(&"c++".to_string()));
        assert!(report.matched_keywords.contains(&"tls".to_string()));
        assert!(report.missing_keywords.contains(&"linux".to_string()));
        assert!(report.missing_keywords.contains(&"docker".to_string()));
        assert!(report.missing_keywords.contains(&"sql".to_string()));
        assert!(!report.matched_keywords.contains(&"c".to_string()));
        assert!(report.match_percentage > 40.0 && report.match_percentage < 60.0);
    }

    #[test]
    fn detects_unverified_additions() {
        let base = parse_raw_cv(
            r#"
NAME__Test User
SKILL__Languages__Rust, C
PROJECT__RoguePM__Backend__Sync tool__sshfs
"#,
        )
        .unwrap();

        let mut tailored = base.clone();
        tailored.skills[0].items.push("Kubernetes".to_string());
        tailored.projects[0].name = "FakeProjectX".to_string();

        let flagged = find_unverified_additions(&tailored, &base, &[], &[]);
        assert!(flagged.contains(&"skill: Kubernetes".to_string()));
        assert!(flagged.contains(&"project: FakeProjectX".to_string()));
    }
}
