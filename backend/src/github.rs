use std::collections::HashMap;

use reqwest::header::{ACCEPT, AUTHORIZATION};
use serde::Deserialize;
use sqlx::SqlitePool;

use crate::{
    db,
    error::{AppError, AppResult},
    models::CachedGithubRepo,
};

const MAX_README_CHARS: usize = 1500;
const MAX_REPOS_TO_ENRICH: usize = 30;

#[derive(Debug, Deserialize)]
struct GithubApiRepo {
    id: i64,
    name: String,
    full_name: String,
    html_url: String,
    description: Option<String>,
    language: Option<String>,
    languages_url: String,
    topics: Option<Vec<String>>,
    stargazers_count: i64,
    fork: bool,
    pushed_at: Option<String>,
}

/// Fetches public non-fork repos, languages, topics, and capped (~1,500 chars) README.md
/// from GitHub REST API and caches them in SQLite with a 24-hour TTL.
pub async fn sync_user_repos(
    pool: &SqlitePool,
    client: &reqwest::Client,
    github_token: Option<&str>,
    username: &str,
    force_refresh: bool,
) -> AppResult<Vec<CachedGithubRepo>> {
    if !force_refresh && db::is_github_cache_fresh(pool, username).await? {
        tracing::info!("Returning 24h cached GitHub repos for '{username}'");
        return db::list_github_repos_for_user(pool, username).await;
    }

    let url = format!(
        "https://api.github.com/users/{username}/repos?per_page=100&sort=pushed&type=owner"
    );
    let mut req = client
        .get(&url)
        .header(ACCEPT, "application/vnd.github+json");
    if let Some(token) = github_token {
        req = req.header(AUTHORIZATION, format!("Bearer {token}"));
    }

    let resp = req.send().await?;
    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        return Err(AppError::BadRequest(format!(
            "GitHub API error ({status}) for user '{username}': {}",
            truncate_chars(&body, 220)
        )));
    }

    let api_repos: Vec<GithubApiRepo> = resp.json().await?;
    let mut own_repos: Vec<GithubApiRepo> = api_repos.into_iter().filter(|r| !r.fork).collect();
    own_repos.sort_by(|a, b| b.stargazers_count.cmp(&a.stargazers_count));

    let mut cached = Vec::with_capacity(own_repos.len());
    for (idx, repo) in own_repos.into_iter().enumerate() {
        let (languages, readme_excerpt) = if idx < MAX_REPOS_TO_ENRICH {
            let langs = fetch_languages(client, github_token, &repo.languages_url)
                .await
                .unwrap_or_else(|_| repo.language.clone().into_iter().collect());
            let readme = fetch_readme_excerpt(client, github_token, &repo.full_name)
                .await
                .ok()
                .flatten();
            (langs, readme)
        } else {
            (repo.language.clone().into_iter().collect(), None)
        };

        cached.push(CachedGithubRepo {
            id: repo.id.to_string(),
            username: username.to_string(),
            name: repo.name,
            full_name: repo.full_name,
            html_url: repo.html_url,
            description: repo.description,
            language: repo.language,
            languages,
            topics: repo.topics.unwrap_or_default(),
            stars: repo.stargazers_count,
            readme_excerpt,
            eligible: true,
            pushed_at: repo.pushed_at,
            fetched_at: chrono::Utc::now().to_rfc3339(),
        });
    }

    db::upsert_github_repos(pool, &cached).await?;
    db::list_github_repos_for_user(pool, username).await
}

async fn fetch_languages(
    client: &reqwest::Client,
    github_token: Option<&str>,
    languages_url: &str,
) -> AppResult<Vec<String>> {
    let mut req = client
        .get(languages_url)
        .header(ACCEPT, "application/vnd.github+json");
    if let Some(token) = github_token {
        req = req.header(AUTHORIZATION, format!("Bearer {token}"));
    }

    let resp = req.send().await?;
    if !resp.status().is_success() {
        return Ok(Vec::new());
    }

    let map: HashMap<String, u64> = resp.json().await?;
    let mut pairs: Vec<(String, u64)> = map.into_iter().collect();
    pairs.sort_by(|a, b| b.1.cmp(&a.1));
    Ok(pairs.into_iter().take(6).map(|(lang, _)| lang).collect())
}

async fn fetch_readme_excerpt(
    client: &reqwest::Client,
    github_token: Option<&str>,
    full_name: &str,
) -> AppResult<Option<String>> {
    let url = format!("https://api.github.com/repos/{full_name}/readme");
    let mut req = client
        .get(&url)
        .header(ACCEPT, "application/vnd.github.raw+json");
    if let Some(token) = github_token {
        req = req.header(AUTHORIZATION, format!("Bearer {token}"));
    }

    let resp = req.send().await?;
    if !resp.status().is_success() {
        return Ok(None);
    }

    let text = resp.text().await?;
    let cleaned = text.trim();
    if cleaned.is_empty() {
        Ok(None)
    } else {
        Ok(Some(truncate_chars(cleaned, MAX_README_CHARS)))
    }
}

pub fn truncate_chars(text: &str, max_chars: usize) -> String {
    if text.chars().count() <= max_chars {
        text.to_string()
    } else {
        let mut s: String = text.chars().take(max_chars).collect();
        s.push('…');
        s
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn truncates_utf8_safely() {
        let s = "Hello — Rust & C++ 🚀 world";
        let out = truncate_chars(s, 10);
        assert!(out.ends_with('…'));
        assert_eq!(out.chars().count(), 11);
    }
}
