---
paths:
  - "app.ts"
  - "api.ts"
  - "lib/**/*.ts"
  - "widgets/*/api.ts"
  - "test/shared-service.test.ts"
  - "test/helpers/**"
---
# The app's back end: shared helpers

`app.ts` owns the services (`lib/*Service.ts`). `onUninit()` stops those with a pending write first (the first `stopAll()`: a new service that writes late goes there), then the rest, each group at once; a stop that throws is logged and stops nothing else. The app API is `HomeyAPI.createAppAPI` (permission `homey:manager:api`), one shared instance in `lib/appApi.ts`. Tests of these: `test/shared-service.test.ts`; `homey-api` is mocked with `test/helpers/fakeHomey.ts` (`memoryStorage()`, `realtimeDevice()`).

**Look here before writing a helper.** A test often fails for a new service that skips one of these; it says what to do.

## Rules for every service that answers a widget
- **Names:** a device's name is shortened where the answer is built (`deviceNamer()`/`shownName()`, `lib/deviceNames.ts`), a room's through `roomNamer(homey)` as `zoneRef()`'s third argument, never in `DeviceTracker`, whose `name` stays full for logs. Autocompletes, Flow tokens and Diagnostics keep the full name.
- **Temperatures:** converted where the answer is built (`temperatureShower(homey)`), so thresholds are in the shown unit. Which are kept in °C: `.claude/rules/app-settings.md`.
- **Offline:** add `...offlineFlag(t)` (`.claude/rules/kit.md`, *Unavailable devices*).
- A route that changes something is named in `DEVICE_WRITES` or `routeKeyUse()` (`lib/widgetRoutes.ts`) or in the test's list of neither (`.claude/rules/web-access.md`).

## Devices and capabilities
- `lib/DeviceTracker.ts`: lazy tracking per device. Tracks on the first `/state`, re-reads with `$cache: false` on later ones (`readFresh()`, shared between trackers), tracks again when `signature()` changes. A failed re-read disposes and throws, unless `isTransientError()` (408, 429, 5xx, timeouts, connection errors), which keeps the entry, so a crowded dashboard's burst doesn't show devices as missing. An entry is disposed once; a track under way at `stop()` throws instead of subscribing; dropped after 10 min idle. A service's `refresh()` reads only its own fields. `each()` is the `getState` loop; `readZones()` is one read shared for 60 s (a failed one gives the last zones, so rooms don't split); `iconLog` adds each entry's `icon`.
- `lib/liveDevice.ts` (`keepLive()`): a realtime subscription checked every minute and made again when lost; homey-api doesn't do that itself. `DeviceTracker` and `HeatmapService` use it.
- `lib/capabilities.ts`: `describeCapability()`, `presentCaps()`, `readCaps()`, `copyCaps()`, `capValuesText()`, `capabilityReading()`.
- `lib/deviceIcon.ts`: `fetchDeviceIcon()`, `libraryIconUrl()`, `driverIconPath()`, `homeyUrl()`, `fetchImageBase64()` (≤ 5 MB), `deviceImage()` (camera snapshots, album art).

## Requests to the outside
- **`lib/httpFetch.ts`: `httpFetch()` is the app's only way to make a request. Never the global `fetch`, `Headers`, `WebSocket` or `node:http`**: they load Node's undici, 9–14 MB for the app's whole life (`test/http-fetch.test.ts` fails for a use). It's `node-fetch` (v2, which homey-api needs), with errors that never hold the address. Read or drop bodies with `readCapped()`, `chunksOf()`, `discard()`. It keeps `Authorization` on a redirect to another port or subdomain, so `fetchAddress()` follows those itself. Tests: `setup.ts` sends it to the stubbed global `fetch`; one with a real server says `vi.unmock('../lib/httpFetch.js')`.
- `lib/typedAddress.ts`: **every address someone typed** goes through `fetchAddress()`. It may hold a key or password, so it's never logged, shown in Diagnostics or sent in a query: `user:password@` becomes a header, `secret` headers go to that site only (`sameSite()`), and `fetchProblem()` says why it failed without the address (fetch's own message holds it).
- `lib/forecastCache.ts` (`ForecastCache`): Weather's and Pollen's fetch, one at a time per key, the last one kept on a failed refetch; `location()` rounds to 3 decimals.

## Keeping and storing
- `lib/sharedCache.ts`: a read shared while it's at most `maxAge` old and while it's on its way. Give a large one `keepFor`, so it's let go.
- `lib/storedSetting.ts`: `DebouncedSetting` (`flush()` in `stop()`), `isReservedKey()` (`__proto__` …: never a key in a stored object), `nameKey()` (trimmed, lower-cased).
- `homey.settings.get()` copies the whole setting through JSON on every call and `set()` sends every setting over the socket, so keep a large one that's read often (`WebDashboardService.list()`).
- Secrets never go in app settings: `.claude/rules/api-key.md`.
- `lib/tileColors.ts`: `TILE_COLORS`, `parseTileColor()` (`default` → null), `parseCustomColor()` (`#F00`, `#FF0000`, `rgb()`), `FlowColors`. `test/locales.test.ts` keeps the Flow cards' lists and the kit's `COLORS` equal to it.

## Routes and lists
- `lib/widgetApi.ts`: `logPerf`, `idList`, `logged`, `keyResult`, `requireId` for the widgets' `api.ts`.
- `lib/widgetRoutes.ts`: `findWidgetRoute()`/`callWidgetRoute()` (a widget's route from its manifest, for `/call` and `/web/call`), `routeKeyUse()`, `pageKeyUse()`, `DEVICE_WRITES`.
- `lib/widgetAutocompletes.ts`: every widget's autocomplete in one table; Homey and the web editor call the same ones. `VALUE_SETTINGS` (`lib/SparklineService.ts`) holds the chart widgets' and Sparklines' value settings.
- `lib/autocomplete.ts`: `matches` (every word, any order, case and accents), `filterItems`, `byName`/`nameOrder` (`Spot 2` before `Spot 10`), `withNone`, `hintRow` (a row that only says something, `{id: 'none', hint: true}`: a mount must read `none` as nothing), `finishList` (matches at the start first, at most `MAX_ROWS` 100; `cap: false` for Flow Tiles' boards; `settings.wholeList` for the test dashboards), `listDevicesWhere`, `listCapabilitySlots`, `devicesAndZones()` (every device and zone, ~4.5 MB a read, shared for 30 s: autocompletes ask on every keystroke). A thrown error's look on the phone was never checked, so a dependent setting answers with a hint row.
