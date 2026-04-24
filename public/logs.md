# Changelog

## v0.1.0 — 2026-04-24

Initial public release. I loved it and used it for my own world building. Now making it open source and publishing on Github pages, in case it help others.

- Two-pane layout: left sidebar for navigation, right pane for editing.
- Dark mode default (I love dark mode); light/dark toggle on the top-right (Header).
- Section editor supporting both object and array shapes.
- Array sections render as list views with:
  - Click-to-expand rows.
  - Native HTML5 drag-drop reorder.
  - Stable per-item `id`s auto-generated on creation and backfilled on load.
- Field types: `string`, `text` (multi-line textarea), `number`, `boolean`, `array`, `object`, `null`, `relation`.
- Relations:
  - Preset-declared (e.g. `friends`, `species`).
  - User-declared on the fly via the type dropdown and a target-section modal.
  - Optional symmetric mode with per-side notes.
  - Cascade delete scrubs refs across all relation fields when an entity is removed.
- Home pane with **New project**, **Open file**, **Save to file** (filename dialog with date/time suffix options).
- Hash-based URL routing: `/#/<section>` for bookmarkable deep links; invalid routes fall back to Home.
- Preset-driven suggested-fields panel below every object editor.
- Docs and Logs pages rendered from shipped markdown files.
- Fully static — deploys to GitHub Pages with no backend.
