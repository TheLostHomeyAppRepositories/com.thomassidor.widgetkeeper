# Widgetkeeper — notes for Claude

Homey Pro app (`com.thomassidor.widgetkeeper`) of custom dashboard widgets, and web dashboards that show them in any browser.

- **This repo is public, these notes, commit messages and pull requests too.** Leave out the user's home (addresses, host names, device ids, dashboard and device names), private repos and paths, and what forum users told about their own homes or families. A credit by forum name in the changelog is fine. Never put real device names, readings or camera pictures in a render, a dev page or the repo.
- **Never rename a widget id**, or a Flow card's id, args or tokens: it breaks dashboards and Flows people have.
- **The user releases a build themselves**, to Test or live, on the developer site. Never release one, though the Apps API could.
- `temp/` is gitignored (mock-ups, the electricity design spec).

## Where the rest is
Claude Code loads a file in `.claude/rules/` when you read a file its `paths:` cover with the Read tool (not with `cat` or `grep`). **Before planning or changing something, read its note in full**, even if it hasn't loaded, and the note of any widget whose parts it borrows (`Quick Actions' tile` means that widget's note). Where a comment in the code names a section of this file that isn't here, search `.claude/rules/` for it.

| Read before | `.claude/rules/…` |
|---|---|
| A widget's front end (`widget.js`, `mount.js`), any tap, refresh or helper | `kit.md` |
| Anything in `lib/`, an `api.ts`, a request to the outside | `backend.md` |
| CSS, colours, tile shadows | `styling.md` |
| A widget's settings, a manifest, a Flow card, any text or language | `widget-settings.md` |
| The settings page; names, time format, temperature unit, the Timeline notice | `app-settings.md` |
| Insights, prices, cameras, what a widget can and can't do in Homey | `homey-api.md` |
| Secrets, the personal API key, permissions | `api-key.md` |
| Diagnostics, memory, crashes | `diagnostics.md` |
| Test dashboards on the Homey, porting a dashboard | `test-dashboards.md` |
| Any render: app images, previews, screenshots, clips, showcases, posters | `renders.md` |
| Rename tiles | `tile-names.md` |
| Web dashboards: the page, its parts, storage, how frames work | `web-dashboards.md` |
| … keys, sign-in, screens, password, Remote access, which routes a key may call | `web-access.md` |
| … the editor, front page, side pane, icons, backup, saving | `web-editor.md` |
| … wall screens: kiosk, dim, rotate, sleep, updates, pages and swipes, popups on the page | `web-wall.md` |
| … syncing with Homey dashboards | `web-sync.md` |
| Widget Builder: designs, components, the widget, its service, Flow inputs, JSON feeds | `widgets/custom.md` |
| … the builder page (`settings/dashboard-builder.js`) | `widgets/custom-builder.md` |
| … context aware widgets, canvases showing another widget | `widgets/custom-contexts.md` |

**Each widget's note is `.claude/rules/widgets/<id>.md`:** Activity Dots `sensordots`, Adaptive Shortcuts `adaptive`, Batteries `battery`, Calendar `calendar`, Cameras `cameras`, Chart · Basic `charts` (also the shared chart module, frame and settings catalog), Chart · Daily Profile `typicalday`, Chart · Gauge `gauge`, Chart · Lines `lines`, Chart · Min/Max `dailyrange`, Chart · Ranking `compare`, Chart · Scatter (XY) `scatter`, Chart · Stacked `stacked`, Chart · Timeline `timeline`, Chart · Totals `totals`, Clock `clock`, Combined Value `combined`, Curtains `curtains`, Dashboard Shortcuts `shortcuts` (web dashboards only), Days Since `dayssince`, Device Panel `devicepanel`, Device Quick Actions `quickactions`, Device Values `values`, Electricity Overview `electricity`, Energy Price Strip `price`, Flow Buttons `flows`, Flow Tiles `flowtiles`, Group Quick Action `groupaction`, Insights Heatmap `heatmap`, Keypad `keypad`, Light Controls `lights`, Lights by Room `lightrooms`, Locks and Doors `locks`, Media `media`, Moods `moods`, Notes `textline`, Pollen and UV `pollen`, Popups `popups`, Room Health `roomhealth`, Sensor Alarms `sensoralarms`, Smart Stack `stack`, Spacer `spacer`, Sparklines `sparklines`, Thermostat Presets `thermostat` (also the shared presets module), Timers `timers`, Value Board `valueboard`, Value Matrix `valuematrix`, Variable Presets `varpresets`, Variables `variables`, Weather Forecast `weather`, Web Page `webpage`, Widget Builder `custom`.

**`.claude/history/`** never loads by itself: the reasons, dates, who asked, what was tried and dropped. Look there before undoing something that seems odd, or when the user asks why.

**Writing notes.** Here only what every session needs; keep it under 20 KB. A widget's or area's detail goes in its rules file: the rule and its reason in a clause, not the story. Leave out what the code says just as well, and test logs (they go in the pull request). When something changes, rewrite the line instead of adding one below it.

## Build box or PC
Sessions run on the user's Windows PC or on the build box, a Linux container at home. **You're on the box when the folder is under `/work/` and `EDGE` is set** (use the variable, the path has moved before). Commands work the same on both, but:

- **Folders (box):** a clone per release branch, `/work/wk-<version>` (the buildbox repo's `rc.sh list`, `add`, `remove`). Another session may be pushing to the same branch: pull before you commit.
- **Browser:** `"$EDGE"` is a Chromium headless shell on the box, Edge (`msedge`) on the PC. **Don't conclude there's no browser**, and don't drive a dev page in happy-dom instead: it runs the page's scripts out of order. To click through a dev page, drive `"$EDGE"` over DevTools (`--remote-debugging-port`, as `scripts/render-clips.mjs` does).
- **Renders** are committed from both. The two draw text differently, so render and commit only the images you meant to change, and compare byte for byte only against one made on the same machine (`git log -1 --format=%ae -- <file>`: `noreply@anthropic.com` is the box). On the box a full set takes ~10 min: run it in the background.
- **Homey:** both are on the home network: `npx homey app install`, diagnostics and test dashboards work. `npx homey login` prints a link; the user opens it and pastes back the code after `code=`. Homey's cloud relay turns app uploads down.
- `npx homey app run` needs Docker, which the box doesn't have, and failed with `Payload Too Large` where there was one (our manifest's size): install, then `npm run diagnostics`.
- `pkill -f "http.server 8765"` kills its own shell too: write `"[h]ttp.server 8765"`, or kill the PID.
- GitHub: `gh` on the box is logged in as the user; commits there are authored as Claude.

## GitHub
Rulesets nobody can bypass: `main` needs CI's `test` green on the commit, no force push, no deletion; `v*` no force push. **A status is per commit**, so wait for CI on the `v*` branch and fast-forward `main` to that commit; a merge commit is a new one with no status and needs a PR. CodeQL runs on pushes and weekly, not on PRs, so its findings come after the merge.

## Commands
- **Homey CLI:** the project's own v4, `npx homey …` (the global `homey` is an old one). `npx homey app validate --level debug` compiles and validates.
- **Before a pull request:** `npm run lint` (Biome, no formatter; not `typescript-eslint`, which doesn't take TypeScript 7; `noFloatingPromises` leaves the front ends out on purpose), `npm run typecheck` (the app, every `widgets/*/public/*.js`, the web page and the tests; an unused local fails), `npm test`, validate. CI runs the same.
- `npm test`: vitest, in Europe/Copenhagen; one file with `npx vitest run test/<file>`. Under load on the box a test can fail by timing (hence the 60 s `testTimeout`): run that file again alone before looking for a bug. Service tests mock `homey-api` with `test/helpers/fakeHomey.ts`; widget tests run the unchanged `public/widget.js` in happy-dom (`test/helpers/loadWidget.ts`). `npm run coverage` is no gate.
- `npm run audit`: fails on an advisory not accepted with a reason in `.github/audit-accepted.json` (dismiss it in Dependabot too). A separate CI job.
- **On the Homey:** `npx homey app install`, then `npm run diagnostics` (read it yourself, don't ask the user to paste it). `npm run test-dashboards`: its taps act for real.
- **While building for a version** (branch `v<x.y.z>`): each feature's pull request adds its lines to `CHANGELOG.md`, its docs page and its notes. The Timeline line in `lib/release-notes.json` posts once, on the first start under a new x.y.0, so finish it before installing one.
- **Release:** one version in `package.json`, `package-lock.json`, `.homeycompose/app.json` and `app.json`; the store's text for it in `.homeychangelog.json` (13 languages); README, website, poster and `docs/community-post-<version>.md`. Then push, wait for CI, and `npm run publish-app`: it checks that and uploads a **draft** build. It asks nothing, so never pipe answers in; don't use the bare `homey app publish`.
- **Generated files**, each checked by a test, so run its script after a change: `npm run web-socket`, `qr-code`, `flow-icons` (from the kit's `ICONS` and `scripts/lucide-icons.json`), `value-glyphs` (the kit's glyphs or `glyphFor()`), `chart-settings` (the chart widgets' and Sparklines' manifests, from `scripts/chart-settings.json`).
- **Renders:** `npm run previews`, `screenshots`, `variants`, `clips` and `showcase`, with `-- <id>` for one; `web-showcase -- <view>`, `whats-next -- <version>`; `app-images`, `forum-images`, `whats-new`. Made-up data on a fixed clock.
- **Dev previews:** serve the repo root (`python3 -m http.server 8765`; `python` on the PC) and open `dev/<id>-preview.html` (Electricity Overview: `dev/preview.html`; web dashboards and the builder: `dev/web-preview.html`), with a simulated Homey; `?lang=de` for a language, `?open=<id>` opens a dot's or tile's panel. Real data goes in `temp/` and is read with `?snap=/temp/<file>.json`. Screenshots: `"$EDGE" --headless=new --screenshot=… --user-data-dir=<fresh dir>`; a fresh profile avoids stale CSS.
- **The website** (`website/`, its README): built from the README's overview, `WIDGET_GROUPS` and `docs/`. `npm run website` to look, `npm run deploy:website` from the release branch, and again from `main` after the release.

## How the app is built
- TypeScript, ESM, compiled by `tsc` to `.homeybuild/`; relative imports need `.js`. `app.ts` owns the services (`lib/*Service.ts`). `platforms: ["local"]`, Homey `>=12.6.0`.
- Widget front ends (`widgets/<id>/public/`) are plain JS without a build step: `widget.js` (the UI), `mount.js` (the wiring to Homey), `index.html`. Shared helpers are the kit's (`widgets/spacer/public/kit.js`), shared back-end ones in `lib/`. **Look in `kit.md` and `backend.md` before writing a helper**; tests fail for a copy.
- The web dashboards page (`settings/dashboard.*`) runs each widget unchanged in an iframe and answers it as Homey's dashboard does.
- An answer to a widget goes through the app's names, temperature unit and offline flag (`backend.md`). Tests fail for a service that skips one and say what to do.

## Traps that hit any change
- **Never use the global `fetch`, `Headers`, `WebSocket` or `node:http` in `lib/`:** `httpFetch()`, and `fetchAddress()` for an address someone typed.
- **Secrets never go in app settings**, logs, errors or Diagnostics: `/userdata/secrets.json` through `lib/secrets.ts`. `videos.getVideoUrl` holds the camera's password.
- **Memory:** Homey restarts the app at an RSS of ~160 MB, and it rests at ~116. Keep `Intl` formatters, don't keep large reads, don't pass camera pictures through the app (`diagnostics.md`).
- **Insights:** every read through `limitInsights()`; a boolean's log is only its last 50 changes; the log id is the full one, and `measure_power` is logged as `energy_power` (`homey-api.md`).
- A route that changes a device or uses the stored key is declared in `lib/widgetRoutes.ts` (`web-access.md`).
- `Homey.hapticFeedback()` throws without a recent touch: the kit's `wireHaptic()`.
- Safari 15 (old iPads) shows the web dashboards: container units and `color-mix()` need an `@supports not` fallback.
- Many `homey api raw` calls in a row lock the login out for half an hour (`test-dashboards.md`).

## Widget settings
One flat list, no headings: settings are grouped by their titles, the first of a group flush left and the rest indented (`  – Colour`), in a fixed order, and a missing value reads as the default. Every new string needs all 13 languages (en nl de fr it sv no es da ru pl ko ar), as short as the English. `widget-settings.md` has the rules.

## A new widget
- Its note `.claude/rules/widgets/<id>.md` with `paths:` like its neighbours', and its name in the list above.
- A group in Add widget (`WIDGET_GROUPS`, `settings/dashboard-settings.js`), its empty entry in `.homeycompose/app.json` (alphabetical by English name, as the README's list), `web.about.<id>` in 13 languages, test dashboards (`scripts/test-dashboards.mjs`).
- In the code: `app.ts`, `WEB_APIS` (`api.ts`), `lib/widgetAutocompletes.ts`, the kit's `WIDGET_MOUNTS`, `EMBED_TYPES`/`EMBED_APIS` and `STACK_TYPES` where it can be hosted, `WidgetName` in `test/helpers/loadWidget.ts`, and `dev/<id>-preview.html`. Look at how the newest widget was added (`git log --stat -- widgets/<id>`); tests catch most of what's missing.
- Its page `docs/widgets/<id>.md` (`[← All widgets](../../README.md#widgets)` at the top and bottom; what it does, Flow cards, Settings), an entry in the README's overview with an `<a name>` for its heading anchor (not the Widget Builder's: `#widget-builder` is its own section), its frame id in `scripts/render-previews.mjs`, and its Looks (`npm run variants`).
- **A widget's old anchors in the README stay** (`#sensor-dots` …): posts link to them. App-wide sections stay in the README, linked as `../../README.md#…`.

## Branding
Brand colour `#2A1958`, only for the app's identity; the widgets keep Homey's blue for charts. The logomark is three outlined rounded squares and a four-point sparkle top right, on a 64×64 grid; `assets/icon.svg` is the black mark, which Homey tints.
