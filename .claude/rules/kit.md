---
paths:
  - "widgets/*/public/**"
  - "widgets/*/api.ts"
  - "test/widget-*.test.ts"
  - "test/kit.test.ts"
  - "test/helpers/loadWidget.ts"
  - "types/widgets.d.ts"
---
# Widget front ends and the kit

Plain JS served as it is, no build step. In a test, load a script with `runFile()` (`test/helpers/loadWidget.ts`), or coverage misses it. Reasons and dates: `.claude/history/claude-md.md`, *Architecture*.

## The three files of a widget (`widgets/<id>/public/`)
- `widget.js`: `create<X>Widget(root, opts)`, the UI. An IIFE each, so several share one page (the Smart Stack).
- `mount.js`: `mount<X>Widget(Homey, {root, frame})`: settings, `Homey.api` calls, realtime, `ready`/`setHeight` (through `wireFrame()`, measured on `frame`; `.frameClass` is the body's classes). The Smart Stack and the Widget Builder call the same mounts with a slide and a Homey of their own, so **all wiring goes here, nothing on `document.body`, no `getElementById`**. `test/widget-mount.test.ts` mounts each into a plain element with a failing Homey.
- `index.html`: loads `../spacer/kit.js` first and `../spacer/kit.css` before its other stylesheets, then only runs `WidgetkeeperKit.undoTextZoom()` and calls the mount with the frame's Homey and `document.body`, inside `followPage()`.
- A mount whose hidden work costs something returns `setVisible` (a web dashboard's hidden page, a Smart Stack's slide).
- `test/widget-html.test.ts` checks these, that no widget keeps its own copy of a kit helper, and that the copies left on purpose stay equal.

## The kit (`widgets/spacer/public/kit.js`, `window.WidgetkeeperKit`)
Homey serves each widget's folder and has no shared one, so it lives in the Spacer's. **Look here before writing a helper.** Paths differ: on the Homey `../spacer/kit.js` (the web dashboards page and the prompt page: `../widgets/spacer/kit.js`; `public/` is a 404 there), in dev pages `../widgets/spacer/public/kit.js`. Tests load it first (`KIT` in `test/helpers/loadWidget.ts`).

| For | Helpers |
|---|---|
| DOM | `el()` (`ns` for SVG), `setMask(node, url, var)`, `svgIcon({d, fill}, cls)`, `shake(node)` (every failed change), `heightReporter(root, opts)` |
| Frame | `undoTextZoom()`, `followPage(mounted)`/`pageShown()`, `wireFrame(Homey, frame)` (`ready({fonts, waitFor, maxMs, before})` once, `setHeight()`, `height()`, `perfParam(sep)`) |
| Data | `wireDeviceState()`, `wireRefresh()`, `wireLoad()`, `onReadAgain()` (below), `getDeviceIds(Homey)` (always a list), `slotId(item)` (`<deviceId>:<capabilityId>` or null), `roomTiles()`, `optimistic(render, ms)`, `messageLine(render, {clear, ms})`, `quickTrigger(Homey, reload)`, `sameValue(a, b)` |
| Taps | `onTap()`, `touchGuard()`, `wireBar()` (drag live, send on release), `pressGuard()` (second tap, hint, hold), `wireHaptic(Homey, {together})` |
| Times | `timeFormatter()`, `clockTime(ms, {pad, seconds})`, `hourLabel(hour)`, `formatSince()`, `wireTimeFormat()`, `timeSpan(span, at, back)`/`isTimeSpan()`, `sixHourLog(entry)` |
| Values | `scaled()`, `formatNumber()`, `formatValue()`, `decimalsSetting()`, `averaged`, `noMinusZero()`, `temperatureIn()`, `okRange()`/`okLevel()`/`knownValue()`, `valueGlyph()` |
| Names | `tileNames()`, `wireTileNames()`, `nameKeys(items, keyOf)`, `onDeviceNames(Homey, load)`, `baseTitle()` |
| Colour | `COLORS`, `colorStyle()`, `applyColors()`, `paintColor()`, `setBlend()`, `wireTileShadow()`, `takeTileShadow(res)`, `applySurface()` |
| Other | `translator(ns, DEFAULT_STRINGS, opts)`, `KEY_PROBLEMS`, `icons`, `markOffline()`, `judged(members)`, `noAnswer(err)`, `loadWidgets()`, `sound` (the only Web Audio), `openVideoStream()`/`playVideoTrack()`/`framesDecoded()`/`playCameraStream()` (the one player for live video) |

- A capability's `digits` (a Decimals setting) is always that many; with `averaged` (an average or a chart's point), three significant digits within the decimals.
- Never build an `Intl` formatter per call; keep it (`.claude/rules/diagnostics.md`, *Memory*).

## The usual device widget
The widget notes only say where they differ.
- A `devices` setting (`singular: false`). `GET /state?deviceIds=a,b`: one entry per id in order, `{id, missing: true}` for one that's gone, through `DeviceTracker`, so renames and changed capabilities show on the next `/state`.
- Realtime `<id>:state {deviceId, capabilityId, value}`. Tracking is dropped 10 min after the last `/state`; the widget reads again every 5 min.
- A failed refresh keeps the tiles with a transient message; only a failed first load shows a lasting error. Optimistic values last 10 s.
- The mount's side is `wireDeviceState(Homey, link, widget, {event, tileNames, query, need, watches, setState, onState})`. `devicesOptional` (Combined Value, Adaptive Shortcuts): none picked is every device that fits.
- `{id, missing: true}` is a device that's gone **or a read that failed** (a busy Homey gives it on a first read), so nothing says *deleted*.

## Reading again
- `wireRefresh(load, every)` for a mount with its own loop: every `every` ms (`null`: Electricity's minute tick does it), when the page is back after 30 s or more hidden, and after a failed read (its `catch` calls `failed()`): after 5, 15 and 30 s, then at the next refresh.
- `wireLoad(read, {widget, show, ready, every, empty})` is the usual read around it; only the latest of overlapping reads is shown or fails.
- After a sleep or a lost connection every mount reads again through `onReadAgain(read)`, which `wireRefresh()` registers by itself, also with `resume: false`. The kit checks every 5 s, on a touch and on `visibilitychange` whether its own ticks stood still for 30 s (a kiosk tablet may sleep without a `visibilitychange`); a web dashboard calls `readAgain()` in each frame once its connection is back.
- Without the usual one: Clock, Days Since, Notes and Popups have a `visibilitychange` and `onReadAgain()` of their own, no retry; Timers and Media use `wireRefresh(…, {resume: false})`; Electricity's minute tick calls its `restart()`. `test/widget-mount.test.ts` lists them.

## Unavailable devices
- `DeviceTracker` sets `offline` on every read (Homey's `available === false`) and a service adds `...offlineFlag(t)`: `{offline: true}` or nothing. `test/unavailable-devices.test.ts` fails for a tracking service that doesn't, unless listed there with the reason (Electricity, Media).
- `markOffline(node, offline, label)` dims the tile's children and adds an orange `!` in its top right corner (bottom right where that corner holds the value or action); without `label` only dimmed. It shows after the next read, up to 5 min.
- The last reported state stays visible, a last-known alarm or open door too, but **an unavailable device never counts as fine**, nor in a room's or Combined Value's number (`judged()`: the available ones, or all when none is). A command still goes to every member.

## Taps
- Every tappable thing uses `onTap(node, fn, {keys, stop, guard, hold})` (a test checks), except the Smart Stack's own swipe-aware taps: a touch ending within 10 px of its start, `click` for mouse and keyboard. A drag is left to the dashboard, which takes them on Android; a second finger and key repeats are ignored.
- Every `touchend` goes to its `guard`, not only taps, so the click a browser sends after a short swipe is ignored. Widgets with bars share one `touchGuard()` between taps and bars.
- `keys: false` where keys inside would bubble to it, or on a `<button>`; `stop` for a control inside a row or tile; `hold` `{ms, when, start, act, done}` for a long press (`done` comes a tick after the finger lifts, where haptics work).
- **A new tappable thing needs `cursor: pointer` or a role**, or five quick taps on it toggle a web dashboard's kiosk mode.
- A tap that starts, sets or switches something vibrates through `wireHaptic()` as it lands, before sending: `Homey.hapticFeedback()` throws unless a touch ended in the last 500 ms (always for a mouse or key). `test/widget-html.test.ts` ('haptic feedback') lists the widgets that act; no mount calls Homey's itself.
- A tap is never sent twice by our code, and never fails silently: the tile shakes and a message says why.
