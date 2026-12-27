pub mod ats;
pub mod config;
pub mod db;
pub mod error;
pub mod github;
pub mod models;
pub mod parser;
pub mod routes;
pub mod tailor;

use std::net::SocketAddr;
use std::path::PathBuf;

use axum::{
    http::{HeaderValue, Method},
    routing::{delete, get, patch, post, put},
    Json, Router,
};
use tower_http::{
    cors::{Any, CorsLayer},
    trace::TraceLayer,
};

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

fn build_router(state: AppState, cors: CorsLayer) -> Router {
    Router::new()
        .route("/api/health", get(health))
        .route("/api/cv", get(routes::profile::get_base_cv))
        .route("/api/cv/save", post(routes::profile::save_base_cv))
        .route("/api/cv/parse", post(routes::profile::parse_cv))
        .route(
            "/api/cvs",
            get(routes::cvs::list_cv_entries).post(routes::cvs::create_cv_entry),
        )
        .route(
            "/api/cvs/{id}",
            get(routes::cvs::get_cv_entry)
                .put(routes::cvs::update_cv_entry)
                .delete(routes::cvs::delete_cv_entry),
        )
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
        .route("/api/llm/models", post(routes::generate::list_llm_models))
        .route("/api/tailor/history", get(routes::generate::list_history))
        .route(
            "/api/tailor/history/{id}",
            delete(routes::generate::delete_history),
        )
        .route("/api/ats/score", post(routes::generate::score_ats))
        .layer(cors)
        .layer(TraceLayer::new_for_http())
        .with_state(state)
}

fn build_http_client() -> anyhow::Result<reqwest::Client> {
    Ok(reqwest::Client::builder()
        .user_agent("cv-builder/0.2")
        .build()?)
}

/// Run the standalone HTTP backend (desktop/dev mode).
pub async fn serve(config: AppConfig) -> anyhow::Result<()> {
    let pool = db::init_pool(&config.database_url).await?;
    let http = build_http_client()?;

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

    let addr: SocketAddr = format!("{}:{}", config.host, config.port).parse()?;
    let state = AppState {
        pool,
        http,
        config,
    };
    let app = build_router(state, cors);

    tracing::info!("Backend listening on http://{addr}");
    let listener = tokio::net::TcpListener::bind(addr).await?;
    axum::serve(listener, app).await?;

    Ok(())
}

async fn serve_embedded(
    db_path: PathBuf,
    std_listener: std::net::TcpListener,
) -> anyhow::Result<()> {
    let port = std_listener.local_addr()?.port();

    if let Some(parent) = db_path.parent() {
        tokio::fs::create_dir_all(parent).await?;
    }

    let pool = db::init_pool_at(&db_path).await?;
    let http = build_http_client()?;

    // The embedded server only listens on loopback for the app's own WebView.
    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods(Any)
        .allow_headers(Any);

    let mut config = AppConfig::from_env();
    config.host = "127.0.0.1".to_string();
    config.port = port;
    config.database_url = db_path.to_string_lossy().to_string();
    config.frontend_origin = "*".to_string();

    let state = AppState {
        pool,
        http,
        config,
    };
    let app = build_router(state, cors);

    let listener = tokio::net::TcpListener::from_std(std_listener)?;
    axum::serve(listener, app).await?;

    Ok(())
}

/// Start the backend in-process on a background thread.
///
/// Used by the Tauri app (desktop & Android) so the whole application
/// ships as a single binary/APK with SQLite stored at `db_path`.
pub fn spawn_embedded(db_path: PathBuf, port: u16) -> std::io::Result<()> {
    // Bind synchronously so the port is already listening (connections queue in the backlog)
    // before the WebView starts making requests to it.
    let std_listener = std::net::TcpListener::bind(("127.0.0.1", port))?;
    std_listener.set_nonblocking(true)?;

    std::thread::Builder::new()
        .name("cv-backend".to_string())
        .spawn(move || {
            let runtime = match tokio::runtime::Builder::new_multi_thread()
                .enable_all()
                .build()
            {
                Ok(runtime) => runtime,
                Err(err) => {
                    eprintln!("[cv-backend] failed to create tokio runtime: {err}");
                    return;
                }
            };

            runtime.block_on(async move {
                if let Err(err) = serve_embedded(db_path, std_listener).await {
                    eprintln!("[cv-backend] embedded server stopped: {err:#}");
                }
            });
        })
        .map(|_| ())
}
