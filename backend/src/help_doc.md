# CV Studio — In-App Help Reference

CV Studio is a mobile-first CV editor with live A4 preview, AI tailoring, JD tracking, and multi-source GitHub/Vault/Raw integration.

## Hub & Workspace
- **Hub:** icon grid for JDs and CVs; the Base CV is the template source. Each CV tile has a Duplicate CV action (also syncs to the backend when connected).
- **Workspace top bar:** `[AI]` on the left; centered CV name (tap to open CV metadata sheet); `[Sources]` and `[Settings]` on the right. There is no bottom bar.
- **Navigation:** system/Android back closes UI in order: popover/sheet → deselect → close Preview flap → sub-editor → Edit → Hub.

## Preview
- **Preview flap:** a semi-circle handle on the right edge. Swipe right-to-left or tap to open Preview; swipe left-to-right or use back to close.
- **Live / Diff toggle:** Live shows the current CV. Diff renders inline green additions, red struck-through removals, and layout badges directly on the sheet, with Accept All / Reject All. Diff auto-activates when an AI edit proposal is pending.
- **Selection dock:** 1/2-column layout and section break controls live in the Preview selection dock.
- **Multi-page:** page gaps, `Page X / Y`, manual break banners, and per-section/per-entry breaks are rendered in preview and preserved in print/PDF/HTML.

## Edit Outline
- Drag handles are always visible for reordering.
- Right-aligned soft-crimson **Add Section** / **Add Entry** actions.
- **Add Section** opens a sheet to choose a kind/template: About/Summary, Experience, Projects, Skills (2-col), Education, Certifications, Contributions, Languages, Custom.
- Section actions include duplicate section.
- **Node editor:** indent/outdent, duplicate entry, move entry to another section, and per-entry page-break toggle.

## AI Chat
- `@` mentions reference CV sections/entries, and `@group` mentions reference GitHub source groups.
- **Use JD** toggle includes the active JD in the prompt.
- **Stop** aborts generation and restores the last prompt into the input.
- **Copy:** tap a message to reveal its copy button. Error messages always show **Copy error details**, which copies the error text plus the raw LLM response.
- **Thinking:** tap Thinking while the model works to expand its reasoning (shown when the provider returns any; enable Reasoning in Settings) and stop the response from there.
- The assistant can also answer questions and fetch details from your CV, JD, GitHub, and Vault in chat (no CV change) — e.g. "What projects do I list for this JD?"
- Assistant replies are muted grey.
- App-help questions are answered as plain-text help messages with no diff card; CV edit requests return a proposal with a View Diff action.
- You can also ask the assistant to add/save/log/remember a contribution, achievement, hackathon, award, or project directly to your Vault; it creates the Vault entries and confirms in chat.

## Sources
- **GitHub:** multi-source repo groups (for example Personal, Team, Startup). Add a label + owner, remove a source, sync one source or Sync All, and filter repos by group chip or search.
- **Vault** and **Raw** source views remain available.

## Settings
- **API config:** provider, API key, model, Advanced backend URL, Test, Reset.
- **Reasoning** toggle defaults OFF. **max_tokens** supports 512–16384 (default 4096). **Temperature** supports 0.0–1.5 (default 0.2).
- **Default Contact Profile:** full name, degree tag, phone, email, location, and editable links; use **Apply to current CV** to populate the active CV header.
- **CV Density / Fit:** Compact, Balanced, Spacious presets plus fine controls for font scale, line height, page margin, and section gap.
- **Pagination:** 1 Page / Multi-Page.

## History & Export
- Undo/Redo is available from the Preview toolbar (and keyboard shortcuts in the workspace).
- Export the active CV as PDF, printable HTML, or JSON.
