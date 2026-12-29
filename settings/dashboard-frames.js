/*
 * The web dashboards page — the widget frames: Homey's crossframe protocol, parent side (each widget's iframe asks
 * this page as it would Homey's dashboard), the frames' heights, themes and backdrops. A part of the page
 * (settings/dashboard.js): mountWebDashboards() runs it once with `wd`, the page's shared state and functions. The
 * core's functions and constants are taken from `wd` at the top; the state that changes, and the other parts'
 * functions, are read as `wd.<name>`. Plain browser JS (served as-is).
 */
(function () {
  'use strict';

  window.WidgetkeeperWeb.part('frames', (wd) => {
    const { APP_ID, BACKGROUNDS, clone, CUSTOM_BACKGROUND, darkQuery, failed, frames, HOMEY_WIDTH, homeyRequest, HEIGHTS_STORAGE, keepAwake, listeners,
      request, root, SANDBOX, storageGet, storageSet, stringsOf, THEME_STORAGE, TOGETHER_STORAGE, typeOf } = wd;

    const PREFIX = 'CF2_MESSAGE';

    // Every frame's `getInitialData` carries the app's strings (~25 KB, ~100 KB encoded): a table, not toString(16) per
    // character.
    const HEX = Array.from({ length: 256 }, (_, i) => (i < 16 ? '0' : '') + i.toString(16));

    function hexEncode(input) {
      const out = new Array(input.length);
      for (let i = 0; i < input.length; i++) {
        const c = input.charCodeAt(i);
        out[i] = HEX[c >> 8] + HEX[c & 255];
      }
      return out.join('');
    }

    function hexDecode(input) {
      let out = '';
      for (const hex of input.match(/.{1,4}/g) || []) out += String.fromCharCode(parseInt(hex, 16));
      return out;
    }

    // ---- The widget frames: Homey's crossframe protocol, parent side ----------------------------------------

    function post(frame, message) {
      const win = frame.iframe.contentWindow;
      // A sandboxed frame (another app's widget) has an opaque origin, which no target origin but `*` matches.
      if (win) win.postMessage(PREFIX + hexEncode(JSON.stringify(message)), frame.sandboxed ? '*' : location.origin);
    }

    function reply(frame, callbackId, err, result) {
      if (callbackId == null) return;
      const error = err ? { type: 'Error', data: String(err && err.message ? err.message : err) } : null;
      post(frame, { type: 'cb', args: [error, result === undefined ? null : result], callbackId });
    }

    /** This browser's own mode (`dark` or `light`, from Settings' This browser), or null. */
    function ownTheme() {
      const v = storageGet(THEME_STORAGE);
      return v === 'dark' || v === 'light' ? v : null;
    }

    /** Whether a dashboard theme (`auto`, `dark`, `light`) shows dark, without this browser's own choice. */
    function themeIsDark(theme) {
      return theme === 'dark' || (theme !== 'light' && !!(darkQuery && darkQuery.matches));
    }

    /** Whether a dashboard of that theme shows dark in this browser (its own choice first). */
    function showsDark(theme) {
      const own = ownTheme();
      return own ? own === 'dark' : themeIsDark(theme);
    }

    function isDark() {
      return showsDark(wd.current ? wd.current.dashboard.theme : 'auto');
    }

    /** A backdrop's colour in the page's mode, or in `dark`'s. */
    function backdrop(background, dark = isDark()) {
      if (CUSTOM_BACKGROUND.test(background)) return background;
      const pair = BACKGROUNDS[background] || BACKGROUNDS.default;
      return pair[dark ? 1 : 0];
    }

    /**
     * This dashboard's Widget background on a frame of ours (other apps' draw their own), where the kit reads it. A
     * running widget is told, so the slider moves without a reload.
     */
    function stampSurface(frame) {
      if (frame.app) return;
      const data = frame.iframe.dataset;
      if (wd.surface) data.wkSurface = wd.surface.colour; else delete data.wkSurface;
      if (wd.surface && wd.surface.line) data.wkSurfaceLine = wd.surface.line; else delete data.wkSurfaceLine;
      try {
        const kit = frame.iframe.contentWindow && /** @type {any} */ (frame.iframe.contentWindow).WidgetkeeperKit;
        if (kit && kit.applySurface) kit.applySurface();
      } catch (e) { /* still loading: the kit reads it itself */ }
    }

    /**
     * A widget's height (`ready`/`setHeight`, where Homey's docs allow a number, a string or null): pixels, or a share of
     * the width (`'50%'`, as a manifest's `height`). Anything else leaves it: `Number(null)` used to make it 0 px.
     */
    function setFrameHeight(frame, height) {
      const style = frame.iframe.style;
      const text = typeof height === 'string' ? height.trim() : '';
      if (/^\d+(\.\d+)?%$/.test(text) && parseFloat(text) > 0) {
        style.height = '';
        style.aspectRatio = `100 / ${parseFloat(text)}`;
      } else if ((typeof height === 'number' && Number.isFinite(height) && height >= 0) || /^\d+(\.\d+)?(px)?$/.test(text)) {
        style.height = `${Math.ceil(parseFloat(String(height)))}px`;
      } else {
        return;
      }
      if (frame.scaled) fitFrame(frame);
      if (frame.onHeight) frame.onHeight();
      if (frame.instance) rememberHeight(frame);
    }

    // ---- Each widget's last height in this browser ------------------------------------------------------------

    /** As many as are kept, the ones used longest ago dropped first: a full dashboard's 120 at several widths. */
    const MAX_HEIGHTS = 600;
    const HEIGHTS_SAVE_MS = 1000;
    /** `<widget instance>@<its width>` → px: a widget is another height in another column width, or a turned tablet. */
    let heights = new Map();
    try { heights = new Map(Object.entries(JSON.parse(storageGet(HEIGHTS_STORAGE) || '{}')).filter(([, h]) => typeof h === 'number' && h >= 0)); } catch (e) { /* damaged: started over */ }
    const resized = new Set();
    let heightsTimer = null;

    const heightKey = (frame) => {
      const width = frame.iframe.parentElement ? frame.iframe.parentElement.clientWidth : 0;
      return width ? `${frame.instance}@${width}` : null;
    };

    function rememberHeight(frame) {
      resized.add(frame);
      if (heightsTimer === null) heightsTimer = setTimeout(saveHeights, HEIGHTS_SAVE_MS);
    }

    function saveHeights() {
      clearTimeout(heightsTimer);
      heightsTimer = null;
      let changed = false;
      for (const frame of resized) {
        const key = frame.iframe.isConnected ? heightKey(frame) : null;
        const height = parseFloat(frame.iframe.style.height); // none: a share of its width, which needs no memory
        if (!key || heights.get(key) === (Number.isFinite(height) ? height : undefined)) continue;
        heights.delete(key);
        if (Number.isFinite(height)) heights.set(key, height);
        changed = true;
      }
      resized.clear();
      if (!changed) return;
      for (const key of heights.keys()) {
        if (heights.size <= MAX_HEIGHTS) break;
        heights.delete(key);
      }
      storageSet(HEIGHTS_STORAGE, JSON.stringify(Object.fromEntries(heights)));
    }
    window.addEventListener('pagehide', () => { if (resized.size) saveHeights(); });

    /**
     * The frames just put on the page at the height their widget had last time, where the manifest's is a guess: what's
     * under them then stays put as the widgets come up one by one. Once per frame; its widget's own height follows.
     */
    function recallHeights() {
      const known = [];
      for (const frame of frames) { // every width first, then every height: one layout, not one per widget
        if (!frame.instance || frame.recalled || !frame.iframe.isConnected) continue;
        frame.recalled = true;
        const key = heightKey(frame);
        if (key && heights.has(key)) known.push([frame, key, heights.get(key)]);
      }
      for (const [frame, key, height] of known) {
        frame.iframe.style.height = `${height}px`;
        frame.iframe.style.aspectRatio = '';
        if (frame.scaled) fitFrame(frame);
        heights.delete(key); // to the end: used just now
        heights.set(key, height);
      }
    }

    // ---- Show everything at once (this browser's choice) --------------------------------------------------------

    /**
     * With half its widgets up, the dashboard shows once no further one has come for this long (on a slow tablet they
     * came up to 0.85 s apart); after `HOLD_MAX_MS` whatever has. Half, as a Clock needs no answer from a busy Homey.
     */
    const HOLD_QUIET_MS = 1500;
    const HOLD_MAX_MS = 8000;
    let hold = null;

    /**
     * Keeps the page's grid out of sight until the widgets on screen have drawn (their `ready`), if this browser wants
     * that. A widget that's slow, or never says so, isn't waited for long, nor again when its page comes back.
     */
    function holdGrid() {
      endHold();
      if (storageGet(TOGETHER_STORAGE) !== '1' || !wd.current || wd.current.editing) return;
      const { grid } = wd.current;
      const onScreen = () => [...frames].filter((frame) => {
        if (!grid.contains(frame.iframe)) return false;
        const at = frame.iframe.getBoundingClientRect();
        return at.top < window.innerHeight && at.bottom >= 0;
      });
      if (!onScreen().some(waitedFor)) return;
      hold = { onScreen, quiet: null, max: setTimeout(showGrid, HOLD_MAX_MS) };
      root.classList.add('wd-hold');
      checkHold(); // some may be up already: a page drawn ahead
    }

    const waitedFor = frame => !frame.ready && !frame.waited;

    /** The grid shows if its last widget is up; else, with half of them, the others get a little longer. */
    function checkHold() {
      if (!hold) return;
      const here = hold.onScreen();
      const left = here.filter(waitedFor).length;
      if (!left) { showGrid(); return; }
      clearTimeout(hold.quiet);
      if (left <= here.length / 2) hold.quiet = setTimeout(showGrid, HOLD_QUIET_MS);
    }

    function widgetReady(frame) {
      frame.ready = true;
      checkHold();
    }

    function showGrid() {
      if (!hold) return;
      for (const frame of hold.onScreen()) if (!frame.ready) frame.waited = true;
      endHold();
      root.classList.add('wd-together'); // it fades in
    }

    function endHold() {
      if (hold) { clearTimeout(hold.quiet); clearTimeout(hold.max); }
      hold = null;
      root.classList.remove('wd-hold', 'wd-together');
    }

    /**
     * Another app's widget sized as on Homey (`scaled`): laid out at a phone's widget width and scaled to fill its column,
     * so it wraps, and measures its own height, as on Homey's dashboard (wk-089: an image as wide as the widget made it
     * taller in a wider column). A wide widget takes its column's scale; a column narrower than a phone's isn't scaled.
     */
    function fitFrame(frame) {
      const wrap = frame.iframe.parentElement;
      const col = wrap && wrap.closest('.wd-col');
      const width = wrap ? wrap.clientWidth : 0;
      // A Widget Builder canvas's widget (`foreignEmbed()`) has no column of the page's: its own room decides.
      if ((!col && !frame.nested) || !width) return;
      const pad = col ? getComputedStyle(col) : null;
      const column = col ? col.clientWidth - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight) : width;
      const scale = Math.max(1, Math.min(width, column) / HOMEY_WIDTH);
      frame.iframe.style.width = `${width / scale}px`;
      frame.iframe.style.transform = scale > 1 ? `scale(${scale})` : '';
      wrap.style.height = `${frame.iframe.offsetHeight * scale}px`;
    }

    /** Refits a scaled frame when its room changes width: the window, the columns, a wide widget's span. */
    const scaler = new ResizeObserver((entries) => {
      for (const entry of entries) {
        for (const frame of frames) {
          if (!frame.scaled || frame.iframe.parentElement !== entry.target || frame.fitted === entry.contentRect.width) continue;
          frame.fitted = entry.contentRect.width; // its own height changes come here too
          fitFrame(frame);
        }
      }
    });

    /**
     * Another app's widget's own request (`Homey.api(method, path, body)`), straight to that widget's API on the
     * Homey (`/api/app/<appId>/widget/<widgetId>/api<path>`, as Homey's dashboard calls it) with this page's key.
     * Only below that: a path that leaves it (`..`) is refused, or a sandboxed widget could use the key for anything.
     */
    function appApi(app, method, path, qs, body) {
      const base = `/app/${encodeURIComponent(app.appId)}/widget/${encodeURIComponent(app.widgetId)}/api`;
      const rel = `${base}${String(path).startsWith('/') ? '' : '/'}${path}`;
      const url = new URL(`/api${rel}`, location.origin);
      if (url.pathname !== `/api${rel}` || !url.pathname.startsWith(`/api${base}/`)) return Promise.reject(new Error(`Not a widget route: ${path}`));
      const withBody = method !== 'GET' && method !== 'DELETE';
      return homeyRequest(method, `${rel}${qs ? `?${qs}` : ''}`, withBody ? (body == null ? {} : body) : undefined);
    }

    /**
     * The dashboard id a widget's `popup(url)` links to (`#/d/<id>`, Dashboard Shortcuts), or null. The SDK may hand the
     * URL on as given or resolved against the frame, so a link to this page or to the frame's own document counts.
     */
    function dashboardLink(url, frame) {
      let u;
      try { u = new URL(url, location.href); } catch (e) { return null; }
      const m = u.hash.match(/^#\/d\/([A-Za-z0-9_-]+)$/);
      if (!m || u.origin !== location.origin) return null;
      const own = [location.pathname, new URL(frame.iframe.src, location.href).pathname];
      return own.includes(u.pathname) ? m[1] : null;
    }

    /** A widget's `popup(url)` as an `http:` or `https:` address (relative ones against this page), else null. */
    function webUrl(url) {
      let u;
      try { u = new URL(url, location.href); } catch (e) { return null; }
      return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
    }

    /** Whether a widget's request may do something, so it must never run twice: not a read, nor a stack's or canvas's. */
    const acts = (method, path, body) => method !== 'GET' && !(path === '/call' && body && body.method === 'GET');

    let requests = 0;
    const pageId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;

    function handle(frame, msg) {
      const id = msg.callbackId;
      const w = frame.widget;
      const def = typeOf(w.type);
      switch (msg.event) {
        case 'getInitialData': {
          // A new document in the frame (it reloads when it's moved): the old one's listeners and pending answers go.
          dropListeners(frame);
          const gen = ++frame.gen;
          frame.ready = false;
          const strings = frame.app ? stringsOf(frame.app.appId) : Promise.resolve((wd.setup && wd.setup.strings) || {});
          strings.then((locales) => {
            if (frame.gen !== gen) return;
            reply(frame, id, null, {
              settings: clone(w.settings || {}),
              deviceIds: (w.deviceIds || []).slice(),
              transparent: !!(def && def.transparent),
              locales,
              language: (wd.setup && wd.setup.language) || 'en',
              devmode: false,
              fontScale: 1,
              isDarkMode: isDark(),
            });
          });
          break;
        }
        case 'ready':
          if (msg.data && msg.data.height != null) setFrameHeight(frame, msg.data.height);
          widgetReady(frame);
          reply(frame, id, null, null);
          break;
        case 'setHeight':
          setFrameHeight(frame, msg.data && msg.data.height);
          reply(frame, id, null, null);
          break;
        case 'api': {
          const data = msg.data || {};
          const [path, qs] = String(data.path || '').split('?');
          const query = {};
          new URLSearchParams(qs || '').forEach((v, k) => { query[k] = v; });
          // The page's key goes along: a route that acts with the app's stored key checks that this key may too.
          const gen = frame.gen;
          const method = String(data.method || 'GET').toUpperCase();
          // `once`: a browser may send a request again by itself when its connection turns out to be dead; the app runs it once.
          const acting = acts(method, path, data.body);
          wd.checkAwake(acting); // the first tap after a sleep: the live connection comes back with it
          const once = acting ? { once: `${pageId}-${++requests}` } : {};
          if (acting && !wd.live) wd.hurry();
          (frame.app ? appApi(frame.app, method, path, qs, data.body) : request('POST', '/web/call', { type: w.type, method, path, query, body: data.body == null ? {} : data.body, key: wd.key, ...once }))
            .then(result => { if (frame.gen === gen) reply(frame, id, null, result); }, (err) => {
              if (frame.gen === gen) reply(frame, id, err);
              // A rejected key, or the dashboards turned off, is the page's to handle, as for its own requests.
              if (err && (err.unauthorized || /turned off/.test(String(err.message)))) failed(err);
            });
          break;
        }
        case 'registerRealtimeListener': {
          const event = wd.listenerKey(`homey:app:${frame.app ? frame.app.appId : APP_ID}`, String(msg.data || ''));
          if (frame.app) wd.listenToApp(frame.app.appId);
          const fn = (data) => post(frame, { type: 'cb', args: [data], callbackId: id });
          frame.subs.set(id, { event, fn });
          if (!listeners.has(event)) listeners.set(event, new Set());
          listeners.get(event).add(fn);
          break;
        }
        case 'popup': {
          const url = msg.data && typeof msg.data.url === 'string' ? msg.data.url : null;
          const dashboard = url && !frame.app ? dashboardLink(url, frame) : null;
          // Dashboard Shortcuts: another dashboard opens here (not from the editor, where a tap shouldn't leave it).
          if (dashboard) {
            if (!/\/edit$/.test(location.hash)) location.hash = `#/d/${dashboard}`;
          } else if (url && webUrl(url)) {
            // Only a web address: the page opens it with its own origin, so a `javascript:` or `data:` URL from a
            // sandboxed widget could otherwise reach the page's key.
            window.open(webUrl(url), '_blank', 'noopener');
          }
          reply(frame, id, null, null);
          break;
        }
        case 'shortPressHapticFeedback':
          try { if (navigator.vibrate) navigator.vibrate(10); } catch (e) { /* not on every browser */ }
          reply(frame, id, null, null);
          break;
        case 'emit':
          reply(frame, id, null, null);
          break;
        default:
          reply(frame, id, new Error(`Not supported here: ${msg.event}`));
      }
    }

    function onMessage(e) {
      if (typeof e.data !== 'string' || e.data.indexOf(PREFIX) !== 0) return;
      let frame = null;
      for (const f of frames) if (f.iframe.contentWindow === e.source) { frame = f; break; }
      if (!frame) return;
      let msg;
      try { msg = JSON.parse(hexDecode(e.data.slice(PREFIX.length))); } catch (err) { return; }
      if (!msg || msg.type !== 'tx') return;
      // A sandboxed widget's tap only reaches the page as its message (an `api` call); the browser counts the tap
      // for the page too, so a refused Keep screen on video may start now.
      if (frame.sandboxed) keepAwake.retry();
      handle(frame, msg);
    }
    window.addEventListener('message', onMessage);

    /** The Widget Builder frames whose messages this page reads too (their canvases' other apps' widgets post there). */
    const heard = new WeakSet();

    /**
     * Another app's widget a Widget Builder canvas shows (1.5.2; web dashboards only, the user's pick, 2026-12-09): an
     * iframe of it in `host`, in the custom widget's own frame `win` (same origin, which calls this through
     * `window.WidgetkeeperWebHost`), answered by this page as its own dashboard's other apps' widgets: settings and
     * devices the canvas's, requests with this page's key (`appApi()`), sandboxed unless `trusted`, laid out at a phone's
     * width with `scaled`. Its messages go to `win`, so this page listens there too. `changed`: its height changed.
     * Throws when that app's widget isn't installed.
     */
    function foreignEmbed({ win, host, root, embed, instance, changed }) {
      const app = wd.appWidget(embed.type);
      if (!app) throw new Error(`Not another app's widget: ${embed.type}`);
      const def = typeOf(embed.type) || (wd.foreignState !== 'ok' ? { name: app.widgetId, height: null, transparent: false } : null);
      if (!def) throw new Error(wd.t('notInstalled', { name: app.appId }));
      if (!heard.has(win)) { heard.add(win); win.addEventListener('message', onMessage); }
      const doc = host.ownerDocument;
      const scaled = embed.scaled === true;
      const wrap = doc.createElement('div');
      wrap.className = `wb-embed-frame${scaled ? ' scaled' : ''}`;
      if (!def.transparent) host.classList.add('wb-embed-card');
      const iframe = doc.createElement('iframe');
      iframe.title = def.name || app.widgetId;
      if (typeof def.height === 'string') iframe.style.aspectRatio = `100 / ${parseFloat(def.height)}`;
      else iframe.style.height = `${def.height || 120}px`;
      iframe.setAttribute('allow', 'autoplay; fullscreen');
      const sandboxed = embed.trusted !== true;
      if (sandboxed) iframe.setAttribute('sandbox', SANDBOX);
      iframe.src = `${new URL(wd.widgetFolder(embed.type), location.href).href}/index.html?widgetInstanceId=${encodeURIComponent(instance)}`;
      wrap.append(iframe);
      root.append(wrap);
      const frame = { widget: { id: instance, type: embed.type, settings: clone(embed.settings || {}), deviceIds: (embed.deviceIds || []).slice() },
        iframe, subs: new Map(), gen: 0, app, sandboxed, scaled, nested: true, onHeight: changed };
      frames.add(frame);
      let watch = null;
      if (scaled && win.ResizeObserver) {
        watch = new win.ResizeObserver(() => { if (frame.fitted !== wrap.clientWidth) { frame.fitted = wrap.clientWidth; fitFrame(frame); } });
        watch.observe(wrap);
      }
      return {
        setVisible() {},
        dispose() { if (watch) watch.disconnect(); dropListeners(frame); frames.delete(frame); wrap.remove(); },
      };
    }
    window.WidgetkeeperWebHost = { foreign: foreignEmbed };

    function dropListeners(frame) {
      for (const { event, fn } of frame.subs.values()) {
        const set = listeners.get(event);
        if (set) set.delete(fn);
      }
      frame.subs.clear();
    }

    /** Forgets the frames no longer on the page, with their realtime listeners. */
    function sweepFrames() {
      for (const frame of [...frames]) {
        // A builder canvas's frame is in the custom widget's document, which may itself be gone (its window with it).
        if (frame.iframe.isConnected && frame.iframe.ownerDocument.defaultView) continue;
        dropListeners(frame);
        if (frame.scaled && !frame.nested) scaler.unobserve(frame.iframe.parentElement);
        frames.delete(frame);
      }
    }

    function reloadFrames() {
      if (!wd.current) return;
      for (const view of wd.current.views.values()) view.widgets.clear();
      wd.syncGrid();
      holdGrid();
    }

    /**
     * After a lost connection: our widgets read their state again where they are (the kit's `readAgain()`), on every page
     * of the dashboard, so nothing is built up anew before someone's eyes. A widget that never came up is loaded again,
     * and with `stale` another app's too, which can't be asked to read.
     */
    function readFrames(stale) {
      sweepFrames();
      for (const frame of [...frames]) {
        const win = /** @type {any} */ (frame.iframe.contentWindow);
        if (!win || (frame.app && !stale)) continue;
        if (!frame.app) {
          try {
            if (frame.gen && win.WidgetkeeperKit && win.WidgetkeeperKit.readAgain) { win.WidgetkeeperKit.readAgain(); continue; }
            // Not begun (it's far down the page, `loading="lazy"`), or still on its way.
            if (win.location.href === 'about:blank' || win.document.readyState !== 'complete') continue;
          } catch (e) { /* the browser's own error page: loaded again */ }
        }
        win.location.replace(frame.iframe.src); // a new `src` would add a step to the browser's Back
      }
    }

    Object.assign(wd, { endHold, holdGrid, recallHeights, readFrames, backdrop, foreignEmbed, stampSurface, dropListeners, isDark, ownTheme, reloadFrames, scaler, showsDark, sweepFrames,
      themeIsDark });
  });
})();
