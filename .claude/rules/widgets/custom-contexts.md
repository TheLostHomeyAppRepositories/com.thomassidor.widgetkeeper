---
paths:
  - "widgets/custom/public/**"
  - "lib/customDesigns.ts"
  - "lib/CustomWidgetService.ts"
  - "lib/widgetSettings.ts"
  - "settings/dashboard-builder.js"
---
# Widget Builder: context aware widgets and canvases showing another widget

A **context aware** design shows another canvas while a context's trigger is met. The name, the storyboard Overview and the bar of contexts are the user's picks after several mock-ups. Reasons, dates and what was tried: `.claude/history/widget-builder.md`.

## Model (`lib/customDesigns.ts`)
- `design.parts` is *Default*; `design.contexts` (≤ 8, in priority order) each `{id, name, match: any|all, conds (≤ 6), stay, showFor?, parts | show, enter?, highlight?, highlightColor?}`. **The list's presence, even empty, makes a design context aware** (`isAware()`). `several: 'stack' | 'side'` shows the top two (`side` squeezes each to half the width, never scales it, and has no layout of its own; the user's OK); `height: 'fit'`, else fixed at the tallest canvas. None on a ready-made.
- Part ids are unique across all canvases. **Anything that walks a design covers every canvas and condition:** `allParts()`, `designSources()`, `detachUses()`, `everyPart`, `wd.designUsesDevice()`.
- `makeStandard()` drops the contexts and turns a linked Default into a copy.

## In the widget
- Each canvas is a `.wb-grid` in `.wb-canvases`; `contextsNow()`, `pickCanvases()`, `showCanvases()`. A touch keeps what shows for 10 s.
- **An unavailable or missing value never holds**, and neither starts nor stops a set time (`triggerUnknown()`).
- **Stays** counts from when the trigger stops. **Shows for** (`showFor`) counts from when it starts, in full, and again only after it has stopped; one already met when first seen started when its values' `updatedAt` say, and a number or feed, whose time says nothing, doesn't show.
- An empty Default with *Fits* reports height 0 only on a web dashboard; on a Homey dashboard the mount keeps 16 px (`MIN_HOMEY_HEIGHT`), as iOS kept a 0 px widget as its placeholder for good.
- **Coming on:** `enter` (fade, slide, zoom, ripple, none) then `highlight` (pulse, ripple, flash, glow), inside the canvas as the frame clips. Never on the first draw (but *Keep glowing* is there as long as its canvas shows), nothing with reduced motion but the glow's still outline, no exit animation. `IN_MS`/`HIGHLIGHT_MS` must match `widget.css`.

## A canvas showing something else (`show`)
- **Another standard design** (`{design, device?}`): followed, not copied. `expandLinks()` puts its parts in the canvas's place, ids `@<context>~<id>`, before `bindDevice()`, so **the widget has no code for it**. It runs in `getState()`, `previewState()` and `partFor()`; the builder's copy is `withLinks()`. Deleting the linked design turns those canvases into copies.
- **One of our widgets** (`{widget: {type, settings, deviceIds}}`, `EMBED_TYPES`): mounted into the custom widget's page as the Smart Stack does (the kit's `loadWidgets()`), with a stand-in Homey whose `api` goes to `POST /call` (`embedFor()` checks the type; the inner route decides the key use). **`dispose()` makes a dropped one deaf**, or it polls forever. A new widget goes in `EMBED_TYPES` unless it can't be hosted (a test checks); the Spacer and Smart Stack are left out.
- **Another app's widget:** web dashboards only. The page runs it with its own key (`foreignEmbed()`, `window.parent.WidgetkeeperWebHost`), sandboxed unless trusted; `/call` refuses it. On a Homey dashboard a context showing one never holds, and Default says it only shows on web dashboards. **The builder says so wherever it shows** (*Web only*, the user's ask). Dashboard Shortcuts counts as web only too (the kit's `isWebOnly()`). Not tried on a real web dashboard with a real app's widget.
- A linked canvas can't be edited in place: nothing is added to it (`linkedCanvas()`); *Detach a copy* makes it its own.

## In the builder
- `b.mode` is `overview` or `design`, `b.edit` the context whose canvas is open (null Default), `ed()` the edited canvas, `setMode(mode, edit)`. The bar's node stays in the page, or its frames load again; `redrawContexts()` puts the focus back.
- The Overview: a card per context in order (trigger, canvas, then Shows, Stays, Comes in, Highlight along its foot), Default last; the live widget on the right with *When several are met*, *Height* and *Try it*. What's tried is marked in orange (`tryingPill()`).
- A new condition is settled once its value's kind is known (`settleCond()`), never after someone touched it.
- **Loading:** with eight contexts there are 19 frames, so `fillFrame()` reads the files once per page, the widget builds only the canvas picked with `showCanvas()` before `setState()`, and a small one loads once in view (`whenSeen()`).
- Words: a trigger *is met* (not *holds*), *first* (not *highest*), *Fixed* / *Fits what's shown*.
