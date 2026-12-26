# cvvvvvvvvv — Deterministic Resume Tailor Studio

Custom 1-page resume builder with a fixed A4 template matching your uploaded PDF, backed by a Rust (Axum + SQLite) deterministic data pipeline.

## Structure

- `backend/` — Rust (Axum, Tokio, SQLx SQLite, `schemars`, `ts-rs`, `reqwest`)
  - `src/models.rs` — Core CV data contract locked to your CV layout (`ABOUT ME`, `CERTIFICATIONS`, `SKILLS`, `PROJECTS`, `EDUCATION`, `EXPERIENCE / INTERNSHIPS`, `LANGUAGES KNOWN`)
  - `src/config.rs` — Configurable LLM provider (`nvidia_nim`, `gemini`, or `openai_compatible`)
  - `src/db.rs` & `migrations/001_init.sql` — SQLite schema for base CV, extras bank, GitHub repo cache, and tailored CV history
  - `src/ats.rs` — Deterministic word budget & bullet-length scorer (JD keyword matching in Phase 3)
  - `src/parser.rs`, `src/github.rs`, `src/tailor.rs` — Phase 2/3 module stubs ready for implementation
- `frontend/` — React + TypeScript + Vite + Zustand + `react-to-print`
  - `src/types/` — Auto-generated directly from Rust via `ts-rs`
  - `src/components/preview/CvSheet.tsx` — Fixed single-column A4 template with `ResizeObserver` overflow detection
  - `src/components/preview/AtsBar.tsx` — Live word count, A4 height indicator, API health, and Print-to-PDF export
  - `src/components/workbench/` — Direct Edit, Tailor JD, Base CV, GitHub, and Extras tabs
  - `src/styles/print.css` — `@page { size: A4; margin: 10mm; }` print-safe rules

## Quick Start

### 1. Export TypeScript Types from Rust

```bash
cd backend
TS_RS_EXPORT_DIR=../frontend/src/types cargo test export_bindings
```

### 2. Run the Rust Backend

```bash
cd backend
cp .env.example .env   # Configure LLM_PROVIDER (nvidia_nim or gemini) and API key
cargo run
```

Backend runs on `http://127.0.0.1:3001` and initializes `cv_builder.db` automatically.

### 3. Run the React Frontend

```bash
cd frontend
npm install
npm run dev
```

Frontend runs on `http://localhost:5173`.
