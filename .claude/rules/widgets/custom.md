---
paths:
  - "widgets/custom/**"
  - "lib/CustomWidgetService.ts"
  - "lib/customDesigns.ts"
  - "lib/iconPicture.ts"
  - "lib/jsonFeeds.ts"
  - "lib/JsonFeedService.ts"
  - "test/custom-*.test.ts"
  - "test/json-feeds.test.ts"
  - "dev/mock-custom.js"
  - ".homeycompose/flow/**/custom_*.json"
---
# Widget Builder (`custom`): designs, the widget and its service

The user's own widgets, made of components on the web dashboards' builder page and placed on Homey and web dashboards. Also read `custom-builder.md` for the builder page and `custom-contexts.md` for contexts and canvases that show another widget. Reasons, dates, what was tried and how it was tested: `.claude/history/widget-builder.md`.

**Words:** the UI, the docs and the Flow cards say **components**, never parts; the code and stored data say `part`. Plain words, short hints, none where the label says it (the user's copy reviews).

## Where things are
- `lib/customDesigns.ts`: the model, no Homey: reading and checking designs, sources, binding. `lib/CustomWidgetService.ts` (`app.custom`): stores them, answers `/state`, carries out taps. `widgets/custom/public/widget.js` (`wb-` classes): draws. `lib/JsonFeedService.ts`, `lib/jsonFeeds.ts` (`app.feeds`).
- Some logic is in both `lib/` and the widget, checked equal by tests: change both. `customRuleHolds`, `customYesNoWords`, `customPercent`, `customFeedItemPath`, `MAX_EACH`, `CALC_OPS`, the per-kind lists, and in the builder `MAX_DESIGNS`. A builder constant is only checked on one line, under the lib's name. **Not tested equal, so change both by hand:** `expandLinks()` and the builder's `withLinks()`; `bindDevice()`/`bindItem()` and the widget's `bindPart()`. **The formula parser is only the widget's** (`window.customFormula`): the app never evaluates one.

## The model
- `Design {id, name, updatedAt, parts, grid, span?, sample?, ready?, contexts?, …}`; a part `{id, kind, name, at, color, …}` keeps only its kind's fields. **`readPart()` and `readDesign()` drop anything they don't know**, so a new field or kind goes there first. ≤ 50 designs, ≤ 80 parts a canvas (`MAX_PARTS`), containers one level deep.
- **Never lose a saved design.** `readDesign()` reads old shapes on (`onFineGrid()`, `wideLayout()`, `OLD_SIZES`); keep that.
- **Places:** the top grid is 12 columns of 16 px rows, 8 px gaps (`grid: 12`; one without it was laid out on 4 columns of 64 px and is read as three cells each). In a container: its fine grid (`mode: 'grid'`: 12 columns, 8 px rows), free-form (`'free'`: per cent of its box) or `'pages'` (1–6, by tabs, dots or a state). **Grids only snap, they don't push**: components may overlap everywhere, later drawn on top (the user's decision).
- **One column wide by design** (the user's decision, so it fits a Homey dashboard); `span` (1–3) is only how many web columns it starts over.
- **Kinds:** switch, button, slider, stepper, choice, variable, state; text, icon, image, shape (rect, circle, line), html; sparkline, chart, arc, bar, ring, segments; calc (never drawn); container, repeat (called *List*), each (*Repeater*), use (*Linked ready-made*). Tiles that bundle an icon, value and label are ready-mades made of these, not kinds (the user's decision).
- **Sources:** `{slot}`, `{variable}`, `{part}` (a calc, state or List of the same design), `{input}` (a Flow input), `{feed, path}`; `sourceOf()`, checked in `checkPartSources()`. A slot `@:<capability>` is *the widget's device*. Texts hold `{1}` … for their `refs` (also a name, a room, the time, since, until).
- **Rules:** ≤ 6, the first that holds wins: a colour, `hide` or `same`, optionally an icon. `look`, not `then` (an object with `then` is a thenable). A rule on another value has `of`; a kind without a value (`VALUELESS_KINDS`) keeps only those.
- **Colour:** a part's own colour only accents it; a rule's tints the whole tile (22 %, Vivid solid), so a tint means something to notice. Order: a rule or Flow input, then the colour scale (`colorBy`), then its own.
- **Per cent values** Homey keeps as 0–1 (`dim`, `volume_set`, `windowcoverings_set`; `percentCap()`) are typed in per cent everywhere; `typedFractions()` still reads old fractions. A new number field on such a value goes through `typedFractions()`/`typedStep()` in the app, `customPercent` in the widget and `asPercents()`/`keptPercents()` in the builder.
- **Icons** are an id or a picture kept in the design (`isIconPicture()`; ≤ 16,000 characters), with `iconTint` in the component's colour. A Flow's icon input takes ids only.

- **A new action kind:** `ACTION_KINDS`, `SERVER_ACTIONS` if the app carries it out, `actionOf()`, `runAction()` or the widget's `runActions()`, both `routeKeyUse()` and `pageKeyUse()`, and in the builder its own `ACTION_KINDS`, the editor and `actionSummary()`.

## The service
- `getState(id)` gathers what a design shows from the services that already read it, so names, offline and °C/°F come along: `values`, `variables`, `flows`, `histories`, `repeats`, `each`, `icons`, `inputs`, `feeds`, `device`, `timeFormat`, `language`. **A new field holding a source** goes in `designSources()` and `checkPartSources()` (one with a history in `designCharts()`) and the dev mock. Keep the key names `slot`, `since`, `device`, `devices`, `part`, `input`, `feed`: copies, links and Replace device find references by them.
- **A request acts only through its design's own part** (`partFor()`): the route names the design and part, never a free capability, flow or variable; values are clamped to the capability's and the part's range. A copy's request is `<repeater>/<id>` and its device, which must be one of the Repeater's candidates (`eachCandidates()`: without its sort and limit, which follow the values, or a tap on a copy still shown fails).
- **A new route that acts goes through `followed()`** (`widgets/custom/api.ts`): the app stops following a design's devices 10 min after the last `/state`, so a tap on a woken tablet reads it again first (1 s at most). Routes also go in `routeKeyUse()`/`DEVICE_WRITES` (`.claude/rules/web-access.md`): `POST /set` a device write, `/variable` and `/flow` the stored key, `/tap` neither; `POST /action` goes by its `do`: `set` a device write, `variable` and `flow` the stored key, `input` neither, and a new kind counts as Start Flows until `routeKeyUse()` names it.
- Saving sends realtime `custom:design {id}`; `changedSince()` refuses a save of a design changed elsewhere (`reason: 'changed'`).
- **Copies:** `duplicate()` keeps the parts' ids (they're only unique within a design); `freshCopy()`/`renewIds()` give new ones and move the `{part}` references along.

## Ready-mades, Repeaters, Lists
- A ready-made of your own is a design with `ready: true`. Added from the library it's **linked** (`use`): drawn as the ready-made is now. They don't nest: `flattenUses()` makes copies. Deleting one turns its instances into copies, and is refused while a Repeater repeats it.
- **Repeater** (`each`): one copy per picked device, per device with a capability, or per item of a feed; ≤ 24. `bindPart()` in the app and the widget makes the copies. The widget's own maps are keyed by `uid()` (id plus device), as copies share ids. Sorting is before the limit, in the app.
- **List** (`repeat`): the app sends ≤ 48 candidates, the widget filters live and shows ≤ 24. *Tap to switch* only for its own devices and a yes/no.

## Flow inputs
- App-wide named inputs `{id, name, type: text | number | yesno | color | icon, perDevice, reset}` in `customInputs`, values in `customInputValues`. They replaced Flows naming a component by its id (the user's pick): Flows and bindings hold the input's id, so a rename breaks nothing.
- Used by `part.bind` (a setting follows it), as a source, and by a button's action `do: 'input'` (`toggle`, `+1`, `now`). A per-device one shows the device's own value, else the shared one, else the design's.
- Cards `custom_input_*`, the condition `custom_input_is`, triggers `custom_tapped` and `custom_choice`.

## JSON feeds
- `{id, name, every}` in `customFeeds`; **address and headers are secrets** and header values are never sent back. Everything about them is named by `feedLabel()`, never the address, in logs, errors and Diagnostics. A kept header goes only to the site it was given for (`lib/typedAddress.ts`).
- The app reads each once for all widgets and Flows, ≤ 2 MB, keeps the last good data on a failure, and lets go of one nobody asked for in 30 min. `/state` waits 2 s at most for one; `custom:feed` brings the rest.
- Paths `a.b[0]["c d"]`, `[-1]` the last, a final `~` the key; own keys only, never a reserved one. Objects repeat as lists do. `{feed: '@', path}` in a ready-made is the Repeater's item.
- Home-network addresses are allowed on purpose (the user's pick); http(s) only.
- A design's backup leaves feeds out.

## The widget
- Its looks are copied from the normal widgets, named in the CSS comments (**no new styles**, the user's decision), and its options match theirs. Built once per design (`updatedAt`), then updated in place. Part classes are `wb-k-<kind>`; text sizes are `TEXT_SIZES`.
- `preview: true` (the builder) acts on nothing. `showCanvas()`, `showPage()`, `playCanvas()`, `playPressed()` are for the builder.
- **Taps:** vibrate as they land; the values hoped for last 10 s in the widget's own `hoped` map (the kit's `optimistic()` is keyed by a device's capability); a tap never fails silently: a second one while the first is on its way says `waiting`, no answer `noAnswer`, a failure shakes with `KEY_PROBLEMS`' text.
- **What a press shows** (`pressed: light | bar | ring`, `showPressed()`): 1 s, before anything is sent, on for new Buttons only, so existing designs look as before (the user's picks). Only fades, also with reduced motion: that's the point of it. With a look picked, the ring and pop come only when Homey is slow.
- **Draw less:** the clock's tick touches only the parts that change with it (`clockEvery()`); charts are drawn again only for a new history.
- A yes/no is worded by its capability (Open/Closed, Motion …) in `fmt()`.
- **HTML** (`html`): an `<iframe sandbox="">` by `srcdoc` with a CSP first. **Never add `allow-scripts`**: the phone app's bridge may be in nested frames too, and designs are shared as codes. No live values in the snippet either, as a shared design could send them out. Not tried in the Homey app: if its web view refuses `srcdoc`, fill an `about:blank` frame with `sandbox="allow-same-origin"`, still without scripts.
- An address to open: *This window* moves the web page itself, else `Homey.popup()`; on a Homey dashboard a web dashboard opens by its whole address in the in-app browser.
- Safari before 16.2 (no `color-mix()`) and 16 (no container units): `@supports not` blocks at the end of `widget.css`; a colour scale takes its nearer stop.
- **On Homey dashboards:** no `devices` in the manifest (Add widget would stay greyed out), but an optional `device` autocomplete, which the web editor leaves out (`PHONE_ONLY_SETTINGS`, `WEB_DEVICES`).

## Other places a change touches
- `docs/widgets/custom.md`: first steps, recipes, a reference in tables. A new feature gets a row or a line in its section, in the builder's own labels, and a recipe if it makes something new possible. Never append paragraphs (the user threw out a wall of text), and leave out what the builder's hints say. `test/custom-widget.test.ts` checks that every component and tile is named.
- `dev/mock-custom.js` (`mockCustomState(scene)`; its designs are in guide cells of three), the Looks (`npm run variants -- custom`), `scripts/test-designs.mjs` (`npm run test-dashboards -- custom`).
- The web dashboards' backup (`backupOf()`, `restoreFrom()`) and Export carry designs; Trust (`trusted`) never travels with Export or Import; a restored backup keeps it.
- **Decided against** (the user agreed): rebuilding what needs a widget's own service (prices, forecast, timers, popups, keypad, live video, light colours), containers in containers, actions with conditions and three-state switches (Flows do that), several devices picked per placement. **Offered and not picked:** named colours per design, version history, rules with two conditions, lowest/highest/average over a span, Lists over several capabilities, a time or colour for *What a press shows*, a container's corners and padding. When the user asks for one of these after all, take it off this list.
