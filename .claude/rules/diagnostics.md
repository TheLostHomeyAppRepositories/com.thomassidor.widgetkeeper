---
paths:
  - "lib/Diagnostics.ts"
  - "lib/Timings.ts"
  - "lib/memoryReport.ts"
  - "lib/heapSampling.ts"
  - "lib/httpFetch.ts"
  - "lib/homeyApi.ts"
  - "lib/calendarFeed.ts"
  - "scripts/diagnostics.mjs"
  - "test/diagnostics.test.ts"
  - "test/heap-sampling.test.ts"
  - "test/homey-api-import.test.ts"
  - "stubs/**"
---
# Diagnostics and memory

Measurements and dates: `.claude/history/claude-md.md` (*Diagnostics*, *Homey API facts: Memory*).

## Diagnostics (no Docker needed)
- **Read it yourself with `npm run diagnostics`**; don't ask the user to paste it. It calls `GET /diagnostics` on the active Homey with the CLI's login. Right after an install the app may still be starting: retry.
- Options after `--`: `--device <id|name>`, `--devices`, `--json`, `--gc` (memory after a full collection), `--memory` (only the memory), `--debug on|off`, `--heap-sampling on|off`, `--heatmap <deviceId>:<capabilityId>[:<days>]` (this starts recording a boolean, as a widget would), `--energy-report day:YYYY-MM-DD|week:YYYY-Www|month:YYYY-MM|year:YYYY`.
- `lib/Diagnostics.ts` keeps the last 500 log lines. Errors and warnings go to `log`, routine detail to `debug`, logged only while the `debugLog` app setting is on. Services take `debug` as an optional constructor argument.
- A section per feature, noted in its rules file. **Never in it:** keys, codes, hashes, video addresses, a feed's or calendar's address.
- Load timings (`lib/Timings.ts`, debug): a widget's first request sends `perf=`, logged as `<Widget> widget: frame started … SDK ready …`.

## Memory
- **Homey restarts an app over its limit**: ours at an RSS of ~160 MB on a Homey Pro 2023, about 100 MB of it Node before our code. V8's heap limit is 73 MB, so near the limit every MB counts. At rest: RSS ~116 MB, the heap ~25 MB after a collection.
- What has cost memory before, so don't bring it back: Node's own `fetch` or `WebSocket` (undici, 9–14 MB: `lib/httpFetch.ts` instead, and `lib/homeyApi.ts` deletes `globalThis.WebSocket` before homey-api loads; only deleting works), an `Intl` formatter or collator built per call (keep them: `zoneFormat()`, `nameOrder()`, `capabilityReading()`), whole parsed calendars kept, camera pictures passed through the app (a browser loads `/api/image/<id>` itself; a picture from a typed address may go through, capped and not kept, as the popups' does), reading every device per keystroke, a large read kept without `keepFor`, tr46's table (`stubs/whatwg-url`, copied not linked by `.npmrc`'s `install-links`), comments in the built files (`removeComments`, so a stack trace's lines are the built file's).
- **Measuring:** `npm run diagnostics -- --gc` for the heap by space and per service; `-- --heap-sampling on`, restart, then `-- --memory` for live bytes by package and function. Not a heap snapshot: it needs the heap over again and would restart the app. `process.memoryUsage()` throws on the Homey: use `v8.getHeapStatistics()`. `memory.runtime.builtinFetch` says whether something loaded undici after all.
- Compare after the same time since a start and with the same widgets open; opening Diagnostics or a camera picture adds a few MB.
- **Poll the Homey through one login** (`scripts/homey-session.mjs`' `connect()`), not `homey api raw` in a loop: 30 to 60 calls get `Too many requests` for up to half an hour.
