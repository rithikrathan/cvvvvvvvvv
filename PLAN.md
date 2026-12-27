# CV Studio — Active Redesign & QoL Plan (Locked Contract)

Single source of truth for parallel workers. Edit **only** your assigned files. No Voicy TTS. Do not run `./build` or touch `NVIDIA_API_KEY`.

## Shared Exact Contracts

### 1. Backend Models (`backend/src/models.rs`)
- `LlmOverride` adds:
  - `#[serde(default)] pub max_tokens: Option<u32>` (clamped `512..=16384`, default `4096`)
  - `#[serde(default)] pub temperature: Option<f32>` (clamped `0.0..=1.5`, default `0.2`)
  - `#[serde(default)] pub reasoning_enabled: Option<bool>` (default `false`; when `false`, sends provider-specific disable flags: OpenAI-compatible `chat_template_kwargs: { "thinking": false, "enable_thinking": false }` for reasoning/Nemotron models safely omitted/tolerant on error, Gemini `generationConfig.thinkingConfig.thinkingBudget = 0`)
- `AiEditResponse` adds:
  - `#[serde(default = "default_reply_mode")] pub reply_mode: String` (`"edit"` or `"help"`)
  - `#[serde(default)] pub assistant_message: Option<String>` (plain-text help answer or short note; when `"help"`, `proposed_cv == req.cv` and `diffs == []`)
- `CvNode` adds:
  - `#[serde(default)] pub page_break_before: bool`
- Sync TS types in `frontend/src/types/`: `LlmOverride.ts`, `AiEditResponse.ts`, `CvNode.ts` (optional `page_break_before?: boolean;`), and create `GithubSourceGroup.ts`:
  ```ts
  export interface GithubSourceGroup {
    id: string;
    label: string;
    owner: string;
  }
  ```

### 2. Backend App-Help Skill (`backend/src/help_doc.md` + `backend/src/tailor.rs`)
- `backend/src/help_doc.md` documents CV Studio's real UI and workflows concisely for `include_str!("help_doc.md")`.
- `tailor::ai_edit_cv` auto-classifies whether `req.instruction` is an app-help / how-to / usage question (no CV mutation requested) vs a CV edit/tailor/layout instruction.
- For `"help"`, call the LLM with `help_doc.md` as plain-text system context (no JSON schema enforcement), return `reply_mode: "help"`, `assistant_message: <answer>`, `proposed_cv: req.cv.clone()`, `diffs: vec![]`.
- Note: also export a lightweight helper or deterministic pre-check for obvious app-help questions and keep all existing `tailor` tests passing.

### 3. Frontend Store & Types (`frontend/src/store/useCvStore.ts` + `frontend/src/api/client.ts`)
- `api.aiEdit(body: AiEditRequest, baseUrl?: string, signal?: AbortSignal): Promise<AiEditResponse>`
- `CvDensitySettings`:
  ```ts
  export type DensityPreset = 'compact' | 'balanced' | 'spacious' | 'custom';
  export interface CvDensitySettings {
    preset: DensityPreset;
    fontScale: number;    // 0.85..1.15, balanced = 1
    lineHeight: number;   // 1.15..1.55, balanced = 1.32
    marginMm: number;     // 6..18, balanced = 10
    sectionGapPx: number; // 6..20, balanced = 12
  }
  ```
- `UserSettings` adds (with safe defaults + localStorage migration):
  - `maxTokens: number` (`4096`)
  - `temperature: number` (`0.2`)
  - `reasoningEnabled: boolean` (`false`)
  - `defaultContact: Header` (seeded from `MOCK_CV.header`)
  - `githubSources: GithubSourceGroup[]` (migrates existing `githubUsername` into `{ id: 'src-personal', label: 'Personal', owner }` if non-empty)
  - `cvDensity: CvDensitySettings` (`{ preset: 'balanced', fontScale: 1, lineHeight: 1.32, marginMm: 10, sectionGapPx: 12 }`)
- `ChatMessage` adds `replyMode?: 'edit' | 'help'`.
- Store adds state & actions:
  - `previewViewMode: 'live' | 'diff'` + `setPreviewViewMode(mode: 'live' | 'diff')`
  - `activeDiffMessageId: string | null` + `setActiveDiffMessageId(id: string | null)`
  - `openDiffPreview(messageId: string)`
  - `duplicateSection(sectionId: string)`
  - `duplicateNode(sectionId: string, nodeId: string)`
  - `moveNodeToSection(fromSectionId: string, nodeId: string, toSectionId: string)`
  - `setNodePageBreak(sectionId: string, nodeId: string, value: boolean)`
  - `applyDefaultContactToCv()`
  - `duplicateCvEntry(id: string): CvEntry | null`
  - `addGithubSource(label: string, owner: string)` / `removeGithubSource(id: string)`
- Note: `completeChatEdit` automatically switches `activeDiffMessageId` and `previewViewMode = 'diff'` when `diffs.length > 0`, and adds `completeChatHelp(id, message, llmLabel)` for plain-text help answers.

### 4. Frontend Templates (`frontend/src/utils/cvTemplates.ts`)
- `export interface SectionTemplate { kind: SectionKind; label: string; heading: string; description: string; layout: SectionLayout; }`
- `export const SECTION_TEMPLATES: SectionTemplate[]`
- `export const DENSITY_PRESETS: Record<'compact' | 'balanced' | 'spacious', CvDensitySettings>`
- `export function pageHeightPxForMargin(marginMm: number): number` — returns printable inner height in px at 96 DPI: `Math.round(((297 - 2 * marginMm) * 96) / 25.4)`. (At `10mm`, `1047px`.)

### 5. UI / UX Locked Decisions
- **Safe area:** `MainActivity.kt` stays the single native inset owner (`view.setPadding(bars.*)`). CSS sets `--safe-top/right/bottom/left: 0px` so insets are never double-counted. Tighten excessive header/footer padding.
- **Navigation (no bottom bar):** `Edit` is default CV workspace view. Symmetric top bar: `[AI]` left | centered CV title (tap for metadata sheet) | `[Sources] [Settings]` right. No `<-` back button in CV header. Replace remaining `ArrowLeft` with `ChevronLeft` (`<`). Hardware/Escape back: `popover/sheet -> deselect -> close preview flap -> sub-editor -> Edit -> Hub`.
- **Right-edge semi-circle preview flap:** Replaces `.mobile-peek-bar`. Pinned vertically centered/thumb-height on the **right edge**. Swipe right-to-left (`←`) or tap opens Preview sliding in from the right; swipe left-to-right (`→`) or back closes it.
- **Preview Diff View:** `Live / Diff` pill toggle in Preview toolbar; auto-activates when a pending AI proposal exists. Renders inline green additions, red struck-through removals, and layout badges directly on the A4 sheet with Accept All / Reject All controls.
- **Multipage Parity & Editing Tools:** Match `print.css` and `pdfExport.ts` classes verbatim to `CvSheet.tsx`. Apply `--cv-margin-mm`, `--cv-font-scale`, `--cv-line-height`, `--cv-section-gap`. Render real `.manual-break-banner` dividers for both `section.layout.page_break_before` and `node.page_break_before`, plus visual page gaps and `Page X / Y` numbers.
- **Edit View Cleanup (`DirectEditTab.tsx`):** Remove `.ol-kind-select` from existing sections, remove `1 Col`/`2 Col`, `Break`, and `Reorder` toggle mode, remove redundant helper text (`"Tap an entry to edit..."`, `"Use ↑ ↓..."`). Always show subtle `GripVertical` drag handles. Move `Add Section` / `Add Entry` to the **right-hand side** in tinted soft-crimson accent. Choose section `kind` only inside the new **Add Section** sheet (using `SECTION_TEMPLATES`). Add duplicate section, duplicate entry, move entry to another section, indent/outdent inside `NodeEditorSheet`, per-entry `page_break_before`.
- **AI Chat (`AiChatTab.tsx`):** Assistant responses in muted grey (`--ui-text-secondary`). Copy button on every user and assistant message. Stop Generating button (`AbortController`) restoring last prompt into `aiDraft`. Plain-text `help` messages with no diff card. `"View Diff"` action on pending proposals. `@group` mention autocomplete for `settings.githubSources`.
- **Settings (`SettingsTab.tsx`):** API knobs (`Reasoning` toggle default OFF, `max_tokens` 512–16384 default 4096, `Temperature` 0.0–1.5 default 0.2), **Default Contact Profile** editor + `"Apply to current CV"`, **CV Density / Fit Presets** (`Compact / Balanced / Spacious` + fine controls), `1 Page / Multi-Page`.
- **Sources (`SourcesTab.tsx`):** **Multi-source GitHub repo groups** (`Personal`, `Team`, `Startup`, etc. — add/remove, sync per group or all, filter chips).
- **Hub (`JdGridView.tsx`, `CvMetaSheet.tsx`):** Add Duplicate CV action, autofill new CV header from `settings.defaultContact`, remove clutter copy.
- **Typography & Alignment (`index.css`):** Bump UI chrome font sizes (`14.5–15px` body, readable serif stack, leave `.cv-sheet` font sizes untouched unless driven by `--cv-font-scale`). Fix `-_` icon+text baseline offset (`inline-flex; align-items: center`). Guarantee 3-dot menu z-index clearance.

## File Ownership (Disjoint)

### OpenCode (`%0`) — Spawn subagents for simple tasks
1. `frontend/src/styles/print.css`, `frontend/src/utils/pdfExport.ts`
2. `backend/src/help_doc.md`, `frontend/src/utils/cvTemplates.ts`
3. `frontend/src/components/hub/JdGridView.tsx`, `frontend/src/components/hub/CvMetaSheet.tsx`
4. `frontend/src/components/workbench/SettingsTab.tsx`
5. `frontend/src/components/workbench/SourcesTab.tsx`

### Antigravity `flash` Subagents — Complex tasks
1. Backend AI, API knobs, app-help skill & TS types: `backend/src/models.rs`, `backend/src/tailor.rs`, `backend/src/routes/generate.rs`, `frontend/src/types/LlmOverride.ts`, `frontend/src/types/AiEditResponse.ts`, `frontend/src/types/CvNode.ts`, `frontend/src/types/GithubSourceGroup.ts`
2. Store, API client & App shell nav: `frontend/src/api/client.ts`, `frontend/src/store/useCvStore.ts`, `frontend/src/App.tsx`
3. Preview flap, Live/Diff overlay & multipage engine: `frontend/src/components/preview/PreviewPanel.tsx`, `frontend/src/components/preview/CvSheet.tsx`
4. DirectEditTab cleanup, Add Section sheet & editing tools: `frontend/src/components/workbench/DirectEditTab.tsx`
5. AiChatTab overhaul (grey text, copy, stop+autofill, help, @group): `frontend/src/components/workbench/AiChatTab.tsx`
6. Design-system CSS overhaul: `frontend/src/index.css`
