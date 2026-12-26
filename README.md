# cvvvvvvvvv — Deterministic Resume Tailor Studio

Custom A4 resume builder (1-page strict or multi-page) backed by a Rust (Axum + SQLite) deterministic data pipeline, packaged with **Tauri v2** for desktop and mobile.

## What's Included

- **Frontend (`frontend/`)** — React + TypeScript + Vite + Zustand + `react-to-print`
  - Full editing for every section (Header & Links, About Me, Certifications, Skills, Projects, Education, Experience, Languages, Custom Sections) with reorder, add/delete, 25-step Undo, localStorage auto-save, and JSON export/import
  - Click-to-edit fixed A4 serif template matching your uploaded PDF, non-printing page-break guides, and anti-split print pagination rules (`print.css`)
  - Mobile-first bottom navigation (`Edit`, `Tailor`, `Preview`, `Settings`) and Fit / 100% Zoom preview toggle
  - BYOK **Settings** page where any user can supply their own **NVIDIA NIM**, **Google Gemini**, or custom OpenAI-compatible API key (stored locally on-device)
  - Live debounced ATS scoring (`POST /api/ats/score`) + hallucination audit banner + GitHub repo pinning & README preview + tailored CV history restore
- **Backend (`backend/`)** — Rust (Axum, Tokio, SQLx SQLite, `schemars`, `ts-rs`, `reqwest`)
  - `GET /api/health` — server status & default LLM config
  - `GET /api/cv`, `POST /api/cv/save`, `POST /api/cv/parse` — pure-text `__`-delimited CV parser & persistence
  - `GET /api/extras`, `POST /api/extras`, `DELETE /api/extras/{id}` — extras bank CRUD
  - `GET /api/github/repos`, `POST /api/github/sync`, `PATCH /api/github/repos/{id}/eligible` — GitHub repo + README fetcher with 24h SQLite TTL cache
  - `POST /api/tailor` — pre-filter top 10 candidates → strict JSON Schema LLM call (`LlmOverride` BYOK or server `.env`) → Rust hard-cap post-validation → hallucination check → SQLite history
  - `GET /api/tailor/history`, `DELETE /api/tailor/history/{id}` — restore or delete past tailored runs
  - `POST /api/ats/score` — deterministic keyword extraction, boundary-safe match %, word budget & bullet-length warnings
- **Desktop / Mobile Shell (`src-tauri/`)** — Tauri v2 config wrapping `frontend/dist`

## Quick Start

### 1. Run Backend Tests & Export TypeScript Types

```bash
cd backend
TS_RS_EXPORT_DIR=../frontend/src/types cargo test
```

### 2. Run the Rust Backend

```bash
cd backend
cp .env.example .env   # Optional if providing NVIDIA NIM / Gemini keys via Settings UI
cargo run
```

Runs on `http://127.0.0.1:3001` and applies `migrations/001_init.sql` automatically.

### 3. Run the React Frontend

```bash
cd frontend
npm install
npm run dev
```

Runs on `http://localhost:5173`.

### 4. Build / Run with Tauri v2 (on a machine with Tauri system deps)

```bash
npx @tauri-apps/cli@latest dev
npx @tauri-apps/cli@latest build
npx @tauri-apps/cli@latest android init
npx @tauri-apps/cli@latest android dev
```
