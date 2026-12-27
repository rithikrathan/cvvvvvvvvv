# UI Audit — CV Studio

Audit of the pre-redesign interface against the 9-point quality floor and the Raven
"Crimson Night" design system.

## Score Before

| Point | Result | Finding |
| --- | --- | --- |
| 1. Direction | Fail | Warm orange accent over zinc/slate neutrals did not match the Raven identity; mixed borders and shadow depths. |
| 2. Hierarchy | Fail | 5-tab workbench plus duplicate AI/Settings buttons split attention; Preview toolbar carried too many pills. |
| 3. Navigation clarity | Fail | Mobile showed a top tab bar and a separate bottom nav with different destination sets; Preview was a fifth tab. |
| 4. Density / touch targets | Fail | Square icon targets were 28–34px; mobile needed 44px; add/edit rows mixed full-width and snug controls. |
| 5. Typography | Partial | Serif UI and mono numeric styles were present, but counts lacked consistent `tabular-nums`; long explanatory walls of copy crowded panels. |
| 6. Color & contrast | Fail | Orange `#f97316` and old slate tokens; small accent text used orange hover tones; blue link hex in print CSS; status colors not tokenized consistently. |
| 7. Anti-slop | Fail | Nested bordered cards, side-accent stripes on list rows, `transition: all`, hover rules ungated for touch, uneven radii/shadows. |
| 8. Motion | Partial | Some transitions animated layout properties; no reduced-motion fallback; no gesture-driven Preview Sheet. |
| 9. States & accessibility | Fail | Dialogs lacked `aria-modal`, tabs lacked arrow-key support, no Android back-stack handling, focus rings inconsistent. |

## Key Before / After

- **Navigation**
  - Before: desktop 5 tabs (`Edit CV`, `Vault`, `GitHub`, `Base CV`, `Settings`) + header AI button; mobile top tabs + bottom nav with a separate Preview view.
  - After: 4 destinations (`Edit | Sources | AI | Settings`). Desktop uses a 380px workbench with an underline tab bar and an always-visible Preview Stage. Mobile uses only one 4-item bottom tab bar and a gesture-driven Preview Sheet opened from a docked Peek Bar.
- **AI editing**
  - Before: left-side FAQ/dropdown drawer with instruction box, scope select, four checkboxes, and an "include JD" toggle; results reviewed in a separate pending diff panel.
  - After: persistent conversational `AiChatTab` in Zustand; `@` mention autocomplete targets sections, repos, vault entries, JD, extras, and whole CV. Scope/flags derive from mentions. Assistant replies render client-side line diffs per section with inline unverified warnings, per-section Accept/Reject, Accept All, and an in-place Undo after applying.
- **Preview**
  - Before: pipe-separated metrics strip with word/ATS pills, duplicate AI button, page-break dashed guides, scaled floating action bars inside the zoomed sheet.
  - After: compact toolbar with mono status (`1/2 · 223w`), zoom cluster, square PDF/Undo icon buttons; dark non-printing gap bands at page boundaries; an unscaled bottom-center blurred selection dock with 48px icon-only actions.
- **Sources**
  - Before: three separate tabs with explanatory essays, always-open 7-field vault form, TTL/character-limit copy, injected API path jargon.
  - After: one `SourcesTab` with `Vault | GitHub | Raw` segmented switcher; new vault entries open in a flat bottom sheet; compact repo rows; plain raw editor.
- **Settings**
  - Before: three bordered panels, long privacy callout, provider select + model preset select + model ID input.
  - After: flat hairline rows for Provider, API Key (eye/clear + `Autofilled`/`Local only` tag), single Model input with `<datalist>`, Layout, and collapsible Advanced (Base URL, Backend URL + Test, Reset defaults).

## Anti-Slop Check After

- Flat tonal surfaces with single horizontal hairlines; no nested bordered cards.
- No vertical side-accent stripes on UI cards.
- No `transition: all`; transitions list explicit color/background/border/transform/opacity properties only.
- Hover states are gated with `@media (hover: hover) and (pointer: fine)`.
- `prefers-reduced-motion: reduce` neutralizes non-essential transitions and animations.
- All hardcoded orange/slate/blue UI colors removed; paper preview remains `#FFFFFF` with `#000000` ink.
