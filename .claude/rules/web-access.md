---
paths:
  - "lib/WebPassword.ts"
  - "lib/WebScreens.ts"
  - "lib/widgetRoutes.ts"
  - "lib/onceCalls.ts"
  - "api.ts"
  - "settings/dashboard-views.js"
  - "settings/app-settings.js"
  - "settings/qrcode.js"
  - "scripts/scope-check.mjs"
  - "test/web-password.test.ts"
  - "test/web-screens.test.ts"
  - "test/web-routes.test.ts"
  - "test/widget-routes.test.ts"
---
# Web dashboards: keys, sign-in and what a route may do

Reasons, dates and the security reviews in full: `.claude/history/web-dashboards.md`.

## Keys and permissions
- The page calls `/api/app/<appId>/…` with a personal API key (`localStorage` `widgetkeeper.web.key`). A 401/403 forgets it and shows the sign-in screen; the app's own `403 Missing Scopes` says the key lacks Control Apps (`keyNoApps`).
- Everything else is done with the app's own token, so **a weaker key must not borrow more than it has.** `/web/call` carries the page's `key`, whose scopes `PersonalApiKey.scopesOf()` reads (kept 60 s; a passing failure throws and isn't kept):
  - A route that acts with the **stored** key (`routeKeyUse()`: Variables, Flow Buttons, Media's buttons, the Smart Stack's pages, Moods, `/call` of those) runs only when the page's key may do the same. `/web/autocomplete` too (`autocompleteKeyUse()`).
  - A route that changes a **device** (`DEVICE_WRITES`, `pageKeyUse()`) needs a key that may control devices, else `This browser's API key may not change devices (keyScope)`.
  - Reads stay the app's: a key that may open the page sees what the widgets show.
- **A new widget route that isn't a GET** goes in one of those, or in the test's list of neither (`test/web-dashboards.test.ts` fails until it does). **A new `/web/…` route** is checked by `test/web-routes.test.ts`, which expects it to refuse while the web dashboards are off, away, or without the session.
- A route that fetches an address takes it from what's stored, or in the body, never in the query, goes through `fetchAddress()` with a cap, and never says the address in an error. An address can hold a password, so ask before keeping one in `localStorage`.
- **A command is carried out once.** Chromium itself sends a request again, a POST too, when its kept-open connection turns out dead. So a request that acts carries `once` (`wd.onceId()`, `acts()`), and the app gives a repeat the first one's answer (`lib/onceCalls.ts`). **A new route of the page's own that creates or copies something needs both halves by hand**: send `once: wd.onceId()`, run it in `webCalls.run(body?.once, …)` (`api.ts`), as Duplicate, Copy to… and Add page do. Nothing here ever sends a tap again. One without an answer throws `No answer…`, and the widget says it may have been done all the same.
- The home address is plain HTTP, and the page says so where a key is typed (`keyPlain`). The README advises the away address on a network you don't trust.

## Sign-in codes (*Screens and browsers*, `lib/WebScreens.ts`)
- The main way to sign a browser in; the API key is the alternative. A screen has a name, a key and an 8-character code, shown `ABCD-EFGH` (stored as a hash; `normalizeCode()`), in the secret `webScreens`, at most 20.
- `POST /web/screen-code {code}` is **public**: `{ok, key, session?, dashboard?}` or `{ok: false, reason, retryAfter}`. Five wrong codes lock every code for 30 s, doubling to 15 min; checks run one at a time.
- `GET /web/screens` **never answers a code or key**: any key that may call the app reaches the settings page's routes. **New code** (`renew()`) takes the key pasted again, never the stored one, for the same reason. Adding a screen while a password is set takes the password.
- A key without **Control Apps** is refused (`keyApps`); one stored before 1.6.0 is found when its code is used (`mayOpen()`) and flagged *Needs a new code*. The steps ask for Devices and Control Apps.
- With a password set, a screen has a session of its own, tied to the password's `stamp`; `PUT /web/password` calls `grantAll()`, so the screens stay signed in and other browsers sign in again.
- The page: `takeCode()` takes `#code=…` or `#/d/<id>?code=…` out of the address, `useCode()` swaps it. `wrong` forgets the key and session; `locked`, a failure or *turned off* keep them. **Opens on:** a screen's `dashboard`, unless the address names one.
- `storageGet()`/`storageSet()` swallow a throwing `localStorage` (a cast receiver's frame); a code works without it. Never tried on a real cast device.
- "Code" alone on the page means a dashboard's Keypad code.

## Password (`lib/WebPassword.ts`)
- Optional, **on top of** the key. scrypt hash and session token hashes in the secrets (180 days unused, at most 50). While set, every `/web/…` route the page uses needs `?session=<token>` (`assertWebSession()`: **call it in every new `/web/` route the page uses**), and `/web/setup` without one answers only `{passwordRequired: true, language, strings}`.
- **A route for the settings page has no session**, and any key that may call the app reaches it. So it never answers a secret, and changing one takes the current one.
- **Changing or removing it takes the current one**: the settings page can't tell the owner from anyone whose key may call the app. A forgotten one is removed by the Flow card *Remove the web dashboards password*. Five wrong ones lock sign-ins and changes alike; checks run one at a time (`queued()`).

## Remote access
- Homey's relay `https://<homeyId>.connect.athom.com` serves the page, the widgets, the app's API and the socket; the page builds every address from `location.origin`. Not inside my.homey.app, whose frame has no `localStorage`.
- The app setting `webRemoteAccess` (off unless `true`). **Homey doesn't tell a route which address a request came in on**, so the page says so itself (`away=1`) and `assertEnabled(away)` turns it down. A key holder who leaves it out gets through, as they could reach Homey's own API there anyway: the key is what guards it.
- Known and accepted (the security review): the widget routes under `/api/app/<appId>/widget/…` skip `/web/call`'s check, but only a full-access key reaches them; the key and session sit in `localStorage` on an origin all installed apps' pages share, so a trusted widget, or a Web Page widget with an address on the Homey itself, can read them too; the sign-in lock is global; `?session=` is in the address.

## A dashboard's code
- `code: {id, name}`, a Keypad code or any, for its editor and for going back to the dashboards (the user's choice: per dashboard). `lockOf()` is null once the code is removed on the settings page, the way back from a forgotten one.
- `askCode()` → `POST /web/dashboards/:id/unlock` (`KeypadService.unlock()`; wrong ones count as at a Keypad). `wd.unlocked` holds until the editor is left; `widgetkeeper.web.stay` keeps a browser on the last dashboard with a code.
- Every new way out of a dashboard goes through `leave()`, and one that copies or edits another dashboard asks that one's code. It guards the screen, not the routes, as the README says.
