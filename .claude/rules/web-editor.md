---
paths:
  - "settings/dashboard-editing.js"
  - "settings/dashboard-settings.js"
  - "settings/dashboard-pickers.js"
  - "settings/dashboard-layout.js"
  - "settings/dashboard-front.js"
  - "settings/dashboard-icons.js"
  - "settings/dashboard-nav.js"
  - "lib/iconPicture.ts"
  - "test/web-editor-safety.test.ts"
  - "test/web-front.test.ts"
  - "test/web-icons.test.ts"
  - "test/web-layout.test.ts"
  - "test/web-nav.test.ts"
  - "test/web-page-settings.test.ts"
  - "test/web-dashboards.test.ts"
---
# Web dashboards: editor, front page and side pane

Reasons, dates and what was tried: `.claude/history/web-dashboards.md`.

## Saving
- **Every change is saved at once**, `PUT` queued in order on `wd.saving`; there's no Save for a dashboard. When nothing changed meanwhile the editor takes the app's normalized copy. No save of a dashboard runs after its delete.
- **A save from an older copy** (another browser or a sync changed it since): the page sends `rev`, `revisionOf()` of the copy its edits started from, made the same way on both sides (a test compares them). `saveEdit()` answers `{stale: 'base'}`, the page sends its base, and `mergeEdits()` (`lib/dashboardSync.ts`) keeps both sides' changes. A clash or a deleted dashboard saves nothing and offers **Save anyway** (`force`) and Discard. A new field that only the web has must be merged there too.
- **A failed save stays on screen** (`showSaveProblem()`: Try again, Discard). Done says *Saving…* and waits at most 5 s (`wd.saved()`).
- **Undo** (`withUndo(message, change)`, 8 s): the arrows, remove, a drop, fewer columns. `persist()` and `clearRoot()` dismiss it, so it can't undo over a later edit.
- **Delete a dashboard:** it goes from the page at once, the app deletes it 8 s later (`commitDelete()`; `pagehide` sends it now), so Undo restores nothing.
- Done leaves with `leaveEditor()`: a step back when the editor was opened from that view, else `location.replace()`; it goes to the view itself when the address hasn't changed after 400 ms.
- Everyone showing a dashboard sees a change (`webdashboards:state`, `web-wall.md`).

## The editor
- **Widgets stay live in the editor** (the user's choice): a tap operates one; only a drag or resize turns its frame's pointer events off.
- Each widget's bar is its header and drag handle (pointer events). A drop is one `moveTo()` and save; Escape cancels. The frame isn't moved while dragging.
- **Wide widgets** (`span` 2–6, `at[j]` its place in each covered column; the user's brief: spanning columns only, no rows or free placement). `settings/dashboard-layout.js`: `expand()` puts a cover in each covered column, `collapse()` turns them back, `place()` gives every top. The editor works on expanded columns (`editable()`/`stored()`), and `placeCovers()` decides where covers go from the screen, so all columns agree. Without wide widgets nothing is laid out differently.
- **Copy to…** (one widget; copy only, no move, the user's choice): `copyWidget()` takes tile names along; timers and other per-instance state stay with the original. A full dashboard is refused, one behind another code asks it.
- **The settings dialog** (`editWidget()`): cards from the manifest's sections. `settingSections()` reads them from the English titles' convention (`widget-settings.md`; the mock's copy in `dev/mock-web-api.js` is checked equal). Save and Cancel; leaving with changes takes a second go. A widget just added isn't saved until Save.
- **Live preview** beside it: the widget's own page with the draft, instance `web-preview-<widget id>`, reloaded 400 ms after a change. None for another app's widget.
- **Add widget:** a search and the groups of `WIDGET_GROUPS`; **a new widget goes in a group** (`test/web-screen.test.ts`) and has `web.about.<type>`.
- **Pickers** (`dashboard-pickers.js`): devices by room, one tap for a single one; values (`chooseValue()`, `GET /web/values?type=`, `CAPABILITY_SLOTS`), stored exactly as the autocomplete's item so Homey's own settings read them; `autocompletePicker()` shows a `hint` row as text. Chips wrap; at ≤ 720 px they're one row.
- Dialog scrollbars are one `:where()` rule in `dashboard.css`.

## Front page
- Cards (`dashboardCard()`: a miniature from the widgets' previews), sections of the user's own, New dashboard in each, then a quiet carousel of widget types. Its edit mode (`#/edit`): order, sections, Duplicate, Delete, the pen. Kept on the Homey (`PUT /web/front`), so every browser sees the same.
- `arrangeCards()` (the Widget Builder's home too): **a finger or pen drags a card by its grip only**, or a swipe would reorder instead of scroll; arrow keys move a focused card. Its `pointerdown` skips buttons and links, or the grid's capture takes their click.
- Folding a section is per browser (`widgetkeeper.web.frontFolded`).
- Icon-only `confirmButton()`s draw *Tap again* beside them, as touch has no tooltip.
- **Settings** (`pageSettings()`): tabs under *All browsers* (Header, Sync, Backup: on the Homey), *This browser* (Screen, Kiosk, Sign-in) and *App settings*. Say which a new one is. Dark or light stays here, not beside the editor's Theme (the user: the same control twice).

## Side pane (`dashboard-nav.js`)
- `.wd-nav` is `root`'s sibling, so redrawing the page never moves a frame. Floating, or kept open from 1000 px (`PIN_MIN_WIDTH`); in an editor a kept-open one stays, dimmed and `inert`, so the dashboard keeps its width. Gone in kiosk mode, unless `nav=1`.
- Its order, hidden rows and folding are **per browser** (`widgetkeeper.web.nav`; the user's choice). Hidden is stored, not shown, so a new dashboard appears by itself. Rotate follows its order.
- A row is just the name (and icon); a picture of the columns was tried and dropped. The user also turned down making the pane the whole navigation (the front page keeps its pen and edit mode), and icon-only Customize and Keep open: they're rows with text in the foot. The home button beside the pane's button goes to the front page.

## Icons and the header (`dashboard-icons.js`)
- An icon is an id of the icon settings', or an uploaded picture as a data URL (`isIconPicture()`, `lib/iconPicture.ts`: PNG, JPEG or WebP, at most 16,000 characters; **never SVG**, which could hold a script: an uploaded one is drawn to pixels by `pictureIcon()`). The Widget Builder's icons use the same.
- `webFront.brand` `{name?, icon?}` replaces the page's name and logo, but not on the sign-in, password and off screens.

## Backup and restore
- On the web dashboards only (the user's choice; on my.homey.app the settings page can't download). `WebBackup` `{format, version: 1, app, exportedAt, dashboards, front, tileNames, designs, inputs}`; chosen dashboards, each with its widgets' tile names and the Widget Builder designs, ready-mades and Flow inputs they show. Not Notes' texts, Days Since's counters, or feeds (their addresses are secrets).
- **Restore merges** (the user's choice): a stored id is replaced in place, a new one added while there's room, the rest stays. `front` is only taken with `complete`. An input that's here stays as it is.
- The page builds the request field by field, so **a new field in the file goes there too**.
