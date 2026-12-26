mod ats;
mod config;
mod db;
mod error;
mod github;
mod models;
mod parser;
mod routes;
mod tailor;

use std::net::SocketAddr;

use axum::{
    http::{HeaderValue, Method},
    routing::{delete, get, patch, post, put},
    Json, Router,
};
use tower_http::{cors::CorsLayer, trace::TraceLayer};
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

use crate::{
    config::{AppConfig, LlmProvider},
    models::HealthResponse,
};

#[derive(Clone)]
pub struct AppState {
    pub pool: sqlx::SqlitePool,
    pub http: reqwest::Client,
    pub config: AppConfig,
}

async fn health(axum::extract::State(state): axum::extract::State<AppState>) -> Json<HealthResponse> {
    let provider_name = match state.config.llm.provider {
        LlmProvider::Gemini => "gemini",
        LlmProvider::NvidiaNim => "nvidia_nim",
        LlmProvider::OpenAiCompatible => "openai_compatible",
    };

    Json(HealthResponse {
        status: "ok".to_string(),
        llm_provider: provider_name.to_string(),
        llm_model: state.config.llm.model.clone(),
        llm_configured: state.config.llm.api_key.is_some(),
    })
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    dotenvy::dotenv().ok();

    tracing_subscriber::registry()
        .with(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "cv_backend=debug,tower_http=debug".into()),
        )
        .with(tracing_subscriber::fmt::layer())
        .init();

    let config = AppConfig::from_env();
    let pool = db::init_pool(&config.database_url).await?;
    let http = reqwest::Client::builder()
        .user_agent("cv-builder/0.2")
        .build()?;

    let cors = CorsLayer::new()
        .allow_origin(
            config
                .frontend_origin
                .parse::<HeaderValue>()
                .unwrap_or_else(|_| HeaderValue::from_static("http://localhost:5173")),
        )
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PUT,
            Method::PATCH,
            Method::DELETE,
            Method::OPTIONS,
        ])
        .allow_headers([axum::http::header::CONTENT_TYPE]);

    let state = AppState {
        pool,
        http,
        config: config.clone(),
    };

    let app = Router::new()
        .route("/api/health", get(health))
        .route("/api/cv", get(routes::profile::get_base_cv))
        .route("/api/cv/save", post(routes::profile::save_base_cv))
        .route("/api/cv/parse", post(routes::profile::parse_cv))
        .route(
            "/api/extras",
            get(routes::profile::list_extras).post(routes::profile::create_extra),
        )
        .route("/api/extras/{id}", delete(routes::profile::delete_extra))
        .route(
            "/api/contributions",
            get(routes::contributions::list_contributions)
                .post(routes::contributions::create_contribution),
        )
        .route(
            "/api/contributions/{id}",
            put(routes::contributions::update_contribution)
                .delete(routes::contributions::delete_contribution),
        )
        .route("/api/github/repos", get(routes::github::list_repos))
        .route("/api/github/sync", post(routes::github::sync_repos))
        .route(
            "/api/github/repos/{id}/eligible",
            patch(routes::github::update_repo_eligibility),
        )
        .route("/api/tailor", post(routes::generate::tailor_cv))
        .route("/api/ai/edit", post(routes::generate::ai_edit))
        .route("/api/tailor/history", get(routes::generate::list_history))
        .route(
            "/api/tailor/history/{id}",
            delete(routes::generate::delete_history),
        )
        .route("/api/ats/score", post(routes::generate::score_ats))
        .layer(cors)
        .layer(TraceLayer::new_for_http())
        .with_state(state);

    let addr: SocketAddr = format!("{}:{}", config.host, config.port).parse()?;
    tracing::info!("Backend listening on http://{addr}");

    let listener = tokio::net::TcpListener::bind(addr).await?;
    axum::serve(listener, app).await?;

    Ok(())
}
