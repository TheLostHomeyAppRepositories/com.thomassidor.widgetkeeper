---
paths:
  - "widgets/*/public/*.css"
  - "widgets/spacer/public/kit.js"
  - "dev/schemes-preview.html"
  - "test/color-scheme.test.ts"
  - "test/widget-surface.test.ts"
---
# Widget styling

Homey's guide: https://apps.developer.homey.app/the-basics/widgets/styling. Homey injects its stylesheet into every widget frame; in the dev previews and renders none of its tokens is defined. Reasons and dates: `.claude/history/claude-md.md`, *Widget styling*.

## Homey's tokens
- **Frame:** `body.homey-widget` (16 px padding), `.homey-widget-small` (8), `.homey-widget-full` (0; the transparent widgets). `.homey-dark-mode` is set by the SDK about 1 s in.
- **Spacing:** `--homey-su` = 4 px; `--homey-su-1` … `-8` = 4 … 32 px.
- **Type:** `--homey-font-size-small/default/large/xlarge/xxlarge` = 14/17/20/24/32 px with `--homey-line-height-*` = 20/24/28/32/40; weights `--homey-font-weight-regular/medium/bold` = 400/500/700. Natively only 14 regular, 17 any weight, 20 medium, 24/32 bold. The `.homey-text-*` classes have no documented sizes: set the variables.
- **Colours:** `--homey-text-color` (`-light`, `-white`, `-blue/green/orange/red`, `-highlight/success/warning/danger`), `--homey-background-color`, `--homey-color-mono-000…1000`, `--homey-color-blue/green/red-050…900`, `--homey-color-orange-500`, the semantic ones. `transparent` in `widget.compose.json` makes a see-through widget.
- **Lines, radius, icons:** `--homey-line(-light)`, `--homey-line-color(-light)`, `--homey-border-radius-small/default` (5 and 10 px on the Homey; our fallbacks 3 and 14), `--homey-icon-color-*`, `--homey-icon-size-small/regular/medium` = 14/16/20 px; icons are an SVG `mask-image`.
- The Homey's real values differ from many of our fallbacks (red `#D81C1D`, green `#3FC700`, orange `#FF8400`, blue `#0082FA` light and `#339BFB` dark, dark text `#E4E4E7`, muted `#999AA3`, dark background `#1F2029`), so the previews don't look exactly as on the Homey. `dev/schemes-preview.html?tokens=homey` sets them. **The fallbacks stay** (the user's decision: the default must look as before).

## How this project uses them
- Every widget defines its own aliases on its root (`--ew-*`, `--qa-*` …; not `:root`, so the previews' light-mode overrides inherit), each a Homey token with the spec's dark-theme value as fallback. A 4 px step is `--homey-su-N`, a 20 px icon `--homey-icon-size-medium`, a 1 px line `--homey-line(-light)`. The font is set on `html`, so Homey's own on `body` wins.
- Chosen exceptions: the 12/16 label size; the native tile's 10 px radius and dark fills (`#181920`, `#2B2C36`, `#2E3039`); Sensor Alarms' 14/18 text; the thermostat's 12/16 button text; the alarm and temperature colour pairs (they pass 4.5:1).
- Not switched, as it could change the look: `--homey-text-color-danger` for errors (we use `--homey-color-red`), `--homey-icon-color-*`, `--homey-border-radius-small` for the heatmap cells, the `.homey-text-*` classes.
- **A tile's dark fill is `var(--wk-surface, #hex)`** and its class goes in kit.css's tile lists (outline and shadow; `test/widget-surface.test.ts`): a web dashboard's *Widget background* sets it.
- **Old browsers** show the web dashboards (iPads with Safari 15): container units (`cqw`, `cqh`) need an `@supports not (width: 1cqw)` fallback, `color-mix()` (from 16.2) an `@supports not` one. `inherit` inside a `font:` shorthand makes the whole rule invalid.
- `kit.css` ends with one rule that cuts animations for reduced motion, for every widget and the web page. A busy spinner needs a rule of its own there to keep turning (Flow Buttons', the Keypad's).
- Android zooms all text once more on top of tokens that already hold the system font scale, so `undoTextZoom()` divides the font tokens by the measured zoom. Fixed px sizes keep the zoom once.
- **Check a styling change:** `npm run screenshots` before and after, on the same machine. Every image you didn't mean to change is byte-identical.

## Colour style (`colorStyle`: `soft` "Muted", `deep` "Vivid")
- Every widget with a state colour has it, but Weather (its `theme` has Vivid), Clock, Cameras, Spacer and the Smart Stack.
- `kit.css` defines each colour in two sets on `.wk` (the widget root, set by `applyColors(root, {style, color, fallback})`): `--wk-<name>-bright` and `--wk-<name>-shade` (5.2–7.2:1 with white text; yellow has no shade that reads), each with its text `--wk-on-<name>-<set>`. `--wk-<name>` is the style's pick for tinted tiles: bright in Muted (22 % into the tile), the shade in Vivid (`.wk.wk-deep`, solid with `--wk-on` text). `data-wk-color` gives `--wk-c`/`--wk-on` and both sets.
- **Tinted** widgets (Quick Actions, Sensor Alarms, Locks, Device Values, Lights, Curtains, Notes, Timers, Flow Buttons, Variables, Price): Muted tints, Vivid solid shades. **Already solid** ones (Thermostat's and Variable Presets' lit button, Heatmap, Media, Activity Dots): Muted the shades, Vivid the bright colours (the user's choice). Days Since's bar is 50 % and Room Health's marks 60 % in Muted. Electricity and Charts put `wk` on the root and only strengthen the areas in Vivid.
- **The palette** (kit.js `COLORS`, `TILE_COLORS`): blue, red, orange, yellow, green, purple, teal, cyan, indigo, pink, brown, grey; every colour dropdown offers all twelve. Flow Buttons, Dashboard Shortcuts, the Keypad and Activity Dots keep a neutral grey of their own; the charts' default series order is the first six.
- `test/color-scheme.test.ts` checks the settings, kit.css's sets, the mounts and that each CSS has Vivid rules. `dev/schemes-preview.html` shows Muted, Vivid and Vivid with another colour (`?mode=light`).

## Tile shadows
- In light mode the transparent widgets' tiles have the native tiles' soft shadow, `--wk-tile-shadow` on kit.css's tile list (`:where()`, so a widget's own wins), `none` in dark mode. The frame clips it at the widget's edges (the user's choice over insetting the tiles); a tile widget's page (`wk-tiles`) keeps 6 px under its body (`--wk-shadow-room`), counted in the height.
- The app setting `tileShadow` (on unless `false`) turns it off: `wk-flat` on the page's html, kept in `localStorage` `widgetkeeper.tileShadow`, so a load draws right at once.
- **No route of its own** (the user's decision: no extra request per widget): `tileShadow` rides along in answers the tile widgets read anyway (the tile names' wrapper, `/time-format`, some `/state`s), read by `takeTileShadow(res)`; every tile widget's mount calls `wireTileShadow(Homey)` for the event `tileshadow:state`. `test/widget-surface.test.ts` and `test/tile-shadow.test.ts` check both ends.
