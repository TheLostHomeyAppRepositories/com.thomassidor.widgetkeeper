// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeApi, fakeHomey, homeyApiMock } from './helpers/fakeHomey.js';
import { runFile } from './helpers/loadWidget.js';
import TileNameService from '../lib/TileNameService.js';
import WebDashboardService from '../lib/WebDashboardService.js';

vi.mock('homey-api', () => homeyApiMock);

// A web dashboard's pages (settings/dashboard-pages.js) on the whole web dashboards page, saved by the app's own service.

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const clock = (id: string, extra: Record<string, unknown> = {}) => ({ id, type: 'clock', title: '', settings: {}, deviceIds: [], ...extra });
const THREE = {
  id: 'hall', name: 'Hall', columns: [[clock('a')], [clock('b')], [clock('c')], [clock('d')]],
  pages: [{ id: 'p1', columns: 2 }, { id: 'p2', columns: 1 }, { id: 'p3', columns: 1 }],
};

let web: WebDashboardService;
const app = () => document.getElementById('app')!;
const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];
const dots = () => all('.wd-dot');
const dot = (n: number) => dots()[n - 1];
/** Which page the dots say it is, from 1. */
const shown = () => dots().findIndex(x => x.classList.contains('on')) + 1;
const grids = () => all('.wd-grid');
const grid = () => all('.wd-grid:not(.off)')[0];
/** The widgets on a grid by their frames' instances. */
const widgets = (g: ParentNode) => [...g.querySelectorAll('iframe')].map(f => /widgetInstanceId=web-[a-z]+-(\w+)/.exec(f.getAttribute('src') || '')?.[1]);
const labelled = (label: string, within = '') => all(`${within} button`).find(x => (x.getAttribute('aria-label') || x.textContent) === label)!;
/** The bin after the dots, tapped twice. */
const removePage = () => { const bin = document.querySelector<HTMLElement>('.wd-dock .wd-bar-delete')!; bin.click(); bin.click(); };
const stored = (id = 'hall') => JSON.parse(JSON.stringify(web.list().find(d => d.id === id)));

async function open(dashboards: any[], hash: string) {
  const homey: any = fakeHomey(fakeApi({}));
  homey.manifest = JSON.parse(readFileSync('app.json', 'utf8'));
  web = new WebDashboardService(homey, vi.fn(), {}, new TileNameService(homey));
  for (const d of dashboards) web.save(d);
  localStorage.setItem('widgetkeeper.web.key', 'k');
  (globalThis as any).fetch = (window as any).fetch = async (url: string, init: any = {}) => {
    const path = String(url).replace(/^.*\/api\/app\/[^/]+/, '').split('?')[0];
    const body = init.body ? JSON.parse(init.body) : undefined;
    let out: any = {};
    let status = 200;
    try {
      const copy = /^\/web\/dashboards\/(\w+)\/pages$/.exec(path);
      if (path === '/web/setup') {
        out = { appId: 'com.thomassidor.widgetkeeper', homeyId: 'h', language: 'en', strings: {}, widgets: web.widgetTypes('en'), dashboards: web.list(), front: {}, designs: [], inputs: [], feeds: [], popups: { popups: [], now: 0 }, dim: {}, maxPages: 10, maxWidgets: 120 };
      } else if (path === '/web/dashboards' && init.method === 'PUT') out = web.saveEdit(body);
      else if (copy) out = await web.addPages(copy[1], body.from);
    } catch (err: any) {
      status = 500;
      out = { error: err.message };
    }
    return { ok: status === 200, status, text: async () => JSON.stringify(out) };
  };
  runFile('widgets/spacer/public/kit.js');
  runFile('widgets/spacer/public/icons.js');
  for (const m of readFileSync('settings/dashboard.html', 'utf8').matchAll(/<script src="((?:dashboard|app-settings|qrcode)[^"]*)"/g)) runFile(`settings/${m[1]}`);
  document.body.innerHTML = '<div id="app" class="wd"></div>';
  location.hash = hash;
  (window as any).mountWebDashboards(app());
  await wait(100);
}

/** A finger from one place to another on `node`; `ms` how long it takes. */
async function swipe(node: Element, from: [number, number], to: [number, number], ms = 0) {
  const touch = (type: string, touches: any[], changed: any[]) => {
    const e: any = new Event(type, { bubbles: true });
    e.touches = touches;
    e.changedTouches = changed;
    node.dispatchEvent(e);
  };
  const at = ([clientX, clientY]: [number, number]) => ({ clientX, clientY });
  touch('touchstart', [at(from)], [at(from)]);
  if (ms) await wait(ms);
  touch('touchmove', [at(to)], [at(to)]);
  touch('touchend', [], [at(to)]);
}

beforeEach(() => {
  localStorage.clear();
  (window as any).happyDOM.settings.handleDisabledFileLoadingAsSuccess = true; // the frames stay empty
  vi.spyOn(window, 'addEventListener');
  vi.spyOn(document, 'addEventListener');
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  (window as any).IntersectionObserver ??= class { observe() {} disconnect() {} unobserve() {} };
  (window as any).ResizeObserver ??= class { observe() {} disconnect() {} unobserve() {} };
  if (!(globalThis as any).HTMLDialogElement?.prototype.showModal) (globalThis as any).HTMLDialogElement.prototype.showModal = function () { this.open = true; };
});
// One page at a time: the last test's no longer listens.
afterEach(() => {
  for (const target of [window, document]) for (const args of vi.mocked(target.addEventListener).mock.calls) (target.removeEventListener as any)(...args);
  vi.restoreAllMocks();
});

describe('a dashboard with pages, viewed', () => {
  it('shows its first page with a dot for each at the bottom, named by its number', async () => {
    await open([THREE], '#/d/hall');
    expect(dots().map(x => x.getAttribute('aria-label'))).toEqual(['Page 1', 'Page 2', 'Page 3']);
    expect(all('.wd-bar .wd-dot, .wd-page-add, .wd-dock .wd-bar-delete')).toHaveLength(0);
    expect(shown()).toBe(1);
    expect(grids()).toHaveLength(1);
    expect(widgets(grid())).toEqual(['a', 'b']);
  });

  it('switches without redrawing: every widget keeps its frame and its place in the document', async () => {
    await open([THREE], '#/d/hall');
    const first = grid();
    const frames = [...first.querySelectorAll('iframe')];
    const moved = vi.fn();
    const watch = new MutationObserver(moved);
    watch.observe(first, { childList: true, subtree: true });
    dot(2).click();
    expect([shown(), widgets(grid()), location.hash]).toEqual([2, ['c'], '#/d/hall/p/p2']);
    expect(first.classList.contains('off')).toBe(true);
    expect(frames.map(f => f.dataset.wkHidden)).toEqual(['1', '1']);
    dot(1).click();
    await wait(0);
    expect([shown(), location.hash]).toEqual([1, '#/d/hall']);
    expect(grid()).toBe(first);
    expect([...first.querySelectorAll('iframe')]).toEqual(frames);
    expect(frames.map(f => f.dataset.wkHidden)).toEqual([undefined, undefined]);
    expect(moved).not.toHaveBeenCalled();
    watch.disconnect();
  });

  it('opens on the page its address names, and follows the address to another', async () => {
    await open([THREE], '#/d/hall/p/p2');
    expect([shown(), widgets(grid())]).toEqual([2, ['c']]);
    const energy = grid();
    location.hash = '#/d/hall/p/p3';
    await wait(30);
    expect([shown(), widgets(grid())]).toEqual([3, ['d']]);
    expect(document.contains(energy)).toBe(true);
    location.hash = '#/d/hall/p/gone';
    await wait(30);
    expect([shown(), location.hash]).toEqual([1, '#/d/hall']);
  });

  it('goes to the next and previous page with a sideways swipe only', async () => {
    await open([THREE], '#/d/hall');
    Object.defineProperty(app(), 'clientWidth', { value: 1000, configurable: true });
    await swipe(grid(), [300, 100], [100, 120]);
    expect(shown()).toBe(2);
    await swipe(grid(), [100, 100], [300, 100]);
    expect(shown()).toBe(1);
    await swipe(grid(), [100, 100], [300, 100]); // before the first
    await swipe(grid(), [300, 100], [260, 100]); // too short
    await swipe(grid(), [300, 100], [200, 300]); // a scroll
    const slider = document.createElement('div');
    slider.style.touchAction = 'none';
    grid().append(slider);
    await swipe(slider, [300, 100], [100, 100]);
    expect(shown()).toBe(1);
  });

  it('takes the page along under a finger, the next one beside it, and back when it stopped short', async () => {
    await open([THREE], '#/d/hall');
    Object.defineProperty(app(), 'clientWidth', { value: 1000, configurable: true });
    const touch = (type: string, x: number, touches = 1) => {
      const e: any = new Event(type, { bubbles: true });
      e.touches = touches ? [{ screenX: x, screenY: 100, clientX: 500, clientY: 100 }] : []; // in a frame that goes along, the finger stands still
      e.changedTouches = [{ screenX: x, screenY: 100, clientX: 500, clientY: 100 }];
      grid().dispatchEvent(e);
    };
    const first = grid();
    touch('touchstart', 600);
    touch('touchmove', 500);
    expect(grids()).toHaveLength(2); // the second page is drawn for it
    const second = grids()[1];
    expect([first.style.transform, second.style.transform]).toEqual(['translate3d(-100px, 0px, 0)', 'translate3d(900px, 0px, 0)']);
    expect(second.classList.contains('peek')).toBe(true);
    await wait(150); // held still
    touch('touchend', 500, 0);
    expect(shown()).toBe(1);
    await wait(350);
    expect([first.style.transform, second.style.transform, second.className]).toEqual(['', '', 'wd-grid off']);
    expect(document.documentElement.classList.contains('wd-sliding')).toBe(false);

    touch('touchstart', 600);
    touch('touchmove', 200);
    await wait(150);
    touch('touchend', 200, 0); // over a third of the way
    expect(shown()).toBe(2);
    await wait(350);
    expect([grid(), first.className, first.style.transform, second.style.transform]).toEqual([second, 'wd-grid off', '', '']);
  });

  it('goes between pages with the arrow keys too', async () => {
    await open([THREE], '#/d/hall');
    const key = (k: string, extra = {}) => (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...extra }));
    key('ArrowRight');
    expect(shown()).toBe(2);
    key('ArrowLeft', { altKey: true }); // the browser's own
    expect(shown()).toBe(2);
    dot(2).focus();
    key('ArrowRight');
    expect([shown(), document.activeElement === dot(3)]).toEqual([3, true]);
    key('ArrowRight');
    expect(shown()).toBe(3);
  });

  it('draws the other pages ahead, hidden, one after another', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await open([THREE], '#/d/hall');
      expect(grids()).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(4100);
      expect(grids().map(widgets)).toEqual([['a', 'b'], ['c']]);
      await vi.advanceTimersByTimeAsync(2600);
      expect(grids().map(widgets)).toEqual([['a', 'b'], ['c'], ['d']]);
      expect([shown(), grids().filter(g => !g.classList.contains('off')).length]).toEqual([1, 1]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('draws only the page on screen again when dark mode comes, the others one after another', async () => {
    let dark: () => void = () => {};
    vi.spyOn(window, 'matchMedia').mockImplementation((() => ({ matches: false, addEventListener: (_: string, fn: () => void) => { dark = fn; }, removeEventListener() {} })) as any);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await open([THREE], '#/d/hall');
      await vi.advanceTimersByTimeAsync(7000);
      expect(grids().map(widgets)).toEqual([['a', 'b'], ['c'], ['d']]);
      const before = all('iframe');
      dark();
      expect(grids().map(widgets)).toEqual([['a', 'b'], [], []]);
      expect(all('iframe').some(f => before.includes(f))).toBe(false);
      dot(3).click(); // one not drawn again yet is drawn as it's shown
      expect(widgets(grid())).toEqual(['d']);
      await vi.advanceTimersByTimeAsync(7000);
      expect(grids().map(widgets)).toEqual([['a', 'b'], ['c'], ['d']]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('has no dots, and no page in its address, for a dashboard without pages', async () => {
    await open([{ id: 'hall', name: 'Hall', columns: [[clock('a')], []] }], '#/d/hall');
    expect([all('.wd-dock').length, app().classList.contains('docked'), grids().length, location.hash]).toEqual([0, false, 1, '#/d/hall']);
    await swipe(grid(), [300, 100], [100, 100]);
    expect(widgets(grid())).toEqual(['a']);
  });
});

describe("a dashboard's pages in the editor", () => {
  it('gives a dashboard a second page, keeping the widgets it had, and takes it away again', async () => {
    await open([{ id: 'hall', name: 'Hall', columns: [[clock('a')], []] }], '#/d/hall/edit');
    const before = stored();
    const frame = grid().querySelector('iframe');
    expect([dots().length, all('.wd-bar .wd-page-add').length]).toEqual([0, 0]);
    labelled('Add page').click();
    labelled('Add page', 'dialog').click();
    await wait(30);
    expect(dots()).toHaveLength(2);
    expect(shown()).toBe(2);
    expect(stored().pages.map((p: any) => p.columns)).toEqual([2, 3]);
    expect(document.contains(frame)).toBe(true);
    removePage();
    await wait(30);
    expect(stored()).toEqual(before);
    expect(dots()).toHaveLength(0);
    expect(document.querySelector('.wd-dock')!.textContent).toBe('Add page');
    expect(grid().querySelector('iframe')).toBe(frame);
  });

  it('orders the pages by dragging a dot, or with Shift and an arrow, without a frame loading again', async () => {
    await open([THREE], '#/d/hall/edit');
    const frame = grid().querySelector('iframe');
    const list = document.querySelector<HTMLElement>('.wd-dots')!;
    list.setPointerCapture = vi.fn();
    list.getBoundingClientRect = () => ({ left: 100, width: 72 }) as DOMRect;
    const pointer = (type: string, node: HTMLElement, clientX: number) => node.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), { pointerId: 1, isPrimary: true, button: 0, clientX }));
    pointer('pointerdown', dot(1), 110);
    pointer('pointermove', list, 113); // a tap's wobble
    expect(list.querySelector('.dragged')).toBeNull();
    pointer('pointermove', list, 135);
    pointer('pointerup', list, 135);
    await wait(30);
    expect(shown()).toBe(2);
    expect(grid().querySelector('iframe')).toBe(frame);
    expect(stored().pages).toEqual([{ id: 'p2', columns: 1 }, { id: 'p1', columns: 2 }, { id: 'p3', columns: 1 }]);
    expect(stored().columns.map((c: any[]) => c.map(w => w.id))).toEqual([['c'], ['a'], ['b'], ['d']]);
    dot(2).focus();
    dot(2).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }));
    await wait(30);
    expect([shown(), document.activeElement === dot(3)]).toEqual([3, true]);
    expect(stored().pages.map((p: any) => p.id)).toEqual(['p2', 'p3', 'p1']);
    expect(grid().querySelector('iframe')).toBe(frame);
  });

  it('keeps its bar over a save, so the field in use stays in use', async () => {
    await open([THREE], '#/d/hall/edit');
    const name = document.querySelector<HTMLInputElement>('.wd-bar .wd-name')!;
    name.focus();
    name.value = 'Hallway';
    name.dispatchEvent(new Event('change', { bubbles: true }));
    await wait(30);
    expect(stored().name).toBe('Hallway');
    expect([document.contains(name), document.activeElement === name]).toEqual([true, true]);
  });

  it('puts a removed page back with Undo', async () => {
    await open([THREE], '#/d/hall/edit');
    const before = stored();
    dot(2).click();
    removePage();
    await wait(30);
    expect(dots()).toHaveLength(2);
    expect(stored().columns.flat().map((w: any) => w.id)).toEqual(['a', 'b', 'd']);
    labelled('Undo').click();
    await wait(30);
    expect(dots()).toHaveLength(3);
    expect(stored()).toEqual(before);
  });

  it('moves a widget to another page, a wide one within its columns', async () => {
    await open([{ ...THREE, columns: [[clock('a', { span: 2 })], [clock('b')], [clock('c')], [clock('d')]] }], '#/d/hall/edit');
    (grid().querySelector('.wd-tool-page') as HTMLElement).click();
    all('.wd-page-list button').find(x => x.textContent === 'Page 2')!.click();
    await wait(30);
    expect(stored().columns.map((c: any[]) => c.map(w => w.id))).toEqual([[], ['b'], ['c', 'a'], ['d']]);
    expect(stored().columns[2][1]).not.toHaveProperty('span');
    expect(widgets(grid())).toEqual(['b']);
    labelled('Undo').click();
    await wait(30);
    expect(stored().columns[0][0]).toMatchObject({ id: 'a', span: 2 });
  });

  it('adds another dashboard as a page, that one staying as it is', async () => {
    await open([THREE, { id: 'kitchen', name: 'Kitchen', columns: [[clock('k')]] }], '#/d/hall/edit');
    const kitchen = stored('kitchen');
    labelled('Add page').click();
    const pick = all('dialog .wd-backup-item').find(x => x.textContent!.includes('Kitchen'))!.querySelector('input')!;
    pick.checked = true;
    pick.dispatchEvent(new Event('change'));
    labelled('Add page', 'dialog').click();
    await wait(50);
    expect(shown()).toBe(4);
    expect(widgets(grid())).toHaveLength(1);
    expect(stored().pages).toHaveLength(4);
    expect(stored('kitchen')).toEqual(kitchen);
  });
});
