---
paths:
  - "settings/dashboard.*"
  - "settings/dashboard-*.js"
  - "lib/WebDashboardService.ts"
  - "test/web-*.test.ts"
  - "test/helpers/webPage.ts"
  - "dev/web-*.html"
  - "dev/mock-web-api.js"
---
# Web dashboards: the page

Our widgets, and other apps', in any browser: on the home network, or away through Homey's relay. This file is the core; read the one for what you touch:

| Working on | Read |
|---|---|
| `dashboard-views` (sign-in screens, bars, `askCode()`); keys, sign-in codes, password, Remote access, a dashboard's code, `/web/call`'s permissions | `web-access.md` |
| `dashboard-editing`, `-settings`, `-pickers`, `-layout`, `-front`, `-icons`, `-nav`; the Settings dialog (`pageSettings()`, in `dashboard-front.js`), backup, saving, undo | `web-editor.md` |
| `dashboard-screen`, `-realtime`, `-popups`, `-pages`; kiosk, dim, rotate, sleep, updates, how a dashboard comes up | `web-wall.md` |
| `dashboard-sync` | `web-sync.md` |
| `dashboard-builder`, `-readymades` | `widgets/custom-builder.md` |
| `dashboard-app`, the settings cards | `app-settings.md` |

Reasons, dates and what was tried: `.claude/history/web-dashboards.md`.

## Serving
- `settings/dashboard.html`, served by the Homey without login at `http://<ip>/app/<appId>/settings/dashboard.html`. It loads the kit as `../widgets/spacer/kit.js` (the Homey's path, not the repo's `public/` one). `GET /web/address` gives the addresses.
- On/off: the app setting `webDashboardsEnabled` (off unless `true`). Off, `/web/setup` answers only `{disabled: true, language, strings}` and every other `/web/…` route but `/web/address` throws `Web dashboards are turned off` (`assertEnabled()`); the page's `failed()` goes back to `start()` on that.
- **Browsers:** old iPads (Safari 15) and kiosk WebViews before Chrome 105. No `:has()` for anything that matters, no container units or `color-mix()` without an `@supports not` fallback (a block at the end of `dashboard.css`; the kit's `setBlend()`).
- **The page must not set `color-scheme`**: an iframe whose color-scheme differs from its parent's gets an opaque white backdrop.
- **No browser dialogs** (`confirm()`, `alert()`): a wall tablet would block. A second tap confirms (`confirmButton()`).

## The page's script
- `settings/dashboard.js` is the core: strings, constants, helpers, then `mountWebDashboards()` with the state, the app's API (`request()`, `homeyRequest()`, `loadAll()`), saving (`persist()`, `failed()`, `toast()`) and routing (`route()`, `start()`).
- The rest are parts, `settings/dashboard-<part>.js`, run in `PARTS`' order and listed in `dashboard.html` and the two dev pages. Each registers `WidgetkeeperWeb.part(name, (wd) => …)`. `wd` is the page's shared object: the core's functions and constants are destructured at a part's top, but **state that changes is only ever `wd.<name>`** (`wd.current`, `wd.setup`, `wd.dashboards`, `wd.saving` …), and so is another part's function (`wd.syncGrid()`). A constant only one part uses lives in that part.
- Tests read the page's helpers from all its files (`webPageSource()`, `test/helpers/webPage.ts`).
- Routes: `#/` the front page, `#/edit` its edit mode, `#/d/<id>` a dashboard, `#/d/<id>/p/<page>` one of its other pages, `#/d/<id>/edit` the editor, `#/builder`, `#/builder/edit`, `#/builder/<id>` the Widget Builder.
- Every request gives up after 30 s (`REQUEST_MS`), so one that never answers can't hold up the saves queued after it.
- Strings: `web.*` in 13 languages; `DEFAULT_STRINGS` must equal en's.

## Widgets in frames (`dashboard-frames.js`)
- Each widget runs **unchanged** in an iframe `../widgets/<id>/index.html?widgetInstanceId=web-<dashboardId>-<widgetId>`. The Homey injects its SDK and stylesheet into it, and outside a WebView the SDK posts to `window.parent`, so the page answers as Homey's dashboard does (`handle()`): `getInitialData`, `api` (→ `POST /web/call {type, method, path, query, body}` → the widget's own `api.ts`), `registerRealtimeListener` (each event is a `cb` with `args: [data]`), `ready`/`setHeight`, `popup`, `shortPressHapticFeedback`, `emit`. Messages are `CF2_MESSAGE` + UTF-16 hex JSON; an error is `{type: 'Error', data: message}`.
- A height is px for a number or numeric string, an aspect ratio for `'50%'`, else ignored (`setFrameHeight()`).
- **Moving an iframe, or giving it `display: none`, reloads it or loses its size.** So a frame stays in place while its signature (settings, devices, title, dark mode) is the same, a drag fades the widget where it is, and pages keep grids of their own.
- **Never set the `src` of a frame already loaded:** it adds a history step, and Back or Done then only moves that frame. Use `contentWindow.location.replace()`.
- A new document in a frame drops the old one's listeners and pending answers (`frame.gen`).
- A widget of ours that `popup()`s `#/d/<id>` opens that dashboard in place (`dashboardLink()`), not from the editor. Any other `http(s)` address opens a window; **never another scheme** (`webUrl()`): a sandboxed widget's `javascript:` address would run with the page's key.
- Realtime without homey-api (its browser build's licence is proprietary, so it can't be committed here): socket.io v2 to the Homey (`handshakeClient`, then `subscribe` to `homey:app:<appId>`). Any failure starts over (2 s, doubling to 60 s); `No live updates` shows while it's down.

## Storage (`lib/WebDashboardService.ts`)
- The app setting `webDashboards`: `[{id, name, theme, background, surface?, columns: [[{id, type, title, settings, deviceIds, trusted?, scaled?, span?, at?}]], section?, columnWidth?, pages?, icon?, code?}]`; the front page in `webFront` `{widgets, sections, brand}`.
- `normalize()` keeps known types and only the manifest's setting ids, the default where one is missing or wrong. A new field on a dashboard or widget goes in there, or it's dropped. Limits: 1–6 columns a page, 10 pages, **120 widgets, 64 dashboards**, 20 sections (`/web/setup` sends them).
- **`list()` is shared** for 30 s: the array is the caller's own, the dashboards in it aren't. Copy one before changing it.
- **A widget id is unique only within its dashboard** (Duplicate keeps them), and ids may hold `-`: key on the whole instance `web-<dashboard>-<widget>`, never split it.
- What a stored dashboard costs: nothing runs for one that isn't open; 25 of 15 widgets are ~134 KB in one setting.

## Looks of a dashboard
- `applyTheme(theme, background, surface)`. **Dark or light:** per browser (`widgetkeeper.web.theme`), else the dashboard's theme.
- **Background:** calm tints, `[light, dark]` each (`WEB_BACKGROUNDS` in the lib, `BACKGROUNDS` on the page), or one colour of the user's own (`#rrggbb`, the same in both modes; a line warns when text is hard to read).
- **Widget background** (`surface`, 0–100 in steps of 5, none stored at 100): the white on a card is painted **inside** the iframe, so the page hands our frames a solid blend (`stampSurface()`, `data-wk-surface`) that the kit's `applySurface()` reads. Solid, not see-through: charts cut their dots out with the card colour. Other apps' widgets are left as they are.
- **Column width:** Narrow 358 px (`HOMEY_WIDTH`, a phone's), Normal 440, Wide 560, Fit to window. One column at ≤ 720 px of window.

## Other apps' widgets
- `type` is Homey's `homey:app:<appId>:<widgetId>` (`foreignWidget()` in the app, `appWidget()` on the page). An app id starting with a dot, and our own in that form, are dropped.
- The page does everything for them **with its own key** (`homeyRequest()`): the list `GET /api/manager/dashboards/appwidget` (needs a full-access key; waited for 4 s at most; without it existing ones still draw but can't be edited), autocompletes, strings, realtime (`listenToApp()`), and their API `/api/app/<appId>/widget/<widgetId>/api<path>`, where `appApi()` refuses a path that resolves outside it (`..`).
- **Sandboxed** without `allow-same-origin` (`SANDBOX`; the user's choice), so they can't read the key in `localStorage`. *Trust this widget* (`trusted`) runs one same-origin.
- **Size as on Homey** (`scaled`): laid out at 358 px and scaled to the column (`fitFrame()`), so it wraps and measures as on a phone.
- The app stores their settings without a manifest (`foreignSettings()`: ≤ 60 plain values, no reserved keys). In a device filter both `|` and `,` mean any of them.
- The page can't see a sandboxed widget's taps, so rotation, kiosk taps and swipes miss them.

## Developing
- `dev/web-preview.html`: the page with a simulated API (`dev/mock-web-api.js`), made-up dashboards and a house; `?lang=`, `?popup=`. Its frames stay empty. Library icons that exist: `light-bulb`, `plug`, `socket`, `lock`, `door`; many names answer 403.
- Click a change through in Chromium over DevTools at 1280 and 390 px, dark and light: most tests are happy-dom, which has no layout.
- `PUT /web/dashboards` and the others are called by tests against the real `api.ts` (`test/web-routes.test.ts`, `test/web-pages.test.ts`).
