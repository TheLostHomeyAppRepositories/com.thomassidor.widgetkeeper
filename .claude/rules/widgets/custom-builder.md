---
paths:
  - "settings/dashboard-builder.js"
  - "settings/dashboard-readymades.js"
  - "test/web-builder*.test.ts"
  - "test/custom-readymades.test.ts"
---
# Widget Builder: the builder page

`settings/dashboard-builder.js`, the web dashboards page's part `builder` (how parts and `wd` work: `.claude/rules/web-dashboards.md`). The model and the widget: `custom.md`; the Overview, the context bar and linked canvases: `custom-contexts.md`. Reasons, dates, what was tried and how it was clicked through: `.claude/history/widget-builder.md`.

## The pages
- `#/builder` (`renderBuilderHome()`): the designs and ready-mades as cards, Flow inputs, JSON feeds; `#/builder/edit` its edit mode; `#/builder/<id>` the editor. Not reachable from a browser held on a dashboard with a code.
- A card shows the real widget (`livePreview()`), loaded once in view.
- `drawStart()`, `renderBuilder()`: the ribbon (`ribbon()`, `COMMANDS`, `RIBBON`), the library on the left (Components, Ready-made, Layers), the canvas, the inspector on the right (Settings, Style, Rules). Wider than 960 px it's the window's height and each pane scrolls; below, stage, inspector, library.

## The canvas
- It's **the real widget in a same-origin frame** (`srcdoc`, `fillFrame()`; its stylesheet sets `html, body`, so it can't go on the page), `preview: true`, with an overlay of boxes on top. All pointer work is the overlay's `pointerdown` (`onOverlayDown()`, `partsAt()`), captured there, as the boxes are redrawn while a part moves.
- **Selecting:** the first tap takes the top-level component, a container whole; once entered, a tap takes the component under the pointer; tapping again goes to the next one under it; Escape goes up. Several: `b.multi` beside `b.selected`, always siblings.
- **Selection groups** (`group`, an id on siblings) are only the editor's; the widget ignores them, and `locked`. `change()` ends in `tidyGroups()`.
- **Nothing moves another component** (the user's decision): grids snap, they don't push. `makeRoom()` is gone.
- Guides and free-form snapping: *Snap guides* in View, per browser. Ctrl/⌘ skips snapping, Alt leaves a copy, Shift goes straight.
- **Zoom** scales the canvas: every pointer position goes through `toOverlay()`. Labels keep their size (`--wdb-z`).
- **By touch** a library entry is dragged by its icon only, so a swipe scrolls the list. A drag ends on `lostpointercapture` too, and one the browser breaks off is put back (`breakOff()`).
- Every edit goes through `ed()`, the canvas being edited, so contexts work; design-wide tools (Replace device, export, import, `everyPart`) cover every canvas.

- **Sizes:** in `KINDS` and `TILES` they're guide cells (times `STEP`, 3), in `WIDGETS` real grid cells. Always send `grid: 12` with a new design, or it's read as an old one and scaled by 3.

## Changing and saving
- `change()` draws at once, adds an Undo step (50, in memory) and saves 500 ms later (`PUT /web/designs`, queued on `wd.saving`); values are read again after 400 ms (`POST /web/designs/preview`, the draft without saving). A run of nudges is one step. Span, column width, colour style and theme are views, not steps.
- A save sends `base` and `by`; one changed elsewhere shows a message with *Load the newer one* or *Save as a copy*. A waiting change is sent on `pagehide`. The builder isn't told of another browser's changes: it reads when the home or a design opens.
- `roomFor()` refuses more than `MAX_PARTS`, also on import: the app would drop the rest silently.
- **Try a value** (`tryRows()`, `tryState()`) and `b.hiddenIds` are in memory, never sent.
- **A new Style setting goes in `LOOK_KEYS`**, or Copy look leaves it out.
- Icons through the page's `pickIcon()`, pictures too; values through `chooseValue()`; other sources through `sourcePicker()`.

## The inspector's shape (from the user's UX reviews; keep to it)
- Who's selected at the top (`inspectorHead()`), then tabs. **Settings is what it shows or does, Style how it looks**; what a tap does comes last.
- Each group is a panel of its own: a new group is just an `h4.wdb-h4` (`sheets()`). No boxes in boxes. *Position and size* is folded.
- A list's items are one line each, opened by a tap (`itemLine()`), one at a time.
- A hint only where it helps, for the choice picked; longer explanations are a tooltip (`checkLine()`). Reuse the normal widgets' own setting titles (`settingTitle()`).
- **One type scale:** the component's name 17/24 bold; a heading 14/20 bold; a setting's name 13/18 medium in the text colour; values, fields and rows 14/20; tabs and choices 13/18 medium; hints and readings 12/16 grey, nothing smaller. Weights 400/500/700. Never `inherit` inside a `font` shorthand: it makes the rule invalid.
- Every colour is `colourPicker()`: none or Automatic, the twelve, one of its own.
- Icons that mean the component are `BUILDER_ICONS`, not a home glyph borrowed for it; the ribbon's are `TOOL_ICONS`.

## Ready-mades (`settings/dashboard-readymades.js`)
- Plain data: the tiles (`TILES`) and `WIDGETS`, 31 of the normal widgets rebuilt from components. **Each must look very close to the real widget** (the user's bar), so lay it against `docs/screenshots/<id>.png`; those that couldn't are on the test's list of left-out ones, and a new widget is made or put there (`test/custom-readymades.test.ts`).
- Words come from the app's locale (`ctx.w(ns, key)`), names from the manifest, groups from `WIDGET_GROUPS`, temperatures from `ctx.scale`. Icons are grey: an icon's own colour is its accent.
- `ask` says what's asked first; cancelling adds nothing.

## Export and import
`exportCode()`: `{widgetkeeper: 'design', version: 1, …}` with linked ready-mades and linked canvases as copies, and the ready-mades Repeaters repeat bundled. No preview device, no Flow inputs, no Trust (`untrusted()`, on both ways).

**A new design-wide field** goes in `readDesign()`, `exportCode()`, `importDesign()` and, if only for contexts, `makeStandard()`: each lists them by hand. A context's own fields export whole.

## Testing
`test/web-builder-page.test.ts` drives the page with its requests answered by `api.ts`; the frame doesn't load in happy-dom and the overlay needs a layout, so click canvas work through in Chromium over DevTools on `dev/web-preview.html#/builder` (contexts: `#/builder/d-contexts`), light, dark and 390 px.
