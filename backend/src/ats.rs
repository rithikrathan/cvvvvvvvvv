use crate::models::{AtsReport, BulletWarning, CvDocument};

pub const DEFAULT_WORD_BUDGET: usize = 500;
pub const MAX_BULLET_WORDS: usize = 22;

/// Deterministic ATS evaluation without any LLM calls.
/// Phase 1 implements live word counting and bullet-length checks;
/// Phase 3 adds full JD keyword extraction, match %, and unverified-addition auditing.
pub fn score_cv(cv: &CvDocument, _job_description: &str) -> AtsReport {
    let mut word_count = 0usize;
    let mut bullet_length_warnings = Vec::new();

    word_count += count_words(&cv.header.full_name);
    if let Some(degree_tag) = &cv.header.degree_tag {
        word_count += count_words(degree_tag);
    }
    if let Some(summary) = &cv.summary {
        word_count += count_words(summary);
    }

    for cert in cv.certifications.iter().filter(|c| c.included) {
        word_count += count_words(&cert.issuer);
        for item in &cert.items {
            word_count += count_words(item);
        }
    }

    for group in cv.skills.iter().filter(|g| g.included) {
        word_count += count_words(&group.category);
        for item in &group.items {
            word_count += count_words(item);
        }
    }

    for proj in cv.projects.iter().filter(|p| p.included) {
        word_count += count_words(&proj.name) + count_words(&proj.description);
        for tech in &proj.tech_stack {
            word_count += count_words(tech);
        }
        for (idx, bullet) in proj.bullets.iter().enumerate() {
            let bw = count_words(bullet);
            word_count += bw;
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
        word_count += count_words(&edu.institution) + count_words(&edu.degree);
        for h in &edu.highlights {
            word_count += count_words(h);
        }
    }

    for exp in cv.experience.iter().filter(|e| e.included) {
        word_count += count_words(&exp.company) + count_words(&exp.role);
        for (idx, bullet) in exp.bullets.iter().enumerate() {
            let bw = count_words(bullet);
            word_count += bw;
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
        word_count += count_words(&lang.name);
        if let Some(prof) = &lang.proficiency {
            word_count += count_words(prof);
        }
    }

    for sec in cv.extra_sections.iter().filter(|s| s.included) {
        word_count += count_words(&sec.heading);
        for item in sec.items.iter().filter(|i| i.included) {
            word_count += count_words(&item.title);
            for d in &item.details {
                word_count += count_words(d);
            }
        }
    }

    AtsReport {
        match_percentage: 0.0,
        matched_keywords: Vec::new(),
        missing_keywords: Vec::new(),
        word_count,
        word_budget: DEFAULT_WORD_BUDGET,
        over_word_budget: word_count > DEFAULT_WORD_BUDGET,
        bullet_length_warnings,
        unverified_additions: Vec::new(),
    }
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
