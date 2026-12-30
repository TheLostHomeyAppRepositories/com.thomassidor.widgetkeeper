---
paths:
  - "widgets/*/widget.compose.json"
  - ".homeycompose/**"
  - "locales/**"
  - "test/locales.test.ts"
  - "test/widget-order.test.ts"
  - "lib/widgetAutocompletes.ts"
  - "scripts/chart-settings.*"
---
# Widget settings, manifests and texts

## Settings
- The phone app draws one flat list of exactly `text`, `textarea`, `number`, `checkbox`, `dropdown` and `autocomplete`. There's no heading or group type; an unknown type becomes a row that opens a text field.
- So settings are **grouped by their titles**: the first of a group flush left (`Button 1: flow`), the rest indented with two em spaces (U+2003) and a dash (`  – Colour`). A `━━ ` rule before the first row was tried and looked wrong on iOS. Numbered titles (`Tile 4`) have a non-breaking space (U+00A0) before the number, or iOS drops it. The web editor reads its cards from this convention (`settingSections()`, from the English titles); a test checks that every language groups alike.
- **Order** (`test/widget-html.test.ts`): Rename tiles first; what to show; layout; display options; Colour right before Colour style; then the numbered per-tile groups or Room Health's ranges. Moving a setting is safe: placed widgets store by id.
- A widget placed before a setting existed doesn't have it, so the mount reads a missing value as the default: `settings.x !== false` for a checkbox that's on by default.
- A setting removed from the manifest never reaches the phone's `getSettings()` again, though it stays stored and `getDashboards()` shows it. A fallback to a removed setting never works on the phone.
- An autocomplete listener gets the other settings but **not the `devices` selection**. A widget whose other autocompletes depend on the device picks it with a `device` autocomplete and reads `settings.device.id`.
- With a `devices` block, Homey's Add widget stays greyed out until a device is picked. Leave it out where none is needed (Cameras, Widget Builder).

## Manifests
- Homey lists the widgets in `app.json`'s order, which compose takes from the empty `widgets` entries in `.homeycompose/app.json`. Keep them and the README's list alphabetical by English name (`test/widget-order.test.ts`).
- A Flow card's `title` names its widget ("Reset a Days Since counter"): Homey lists all cards in one flat list and searches titles only. `titleFormatted` needn't. **Never change a card's `id`, args or tokens**: it breaks Flows.
- The manifest is held in memory in 13 languages (about 2.8 MB), so long setting texts cost.
- Preview images are 1024×1024; app images 250×175, 500×350 and 1000×700.

## Languages
- Widget, service and settings-page strings are in `locales/<lang>.json`, manifest strings in the compose JSONs, the store text in `README.<lang>.txt`: two short paragraphs and the data credits, **no list of widgets** (Athom's review turned that down).
- `test/locales.test.ts` fails for a missing key, `__token__` or manifest language. A widget's `DEFAULT_STRINGS` must equal its en.json strings (`test/widget-html.test.ts`).
- As short as the English: the 300 px widget truncates header subtitles and the footer label.
- Arabic keeps the LTR layout; text elements are `dir="auto"` with `text-align: left`.
