---
paths:
  - "settings/dashboard-screen.js"
  - "settings/dashboard-realtime.js"
  - "settings/dashboard-frames.js"
  - "settings/dashboard-popups.js"
  - "settings/dashboard-pages.js"
  - "lib/WebDim.ts"
  - "lib/onceCalls.ts"
  - "test/wake.test.ts"
  - "test/web-arrive.test.ts"
  - "test/web-dashboards-changed.test.ts"
  - "test/web-kiosk.test.ts"
  - "test/web-pages.test.ts"
  - "test/web-screen.test.ts"
  - "test/web-page.test.ts"
---
# Web dashboards on a wall: screens left on for days

Tablets, kiosk browsers and TVs. Reasons, dates and measurements: `.claude/history/web-dashboards.md`. Almost none of this has been tried on a real tablet or in Fully Kiosk by us; say so in a pull request.

## Kept per browser (`localStorage`, `widgetkeeper.web.…`)
`theme`, `awake`, `dim`, `dimSchedule`, `dimChanged`, `rotate`, `goBack`, `nav`, `frontFolded`, `heights`, `together`, `stay`, `key`, `session`. The kiosk state set by taps is in `sessionStorage` (`kiosk`).

## Kiosk mode and scale
- `?kiosk=1`, in the query or the hash (moved to the query by `takeKiosk()`): the bar keeps only the live note. It can't be left. The page never tries full screen itself, which needs a tap.
- **Soft kiosk:** five quick taps in and out, or `?softkiosk=1`. `watchTaps()` counts taps on the page and in same-origin frames, not on a control (`isControl()`), so **a new tappable thing in a widget needs `cursor: pointer` or a role**.
- `?scale=0.8` (0.25–4 or per cent): the grid with `transform: scale()`, not `zoom`, only while viewing.
- Hiding the bar goes by `wd-online` on html, not `:has()`, which old kiosk WebViews lack.
- **Full screen** (`wd-full`) keeps the side pane's button, the live note and the exit button.

## Screen on and dimming
- **Keep screen on** (`keepAwake`): the Wake Lock on https and localhost, else a silent looping video, as the home address isn't a secure context. Homey's local HTTPS name (`<ip-with-dashes>.homey.homeylocal.com`) was tried and dropped: it doesn't resolve. It starts on a tap where `play()` is refused.
- **Dim** (0–80 %, never black, so the pen stays findable): one black `div.wd-dim` over everything but dialogs, no `filter`.
- **Who decides the level:** the Flow card `web_dim` (`lib/WebDim.ts`), until the set times next start or end or a slider is moved; then the set times (`dimSchedule`) while they hold; else the slider.

## Rotate and Go back
- `rotateTick()` every second sets the hash, so it goes through `route()` as a tap. Rotate: 10 s at least. Go back after a while runs when Rotate has nothing to do, never from a dashboard with a code, and returns to a dashboard's first page.
- `holdRotation()`: hidden, an editor, a drag, any dialog or popup. A touch waits 60 s or the rotation's time (`watchTouches()`).

## Pages of a dashboard (`dashboard-pages.js`)
- **Stored so nothing else changes:** `columns` is every page's columns in one list, `pages: [{id, columns: <how many>}]` says whose, only with two or more (at most 10). Use `LAYOUT.pagesOf(d)` and `LAYOUT.widgetCount(d)`. A wide widget ends at its page's last column. **Pages have no names** (the user's decision), only numbers and dots at the bottom.
- **Nothing reloads on a switch:** each page has a grid of its own that stays where it is, the others `.wd-grid.off` (`visibility: hidden`, never `display: none`). `wd.current.views` has them; `wd.current.grid/widgets/covers` are the shown page's. A page is drawn when first shown, or ahead one at a time (`drawAhead()`).
- **A hidden page's widgets keep running** and stay current. `stampPages()` tells them (`data-wk-hidden`, the kit's `pageShown()`), so Cameras stops its pictures. **A new widget whose hidden work costs something returns `setVisible` from its mount.**
- **The swipe** follows the finger, transforms only. Traps: positions by `screenX`, as the frame moves along; `touch-action: pan-y pinch-zoom` on html, or the browser takes the touch; cut with `overflow-x: clip` on `.wd`, as `hidden` on html put the scroll back to the top. It starts on nothing that takes a sideways drag (`takesSwipes()`).

## A dashboard changed elsewhere, and app updates
- `watchWebDashboards()` sends `webdashboards:state` 300 ms after any write of `webDashboards` or `webFront`; the page reads `/web/setup` and acts only on a difference (`takeDashboards()`), so only changed widgets reload. It waits while this browser edits, is in the Widget Builder, customizes the pane, or has a dialog open over the front page (not over a dashboard; `busyToUpdate()`).
- `checkVersion()` (every 5 min and on every new socket) reloads the page for another app version, not while editing or under a dialog, and **not in the browser's full screen**, which a page can't re-enter without a tap; there only the frames are reloaded. A dev install keeps the version: reload the screens by hand.
- The failed, *turned off* and code screens call `start()` again by themselves (every 45 s, on `online` and `visibilitychange`; the failed one also after 5 and 15 s), never over something typed.

## Waking from sleep
- A slept page's timers stand still and its socket can be dead without a word. The outage counts from the last packet heard (`heardAt`); `checkAwake()` (every 5 s, `visibilitychange`, a pointer, a request that acts) finds a gap between its own ticks and connects again at once. **A tap counts as awake even while `document.hidden` is still true.**
- `readFrames(stale)` then has our widgets read in place (the kit's `readAgain()`), so nothing blinks. Another app's frame loads again only after 60 s without a connection.
- The app stops following devices 10 min after the last `/state`, so a Widget Builder tap follows its design again first (`widgets/custom.md`). A command is carried out once (`web-access.md`).

## How a dashboard comes up
- **Each widget's last height** (`recallHeights()`) gives a new frame its height, so nothing under it moves.
- **Show everything at once** (`holdGrid()`; off by default, the user's choice): the grid at `opacity: 0` until every frame on screen has sent `ready`, 8 s at most; never in an editor. Not `display: none`, which stops the loading.
- Turned down: showing the last picture first, as a lock or alarm would show an old state.

## Popups on the page (`dashboard-popups.js`; the service and cards: `widgets/popups.md`)
- One at a time, oldest first, in a modal `dialog.wd-popup`, above dim and full screen. A dashboard shows those for `web:<id>`, `all` and its Popups widgets' screen names; the front page only `all`'s.
- Another screen's answer shows *Answered on another screen*; while this one's is on its way, a `popups:close` is held, as the reply says whose it was. A message closed here closes only here.
- Sound plays only after the page has been used once (the browser's rule): any pointer or key calls the kit's `sound.unlock()`.
