---
paths:
  - "settings/index.html"
  - "settings/app-settings.*"
  - "settings/dashboard-app.js"
  - "lib/webAppSettings.ts"
  - "lib/deviceNames.ts"
  - "lib/timeFormat.ts"
  - "lib/temperatureUnit.ts"
  - "lib/tileShadow.ts"
  - "lib/UpdateNotice.ts"
  - "lib/release-notes.json"
  - "test/settings-page.test.ts"
  - "test/web-app-settings.test.ts"
  - "test/device-names.test.ts"
  - "test/time-format.test.ts"
  - "test/temperature-unit.test.ts"
  - "test/update-notice.test.ts"
---
# App settings: the settings page and what applies to every widget

Reasons and dates: `.claude/history/claude-md.md` (*Architecture*, *Diagnostics*).

## The settings page
- `settings/app-settings.js` holds the cards, markup and logic (`WidgetkeeperAppSettings.cards(Homey, {skin, web, away})`, styled by `app-settings.css` under `.wk-as`). `index.html` only folds each into a `<details>`; the web dashboards' Settings dialog shows the same cards as tabs. **A new card or control goes there, in both skins' terms** (`skin.button(kind)`, `skin.checkbox()`), never as markup in `index.html`.
- A new route it calls goes in `APP_SETTINGS_ROUTES` (`lib/webAppSettings.ts`; `test/widget-routes.test.ts`), a new app setting it reads with `Homey.get` in `APP_SETTING_FLAGS`.
- Ten cards, each with a line of where it stands (`setLine()`): API key, Names, Keypad codes, Web dashboards, Adaptive Shortcuts, Time format, Temperature, Appearance, Updates, Diagnostics. Selects and checkboxes save on change.
- Homey's settings stylesheet is light only, frames no fieldset, has no `homey-form-help`, and greys a button only with `disabled="disabled"`, so the page styles its cards, help and disabled buttons itself.
- On my.homey.app the page runs in a sandboxed frame: no downloads, no `localStorage`. That's why the backup is on the web dashboards.
- **In the web dashboards** (`settings/dashboard-app.js`): its Homey is a shim whose `api` and `set` go through `POST /web/app-settings`: only a page key with full access (`homey`), then only those routes and flags. `webDashboardsEnabled` is never writable there, and `webRemoteAccess` not with `away=1`, so nobody locks the page out. A public route for flags would let a screen's Devices key turn on Remote access.

## Names (`lib/deviceNames.ts`)
- The app setting `deviceNames` `{mode: full|before|after|lastWord|room, separator, apply}`. `shortName()`: before the first separator, after the last, the last word, or without the device's room; the whole name when the part would be empty. `apply`: `devices`, `rooms`, `flows` (missing: devices only); Variables and Moods were offered and turned down by the user.
- **Applied where an answer to a widget is built**: `deviceNamer()`, `shownName()`, `roomNamer()`, `shownFlowName()`. `test/device-names.test.ts` fails for a service that doesn't, unless listed with the reason.
- Left full: autocompletes and the web editor's pickers (two `Lamp | …` must stay apart), Flow tokens, Diagnostics. A typed tile name or a widget's title still wins.
- A change sends `devicenames:state`, on which the widgets read again (`onDeviceNames()`; `test/widget-mount.test.ts` checks which). Routes `GET`/`PUT /device-names`.

## Time format (`lib/timeFormat.ts`)
- One app setting `timeFormat` (`auto`, `24`, `12`), none on the widgets (the user's decision). A placed widget's old `timeFormat` is ignored.
- A widget that shows a time spreads `timeFormatRoutes` into its `api.ts`, declares `GET /time-format` in its manifest, and its mount calls `wireTimeFormat(Homey, changed)` (`wireDeviceState(…, {times: true})`, `wireChart()`), which asks a tick after its first request and follows `timeformat:state`. The Widget Builder's `/state` carries it instead. `test/widget-routes.test.ts` has a case for each.
- The kit keeps one format per page and the last one in `localStorage`. Tests load the kit at `24`, the dev pages set `24` after it.

## Temperature unit (`lib/temperatureUnit.ts`)
- The app setting `temperatureUnit` (`auto`: Homey's units, `c`, `f`). **The app converts where it builds an answer**: `temperatureShower(homey)` turns any value with a temperature's units into the shown scale (`cap()`, `points()`), so thresholds and ranges typed in a widget are in the shown unit. `ValueService` also sends `raw` where they differ; `getState(…, {raw: true})` is for the chart histories, converted with their points.
- **Kept in °C with the scale beside them:** Thermostat Presets (a preset holds the device's own value), Weather Forecast, the Clock's weather, through the kit's `temperatureIn()`. Room Health judges in °C and sends its readings converted. The Keypad keeps Homey's values.
- Wind (m/s) and rain (mm) stay metric. `test/temperature-unit.test.ts` fails for a service that reads capabilities without converting, unless listed with the reason. A change sends `temperatureunit:state`. Not checked on a Homey set to imperial.

## Tile shadows
`lib/tileShadow.ts`, the Appearance card: `.claude/rules/styling.md`, *Tile shadows*.

## Update notice on Homey's Timeline (`lib/UpdateNotice.ts`)
- After an update to a new major or minor version (never a patch or a downgrade), once, unless `timelineUpdates` is `false`: `**Widgetkeeper x.y.z**: <line>`. A fresh install posts nothing; a failed post is tried on the next start.
- **On a new x.y.0, write its line in `lib/release-notes.json`**: one short sentence in all 13 languages, at most 130 characters, not the changelog (`test/update-notice.test.ts` fails until you do).
