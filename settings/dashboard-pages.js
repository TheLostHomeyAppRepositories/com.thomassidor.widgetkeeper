/*
 * The web dashboards page — a dashboard's pages: one grid per page, each kept in its place in the document (moving an
 * iframe reloads it) and only hidden while another shows, so a page that has been drawn comes back at once with its
 * widgets running; the dots at the bottom and the swipe between them; and, in the editor, adding, ordering and removing
 * pages there too. A part of the page (settings/dashboard.js): mountWebDashboards() runs it once with `wd`, the page's shared state and
 * functions. The core's functions and constants are taken from `wd` at the top; the state that changes, and the other
 * parts' functions, are read as `wd.<name>`. Plain browser JS (served as-is).
 */
(function () {
  'use strict';

  /** The other pages are drawn this long after the dashboard, then one at a time this far apart: the page on screen first. */
  const PRELOAD_AFTER_MS = 4000;
  const PRELOAD_EVERY_MS = 2500;
  /** A finger goes sideways once it's this far, and more sideways than up or down. */
  const SWIPE_SLOP = 10;
  /** Let go, it's the next page this far along (a share of the width), or this far and still moving this fast (px a ms). */
  const SWIPE_SHARE = 0.3;
  const FLICK_PX = 60;
  const FLICK_SPEED = 0.3;
  /** How long a page takes to slide into place, as `.wd-slide`'s transition. */
  const SLIDE_MS = 280;

  window.WidgetkeeperWeb.part('pages', (wd) => {
    const { button, clone, confirmButton, DRAG_SLOP, el, frames, icon, LAYOUT, parseView, persist, request, root, t, toast, unlocked, viewHash } = wd;

    /** The open dashboard's pages, `{id, columns}`; one without an id for a dashboard without pages. */
    const pages = () => LAYOUT.pagesOf(wd.current.dashboard);
    /** A page's name is its number: they have none of their own (the user, 2026-12-29). */
    const pageName = i => t('pageNumber', { n: i + 1 });

    // ---- The grids ------------------------------------------------------------------------------------------

    /** A page's grid and what's in it; `built` once its widgets are drawn. */
    function newView() {
      const view = { grid: el('main', 'wd-grid off'), widgets: new Map(), covers: new Map(), built: false, scroll: 0 };
      root.append(view.grid);
      wd.sizes.observe(view.grid);
      return view;
    }

    function dropView(view) {
      endSlide();
      for (const entry of view.widgets.values()) wd.sizes.unobserve(entry.el);
      wd.sizes.unobserve(view.grid);
      view.grid.remove();
    }

    /**
     * The grids in line with the dashboard's pages, and the one on screen. A dashboard's first page has no id until there
     * are two (and the last one left loses it): its grid is known by its widgets then, so they keep running.
     */
    function syncViews() {
      const cur = wd.current;
      const now = pages();
      const holds = (p, view) => p.columns.reduce((n, col) => n + col.filter(w => view.widgets.has(w.id)).length, 0);
      const rename = (from, to) => {
        cur.views.set(to, cur.views.get(from));
        cur.views.delete(from);
        if (cur.page === from) cur.page = to;
      };
      if (now[0].id && cur.views.has('')) {
        const view = cur.views.get('');
        rename('', now.reduce((best, p) => (holds(p, view) > holds(best, view) ? p : best), now[0]).id);
      } else if (!now[0].id && !cur.views.has('') && cur.views.size) {
        const views = [...cur.views];
        rename(views.reduce((best, v) => (holds(now[0], v[1]) > holds(now[0], best[1]) ? v : best), views[0])[0], '');
      }
      for (const [id, view] of cur.views) {
        if (now.some(p => p.id === id)) continue;
        dropView(view);
        cur.views.delete(id);
      }
      let i = now.findIndex(p => p.id === cur.page);
      if (i < 0) i = Math.min(cur.index || 0, now.length - 1); // it was removed: the one now in its place
      cur.index = i;
      cur.page = now[i].id;
      if (!cur.views.has(cur.page)) cur.views.set(cur.page, newView());
      const view = cur.views.get(cur.page);
      view.built = true;
      Object.assign(cur, { grid: view.grid, widgets: view.widgets, covers: view.covers });
      cur.dashboard.columns = now[i].columns;
      for (const v of cur.views.values()) v.grid.classList.toggle('off', v !== view);
    }

    /** The pages that are drawn, `[page, its grid]`. */
    const builtPages = () => pages().filter(p => wd.current.views.has(p.id) && wd.current.views.get(p.id).built)
      .map(p => [p, wd.current.views.get(p.id)]);

    /** Tells each widget whether its page is on screen (the kit's `pageShown()`: a camera stops its pictures while it isn't). */
    function stampPages() {
      for (const { app, iframe } of frames) {
        const hidden = !!iframe.closest('.wd-grid.off');
        if (app || hidden === (iframe.dataset.wkHidden === '1')) continue;
        if (hidden) iframe.dataset.wkHidden = '1'; else delete iframe.dataset.wkHidden;
        try {
          const kit = iframe.contentWindow && /** @type {any} */ (iframe.contentWindow).WidgetkeeperKit;
          if (kit && kit.pageShown) kit.pageShown();
        } catch (e) { /* still loading: the kit reads it itself */ }
      }
    }

    /**
     * Shows a page (the first for an id that isn't there): its widgets as they were left, or drawn now. It slides in from
     * its side of the one before, `from` px along when a finger brought it there.
     */
    function showPage(id, from = 0) {
      const cur = wd.current;
      if (!cur) return;
      const now = pages();
      const to = now.find(p => p.id === id) || now[0];
      if (to.id !== cur.page) {
        endSlide();
        const old = cur.views.get(cur.page);
        const side = Math.sign(now.indexOf(to) - now.findIndex(p => p.id === cur.page));
        old.scroll = window.scrollY;
        cur.page = to.id;
        const drawn = cur.views.get(to.id);
        if (drawn && drawn.built) {
          if (wd.drag) wd.endDrag(false);
          if (wd.resizing) wd.endResize(false);
          syncViews();
          stampPages();
          wd.stepColumns(root);
          wd.layoutWide();
        } else wd.syncGrid();
        const view = cur.views.get(to.id);
        peek(old, view.grid);
        window.scrollTo(0, view.scroll);
        slide(view, old, side, from);
        wd.holdGrid();
        drawPages();
      }
      syncAddress();
    }

    // ---- The slide ------------------------------------------------------------------------------------------

    /** The slide on its way: the grids it moves, and what ends it. */
    let sliding = null;

    /** A page that isn't on screen, seen beside the one that is: over the page at the grid's place, as wide as it was. */
    function peek(view, grid) {
      view.grid.style.top = `${grid.offsetTop}px`;
      view.grid.classList.add('peek');
      document.documentElement.classList.add('wd-sliding'); // nothing to scroll to at its side
    }

    /** Puts a grid `x` px to the side (and `y` down: each page has a scroll of its own). With `?scale=`, over its scale. */
    function put(view, x, y = 0) {
      const scaled = wd.scale !== 1 && !wd.current.editing;
      view.grid.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)${scaled ? ` scale(${wd.scale})` : ''}`;
    }

    /** How far down a page that isn't on screen goes, for its own scroll to be where the window is. */
    const downBy = view => window.scrollY - view.scroll;

    /** Slides `view` in from `side` (1: from the right), `from` px along, and `old` out. */
    function slide(view, old, side, from) {
      const width = root.clientWidth;
      put(view, side * width + from);
      put(old, from, downBy(old));
      settle([view, old], () => { put(view, 0); put(old, -side * width, downBy(old)); });
    }

    /** Moves the grids to where `there()` puts them, then leaves them to the page's own layout. */
    function settle(views, there) {
      void root.offsetWidth; // from where they are now
      for (const v of views) v.grid.classList.add('wd-slide');
      there();
      sliding = { views, timer: setTimeout(endSlide, SLIDE_MS + 40) };
    }

    function endSlide() {
      if (!sliding) return;
      clearTimeout(sliding.timer);
      for (const { grid } of sliding.views) {
        grid.classList.remove('peek', 'wd-slide');
        grid.style.top = grid.style.transform = '';
      }
      sliding = null;
      document.documentElement.classList.remove('wd-sliding');
    }

    /** The address says which page shows, without a step in the browser's history for each. */
    function syncAddress() {
      const at = parseView(location.hash);
      const cur = wd.current;
      if (!at || !cur || cur.editing || at.editing || at.id !== cur.dashboard.id) return;
      const hash = pageHash();
      if (location.hash !== hash) history.replaceState(history.state, '', hash);
    }

    /** The address of the page on screen: the dashboard's own for its first. */
    function pageHash() {
      const { dashboard, page } = wd.current;
      return viewHash(dashboard.id, page === pages()[0].id ? '' : page);
    }

    /** An address change that only goes to another page of the dashboard on screen: shown without drawing it again. */
    function showAddress() {
      const at = parseView(location.hash);
      if (!at || at.editing || !wd.current || wd.current.editing || wd.current.dashboard.id !== at.id) return false;
      showPage(at.page);
      return true;
    }

    // ---- The other pages, drawn ahead -------------------------------------------------------------------------

    let ahead = null;
    const notDrawn = p => !wd.current.views.has(p.id) || !wd.current.views.get(p.id).built;
    /** Draws the pages not shown yet, one after another, so switching to one shows it at once. Not in the editor. */
    function drawAhead(wait = PRELOAD_AFTER_MS) {
      clearTimeout(ahead);
      const cur = wd.current;
      if (cur.editing || wd.opts.mountWidget || pages().length < 2) return;
      ahead = setTimeout(() => {
        if (wd.current !== cur) return;
        const next = !document.hidden && pages().find(notDrawn);
        if (next) drawPage(next.id);
        if (pages().some(notDrawn)) drawAhead(PRELOAD_EVERY_MS);
      }, wait);
    }

    /** Draws a page that isn't on screen. */
    function drawPage(id) {
      const { views } = wd.current;
      if (!views.has(id)) views.set(id, newView());
      if (views.get(id).built) return;
      views.get(id).built = true;
      wd.syncGrid();
    }

    /** Takes the pages that aren't on screen off again, to be drawn anew as at first: all at once is too much for a weak tablet. */
    function undrawOthers() {
      endSlide();
      for (const view of wd.current.views.values()) {
        if (view.grid === wd.current.grid) continue;
        for (const entry of view.widgets.values()) wd.sizes.unobserve(entry.el);
        view.widgets.clear();
        view.covers.clear();
        view.grid.replaceChildren();
        view.built = false;
      }
      drawAhead();
    }

    // ---- The dots -----------------------------------------------------------------------------------------------

    /**
     * The pages as dots at the bottom of the window, over the widgets, as on Homey's own dashboards; none for a dashboard
     * without pages. In its editor, Add page after them (alone when there's one page) and a bin for the page on screen.
     */
    function dock() {
      const { editing } = wd.current;
      const now = pages();
      if (!editing && now.length < 2) return null;
      const node = el('div', `wd-dock${editing ? ' editing' : ''}`);
      if (now.length > 1) node.append(dots(now, editing));
      if (!editing) return node;
      const add = button(now.length > 1 ? 'wd-icon wd-page-add' : 'wd-dock-add wd-page-add', '', () => addPage(), t('addPage'));
      add.append(icon('plus'));
      if (now.length < 2) add.append(el('span', '', t('addPage')));
      add.disabled = now.length >= wd.maxPages;
      node.append(add);
      if (now.length > 1) {
        node.append(confirmButton('wd-icon wd-bar-delete', icon('trash'), () => wd.withUndo('pageRemoved', () => {
          setPages(pages().filter(p => p.id !== wd.current.page));
        }), t('tapAgain'), t('removePage')));
      }
      return node;
    }

    function dots(now, editing) {
      const list = el('div', 'wd-dots');
      list.setAttribute('role', 'tablist');
      list.setAttribute('aria-label', t('pages'));
      now.forEach((p, i) => {
        const on = p.id === wd.current.page;
        const dot = button(`wd-dot${on ? ' on' : ''}`, '', () => showPage(p.id), pageName(i));
        if (editing) dot.title = `${pageName(i)}. ${t('dragToOrder')}`;
        dot.dataset.page = p.id;
        dot.setAttribute('role', 'tab');
        dot.setAttribute('aria-selected', String(on));
        dot.tabIndex = on ? 0 : -1;
        list.append(dot);
      });
      list.addEventListener('keydown', (e) => {
        const at = now.findIndex(p => p.id === wd.current.page);
        const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: now.length - 1 }[e.key];
        if (to === undefined) return;
        e.preventDefault();
        if (!now[to]) return;
        if (e.shiftKey && editing) orderPages(moved(now.map(p => p.id), at, to)); // the page itself
        else showPage(now[to].id);
      });
      if (editing) dragDots(list);
      return list;
    }

    /** The arrow keys go to the next or previous page also when nothing on the page has the focus. */
    window.addEventListener('keydown', (e) => {
      const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!by || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (!wd.current || wd.current.editing || document.querySelector('dialog[open]')) return;
      if (document.activeElement && document.activeElement !== document.body) return;
      const now = pages();
      const to = now[now.findIndex(p => p.id === wd.current.page) + by];
      if (to) showPage(to.id);
    });

    /** `list` with what's at `from` at `to`. */
    function moved(list, from, to) {
      const out = [...list];
      out.splice(to, 0, ...out.splice(from, 1));
      return out;
    }

    /** The pages in the order of their ids, saved. */
    function orderPages(ids) {
      const now = pages();
      const list = ids.map(id => now.find(p => p.id === id)).filter(Boolean);
      if (list.length === now.length && list.some((p, i) => p !== now[i])) setPages(list);
      else drawPages();
    }

    /** In the editor a dot dragged along the others takes its page there. The others make room at once; Escape puts it back. */
    function dragDots(list) {
      let drag = null;
      const all = () => /** @type {HTMLElement[]} */ ([...list.querySelectorAll('.wd-dot')]);
      const over = (keep) => {
        window.removeEventListener('keydown', escape, true);
        const { active } = drag;
        drag = null;
        if (!active) return;
        // The click that follows a drag isn't one on the dot.
        list.addEventListener('click', e => e.stopPropagation(), { capture: true, once: true });
        setTimeout(() => (keep ? orderPages(all().map(x => x.dataset.page)) : drawPages()));
      };
      const escape = (e) => { if (e.key === 'Escape') { e.stopPropagation(); over(false); } };
      list.addEventListener('pointerdown', (e) => {
        const dot = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (e.target).closest('.wd-dot'));
        if (!dot || !e.isPrimary || e.button || drag) return;
        drag = { id: e.pointerId, dot, x: e.clientX, active: false };
        window.addEventListener('keydown', escape, true);
      });
      list.addEventListener('pointermove', (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        if (!drag.active) {
          if (Math.abs(e.clientX - drag.x) < DRAG_SLOP) return;
          drag.active = true;
          list.setPointerCapture(e.pointerId);
          drag.dot.classList.add('dragged');
        }
        const row = all();
        const at = row.indexOf(drag.dot);
        const box = list.getBoundingClientRect();
        const to = Math.max(0, Math.min(row.length - 1, Math.floor((e.clientX - box.left) / (box.width / row.length))));
        if (to !== at) row[to][to > at ? 'after' : 'before'](drag.dot);
      });
      list.addEventListener('pointerup', (e) => { if (drag && e.pointerId === drag.id) over(true); });
      list.addEventListener('pointercancel', (e) => { if (drag && e.pointerId === drag.id) over(false); });
    }

    /** The dots again: another page shows, or the pages changed. */
    function drawPages() {
      const old = root.querySelector(':scope > .wd-dock');
      const fresh = dock();
      const focused = !!old && old.contains(document.activeElement);
      if (old) old.remove();
      if (fresh) root.append(fresh);
      if (fresh && focused) /** @type {HTMLElement} */ (fresh.querySelector('.wd-dot.on') || fresh.querySelector('button')).focus({ preventScroll: true });
      root.classList.toggle('docked', !!fresh); // room under the widgets, and a message above it
      for (const win of swiped) letSwipe(win);
    }

    // ---- A swipe --------------------------------------------------------------------------------------------------

    /** The windows whose swipes are followed: the page, and each widget's frame of the same origin. */
    const swiped = new Set();

    /**
     * While there are pages a sideways drag is ours, not the browser's (which would take the touch away for a scroll it
     * then can't make); up and down stay its own. Without, only double-tap zoom is off, as `watchTaps()` has it.
     */
    function letSwipe(win) {
      try {
        if (!win.document || !win.document.defaultView) { swiped.delete(win); return; }
        const ours = !!wd.current && !wd.current.editing && pages().length > 1;
        win.document.documentElement.style.touchAction = ours ? 'pan-y pinch-zoom' : 'manipulation';
      } catch (e) { swiped.delete(win); } // its frame went elsewhere
    }

    /** The view went: its swipe ends, and its frames' windows are let go of, not only once another dashboard shows. */
    function dropSwipes() {
      swipe = null;
      endSlide();
      document.documentElement.classList.remove('wd-sliding');
      for (const win of swiped) letSwipe(win);
    }

    /** What a sideways drag there already does something with: a slider, a chart, a row that scrolls. */
    function takesSwipes(node, win) {
      for (let n = node; n && n.nodeType === 1; n = n.parentElement) {
        if (n.matches('input, textarea, select, video, dialog, .wd-nav, .wd-dock, [role="slider"]')) return true;
        if (n === win.document.documentElement) return false; // `letSwipe()`'s own
        const style = win.getComputedStyle(n);
        if (/none|pan-y/.test(style.touchAction) && !/pan-x/.test(style.touchAction)) return true;
        if (n.scrollWidth > n.clientWidth + 1 && /auto|scroll/.test(style.overflowX)) return true;
      }
      return false;
    }

    /** The swipe under a finger, in whichever window: `{view, x, y, dx, at, speed, going, next}`, null without one. */
    let swipe = null;

    /**
     * Follows a finger in `win`, the page or a widget's frame (same origin; a sandboxed widget's isn't seen): the page
     * goes along, the next or previous one beside it, and stays there or goes back when it's let go.
     */
    function watchSwipes(win) {
      swiped.add(win);
      letSwipe(win);
      const on = (type, fn) => win.addEventListener(type, fn, { passive: true });
      // By the screen: a widget's own frame goes along with the finger, so in there it would stand still.
      const place = touch => ({ x: touch.screenX ?? touch.clientX, y: touch.screenY ?? touch.clientY });
      on('touchstart', (e) => {
        if (swipe) { letGo(false); return; } // a second finger
        if (e.touches.length !== 1 || !wd.current || wd.current.editing || pages().length < 2) return;
        if (document.querySelector('dialog[open]') || takesSwipes(e.target, win)) return;
        swipe = { win, view: wd.current, ...place(e.touches[0]), dx: 0, at: Date.now(), speed: 0, going: false, next: null };
      });
      on('touchmove', (e) => {
        if (!swipe || swipe.win !== win) return;
        if (e.touches.length !== 1 || (e.defaultPrevented && !swipe.going) || wd.current !== swipe.view) { letGo(false); return; }
        follow(place(e.touches[0]));
      });
      on('touchcancel', () => { if (swipe && swipe.win === win) letGo(false); });
      on('touchend', (e) => {
        if (!swipe || swipe.win !== win) return;
        if (wd.current !== swipe.view) { letGo(false); return; }
        follow(place(e.changedTouches[0]), true);
        if (swipe) letGo(true);
      });
    }

    function follow({ x, y }, last = false) {
      const dx = x - swipe.x;
      if (!swipe.going) {
        const dy = Math.abs(y - swipe.y);
        if (Math.max(Math.abs(dx), dy) < SWIPE_SLOP) return;
        if (Math.abs(dx) < 1.5 * dy) { swipe = null; return; } // a scroll
        swipe.going = true;
        endSlide();
      }
      const now = Date.now();
      // Where it was let go counts as the last move did: the finger lifts a moment after it.
      if (!last || dx !== swipe.dx) swipe.speed = (dx - swipe.dx) / Math.max(1, now - swipe.at);
      else if (now - swipe.at > 100) swipe.speed = 0; // it stood still before it was lifted
      swipe.at = now;
      swipe.dx = dx;
      const cur = wd.current;
      const all = pages();
      const next = all[all.findIndex(p => p.id === cur.page) + (dx < 0 ? 1 : -1)] || null;
      if (next !== swipe.next) {
        if (swipe.next) unpeek(cur.views.get(swipe.next.id));
        swipe.next = next;
        if (next) {
          drawPage(next.id);
          peek(cur.views.get(next.id), cur.grid);
        }
      }
      document.documentElement.classList.add('wd-sliding');
      const here = cur.views.get(cur.page);
      put(here, next ? dx : dx / 4); // at an end it only gives a little
      if (next) {
        const view = cur.views.get(next.id);
        put(view, dx - Math.sign(dx) * root.clientWidth, downBy(view));
      }
    }

    function unpeek({ grid }) {
      grid.classList.remove('peek');
      grid.style.top = grid.style.transform = '';
    }

    /** The finger let go (`may`: over to the next page if it went far or fast enough), or something else took it over. */
    function letGo(may) {
      const { going, dx, speed, next, view } = swipe;
      swipe = null;
      if (!going) return;
      if (wd.current !== view) { document.documentElement.classList.remove('wd-sliding'); return; }
      const far = Math.abs(dx) >= root.clientWidth * SWIPE_SHARE;
      const flicked = Math.abs(dx) >= FLICK_PX && speed * Math.sign(dx) >= FLICK_SPEED;
      const back = speed * Math.sign(dx) <= -FLICK_SPEED; // it turned round
      if (may && next && !back && (far || flicked)) { showPage(next.id, dx); return; }
      const here = view.views.get(view.page);
      const there = next && view.views.get(next.id);
      settle(there ? [here, there] : [here], () => {
        put(here, 0);
        if (there) put(there, -Math.sign(dx) * root.clientWidth, downBy(there));
      });
    }
    watchSwipes(window);

    // ---- The editor ------------------------------------------------------------------------------------------------

    /** The dashboard with other pages (one left is a dashboard without), saved and drawn. */
    function setPages(list) {
      const { dashboard } = wd.current;
      if (list.length > 1) dashboard.pages = list;
      else delete dashboard.pages;
      dashboard.columns = list[0].columns;
      persist();
      wd.syncGrid();
      drawPages();
    }

    /** The pages with ids of their own, as they need once there are two. */
    function withIds() {
      const now = pages();
      if (now[0].id) return [...now];
      const first = { ...now[0], id: wd.newId() };
      wd.current.views.set(first.id, wd.current.views.get(''));
      wd.current.views.delete('');
      wd.current.page = first.id;
      return [first];
    }

    /** Add page: an empty one, or a copy of another dashboard's (all its pages), after the ones there are. */
    function addPage() {
      const here = wd.current.dashboard;
      const count = LAYOUT.widgetCount(here);
      const { d, body } = wd.dialog(t('addPage'));
      d.classList.add('wd-copy');
      const list = el('div', 'wd-backup-list wd-copy-list');
      list.setAttribute('role', 'radiogroup');
      let chosen = null; // null: an empty page
      const item = (dash) => {
        const widgets = dash ? LAYOUT.widgetCount(dash) : 0;
        const full = !!dash && (count + widgets > wd.maxWidgets || pages().length + LAYOUT.pagesOf(dash).length > wd.maxPages);
        const label = el('label', `wd-backup-item${full ? ' off' : ''}`);
        const input = el('input');
        input.type = 'radio';
        input.name = 'wd-add-page';
        input.checked = !dash;
        input.disabled = full;
        input.addEventListener('change', () => { chosen = dash; });
        const text = el('span', 'wd-backup-item-text');
        const name = el('span', 'wd-backup-item-name', dash ? dash.name || t('untitled') : t('emptyPage'));
        name.dir = 'auto';
        text.append(name);
        if (dash) text.append(el('span', 'wd-muted', t('widgetCount', { count: widgets })));
        label.append(input, text);
        if (full) label.append(el('span', 'wd-backup-tag', t('pageNoRoom')));
        return label;
      };
      list.append(item(null), ...wd.dashboards.filter(x => x.id !== here.id).map(item));
      const go = button('wd-btn primary', t('addPage'), () => {
        const from = chosen;
        d.close();
        if (!from) { addEmpty(); return; }
        // One locked by another code than this one's takes it first, or copying would go round it.
        const sameLock = here.code && from.code && here.code.id === from.code.id;
        if (sameLock || unlocked.has(from.id)) addCopy(from);
        else wd.askCode(from, () => addCopy(from));
      });
      const actions = el('div', 'wd-actions');
      actions.append(button('wd-btn quiet', t('cancel'), () => d.close()), go);
      body.append(list, el('p', 'wd-muted', t('addPageHint')), actions);
      d.showModal();
    }

    function addEmpty() {
      if (pages().length >= wd.maxPages) return;
      const list = withIds();
      const page = { id: wd.newId(), columns: [[], [], []] };
      setPages([...list, page]);
      showPage(page.id);
    }

    /** The app copies the other dashboard's widgets with their tile names, after the saves already queued. */
    function addCopy(from) {
      const view = wd.current;
      const { id } = view.dashboard;
      const snapshot = JSON.stringify(wd.stored(view.dashboard));
      wd.saving = wd.saving.then(async () => {
        if (wd.deleted.has(id) || wd.deleted.has(from.id)) return;
        try {
          const res = await request('POST', `/web/dashboards/${encodeURIComponent(id)}/pages`, { from: from.id, once: wd.onceId() });
          if (res && Array.isArray(res.dashboards)) wd.dashboards = res.dashboards;
          if (!res || !res.dashboard || wd.current !== view) return;
          // Changed here meanwhile: that save brings the pages (it was made from an older copy, so the app merges both).
          if (JSON.stringify(wd.stored(view.dashboard)) !== snapshot) return;
          view.base = view.sent = res.dashboard;
          wd.takeSaved(res.dashboard);
          showPage(res.page);
          toast(t('pageAdded', { name: from.name || t('untitled') }));
        } catch (err) {
          if (/At most/.test(String(err && err.message))) toast(t('pageNoRoom'));
          else wd.failed(err);
        }
      });
    }

    /** Move to page: the other pages, one tap; the widget goes to the end of the same column there. */
    function moveToPage(id) {
      const { d, body } = wd.dialog(t('moveToPage'));
      d.classList.add('wd-copy');
      const list = el('div', 'wd-page-list');
      pages().forEach((p, i) => {
        if (p.id === wd.current.page) return;
        const b = button('wd-btn', pageName(i), () => { d.close(); wd.withUndo('widgetMoved', () => putOnPage(id, p.id)); });
        list.append(b);
      });
      body.append(list);
      d.showModal();
    }

    function putOnPage(id, pageId) {
      const at = wd.find(id);
      const page = pages().find(p => p.id === pageId);
      if (!at || !page) return;
      const span = LAYOUT.spanOf(at.widget, at.c, wd.current.dashboard.columns.length);
      for (const column of wd.current.dashboard.columns) {
        const i = column.findIndex(e => e.id === id || e.cover === id);
        if (i >= 0) column.splice(i, 1);
      }
      const widget = clone(at.widget);
      const n = page.columns.length;
      const c = Math.max(0, Math.min(at.c, n - span));
      if (span > 1) widget.span = Math.min(span, n);
      page.columns[c].push(widget);
      for (let k = c + 1; k < Math.min(n, c + span); k++) page.columns[k].push({ cover: id });
      persist();
      wd.syncGrid();
    }

    Object.assign(wd, { builtPages, drawAhead, drawPages, dropSwipes, moveToPage, pageName, showAddress, showPage, stampPages, syncAddress, syncViews, undrawOthers, watchSwipes });
  });
})();
