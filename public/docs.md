# Zoey Nyxx — World building - Documentation

This world builder is created by Kapil Sharma for his own world building of Zoey Nyxx.

It is a static, browser-based worldbuilding database. It runs entirely in your browser — your data never leaves your browser/computer, unless you explicitly save a file.

The project is also opensourced - You can check the source code at [GitHub](https://github.com/kapilsharma/zoeynyxx)

## Getting started

Open the sidebar:

- **Home** — project-level actions: New project, Open file, Save to file.
    - Make sure you save the JSON file locally and load it next time. There is no backend database and your project is saved in your browser's local storage, but you may want to keep your local copy saved.
- **Docs** — this page.
- **Logs** — Version history. (Not mportant for you, if you are only using it for world building)
- **Sections** below are your worldbuilding categories (characters, places, species, timelines, etc.). You can rename or remove them, and add new ones with the input at the top.

## Data model

Each top-level section is either an **array** (a list of items) or an **object** (a single keyed bag of fields).

- **Array sections** show a list of rows. Each row is an entity with its own stable `id`, and can be referenced from other sections.
- **Object sections** are free-form key/value pairs.

Every field in an object has a type: `string`, `text`, `number`, `boolean`, `array`, `object`, `null`, or `relation`.

### The `text` type

For long-form content (plot summaries, chapter outlines, notes), switch a field's type from `string` to `text`. The editor becomes a full-width, vertically resizable textarea.

However, I'll not recommend to write your whole novel in this tool, at least not right now. Problem is storage. Local storage in browser can save up to 5 mb data. This ideally mean you can write whole novel here, but it can get slow as the size increases.

## Relations

Relations link one entity to another. Examples:

- A character's **friends** → other characters (symmetric — linking A to B also links B to A).
- A character's **species** → a species entry.
- A timeline event's **characters** → who was involved.

Each link can carry its own free-text note (so the note about someone on *your* character sheet can differ from theirs about you).

When you delete a referenced entity, dangling refs are automatically cleaned up across all relation fields.

### Creating a relation on the fly

1. Add a field to an object (e.g. `species` on a character).
2. Open the field's type dropdown.
3. Pick **relation**.
4. A dialog asks for the **target section** and whether it's **symmetric**.
5. The field switches to a relation editor: pick existing items from the dropdown or create a new one with `+ create new…`.

Relations you declare this way live in `_relations` inside your JSON, so they travel with your saved files.

## Reorder and navigation

- **Drag** the `⋮⋮` handle on any list row to reorder.
- **Click** a row to expand it inline; click again to collapse.
- The URL reflects the current section (`#/characters`), so deep links are bookmarkable.

## Saving your work

- **Autosave:** every change is written to this browser's `localStorage` immediately.
- **File backup:** Home → **Save to file** downloads a JSON snapshot. The dialog lets you pick a filename and toggle date/time suffix.
- **Restore:** Home → **Open file** loads a JSON snapshot and replaces current data.
- **Cross-device:** localStorage is per-device. Use file export/import to move between machines.

## The preset

`preset.json` shipped with the app defines each section's default field suggestions and built-in relations (like `friends` between characters, or `species` → species). It's a starting point; you can always add new fields, or declare new relations on the fly.

## To do

- [ ] Generate a preset or example world. (Can't ship Zoey Nyxx world, it's my unpublished world)