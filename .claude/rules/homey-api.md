---
paths:
  - "lib/homeyApi.ts"
  - "lib/appApi.ts"
  - "lib/insightsLog.ts"
  - "lib/appLogs.ts"
  - "lib/logPlan.ts"
  - "lib/series.ts"
  - "lib/priceCosts.ts"
  - "lib/energyReport.ts"
  - "lib/ElectricityService.ts"
  - "lib/SparklineService.ts"
  - "lib/HeatmapService.ts"
  - "lib/CameraService.ts"
  - "lib/timelineState.ts"
  - "lib/chartState.ts"
  - "widgets/*/public/mount.js"
---
# Homey API facts, checked on the real Homey

When and how each was checked: `.claude/history/claude-md.md`, *Homey API facts*.

## Insights
- `getLogEntries({uri: 'homey:device:<id>', id: 'homey:device:<id>:<cap>', resolution})`: **the `id` is the full log id.** Every read goes through `limitInsights()` (`lib/insightsLog.ts`: at most 6 at once app-wide, a pause after a busy answer), or Homey answers `Too many requests.`
- **Homey logs `measure_power` as `energy_power`**, the only capability whose log id differs. `readCapabilityLog()`/`readFirstLog()` try both and remember. A busy failure is thrown at once, so the alias's 404 doesn't hide it. Don't use `insights.getLogs()`: it lists every log on the Homey.
- **A boolean log is only the last 50 changes**, whatever the resolution: under a day for a busy motion sensor.
- Numeric logs, by resolution:

| Resolution | Step |
|---|---|
| `lastHour` | 5 s |
| `last24Hours`, `thisWeek` | 5 min |
| `last7Days`, `lastWeek` (from Monday 00:00 local) | 1 h, `t` the hour's start |
| `last14Days`, `last31Days`, `thisMonth`, `lastMonth`, `thisYear`, `lastYear`, `last3Months` | 6-hour averages on UTC's 00/06/12/18, from the 6 hours holding the local start |
| `last6Months`, `last2Years` | a week |
| `last1Year`, `last12Months` | `Invalid Resolution` |

- `thisMonth`/`thisYear` end at the last finished 6 hours (up to 12 h behind now); `last3Months`/`last6Months` end at this month's start, `last2Years` at this year's. A closed 6-hour period leaves out its last step when that straddles local midnight.
- Other logs (`lib/appLogs.ts`): an app's own `homey:app:<appId>:<id>`, Homey's `homey:manager:apps` (`<appId>-cpu`/`-mem`), `:system`, `:weather`, Logic's `homey:manager:logic:<variableId>` (the full id, or `Not Found`). The chart widgets offer apps' logs only, not Logic's (the user's choice).
- Homey Energy's reports (`energy.getReportDay/Week/Month/Year`) aren't used: their answer's shape isn't documented. Before using them, record one with `npm run diagnostics -- --energy-report day:<date>` and note its shape here.

## Prices
- `energy.fetchDynamicElectricityPrices({date})` → `{priceUnit, interval, pricesPerInterval: [{periodStart, periodEnd, value}]}`: bare spot prices, 60- or 15-minute intervals.
- Tariffs and taxes are only in `getDynamicElectricityPriceUserCosts()` (`{mathExpression}`), applied by `parsePriceCosts()` (`lib/priceCosts.ts`, a small parser, **no `eval`**). One it can't read leaves the spot prices, with a log line. Cached spot prices stay raw. `costs=0` turns it off (`priceCosts`).

## Devices and versions
- Homey doesn't emit unchanged values again.
- An older Homey Pro (2016–2019, `homey.platformVersion` 1) gets homey-api's **V2** API: fewer managers and methods, no dynamic prices, no `insights` on capabilities. `platforms: ["local"]` doesn't keep it out, and none is here to test on.
- The app API's managers aren't connected, so homey-api caches no devices: every `getDevices()` builds them all.

## Cameras
- `device.images`: `[{type: 'camera', id, title, imageObj: {id, url: '/api/image/<id>', lastUpdated}}]` (`type: 'media'` for album art). `/api/image/<id>` needs no login; the driver fetches the snapshot on request (0.3–2 MB).
- `device.videos` with `videos.videoOffer({id, offer})` → `{answerSdp, streamId}` from Homey's go2rtc (H.264, `sendonly`, port 8555), kept going with `videoKeepAlive({id, streamId})`. `api.videos` is private in homey-api, but `createAppAPI` builds it.
- **`videos.getVideoUrl` returns the RTSP address with the camera's password. Never log it or put it in Diagnostics.**

## The widget frame (`window.Homey`)
- Only the documented methods exist: `ready api on getSettings getWidgetInstanceId getDeviceIds setHeight popup hapticFeedback __`. **A widget can't open Homey's native device sheet**, draw over the dashboard or follow a deep link; `popup(url)` opens an in-app browser. Tried on iOS and read from the Android app's code; how to look again after an app update is in the history.
- `hapticFeedback()` throws unless a touch ended in the last 500 ms: use the kit's `wireHaptic()`.
- The SDK's crossframe posts `CF2_MESSAGE` + UTF-16 hex JSON; the web dashboards page answers it (`.claude/rules/web-dashboards.md`).
- Most of a widget's load time is Homey's: the SDK is ready ~1 s in and each request takes ~0.4 s each way; the app answers in 0–30 ms warm.
