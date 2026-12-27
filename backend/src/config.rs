use std::env;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum LlmProvider {
    Gemini,
    NvidiaNim,
    OpenAiCompatible,
}

#[derive(Debug, Clone)]
pub struct LlmConfig {
    pub provider: LlmProvider,
    pub api_key: Option<String>,
    pub base_url: String,
    pub model: String,
}

#[derive(Debug, Clone)]
pub struct AppConfig {
    pub host: String,
    pub port: u16,
    pub database_url: String,
    pub frontend_origin: String,
    pub github_token: Option<String>,
    pub llm: LlmConfig,
}

impl AppConfig {
    pub fn from_env() -> Self {
        let host = env::var("HOST").unwrap_or_else(|_| "127.0.0.1".to_string());
        let port = env::var("PORT")
            .ok()
            .and_then(|p| p.parse::<u16>().ok())
            .unwrap_or(3001);
        let database_url = env::var("DATABASE_URL")
            .unwrap_or_else(|_| "sqlite://cv_builder.db?mode=rwc".to_string());
        let frontend_origin = env::var("FRONTEND_ORIGIN")
            .unwrap_or_else(|_| "http://localhost:5173".to_string());
        let github_token = non_empty_env("GITHUB_TOKEN");

        let provider = match env::var("LLM_PROVIDER")
            .unwrap_or_else(|_| "nvidia_nim".to_string())
            .to_lowercase()
            .as_str()
        {
            "gemini" | "google" => LlmProvider::Gemini,
            "openai_compatible" | "openai" => LlmProvider::OpenAiCompatible,
            _ => LlmProvider::NvidiaNim,
        };

        let llm = match provider {
            LlmProvider::Gemini => LlmConfig {
                provider,
                api_key: non_empty_env("GEMINI_API_KEY"),
                base_url: "https://generativelanguage.googleapis.com/v1beta".to_string(),
                model: env::var("GEMINI_MODEL")
                    .unwrap_or_else(|_| "gemini-2.5-flash".to_string()),
            },
            LlmProvider::NvidiaNim => LlmConfig {
                provider,
                api_key: non_empty_env("NVIDIA_NIM_API_KEY"),
                base_url: env::var("NVIDIA_NIM_BASE_URL")
                    .unwrap_or_else(|_| "https://integrate.api.nvidia.com/v1".to_string()),
                model: env::var("NVIDIA_NIM_MODEL")
                    .unwrap_or_else(|_| "nvidia/nemotron-3.5-lightning-30b-a3b".to_string()),
            },
            LlmProvider::OpenAiCompatible => LlmConfig {
                provider,
                api_key: non_empty_env("LLM_API_KEY"),
                base_url: env::var("LLM_BASE_URL")
                    .unwrap_or_else(|_| "https://api.openai.com/v1".to_string()),
                model: env::var("LLM_MODEL").unwrap_or_else(|_| "gpt-4o-mini".to_string()),
            },
        };

        Self {
            host,
            port,
            database_url,
            frontend_origin,
            github_token,
            llm,
        }
    }
}

fn non_empty_env(key: &str) -> Option<String> {
    env::var(key).ok().and_then(|v| {
        let trimmed = v.trim();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.to_string())
        }
    })
}
