# cvvvvvvvvv — Deterministic Resume Tailor Studio

Custom A4 resume builder (1-page strict or multi-page) backed by a Rust (Axum + SQLite) deterministic data pipeline, packaged with **Tauri v2** for desktop and mobile.

## Structure

- `frontend/` — React + TypeScript + Vite + Zustand + `react-to-print`
  - Mobile-first bottom navigation (`Edit`, `Tailor`, `Preview`, `Settings`)
  - BYOK **Settings** page where any user can enter their own **NVIDIA NIM**, **Google Gemini**, or custom OpenAI-compatible API key (stored locally on-device)
  - Fixed A4 template with click-to-edit sections, non-printing page-break guides, and anti-split print pagination rules
- `backend/` — Rust (Axum, Tokio, SQLx SQLite, `schemars`, `ts-rs`, `reqwest`)
  - `src/models.rs` — Core `CvDocument`, `AtsReport`, and per-request `LlmOverride`
  - `src/ats.rs`, `src/parser.rs`, `src/github.rs`, `src/tailor.rs`
- `src-tauri/` — Tauri v2 shell wrapping `frontend/dist` for Linux / Windows / macOS / Android

## Quick Start

### 1. Export TypeScript Types from Rust

```bash
cd backend
TS_RS_EXPORT_DIR=../frontend/src/types cargo test export_bindings
```

### 2. Run the Rust Backend

```bash
cd backend
cp .env.example .env
cargo run
```

### 3. Run the React Frontend

```bash
cd frontend
npm install
npm run dev
```

### 4. Run / Build the Tauri v2 App (on a machine with Tauri system deps)

```bash
# Desktop dev
npx @tauri-apps/cli@latest dev

# Desktop bundle
npx @tauri-apps/cli@latest build

# Android (requires Android SDK + NDK + Rust Android targets)
npx @tauri-apps/cli@latest android init
npx @tauri-apps/cli@latest android dev
```
