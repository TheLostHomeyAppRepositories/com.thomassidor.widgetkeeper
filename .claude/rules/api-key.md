---
paths:
  - "lib/PersonalApiKey.ts"
  - "lib/secrets.ts"
  - "lib/WebScreens.ts"
  - "lib/WebPassword.ts"
  - "lib/widgetRoutes.ts"
  - "lib/VariableService.ts"
  - "lib/FlowService.ts"
  - "lib/StackService.ts"
  - "scripts/scope-check.mjs"
  - "test/apikey.test.ts"
  - "test/secrets.test.ts"
---
# The personal API key and the app's secrets

Reasons and dates: `.claude/history/claude-md.md`, *Personal API key*.

- The app's own token lacks `homey.logic` (Variables, Variable Presets), `homey.flow.start` and `homey.flow` (Flow Buttons, Media's buttons), `homey.mood.set` (Moods) and `homey.dashboard.readonly` (Smart Stack). So the user makes a personal API key and pastes it on the settings page. Diagnostics' `apiScopes` lists the app's.
- `lib/PersonalApiKey.ts` (`PersonalApiKey.for(homey)`, `app.apiKey`) keeps it as `variablesApiKey`. **Never sent back, never logged.** `save()` checks it and answers what it may do (`USES`) or a reason; `run(fn)` turns `Missing Scopes` into `keyScope` and a 401 into `keyInvalid`. A passing failure (`isTransientError()`) is thrown as it is, so a good key isn't called invalid. Without a usable key a route answers `{ok: false, reason: 'noKey' | 'keyScope' | 'keyInvalid'}` (the kit's `KEY_PROBLEMS`).

## Secrets (`lib/secrets.ts`)
- **Never in app settings**: any key with *Apps → Control* reads and writes those. They're in `/userdata/secrets.json`, through `Secrets.for(homey)`: the key, the web password's hash and sessions, the screens' keys, JSON feeds' addresses and headers.
- Written through a temp file and a rename. A file that can't be read is never written over: every secret then reads as missing (`readable` false), the web password counts as set with nothing matching it, and a dashboard's code answers `locked`. A damaged one is put aside as `secrets.json.damaged`.
- A setting named `variablesApiKey`, `webPassword` or `webSessions` can only have been written by someone else: it's unset and never taken.

## Which permissions (the settings page lists them; so does the README's *API key*)
| Needed for | Scope | Box on Homey's API Keys page |
|---|---|---|
| Set a variable | `homey.logic` | Variables |
| Start a flow | `homey.flow.start` | Start Flows |
| Run a Flow card | `homey.flow` | Flows |
| Set a Mood | `homey.mood.set` | Set Moods |
| Read Homey dashboards | `homey.dashboard.readonly` | none: only Homey (everything) |
| **Call an app's API**, so every web dashboard's browser | `homey.app.control` | Apps → Control |

- **An app's own API (`/api/app/<appId>/…`) needs Control Apps**, also for a key that only shows widgets: `WebScreens` refuses one without it (`keyApps`). It also lets the key change any app's settings, hence no secrets there. What the realtime `subscribe` needs isn't known.
- Homey's own labels in all 13 languages are in `my.homey.app/assets/<lang>-*.js` (`scopes:{…}`); the strings quote them.
