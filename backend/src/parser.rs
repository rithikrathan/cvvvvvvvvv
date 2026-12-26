use uuid::Uuid;

use crate::{
    error::{AppError, AppResult},
    models::{
        CertificationItem, CustomSection, CustomSectionItem, CvDocument, DataSource,
        EducationItem, ExperienceItem, Header, LinkItem, ProjectItem, SkillGroup,
        SpokenLanguageItem,
    },
};

/// Parses a pure-text `__`-delimited CV into a structured `CvDocument`.
///
/// Supported line prefixes (case-insensitive):
/// - `NAME__<full_name>`
/// - `DEGREE__<degree_tag>`
/// - `PHONE__<phone>`
/// - `EMAIL__<email>`
/// - `LOCATION__<location>`
/// - `LINK__<label>__<display>__<url>` (or `LINK__<label>__<url>`)
/// - `ABOUT ME__<text>` / `SUMMARY__<text>`
/// - `CERTIFICATION__<issuer>__<item1, item2, ...>`
/// - `SKILL__<category>__<item1, item2, ...>`
/// - `PROJECT__<name>__<tag>__<description>__<tech1, tech2>__<url>` (trailing fields optional)
/// - `EDUCATION__<institution>__<degree>__<location>__<start-end>__<note>`
/// - `EXPERIENCE__<role>__<company>__<location>__<bullet1 | bullet2>__<start-end>`
/// - `LANGUAGE__<name>__<proficiency>`
/// - `SECTION__<heading>__<title>__<subtitle>__<date>__<url>`
pub fn parse_raw_cv(raw_text: &str) -> AppResult<CvDocument> {
    if raw_text.trim().is_empty() {
        return Err(AppError::BadRequest("raw_text cannot be empty".to_string()));
    }

    let mut header = Header {
        full_name: String::new(),
        degree_tag: None,
        location: None,
        email: None,
        phone: None,
        links: Vec::new(),
    };
    let mut summary: Option<String> = None;
    let mut certifications: Vec<CertificationItem> = Vec::new();
    let mut skills: Vec<SkillGroup> = Vec::new();
    let mut projects: Vec<ProjectItem> = Vec::new();
    let mut education: Vec<EducationItem> = Vec::new();
    let mut experience: Vec<ExperienceItem> = Vec::new();
    let mut languages_known: Vec<SpokenLanguageItem> = Vec::new();
    let mut extra_sections: Vec<CustomSection> = Vec::new();

    for raw_line in raw_text.lines() {
        let line = raw_line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }

        let parts: Vec<&str> = line.split("__").map(str::trim).collect();
        if parts.len() < 2 {
            continue;
        }

        let tag = parts[0].to_uppercase();
        match tag.as_str() {
            "NAME" => header.full_name = parts[1].to_string(),
            "DEGREE" | "DEGREE_TAG" => header.degree_tag = non_empty(parts[1]),
            "PHONE" => header.phone = non_empty(parts[1]),
            "EMAIL" => header.email = non_empty(parts[1]),
            "LOCATION" => header.location = non_empty(parts[1]),
            "LINK" => {
                if parts.len() >= 4 {
                    header.links.push(LinkItem {
                        label: parts[1].to_string(),
                        display: parts[2].to_string(),
                        url: parts[3].to_string(),
                    });
                } else if parts.len() == 3 {
                    header.links.push(LinkItem {
                        label: parts[1].to_string(),
                        display: parts[2].to_string(),
                        url: normalize_url(parts[2]),
                    });
                }
            }
            "ABOUT ME" | "ABOUT" | "SUMMARY" => {
                let text = parts[1..].join(" ").trim().to_string();
                if !text.is_empty() {
                    summary = Some(text);
                }
            }
            "CERTIFICATION" | "CERTIFICATIONS" | "CERT" => {
                let issuer = parts[1].to_string();
                let items = parts
                    .get(2)
                    .map(|s| split_csv(s))
                    .unwrap_or_default();
                if !issuer.is_empty() {
                    certifications.push(CertificationItem {
                        id: make_id("cert"),
                        issuer,
                        items,
                        source: DataSource::Base,
                        included: true,
                    });
                }
            }
            "SKILL" | "SKILLS" => {
                let category = parts[1].to_string();
                let items = parts
                    .get(2)
                    .map(|s| split_csv(s))
                    .unwrap_or_default();
                if !category.is_empty() {
                    skills.push(SkillGroup {
                        id: make_id("skill"),
                        category,
                        items,
                        included: true,
                    });
                }
            }
            "PROJECT" | "PROJECTS" => {
                let name = parts[1].to_string();
                let tag_val = parts.get(2).and_then(|s| non_empty(s));
                let description = parts.get(3).map(|s| (*s).to_string()).unwrap_or_default();
                let tech_stack = parts
                    .get(4)
                    .map(|s| split_csv(s))
                    .unwrap_or_default();
                let url = parts.get(5).and_then(|s| non_empty(s));

                if !name.is_empty() {
                    projects.push(ProjectItem {
                        id: make_id("proj"),
                        name,
                        tag: tag_val,
                        url,
                        description,
                        tech_stack,
                        bullets: Vec::new(),
                        source: DataSource::Base,
                        included: true,
                    });
                }
            }
            "EDUCATION" | "EDU" => {
                let institution = parts[1].to_string();
                let degree = parts.get(2).map(|s| (*s).to_string()).unwrap_or_default();
                let location = parts.get(3).and_then(|s| non_empty(s));
                let (start_date, end_date) = parts
                    .get(4)
                    .map(|s| split_date_range(s))
                    .unwrap_or((None, None));
                let note = parts.get(5).and_then(|s| non_empty(s));

                if !institution.is_empty() {
                    education.push(EducationItem {
                        id: make_id("edu"),
                        institution,
                        degree,
                        location,
                        start_date,
                        end_date,
                        note,
                        highlights: Vec::new(),
                        included: true,
                    });
                }
            }
            "EXPERIENCE" | "INTERNSHIP" | "EXP" => {
                let role = parts[1].to_string();
                let company = parts.get(2).map(|s| (*s).to_string()).unwrap_or_default();
                let location = parts.get(3).and_then(|s| non_empty(s));
                let bullets = parts
                    .get(4)
                    .map(|s| {
                        s.split('|')
                            .map(str::trim)
                            .filter(|b| !b.is_empty())
                            .map(str::to_string)
                            .collect()
                    })
                    .unwrap_or_default();
                let (start_date, end_date) = parts
                    .get(5)
                    .map(|s| split_date_range(s))
                    .unwrap_or((None, None));

                if !role.is_empty() || !company.is_empty() {
                    experience.push(ExperienceItem {
                        id: make_id("exp"),
                        company,
                        role,
                        location,
                        start_date,
                        end_date,
                        bullets,
                        source: DataSource::Base,
                        included: true,
                    });
                }
            }
            "LANGUAGE" | "LANGUAGES" => {
                let name = parts[1].to_string();
                let proficiency = parts.get(2).and_then(|s| non_empty(s));
                if !name.is_empty() {
                    languages_known.push(SpokenLanguageItem {
                        id: make_id("lang"),
                        name,
                        proficiency,
                        included: true,
                    });
                }
            }
            "SECTION" | "EXTRA" => {
                let heading = parts[1].to_uppercase();
                let title = parts.get(2).map(|s| (*s).to_string()).unwrap_or_default();
                let subtitle = parts.get(3).and_then(|s| non_empty(s));
                let date = parts.get(4).and_then(|s| non_empty(s));
                let url = parts.get(5).and_then(|s| non_empty(s));

                if !heading.is_empty() && !title.is_empty() {
                    let item = CustomSectionItem {
                        id: make_id("item"),
                        title,
                        subtitle,
                        date,
                        url,
                        details: Vec::new(),
                        source: DataSource::Base,
                        included: true,
                    };
                    if let Some(sec) = extra_sections.iter_mut().find(|s| s.heading == heading) {
                        sec.items.push(item);
                    } else {
                        extra_sections.push(CustomSection {
                            id: make_id("sec"),
                            heading,
                            items: vec![item],
                            included: true,
                        });
                    }
                }
            }
            _ => {
                // Treat any unknown `HEADING__VALUE` line as a custom section entry.
                let heading = tag;
                let title = parts[1].to_string();
                let subtitle = parts.get(2).and_then(|s| non_empty(s));
                let item = CustomSectionItem {
                    id: make_id("item"),
                    title,
                    subtitle,
                    date: None,
                    url: None,
                    details: Vec::new(),
                    source: DataSource::Base,
                    included: true,
                };
                if let Some(sec) = extra_sections.iter_mut().find(|s| s.heading == heading) {
                    sec.items.push(item);
                } else {
                    extra_sections.push(CustomSection {
                        id: make_id("sec"),
                        heading,
                        items: vec![item],
                        included: true,
                    });
                }
            }
        }
    }

    if header.full_name.is_empty() {
        return Err(AppError::BadRequest(
            "Missing NAME__<full_name> line in raw CV text".to_string(),
        ));
    }

    Ok(CvDocument {
        header,
        summary,
        certifications,
        skills,
        projects,
        education,
        experience,
        languages_known,
        extra_sections,
    })
}

fn make_id(prefix: &str) -> String {
    let short = &Uuid::new_v4().to_string()[..8];
    format!("{prefix}-{short}")
}

fn non_empty(s: &str) -> Option<String> {
    let trimmed = s.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}

fn split_csv(s: &str) -> Vec<String> {
    s.split(',')
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .map(str::to_string)
        .collect()
}

fn split_date_range(s: &str) -> (Option<String>, Option<String>) {
    let trimmed = s.trim();
    if trimmed.is_empty() {
        return (None, None);
    }
    if let Some((start, end)) = trimmed.split_once('-') {
        (non_empty(start), non_empty(end))
    } else {
        (non_empty(trimmed), None)
    }
}

fn normalize_url(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        trimmed.to_string()
    } else {
        format!("https://{trimmed}")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_delimited_cv_roundtrip() {
        let sample = r#"
NAME__Rithik Rathan C
DEGREE__B.tech (CSE)
PHONE__8825770902
EMAIL__rithikrathan.c@gmail.com
LINK__Github__github.com/rithikrathan__https://github.com/rithikrathan

ABOUT ME__Mathematics and systems enthusiast.

CERTIFICATION__NPTEL__Python for Data Science, Ethical Hacking
SKILL__Programming Languages__Rust, C, C++, Python3
PROJECT__RoguePM__Backend__Project sync daemon in Rust__sshfs, mDNS, TLS__https://github.com/rithikrathan/roguepm
EDUCATION__RGCET__B.tech CSE__Puducherry__2023-2027__*pursuing
EXPERIENCE__Embedded Intern__Shine Craft Technologies__Puducherry__Built firmware drivers | Tested sensors__2025-2025
LANGUAGE__Tamil__Native
SECTION__CONTRIBUTIONS__Open-sourced CLI tools__Rust & C
"#;
        let doc = parse_raw_cv(sample).expect("should parse valid sample");
        assert_eq!(doc.header.full_name, "Rithik Rathan C");
        assert_eq!(doc.header.degree_tag.as_deref(), Some("B.tech (CSE)"));
        assert_eq!(doc.header.links.len(), 1);
        assert_eq!(doc.certifications.len(), 1);
        assert_eq!(doc.certifications[0].items.len(), 2);
        assert_eq!(doc.skills[0].items, vec!["Rust", "C", "C++", "Python3"]);
        assert_eq!(doc.projects[0].name, "RoguePM");
        assert_eq!(doc.projects[0].tech_stack, vec!["sshfs", "mDNS", "TLS"]);
        assert_eq!(doc.education[0].start_date.as_deref(), Some("2023"));
        assert_eq!(doc.education[0].end_date.as_deref(), Some("2027"));
        assert_eq!(doc.experience[0].bullets.len(), 2);
        assert_eq!(doc.languages_known[0].name, "Tamil");
        assert_eq!(doc.extra_sections[0].heading, "CONTRIBUTIONS");
    }

    #[test]
    fn rejects_missing_name() {
        let err = parse_raw_cv("SKILL__Lang__Rust, C").unwrap_err();
        assert!(err.to_string().contains("NAME__"));
    }
}
