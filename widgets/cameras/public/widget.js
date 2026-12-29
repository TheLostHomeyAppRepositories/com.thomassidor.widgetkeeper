/*
 * Cameras: a grid of camera snapshots, 2 per row at 16:9, each refreshed every few seconds. With an odd
 * number the last tile spans the row (the `layout` setting: the first, or every tile, one per row).
 * Tapping a camera with video plays it live over the whole widget (WebRTC through Homey's own video
 * server), trying the camera's next stream when one won't play (an H.265 one); tapping again, or the
 * `liveFor` setting's 30 s to 5 minutes, ends it ("Until tapped": only a tap, and it comes back when the
 * page shows again). A camera with video but no snapshot (Aqara's) gets a frame grabbed from a
 * short-lived stream instead, at most once a minute. A camera whose own picture didn't change over a live view keeps that
 * view's last frame until it does: some only renew it on an event, or give a "No image" picture until then. From a 5-minute refresh up (battery cameras) the app keeps
 * the last picture, so showing the page asks no camera until a picture is due; with Only by Flow (`refreshMs`
 * Infinity) only the Flow card takes a new one. A battery camera's caption shows its battery when it's low (or always,
 * or never: the `battery` setting): yellow below 20 %, red below 10 % or with its low-battery alarm on.
 * `showNames` off leaves the name off the pictures, for cameras that write text in them.
 * On a web dashboard (`fullScreen`) a live camera has a button for the browser's full screen; a tap there goes back to
 * the widget, still live. With `liveFull` the tap on a snapshot opens live view in full screen, and leaving it ends live view.
 * Plain browser JS (served as-is).
 */
(function () {
  const { el, tileNames, timeFormatter, batteryLevel, batteryFill, batteryGlyph, svgIcon, formatSince, onTap, touchGuard, messageLine, openVideoStream, playVideoTrack, playCameraStream, streamConnection, streamWait } = window.WidgetkeeperKit; // ../spacer/kit.js, loaded first
  'use strict';

  const LIVE_MAX_MS = 5 * 60e3; // the default, and for a missing or unknown `liveFor`
  const LIVE_FOR = { 30: 30e3, 60: 60e3, 300: LIVE_MAX_MS, tap: null }; // `liveFor` → ms; null: until tapped
  const GRAB_MIN_MS = 60e3; // a video-only camera's frame grab: each one opens a stream through Homey
  const GRAB_RETRY_MS = 5 * 60e3; // after a failed grab
  const AUTO_LOST_MS = 5000; // Always live: a stream that played and was lost is tried again after this
  const AUTO_BACK_MS = 60e3; // and after a tap, or a read that didn't play, it comes back after this
  const SNAPSHOT_TIMEOUT_MS = 20e3; // a snapshot taking longer is skipped this round (they load one at a time)
  const KEPT_FROM_MS = 5 * 60e3; // a `refresh` from this up: the app keeps each picture, and a camera is only asked when one is due
  const KEPT_RETRY_MS = 5 * 60e3; // and a picture that didn't come isn't asked for again sooner
  const DIRECT_RETRY_MS = 5 * 60e3; // a camera on the app route tries its own URL again this often
  const FRAME_EARLY_MS = 3000; // a live view is kept this soon too: leaving the dashboard may end the page before its last frame is sent
  const FRAME_AUTO_MS = 5 * 60e3; // Always live, which comes and goes by itself, has a frame kept at most this often
  const NO_PICTURE = '0:0'; // the fingerprint of a camera without a picture: any it gives later is another one
  const GRAB_WIDTH = 640; // px; a grabbed frame is scaled down to this

  // The web dashboards' own full screen icons (settings/dashboard.js).
  const FULL_ICON = { d: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5' };
  const FULL_EXIT_ICON = { d: 'M9 4v5H4M15 4v5h5M20 15h-5v5M4 15h5v5' };

  const DEFAULT_STRINGS = {
    selectDevices: 'Select cameras in the widget settings.',
    error: 'Could not load the cameras.',
    noImage: 'No snapshot',
    unavailable: 'Unavailable',
    live: 'Live',
    liveFailed: 'Live view failed',
    liveH265: 'H.265 can\'t play live. Try H.264.',
    liveAway: 'Live view needs your home network or a VPN.',
    renameFailed: 'Could not save the name.',
    battery: 'Battery __level__ %',
    batteryLow: 'Battery low',
    batteryOk: 'Battery OK',
    low: 'Low',
    ok: 'OK',
    fullScreen: 'Full screen',
  };

  /** The `battery` setting: when a camera's tile shows its battery. A missing or unknown value is `low`. */
  function batteryMode(value) {
    return value === 'off' || value === 'always' ? value : 'low';
  }

  /** The video's current frame as a JPEG data URL, or null before it has a size. */
  function captureFrame(video) {
    const w = video.videoWidth, h = video.videoHeight;
    if (!w || !h) return null;
    const scale = Math.min(1, GRAB_WIDTH / w);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.8);
  }

  /** How long live view lasts for the `liveFor` setting, in ms; null until a tap ends it. */
  function liveLimit(value) {
    const key = String(value);
    return Object.prototype.hasOwnProperty.call(LIVE_FOR, key) ? LIVE_FOR[key] : LIVE_MAX_MS;
  }

  /**
   * Whether tile i of n spans the row, for the `layout` setting: every one (`single`), else with an odd number
   * the first (`top`) or the last (`bottom`, the default, and for a missing or unknown value).
   */
  function spansRow(i, n, layout) {
    if (layout === 'single') return true;
    if (n % 2 === 0) return false;
    return i === (layout === 'top' ? 0 : n - 1);
  }

  const timedOut = () => Object.assign(new Error('Snapshot timed out'), { timeout: true });

  /**
   * A picture's fingerprint, the same on every screen: its length and a hash (FNV-1a) of its bytes. Null for an empty
   * one. Homey's `lastUpdated` can't tell a new picture: a driver that takes one on request never moves it.
   */
  function printOf(bytes) {
    if (!bytes.length) return null;
    let h = 0x811c9dc5;
    for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 0x01000193);
    return `${bytes.length}:${h >>> 0}`;
  }

  /** The fingerprint of a `data:` picture (the app's); null for any other address. */
  function printOfData(src) {
    const m = /^data:[^,]*;base64,(.*)$/.exec(src || '');
    if (!m) return null;
    try {
      const text = atob(m[1]);
      const bytes = new Uint8Array(text.length);
      for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
      return printOf(bytes);
    } catch (err) { return null; }
  }

  /** Loads an image off-screen, so a tile only swaps once the new snapshot has decoded; gives up after SNAPSHOT_TIMEOUT_MS (`timeout`), so a camera that hangs doesn't hold up the others. */
  function preload(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const timer = setTimeout(() => { img.src = ''; reject(timedOut()); }, SNAPSHOT_TIMEOUT_MS);
      img.onload = () => { clearTimeout(timer); resolve(src); };
      img.onerror = () => { clearTimeout(timer); reject(new Error('Image failed')); };
      img.src = src;
    });
  }

  /** `promise`, or a rejection with `timeout` after `ms`. */
  function withTimeout(promise, ms) {
    let timer;
    const late = new Promise((_, reject) => { timer = setTimeout(() => reject(timedOut()), ms); });
    return Promise.race([promise, late]).finally(() => clearTimeout(timer));
  }

  /**
   * @param {HTMLElement} root
   * @param {{ t?: (key: string, tokens?: object) => string, refreshMs?: number,
   *   api?: (method: string, path: string, body?: object) => Promise<any>,
   *   report?: (text: string, warn?: boolean) => void, onHeight?: (h: number) => void,
   *   now?: () => number, renameTiles?: boolean, onRename?: (key: string, name: string) => Promise<any>,
   *   liveView?: boolean, liveFor?: string, autoLive?: string, layout?: string, timeFormat?: string,
   *   showNames?: boolean, battery?: string, batteryPercent?: boolean, fullScreen?: boolean, liveFull?: boolean }} opts
   */
  function createCamerasWidget(root, opts = {}) {
    const t = window.WidgetkeeperKit.translator('cameras', DEFAULT_STRINGS, opts);
    const now = opts.now || (() => Date.now());
    const refreshMs = opts.refreshMs || 10e3;
    const grabMs = Math.max(GRAB_MIN_MS, refreshMs);
    const keptMs = refreshMs >= KEPT_FROM_MS ? refreshMs : 0;
    const liveMs = liveLimit(opts.liveFor);
    // `liveView` off: snapshots only, a tap does nothing (a video-only camera still gets its grabbed frames).
    const liveView = opts.liveView !== false;
    /** Always live: the camera that plays by itself, without the `liveFor` limit. */
    const autoId = liveView && typeof opts.autoLive === 'string' && opts.autoLive ? opts.autoLive : null;
    const showBattery = batteryMode(opts.battery);
    const batteryPercent = opts.batteryPercent !== false;
    // Safari on an iPad may only have the webkit-prefixed calls; an iPhone's has none for an element, so no button there.
    const page = /** @type {any} */ (document);
    const canFull = opts.fullScreen === true && !!(page.fullscreenEnabled || page.webkitFullscreenEnabled);
    /** A tap opens live view in full screen at once, where there is one; elsewhere in the widget as usual. */
    const liveFull = opts.liveFull === true;

    let devices = []; // [{ id, name, icon, image: { id, url, lastUpdated } | null, video, videos, h265, webrtc?, battery: { level, low } | null } | { id, missing }]
    // What failed: a lasting message replaces the content, a transient one goes by itself.
    const message = messageLine(() => render(), { clear: () => { devices = []; resumeId = null; stopLive(); } });
    const touches = touchGuard(); // the tiles' taps
    /**
     * How snapshots load, per camera: 'direct' (the image URL from the widget frame, as Homey's web server
     * serves it), or 'app' (base64 through the app's /snapshot, when the frame can't load that URL). Every
     * camera starts direct; one whose direct load fails moves to the app, the others stay direct. Not for good:
     * every DIRECT_RETRY_MS it tries its URL again, as one failed load (a busy camera, a restarting Homey) on a
     * screen left open for weeks otherwise sent every later picture, up to 2 MB each, through the app, whose
     * memory that filled (73 restarts on the user's Homey, 2026-12-16). Its value is when it moved or last tried.
     */
    const appRoute = new Map();
    let directReported = false;
    let refreshing = false;
    /** The tile playing live, with its connection. */
    let live = null;
    /** Until tapped: the camera that was live when the page was hidden, to go live again when it shows. */
    let resumeId = null;
    /** Always live: whether the page shows (resume() to pause()), what brings it back, and how soon after it ends. */
    let autoShown = false;
    let autoTimer = null;
    let autoGaveUp = false;
    let autoDelay = AUTO_BACK_MS;
    /** The frame grab under way (a video-only camera). */
    let grab = null;
    const grabReported = new Set();
    /** Per camera, this session: the stream that last played, and the streams that failed before a frame. */
    const workingVideo = new Map();
    const failedVideos = new Map();

    root.classList.add('cw');
    const names = tileNames(opts, () => render(), (key) => {
      const tile = tiles.get(key);
      if (tile) {
        window.WidgetkeeperKit.shake(tile.tile);
      }
      setMessage(t('renameFailed'), true);
    });
    root.classList.toggle('renaming', names.renaming);
    // `showNames` off: the CSS hides the name over a picture; not while renaming, whose fields are on the caption.
    const hideNames = opts.showNames === false && !names.renaming;
    root.classList.toggle('no-names', hideNames);
    const grid = el('div', { class: 'cw-grid' }, root);
    const messageEl = el('div', { class: 'cw-message', dir: 'auto' }, root);
    /**
     * @type {Map<string, {tile: HTMLElement, img: HTMLImageElement, video: HTMLVideoElement, icon: HTMLElement,
     *   name: HTMLElement, battery: HTMLElement, batteryKey: string, full: HTMLElement, badge: HTMLElement, note: HTMLElement, loadedAt: number, noteTimer: any,
     *   grabAt: number | null, grabFailed: boolean, askedAt: number | null, frameRead: boolean, due: boolean,
     *   pictureAt: number, print: string | null, held: boolean, frameAt: number, framePost: Promise<any> | null, frameSentAt: number}>}
     */
    const tiles = new Map();

    function setState(list) {
      devices = Array.isArray(list) ? list : [];
      message.reset();
      if (live && !devices.some(d => d.id === live.id && d.video)) stopLive();
      render();
      startAuto();
    }

    /** A message under the tiles. Persistent messages also clear the tiles. */
    function setMessage(text, transient) {
      message.set(text, transient);
    }

    // ---------------------------------------------------------------- snapshots

    function api(method, path, body) {
      if (!opts.api) return Promise.reject(new Error('No API'));
      return opts.api(method, path, body);
    }

    function directUrl(d) {
      const u = d.image.url;
      if (u.startsWith('data:')) return u; // the dev previews' mock scenes
      return `${u}${u.includes('?') ? '&' : '?'}t=${now()}`;
    }

    async function appUrl(d) {
      const s = await withTimeout(api('GET', `/snapshot?deviceId=${encodeURIComponent(d.id)}`), SNAPSHOT_TIMEOUT_MS);
      // The app sends only so many pictures a minute: the tile keeps its picture, which shows its time once it's old.
      if (s && s.limited) throw Object.assign(new Error('Snapshots are limited'), { limited: true });
      return `data:${s.type};base64,${s.data}`;
    }

    /** A new snapshot for one camera; its first direct failure moves that camera to the app route. */
    async function loadSnapshot(d) {
      const moved = appRoute.get(d.id);
      if (moved == null || now() - moved >= DIRECT_RETRY_MS) {
        try {
          const src = await preload(directUrl(d));
          if (moved != null) {
            appRoute.delete(d.id);
            if (opts.report) opts.report(`direct snapshot URL works again for ${d.name}`);
          } else if (!directReported && opts.report) opts.report(`snapshots load directly (frame ${location.origin})`);
          if (moved == null) directReported = true;
          return src;
        } catch (err) {
          if (err && err.timeout && moved == null) throw err; // slow, not unreachable: tried directly again next round
          appRoute.set(d.id, now());
          if (moved == null && opts.report) opts.report(`direct snapshot URL failed for ${d.name} (frame ${location.origin}), using the app`);
        }
      }
      return preload(await appUrl(d));
    }

    /**
     * Refreshes every snapshot, one camera at a time, so a slow camera doesn't hold up the frame. Not while a
     * camera is live: it covers the other tiles, and stopLive() refreshes them when it ends.
     */
    async function refresh() {
      if (refreshing) return;
      refreshing = true;
      try {
        for (const d of devices.slice()) {
          if (live) break;
          if ('missing' in d) continue;
          const tile = tiles.get(d.id);
          if (!tile) continue;
          if (!d.image) {
            if (d.video) {
              if (keptMs) await showKeptFrame(d, tile);
              await grabInto(d, tile);
            }
            continue;
          }
          if (keptMs && !keptDue(d, tile)) continue;
          try {
            if (keptMs) await loadKept(d, tile);
            else if (!(await frameStays(d, tile))) {
              const src = await loadSnapshot(d);
              if (tiles.get(d.id) === tile && !tile.held) showPicture(tile, src); // held: a live view ended meanwhile
            }
          } catch (err) {
            if (!(err && err.limited)) console.error(err);
          }
          updateBadge(d.id);
        }
      } finally {
        refreshing = false;
      }
    }

    /** On a long refresh: whether to ask the app, as the picture shown is old enough and the last try isn't recent. */
    function keptDue(d, tile) {
      if (tile.due || waitingFrame(d, tile)) return true; // a waiting frame alone doesn't make the app ask the camera
      if (tile.pictureAt > 0 && now() - tile.pictureAt < keptMs) return false;
      return tile.askedAt == null || now() - tile.askedAt >= KEPT_RETRY_MS;
    }

    /** The time of the picture a tile has, so the app doesn't send that one again. */
    const haveParam = (at) => (at > 0 ? `&have=${at}` : '');

    /**
     * On a long refresh, a Flow renewed this camera's picture (a video-only camera's is `grab`bed here): the tile is
     * due, also if refresh() can't load it now. False when there's nothing to load.
     */
    function renewed(id, grab) {
      const tile = keptMs ? tiles.get(id) : null;
      if (!tile) return false;
      if (grab) { tile.grabAt = null; tile.grabFailed = false; }
      else tile.due = true;
      return true;
    }

    /** A long refresh's picture: the app's kept one while it's young enough, else a new one it keeps. */
    async function loadKept(d, tile) {
      tile.askedAt = now();
      let s;
      try {
        s = await withTimeout(api('GET', `/snapshot?deviceId=${encodeURIComponent(d.id)}&maxAge=${keptMs / 1000}${haveParam(tile.pictureAt)}`), SNAPSHOT_TIMEOUT_MS);
      } catch (err) {
        if (waitingFrame(d, tile)) await keepShowing(d, tile, null, null); // no picture: the frame is all there is
        throw err;
      }
      tile.due = false;
      const frame = waitingFrame(d, tile);
      if (s.same && !frame) return;
      const at = s.same ? tile.pictureAt : s.at;
      const src = !s.same ? await preload(`data:${s.type};base64,${s.data}`) : tile.held ? null : tile.img.getAttribute('src');
      if (tiles.get(d.id) !== tile) return;
      if (tile.held || frame) {
        const print = src == null ? tile.print : printOfData(src);
        // The picture the frame stands in for: known from before the live view, else this one if it's older than the frame.
        const before = frame ? frame.print : tile.print;
        const same = before == null ? at < (frame ? frame.at : tile.loadedAt) : before === print;
        if (print != null && same && await keepShowing(d, tile, print, before)) {
          tile.pictureAt = at;
          return;
        }
        if (tiles.get(d.id) !== tile) return;
        dropFrame(d, tile);
      }
      if (src != null) showPicture(tile, src, at);
    }

    // ---------------------------------------------------------------- a live view's last frame

    /**
     * After live view a tile shows its last frame, until the camera gives another picture than before. One that takes a
     * picture on request is back on its own at once; one that only renews it on an event (Eufy's), gives a "No image"
     * picture or none at all keeps the frame. The app keeps it too, for the next page load and the other screens.
     */
    function holdFrame(tile, src, at = now()) {
      tile.held = true;
      showImage(tile, src, at);
    }

    /** The frame the app keeps (`/state`'s `frame`), when this tile hasn't dealt with it yet and shows no newer one. */
    function waitingFrame(d, tile) {
      return d.frame && d.frame.at > tile.frameAt && !(tile.held && tile.loadedAt > d.frame.at) ? d.frame : null;
    }

    /** The fingerprint of the picture at the camera's address; null when it can't be read this way. */
    async function directPrint(d) {
      const abort = typeof AbortController === 'function' ? new AbortController() : null;
      try {
        return await withTimeout((async () => {
          const res = await fetch(directUrl(d), abort ? { signal: abort.signal } : {});
          if (!res.ok || !/^image\//.test(res.headers.get('content-type') || '')) return null;
          return printOf(new Uint8Array(await res.arrayBuffer()));
        })(), SNAPSHOT_TIMEOUT_MS);
      } catch (err) {
        if (abort) abort.abort();
        if (err && err.timeout) throw err;
        return null;
      }
    }

    /**
     * The fingerprint of the camera's picture now, by the way it loads (`appRoute`, with the same try at its own URL
     * every DIRECT_RETRY_MS). Null when only an image can tell (loadSnapshot()); throws when there's no picture.
     */
    async function readPrint(d) {
      const moved = appRoute.get(d.id);
      if (moved == null || now() - moved >= DIRECT_RETRY_MS) {
        const print = await directPrint(d);
        if (print != null && moved != null) appRoute.delete(d.id);
        if (print != null || moved == null) return print;
        appRoute.set(d.id, now());
      }
      return printOfData(await appUrl(d));
    }

    /**
     * On a short refresh, once a live view's frame is on its way to the app: which picture it stands in for. Read while
     * the view is still on, as the page may end with it: one the camera takes after that is newer than the frame, and
     * the next page couldn't tell (someone at the door stayed hidden behind it).
     */
    async function notePicture(d, tile, l) {
      if (keptMs || tile.print != null) return; // a long refresh goes by the kept picture's time
      let print;
      try {
        print = await readPrint(d);
        if (print == null) print = printOfData(await loadSnapshot(d));
      } catch (err) {
        print = err && (err.limited || err.timeout) ? null : NO_PICTURE;
      }
      if (print == null || live !== l || tiles.get(d.id) !== tile || tile.print != null) return;
      tile.print = print;
      settleFrame(d, tile, print);
    }

    /** Whether the tile stays on (or goes to) a live view's frame, as the camera's picture is still the same one. */
    async function frameStays(d, tile) {
      const frame = waitingFrame(d, tile);
      if (!tile.held && !frame) return false;
      const before = frame ? frame.print : tile.print;
      const shown = tile.loadedAt;
      // The tile went, or a live view started or ended meanwhile: this read no longer says anything.
      const outdated = () => tiles.get(d.id) !== tile || !!live || tile.loadedAt !== shown;
      let src = null;
      try {
        const first = await readPrint(d);
        // What the picture was before isn't known: a second read tells whether the camera renews it by itself.
        const print = first != null && before == null ? await readPrint(d) : first;
        if (outdated()) return true;
        if (print != null) {
          if (print === (before == null ? first : before)) return keepShowing(d, tile, print, before);
          dropFrame(d, tile);
          return false;
        }
        src = await loadSnapshot(d);
      } catch (err) {
        return outdated() || keepShowing(d, tile, null, before); // no picture: the frame is all there is
      }
      if (outdated()) return true;
      dropFrame(d, tile);
      showPicture(tile, src);
      return true;
    }

    /** Shows the frame (the app's, if it has a newer one) and remembers which picture it stands in for. */
    async function keepShowing(d, tile, print, before) {
      const frame = waitingFrame(d, tile);
      if (frame) {
        const s = await withTimeout(api('GET', `/snapshot?deviceId=${encodeURIComponent(d.id)}&live=1`), SNAPSHOT_TIMEOUT_MS);
        if (!s || s.none) { tile.frameAt = frame.at; return tile.held; }
        const src = await preload(`data:${s.type};base64,${s.data}`);
        if (tiles.get(d.id) !== tile) return true;
        tile.frameAt = s.at;
        holdFrame(tile, src, s.at);
      }
      if (print != null) {
        tile.print = print;
        if (before == null) settleFrame(d, tile, print);
      }
      return true;
    }

    /** The camera gave another picture: the frame goes, here and in the app. */
    function dropFrame(d, tile) {
      const frame = waitingFrame(d, tile);
      if (frame) tile.frameAt = frame.at;
      tile.held = false;
      tile.print = null;
      settleFrame(d, tile, null);
    }

    /** Tells the app what became of the frame it keeps, once it has it: its picture's fingerprint, or null to let it go. */
    function settleFrame(d, tile, print) {
      Promise.resolve(tile.framePost)
        .then(() => (tile.frameAt ? api('POST', '/snapshot', { deviceId: d.id, live: true, at: tile.frameAt, print }) : null))
        .catch(err => console.error(err));
    }

    /** Gives the app a live view's frame to keep; whether it did. A video-only camera's is its picture, kept on the long refresh as a grabbed one. */
    function sendFrame(d, tile, src) {
      if (!d.image) {
        if (keptMs) keepFrame(d, src);
        return !!keptMs;
      }
      if (d.id === autoId && tile.frameSentAt && now() - tile.frameSentAt < FRAME_AUTO_MS) return false;
      tile.frameSentAt = now();
      const data = src.slice(src.indexOf(',') + 1);
      const post = tile.framePost = Promise.resolve(tile.framePost)
        .then(() => api('POST', '/snapshot', { deviceId: d.id, live: true, type: 'image/jpeg', data, print: tile.print }))
        .then((res) => { if (res && res.at) tile.frameAt = res.at; })
        .catch(err => console.error(err))
        .finally(() => { if (tile.framePost === post) tile.framePost = null; });
      return true;
    }

    /** The live video's frame right now, or null. */
    function liveFrame(tile) {
      try { return captureFrame(tile.video); } catch (err) { return null; }
    }

    /** A video-only camera on a long refresh: first the frame kept from before, which also says when the next grab is due. */
    async function showKeptFrame(d, tile) {
      if (tile.frameRead) return;
      tile.frameRead = true;
      try {
        const s = await withTimeout(api('GET', `/snapshot?deviceId=${encodeURIComponent(d.id)}&saved=1${haveParam(tile.loadedAt)}`), SNAPSHOT_TIMEOUT_MS);
        if (!s || s.none || s.same || tiles.get(d.id) !== tile) return;
        const src = await preload(`data:${s.type};base64,${s.data}`);
        if (tiles.get(d.id) !== tile) return;
        tile.grabAt = s.wanted ? null : s.at; // `wanted`: a Flow asked for a new frame while no screen was open
        showImage(tile, src, s.at);
      } catch (err) {
        console.error(err);
      }
    }

    /** Gives the app a grabbed frame to keep, so the next page load opens no stream. */
    function keepFrame(d, src) {
      const data = src.slice(src.indexOf(',') + 1);
      api('POST', '/snapshot', { deviceId: d.id, type: 'image/jpeg', data }).catch(err => console.error(err));
    }

    /** The camera's own picture. */
    function showPicture(tile, src, at = now()) {
      tile.pictureAt = at;
      showImage(tile, src, at);
    }

    function showImage(tile, src, at = now()) {
      tile.img.src = src;
      tile.loadedAt = at;
      tile.tile.classList.add('loaded');
    }

    /**
     * A video-only camera's picture: a frame from its stream, one stream at a time, at most every grabMs
     * (GRAB_RETRY_MS after a failure), and never while a camera is live.
     */
    async function grabInto(d, tile) {
      if (live || grab) return;
      if (tile.grabAt != null && now() - tile.grabAt < (tile.grabFailed ? GRAB_RETRY_MS : grabMs)) return;
      const before = tile.grabAt;
      const at = tile.grabAt = now();
      try {
        const src = await grabFrame(d, tile);
        if (src == null && tile.grabAt === at) tile.grabAt = before; // cancelled: still as due as it was
        if (src == null || tiles.get(d.id) !== tile) return; // or the camera went
        tile.grabFailed = false;
        showImage(tile, src);
        if (keptMs) keepFrame(d, src);
      } catch (err) {
        tile.grabFailed = true;
        if (!grabReported.has(d.id)) report(`frame grab of ${d.name} failed: ${err && err.message ? err.message : err}`, true);
        grabReported.add(d.id);
        render();
      }
      updateBadge(d.id);
    }

    /** The first frame of the first stream that gives one; null when cancelled. */
    async function grabFrame(d, tile) {
      const order = videoOrder(d);
      let error = null;
      for (let i = 0; i < order.length; i++) {
        const last = i === order.length - 1;
        try {
          const src = await grabStream(d, tile, streamOf(d, order[i]), last);
          if (src != null) streamWorked(d.id, order[i]);
          return src;
        } catch (err) {
          error = err;
          streamFailed(d.id, order[i]);
          if (tiles.get(d.id) !== tile) return null;
        }
      }
      throw error || new Error('no video');
    }

    /** Opens a stream just long enough to draw its first frame; resolves null when cancelled. */
    function grabStream(d, tile, stream, last) {
      const timeoutMs = streamWait(stream, last);
      return new Promise((resolve, reject) => {
        if (typeof RTCPeerConnection !== 'function') { reject(new Error('no WebRTC')); return; }
        const video = tile.video;
        let pc = null;
        let timer = null;
        let finished = false;
        let retry = null;
        const close = () => { try { if (pc) pc.close(); } catch (err) { /* already closed */ } };
        const finish = (result) => {
          if (finished) return;
          finished = true;
          clearTimeout(timer);
          clearTimeout(retry);
          video.removeEventListener('playing', onPlaying);
          if (grab === g) grab = null;
          close();
          video.pause();
          video.srcObject = null;
          if (result instanceof Error) reject(result);
          else resolve(result);
        };
        const g = { id: d.id, cancel: () => finish(null) };
        grab = g;
        const take = () => {
          if (finished) return;
          let src = null;
          try { src = captureFrame(video); } catch (err) { finish(err); return; }
          if (src) finish(src);
          else retry = setTimeout(take, 250); // no size yet
        };
        const onPlaying = () => {
          if (typeof video.requestVideoFrameCallback === 'function') video.requestVideoFrameCallback(() => take());
          else retry = setTimeout(take, 100);
        };
        video.addEventListener('playing', onPlaying);
        const connect = () => {
          close(); // the one whose offer was refused
          clearTimeout(timer);
          timer = setTimeout(() => finish(new Error(`no video after ${timeoutMs / 1000} s`)), timeoutMs);
          const conn = pc = streamConnection(stream);
          conn.ontrack = (e) => { if (!finished && pc === conn) playVideoTrack(video, stream, e); };
          conn.onconnectionstatechange = () => {
            if (pc === conn && conn.connectionState === 'failed') finish(new Error('connection failed'));
          };
          return conn;
        };
        openVideoStream(connect, stream, (path, body) => api('POST', path, body), () => !finished)
          .catch(err => finish(err instanceof Error ? err : new Error(String(err))));
      });
    }

    /** A snapshot that hasn't refreshed for two intervals shows the time it was taken. */
    function updateBadge(id) {
      const tile = tiles.get(id);
      if (!tile) return;
      const d = devices.find(x => x.id === id);
      const every = d && !('missing' in d) && !d.image ? grabMs : refreshMs;
      // Only by Flow has no interval to be late for, so its picture always says when it's from.
      const stale = tile.loadedAt > 0 && (every === Infinity || now() - tile.loadedAt > 2 * every + 5000);
      const today = new Date(tile.loadedAt).toDateString() === new Date(now()).toDateString();
      // A picture from before today says which day.
      tile.badge.textContent = !stale ? ''
        : today ? timeFormatter(undefined, opts.timeFormat, '2-digit').format(new Date(tile.loadedAt))
        : formatSince(tile.loadedAt, now(), undefined, undefined, opts.timeFormat);
      tile.badge.style.display = stale ? '' : 'none';
    }

    // ---------------------------------------------------------------- live view

    function note(id, text) {
      const tile = tiles.get(id);
      if (!tile) return;
      if (tile.noteTimer) clearTimeout(tile.noteTimer);
      tile.note.textContent = text;
      tile.note.style.display = '';
      tile.noteTimer = setTimeout(() => { tile.note.style.display = 'none'; }, 6000);
    }

    /**
     * The live camera covers the whole widget, letterboxed. The widget keeps its height, except that a single
     * row of tiles grows to a full-width 16:9 first, so the video isn't a strip. The height is measured before
     * the tile leaves the grid: a wide tile has a row of its own, which would otherwise collapse.
     */
    function expand(tile, on) {
      const box = grid.getBoundingClientRect();
      const minHeight = on ? `${Math.ceil(Math.max(box.height, box.width * 9 / 16))}px` : '';
      tile.tile.classList.toggle('expanded', on);
      grid.classList.toggle('has-expanded', on);
      grid.style.minHeight = minHeight;
      reportHeight();
    }

    /** This widget's tile that fills the screen, or null. */
    function fullTile() {
      const node = page.fullscreenElement || page.webkitFullscreenElement;
      return node && grid.contains(node) ? node : null;
    }

    function leaveFull() {
      if (!fullTile()) return;
      const p = (page.exitFullscreen || page.webkitExitFullscreen).call(page);
      if (p && p.catch) p.catch(() => { /* already left */ });
    }

    /** The button: the live tile fills the screen, or goes back into the widget, still live. */
    function toggleFull(id) {
      if (fullTile()) { leaveFull(); return; }
      const tile = tiles.get(id);
      if (!tile || !live || live.id !== id) return;
      const node = /** @type {any} */ (tile.tile);
      const p = (node.requestFullscreen || node.webkitRequestFullscreen).call(node);
      if (p && p.catch) {
        p.catch((err) => {
          if (!live || live.id !== id) return; // live view ended meanwhile
          live.direct = false;
          root.classList.remove('can-full'); // the browser won't: no button that does nothing
          report(`full screen refused: ${err && err.message ? err.message : err}`, true);
        });
      }
    }

    /** Full screen came or went, also by Escape or the browser's own gesture. */
    function fullChanged() {
      const full = fullTile();
      let ended = false; // out of a full screen the tap itself opened: back to the snapshots
      for (const [id, tile] of tiles) {
        const on = tile.tile === full;
        if (tile.tile.classList.contains('full') === on) continue;
        if (!on && live && live.id === id && live.direct) ended = true;
        tile.tile.classList.toggle('full', on);
        tile.full.setAttribute('aria-pressed', String(on));
        tile.full.replaceChildren(svgIcon(on ? FULL_EXIT_ICON : FULL_ICON, 'cw-full-icon'));
        if (on && !(live && live.id === id)) leaveFull(); // live view ended while the browser was switching
      }
      if (ended) stopLive();
      reportHeight();
    }

    function stopLive(refreshAfter = true) {
      if (!live) return;
      const l = live;
      live = null;
      leaveFull();
      clearTimeout(l.maxTimer);
      clearTimeout(l.frameTimer);
      const tile = tiles.get(l.id);
      if (tile) {
        // The tile keeps the last frame it showed live: a video-only camera until the next grab, another as `holdFrame()` says.
        const d = devices.find(x => x.id === l.id);
        const src = l.playing && d && !('missing' in d) ? liveFrame(tile) : null;
        if (src) {
          if (d.image) holdFrame(tile, src);
          else { tile.grabAt = now(); tile.grabFailed = false; showImage(tile, src); }
          sendFrame(d, tile, src);
        }
      }
      if (l.stream) l.stream.stop();
      if (tile) {
        tile.tile.classList.remove('live', 'connecting');
        expand(tile, false);
        render();
      }
      if (refreshAfter) refresh();
      if (autoId && autoShown && !autoGaveUp) {
        clearTimeout(autoTimer);
        autoTimer = setTimeout(() => { autoTimer = null; startAuto(); }, autoDelay);
      }
      autoDelay = AUTO_BACK_MS;
    }

    /**
     * Always live: its camera goes live, unless something else is live, it's waiting to come back, or it gave up. It
     * gives up until the page next shows when another try can't help: away from home, or H.265 only.
     */
    function startAuto() {
      if (!autoId || !autoShown || autoGaveUp || autoTimer || live || names.renaming) return;
      const d = devices.find(x => x.id === autoId);
      if (!d || 'missing' in d || !d.video) return;
      const tile = tiles.get(d.id);
      // The page just opened: its snapshot shows while the stream connects, as it would after a tap.
      if (tile && d.image && !tile.loadedAt) {
        loadSnapshot(d).then((src) => { if (tiles.get(d.id) === tile && !tile.held) showPicture(tile, src); }).catch(() => { /* the stream may still play */ });
      }
      startLive(d);
    }

    /**
     * The camera's streams in the order to try: the one that last played first, then those that haven't
     * failed this session, then those that have (they may work now), each group in the app's order.
     */
    function videoOrder(d) {
      const all = Array.isArray(d.videos) && d.videos.length ? d.videos : (d.video ? [d.video] : []);
      const failed = failedVideos.get(d.id);
      const ok = workingVideo.get(d.id);
      const rank = v => (v === ok ? 0 : failed && failed.has(v) ? 2 : 1);
      return all.map((v, i) => ({ v, i })).sort((a, b) => rank(a.v) - rank(b.v) || a.i - b.i).map(x => x.v);
    }

    /** A stream as the kit's player takes it: its id, or with `dataChannel` when the camera's own app answers the offer. */
    function streamOf(d, videoId) {
      const own = d.webrtc && d.webrtc[videoId];
      return own ? { id: videoId, dataChannel: own.dataChannel } : videoId;
    }

    function streamWorked(id, videoId) {
      workingVideo.set(id, videoId);
      const failed = failedVideos.get(id);
      if (failed) failed.delete(videoId);
    }

    function streamFailed(id, videoId) {
      if (workingVideo.get(id) === videoId) workingVideo.delete(id);
      if (!failedVideos.has(id)) failedVideos.set(id, new Set());
      failedVideos.get(id).add(videoId);
    }

    /** Every stream of the camera is H.265, which Homey's WebRTC refuses ("codecs not matched"). */
    function allH265(d) {
      const all = Array.isArray(d.videos) && d.videos.length ? d.videos : (d.video ? [d.video] : []);
      const h265 = Array.isArray(d.h265) ? d.h265 : [];
      return all.length > 0 && all.every(v => h265.includes(v));
    }

    function report(text, warn) {
      if (opts.report) opts.report(text, warn);
    }

    /**
     * Live view: the kit's `playCameraStream()` on the camera's streams (videoOrder), with what only this widget does:
     * which stream to try first next time, the reports, and what the tile says when it ends.
     */
    function startLive(d) {
      const tile = tiles.get(d.id);
      if (!tile || typeof RTCPeerConnection !== 'function') { note(d.id, t('liveFailed')); return; }
      if (grab) grab.cancel(); // one stream at a time
      clearTimeout(autoTimer);
      autoTimer = null;
      const order = videoOrder(d);
      const l = { id: d.id, stream: null, playing: false, maxTimer: null, frameTimer: null, direct: false };
      live = l;
      if (!tile.held) tile.print = printOfData(tile.img.getAttribute('src')); // the picture this live view starts from
      tile.tile.classList.add('connecting');
      expand(tile, true);
      if (liveMs != null && d.id !== autoId) l.maxTimer = setTimeout(() => { if (live === l) stopLive(); }, liveMs);
      l.stream = playCameraStream(tile.video, order.map(v => streamOf(d, v)), (path, body) => api('POST', path, body), {
        onPlaying(videoId) {
          l.playing = true;
          streamWorked(d.id, videoId);
          tile.tile.classList.remove('connecting');
          tile.tile.classList.add('live');
          l.frameTimer = setTimeout(() => {
            const src = live === l ? liveFrame(tile) : null;
            if (src && sendFrame(d, tile, src) && d.image) notePicture(d, tile, l);
          }, FRAME_EARLY_MS);
        },
        onStreamFailed(videoId, why, i) {
          streamFailed(d.id, videoId);
          report(`live view of ${d.name}: stream ${i + 1} of ${order.length} failed: ${why}`, true);
        },
        onKeepAliveFailed(err) {
          report(`live view of ${d.name}: keep-alive failed: ${err && err.message ? err.message : err}`, true);
        },
        onEnded(played, why, { away }) {
          if (live !== l) return;
          if (played) {
            report(`live view of ${d.name} failed: ${why}`, true);
            if (d.id === autoId) autoDelay = AUTO_LOST_MS;
            stopLive();
            note(d.id, t('liveFailed'));
            return;
          }
          report(`live view of ${d.name}: none of its ${order.length} streams played`
            + (away ? '; Homey answered, but its video server could not be reached (away from home?)' : ''), true);
          if (d.id === autoId && (away || allH265(d))) autoGaveUp = true;
          stopLive();
          note(d.id, t(allH265(d) ? 'liveH265' : away ? 'liveAway' : 'liveFailed'));
        },
      });
    }

    function press(id) {
      const d = devices.find(x => x.id === id);
      if (!liveView || !d || 'missing' in d || !d.video || names.renaming) return;
      if (fullTile()) { leaveFull(); return; } // one step back: live in the widget
      resumeId = null;
      const wasLive = live && live.id === id;
      stopLive();
      if (wasLive) return;
      startLive(d);
      // Only a tap gets here, as the browser asks for one: Always live and resume() play in the widget.
      if (liveFull && root.classList.contains('can-full') && live && live.id === id) {
        live.direct = true;
        toggleFull(id);
      }
    }

    // ---------------------------------------------------------------- tiles

    function tileFor(id) {
      let tile = tiles.get(id);
      if (tile) return tile;
      const node = el('div', { class: 'cw-tile', 'data-device': id });
      const img = /** @type {HTMLImageElement} */ (el('img', { class: 'cw-img', alt: '' }, node));
      const video = /** @type {HTMLVideoElement} */ (el('video', { class: 'cw-video', playsinline: '', muted: '', autoplay: '' }, node));
      video.muted = true;
      const icon = el('span', { class: 'cw-icon' }, node);
      const overlay = el('div', { class: 'cw-overlay' }, node);
      const name = el('span', { class: 'cw-name', dir: 'auto' }, overlay);
      const battery = el('span', { class: 'cw-battery', role: 'img' }, overlay);
      battery.style.display = 'none';
      const chip = el('span', { class: 'cw-chip' }, overlay);
      chip.textContent = t('live');
      const full = el('button', { class: 'cw-full', type: 'button', 'aria-label': t('fullScreen'), title: t('fullScreen'), 'aria-pressed': 'false' }, overlay);
      full.append(svgIcon(FULL_ICON, 'cw-full-icon'));
      const badge = el('span', { class: 'cw-badge' }, node);
      badge.style.display = 'none';
      const noteEl = el('span', { class: 'cw-note', dir: 'auto' }, node);
      noteEl.style.display = 'none';
      tile = {
        tile: node, img, video, icon, name, battery, batteryKey: '', full, badge, note: noteEl, loadedAt: 0, noteTimer: null,
        grabAt: null, grabFailed: false, askedAt: null, frameRead: false, due: false,
        // The camera's own picture: when it's from (`loadedAt` is what shows), and its fingerprint while that matters.
        pictureAt: 0, print: null,
        // `held`: a live view's last frame shows instead. `frameAt`: the app's time of the last one this tile dealt with.
        held: false, frameAt: 0, framePost: null, frameSentAt: 0,
      };

      // A tap (the kit's, as Quick Actions'): a drag is left to the dashboard, so it still scrolls.
      onTap(node, () => press(id), { keys: false, guard: touches });
      onTap(full, () => toggleFull(id), { keys: false, stop: true, guard: touches });
      tiles.set(id, tile);
      return tile;
    }

    const setMask = (node, url) => window.WidgetkeeperKit.setMask(node, url, '--cw-mask');

    /**
     * The caption's battery, right of the name: the glyph filled to the level, yellow or red when low (the kit's
     * `batteryLevel()`, Batteries' 20 and 10 %), and the percentage (Low/OK without a level) unless `batteryPercent` is off. Drawn again only
     * when it changed, as render() runs on every snapshot.
     */
    function renderBattery(tile, battery) {
      const level = batteryLevel(battery);
      const shown = !!level && (showBattery === 'always' || (showBattery === 'low' && level !== 'fine'));
      // The percentage, or Low/OK for a camera that only has the alarm (as Batteries), unless `batteryPercent` is off.
      const text = !shown || !batteryPercent ? null
        : typeof battery.level === 'number' ? `${Math.round(battery.level)} %` : t(level === 'fine' ? 'ok' : 'low');
      const key = shown ? `${level}|${batteryFill(battery)}|${text}` : '';
      if (key === tile.batteryKey) return;
      tile.batteryKey = key;
      const node = tile.battery;
      node.textContent = '';
      node.style.display = shown ? '' : 'none';
      if (!shown) { node.removeAttribute('data-level'); node.removeAttribute('aria-label'); return; }
      node.setAttribute('data-level', level);
      batteryGlyph(node, batteryFill(battery), 'cw-battery-glyph');
      if (text != null) el('span', { class: 'cw-battery-pct', text }, node);
      const label = typeof battery.level === 'number' ? t('battery', { level: Math.round(battery.level) })
        : t(level === 'fine' ? 'batteryOk' : 'batteryLow');
      node.setAttribute('aria-label', label);
      node.setAttribute('title', label);
    }

    const heightChanged = window.WidgetkeeperKit.heightReporter(root, opts);
    /** Not in full screen, where the frame is as wide as the screen: the dashboard behind would jump. */
    function reportHeight() {
      if (!fullTile()) heightChanged();
    }
    if (canFull) {
      root.classList.add('can-full');
      for (const type of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(type, fullChanged);
      window.addEventListener('resize', reportHeight); // the frame may get its own width back only after the event
    }

    function render() {
      const ids = new Set(devices.map(d => d.id));
      for (const [id, tile] of tiles) {
        if (!ids.has(id)) { tile.tile.remove(); tiles.delete(id); }
      }
      let placed = null;
      devices.forEach((d, i) => {
        const tile = tileFor(d.id);
        // Keeps the order, moving only what is out of place: a moved node loses the focus of a field in it.
        const want = placed ? placed.nextSibling : grid.firstChild;
        if (tile.tile !== want) grid.insertBefore(tile.tile, want);
        placed = tile.tile;
        const missing = 'missing' in d;
        tile.name.textContent = missing ? t('unavailable') : names.name(d.id, d.name);
        tile.img.alt = hideNames && !missing ? tile.name.textContent : ''; // a hidden name is still read out
        if (names.renaming && !missing) {
          const field = names.field(d.id, d.name);
          if (field.previousSibling !== tile.name) tile.name.after(field);
        }
        setMask(tile.icon, missing ? null : d.icon);
        tile.icon.classList.toggle('fallback', missing || !d.icon);
        tile.tile.classList.toggle('missing', missing);
        // "No snapshot": no image and no video to grab a frame from, or a failed grab before any frame.
        const empty = !missing && !d.image && (!d.video || (tile.grabFailed && !tile.loadedAt));
        tile.tile.classList.toggle('no-image', empty);
        tile.tile.classList.toggle('has-video', liveView && !missing && !!d.video);
        // A lone tile, and the last (or first) of an odd number, spans the row.
        tile.tile.classList.toggle('wide', spansRow(i, devices.length, opts.layout));
        if (empty) tile.note.style.display = 'none';
        tile.tile.setAttribute('data-empty', !empty ? '' : d.video && allH265(d) ? t('liveH265') : t('noImage'));
        renderBattery(tile, missing ? null : d.battery);
      });
      grid.style.display = devices.length ? '' : 'none';
      messageEl.textContent = message.text || '';
      messageEl.style.display = message.text ? '' : 'none';
      messageEl.classList.toggle('error', !!message.text && devices.length > 0);

      reportHeight();
    }


    /**
     * Ends live view, e.g. when the dashboard goes to the background. Until tapped, the camera goes live again on
     * resume(); a second pause() (hidden, then off screen in a Smart Stack) keeps that.
     */
    function pause() {
      if (grab) grab.cancel();
      if (live && liveMs == null) resumeId = live.id;
      autoShown = false;
      stopLive(false);
      clearTimeout(autoTimer);
      autoTimer = null;
    }

    /** The page shows again: the camera that pause() ended until tapped goes live again. */
    function resume() {
      const id = resumeId;
      resumeId = null;
      autoShown = true;
      autoGaveUp = false;
      // A Flow may have renewed a picture while the page was hidden: the app's answer says, without asking the camera.
      if (keptMs) {
        for (const tile of tiles.values()) {
          tile.due = tile.pictureAt > 0;
          tile.frameRead = false;
        }
      }
      if (liveView && id && !live && !names.renaming) {
        const d = devices.find(x => x.id === id);
        if (d && !('missing' in d) && d.video) startLive(d);
      }
      startAuto();
    }

    return { setState, setNames: names.set, setMessage, refresh, renewed, render, pause, resume, t, routeOf: (id) => (appRoute.has(id) ? 'app' : 'direct') };
  }

  window.createCamerasWidget = createCamerasWidget;
})();
