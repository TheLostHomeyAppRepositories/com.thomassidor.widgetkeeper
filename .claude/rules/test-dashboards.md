---
paths:
  - "scripts/test-dashboards.mjs"
  - "scripts/test-designs.mjs"
  - "scripts/port-dashboard.mjs"
  - "scripts/homey-session.mjs"
  - "test/port-dashboard.test.ts"
---
# Test dashboards on the Homey, and porting one

## `npm run test-dashboards [-- lights media]`
- One web dashboard per widget type (`Test · <widget>`, id `test-<type>`), each widget titled by what it tests, plus a deleted device and an empty one where it applies. **Every setting and dropdown value of every widget is on one**, so a new setting goes in too. With a Vivid, a Vivid purple and a Muted orange copy where the type has them, and one two columns wide (`wide()`, web only) on some.
- A run replaces those and keeps the user's own. They have sections of their own on the front page: Test dashboards and Test charts.
- Devices, flows and variables are picked by capability and class, **never by name**. Flow Buttons only gets flows that don't look like security, alarm or lock flows: **a tap starts them for real.** It writes the app setting `webDashboards` directly.
- `--native` builds them as Homey dashboards, matched by name and updated in place; ids come from type and position (`stableUuid()`), so tile names and timers survive.
- `--every` (also with `--native`): one dashboard with one widget of each type.
- `--apps "Widgey,DataVista"`: every widget of other apps (web only; id `test-apps`).
- `--remove` takes them away; without types every `test-…` one, with `--native` every `Test · …` one.
- `custom` builds `Test · Widget Builder` from `scripts/test-designs.mjs` beside the user's own designs and restarts the app, as designs are read only at start.
- **Full rebuild, in this order:** `--native`, `--native stack` (the stack picks native test dashboards), the web ones, `shortcuts` (it links the other web ones).
- It logs in once through the CLI's code (`scripts/homey-session.mjs`): every `homey api raw` logs in through Athom's cloud, and ~30 in a row got `Too many requests` for half an hour. `HOMEY_TOKEN` with `HOMEY_ADDRESS` (`http://<ip>`) skips the cloud.

## `npm run port-dashboard -- "<name or id>" [--dry-run]`
A Homey dashboard as a web dashboard: same name, columns, widgets, settings, devices, titles and typed tile names. Homey's own widgets are left out, other apps' come along. Its id is the Homey dashboard's, so a re-run replaces it, keeping what only the web has (theme, backdrop, code, section, wide widgets, Dashboard Shortcuts).
