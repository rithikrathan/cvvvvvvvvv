use uuid::Uuid;

use crate::{
    error::{AppError, AppResult},
    models::{
        CvDocument, CvNode, CvSection, DataSource, DisplayStyle, Header, LinkItem, NodeKind,
        NodeMeta, SectionKind, SectionLayout,
    },
};

/// Parses a pure-text `__`-delimited CV directly into a v2 hybrid recursive `CvDocument`.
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
    let mut sections: Vec<CvSection> = Vec::new();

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
                    let sec = ensure_section(
                        &mut sections,
                        "ABOUT ME",
                        SectionKind::About,
                        SectionLayout {
                            display: DisplayStyle::Paragraph,
                            columns: 1,
                            page_break_before: false,
                        },
                    );
                    sec.nodes = vec![CvNode {
                        id: make_id("about"),
                        kind: NodeKind::Entry,
                        label: None,
                        text,
                        meta: NodeMeta::default(),
                        source: DataSource::Base,
                        included: true,
                        page_break_before: false,
                        children: Vec::new(),
                    }];
                }
            }
            "CERTIFICATION" | "CERTIFICATIONS" | "CERT" => {
                let issuer = parts[1].to_string();
                let items = parts.get(2).map(|s| (*s).to_string()).unwrap_or_default();
                if !issuer.is_empty() {
                    let sec = ensure_section(
                        &mut sections,
                        "CERTIFICATIONS",
                        SectionKind::Certifications,
                        SectionLayout::default(),
                    );
                    sec.nodes.push(CvNode {
                        id: make_id("cert"),
                        kind: NodeKind::Cert,
                        label: Some(issuer),
                        text: items,
                        meta: NodeMeta::default(),
                        source: DataSource::Base,
                        included: true,
                        page_break_before: false,
                        children: Vec::new(),
                    });
                }
            }
            "SKILL" | "SKILLS" => {
                let category = parts[1].to_string();
                let items = parts.get(2).map(|s| (*s).to_string()).unwrap_or_default();
                if !category.is_empty() {
                    let sec = ensure_section(
                        &mut sections,
                        "SKILLS",
                        SectionKind::Skills,
                        SectionLayout::default(),
                    );
                    sec.nodes.push(CvNode {
                        id: make_id("skill"),
                        kind: NodeKind::Group,
                        label: Some(category),
                        text: items,
                        meta: NodeMeta::default(),
                        source: DataSource::Base,
                        included: true,
                        page_break_before: false,
                        children: Vec::new(),
                    });
                }
            }
            "PROJECT" | "PROJECTS" => {
                let name = parts[1].to_string();
                let tag_val = parts.get(2).and_then(|s| non_empty(s));
                let description = parts.get(3).map(|s| (*s).to_string()).unwrap_or_default();
                let tech_stack = parts.get(4).map(|s| split_csv(s)).unwrap_or_default();
                let url = parts.get(5).and_then(|s| non_empty(s));

                if !name.is_empty() {
                    let sec = ensure_section(
                        &mut sections,
                        "PROJECTS",
                        SectionKind::Projects,
                        SectionLayout::default(),
                    );
                    sec.nodes.push(CvNode {
                        id: make_id("proj"),
                        kind: NodeKind::Project,
                        label: Some(name),
                        text: description,
                        meta: NodeMeta {
                            tag: tag_val,
                            url,
                            tech_stack,
                            ..NodeMeta::default()
                        },
                        source: DataSource::Base,
                        included: true,
                        page_break_before: false,
                        children: Vec::new(),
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
                    let sec = ensure_section(
                        &mut sections,
                        "EDUCATION",
                        SectionKind::Education,
                        SectionLayout::default(),
                    );
                    sec.nodes.push(CvNode {
                        id: make_id("edu"),
                        kind: NodeKind::Education,
                        label: Some(institution),
                        text: degree,
                        meta: NodeMeta {
                            location,
                            start_date,
                            end_date,
                            note,
                            ..NodeMeta::default()
                        },
                        source: DataSource::Base,
                        included: true,
                        page_break_before: false,
                        children: Vec::new(),
                    });
                }
            }
            "EXPERIENCE" | "INTERNSHIP" | "EXP" => {
                let role = parts[1].to_string();
                let company = parts.get(2).map(|s| (*s).to_string()).unwrap_or_default();
                let location = parts.get(3).and_then(|s| non_empty(s));
                let children: Vec<CvNode> = parts
                    .get(4)
                    .map(|s| {
                        s.split('|')
                            .map(str::trim)
                            .filter(|b| !b.is_empty())
                            .map(|b| CvNode {
                                id: make_id("bul"),
                                kind: NodeKind::Bullet,
                                label: None,
                                text: b.to_string(),
                                meta: NodeMeta::default(),
                                source: DataSource::Base,
                                included: true,
                                page_break_before: false,
                                children: Vec::new(),
                            })
                            .collect()
                    })
                    .unwrap_or_default();
                let (start_date, end_date) = parts
                    .get(5)
                    .map(|s| split_date_range(s))
                    .unwrap_or((None, None));

                if !role.is_empty() || !company.is_empty() {
                    let sec = ensure_section(
                        &mut sections,
                        "EXPERIENCE / INTERNSHIPS",
                        SectionKind::Experience,
                        SectionLayout::default(),
                    );
                    sec.nodes.push(CvNode {
                        id: make_id("exp"),
                        kind: NodeKind::Role,
                        label: Some(role),
                        text: company,
                        meta: NodeMeta {
                            location,
                            start_date,
                            end_date,
                            ..NodeMeta::default()
                        },
                        source: DataSource::Base,
                        included: true,
                        page_break_before: false,
                        children,
                    });
                }
            }
            "LANGUAGE" | "LANGUAGES" => {
                let name = parts[1].to_string();
                let proficiency = parts.get(2).and_then(|s| non_empty(s));
                if !name.is_empty() {
                    let sec = ensure_section(
                        &mut sections,
                        "LANGUAGES KNOWN",
                        SectionKind::Languages,
                        SectionLayout {
                            display: DisplayStyle::TwoColumnList,
                            columns: 2,
                            page_break_before: false,
                        },
                    );
                    sec.nodes.push(CvNode {
                        id: make_id("lang"),
                        kind: NodeKind::Language,
                        label: Some(name),
                        text: String::new(),
                        meta: NodeMeta {
                            proficiency,
                            ..NodeMeta::default()
                        },
                        source: DataSource::Base,
                        included: true,
                        page_break_before: false,
                        children: Vec::new(),
                    });
                }
            }
            "SECTION" | "EXTRA" => {
                let heading = parts[1].to_uppercase();
                let title = parts.get(2).map(|s| (*s).to_string()).unwrap_or_default();
                let subtitle = parts.get(3).map(|s| (*s).to_string()).unwrap_or_default();
                let date = parts.get(4).and_then(|s| non_empty(s));
                let url = parts.get(5).and_then(|s| non_empty(s));

                if !heading.is_empty() && !title.is_empty() {
                    let sec = ensure_section(
                        &mut sections,
                        &heading,
                        SectionKind::Custom,
                        SectionLayout::default(),
                    );
                    sec.nodes.push(CvNode {
                        id: make_id("item"),
                        kind: NodeKind::Entry,
                        label: Some(title),
                        text: subtitle,
                        meta: NodeMeta {
                            start_date: date,
                            url,
                            ..NodeMeta::default()
                        },
                        source: DataSource::Base,
                        included: true,
                        page_break_before: false,
                        children: Vec::new(),
                    });
                }
            }
            _ => {
                let heading = tag;
                let title = parts[1].to_string();
                let subtitle = parts.get(2).map(|s| (*s).to_string()).unwrap_or_default();
                let sec = ensure_section(
                    &mut sections,
                    &heading,
                    SectionKind::Custom,
                    SectionLayout::default(),
                );
                sec.nodes.push(CvNode {
                    id: make_id("item"),
                    kind: NodeKind::Entry,
                    label: Some(title),
                    text: subtitle,
                    meta: NodeMeta::default(),
                    source: DataSource::Base,
                    included: true,
                    page_break_before: false,
                    children: Vec::new(),
                });
            }
        }
    }

    if header.full_name.is_empty() {
        return Err(AppError::BadRequest(
            "Missing NAME__<full_name> line in raw CV text".to_string(),
        ));
    }

    Ok(CvDocument {
        schema_version: 2,
        header,
        sections,
    })
}

fn ensure_section<'a>(
    sections: &'a mut Vec<CvSection>,
    heading: &str,
    kind: SectionKind,
    layout: SectionLayout,
) -> &'a mut CvSection {
    if let Some(idx) = sections.iter().position(|s| s.heading == heading) {
        &mut sections[idx]
    } else {
        sections.push(CvSection {
            id: make_id("sec"),
            heading: heading.to_string(),
            kind,
            layout,
            included: true,
            nodes: Vec::new(),
        });
        sections.last_mut().expect("just pushed section")
    }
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
    fn parses_delimited_cv_into_v2_tree() {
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
        assert_eq!(doc.schema_version, 2);
        assert_eq!(doc.header.full_name, "Rithik Rathan C");
        assert_eq!(doc.sections.len(), 8);

        let proj_sec = doc
            .sections
            .iter()
            .find(|s| s.kind == SectionKind::Projects)
            .unwrap();
        assert_eq!(proj_sec.nodes[0].label.as_deref(), Some("RoguePM"));
        assert_eq!(
            proj_sec.nodes[0].meta.tech_stack,
            vec!["sshfs", "mDNS", "TLS"]
        );

        let exp_sec = doc
            .sections
            .iter()
            .find(|s| s.kind == SectionKind::Experience)
            .unwrap();
        assert_eq!(exp_sec.nodes[0].children.len(), 2);

        let lang_sec = doc
            .sections
            .iter()
            .find(|s| s.kind == SectionKind::Languages)
            .unwrap();
        assert_eq!(lang_sec.layout.columns, 2);
    }

    #[test]
    fn rejects_missing_name() {
        let err = parse_raw_cv("SKILL__Lang__Rust, C").unwrap_err();
        assert!(err.to_string().contains("NAME__"));
    }
}
