// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeApi, fakeHomey, homeyApiMock } from './helpers/fakeHomey.js';
import { runFile } from './helpers/loadWidget.js';
import TileNameService from '../lib/TileNameService.js';
import WebDashboardService from '../lib/WebDashboardService.js';

vi.mock('homey-api', () => homeyApiMock);

// How a web dashboard comes up (settings/dashboard-frames.js): each widget at its last height, and, where this browser
// wants it, everything at once. The whole page, with the widgets' frames as stand-ins that say `ready` when told to.

const HEIGHTS = 'widgetkeeper.web.heights';
const TOGETHER = 'widgetkeeper.web.together';
const clock = (id: string, extra: object = {}) => ({ id, type: 'clock', title: '', settings: {}, deviceIds: [], ...extra });
const HALL = { id: 'hall', name: 'Hall', columns: [[clock('a'), clock('b')], [clock('c')]] };
const PAGED = { id: 'paged', name: 'Paged', columns: [[clock('a')], [clock('b'), clock('c')]], pages: [{ id: 'p1', name: 'One', columns: 1 }, { id: 'p2', name: 'Two', columns: 1 }] };

const root = () => document.getElementById('app')!;
const held = () => root().classList.contains('wd-hold');
const frame = (id: string) => [...document.querySelectorAll('iframe')].find(f => f.src.endsWith(`-${id}`))!;
const stored = () => JSON.parse(localStorage.getItem(HEIGHTS) || '{}');
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
let width = 400;
let tops: Record<string, number> = {};

/** A widget's message to the page, as Homey's SDK posts it. */
function say(id: string, event: string, data: object | null = null) {
  const hex = [...JSON.stringify({ type: 'tx', event, data, callbackId: 1 })].map(c => c.charCodeAt(0).toString(16).padStart(4, '0')).join('');
  window.dispatchEvent(Object.assign(new Event('message'), { data: `CF2_MESSAGE${hex}`, source: frame(id).contentWindow }));
}
const ready = (id: string, height = 90) => say(id, 'ready', { height });

async function open(hash: string, dashboards: any[] = [HALL, PAGED]) {
  const homey: any = fakeHomey(fakeApi({}));
  homey.manifest = JSON.parse(readFileSync('app.json', 'utf8'));
  const web = new WebDashboardService(homey, vi.fn(), {}, new TileNameService(homey));
  for (const d of dashboards) web.save(d);
  localStorage.setItem('widgetkeeper.web.key', 'k');
  (globalThis as any).fetch = (window as any).fetch = async (url: string) => ({ ok: true, status: 200, text: async () => JSON.stringify(/\/web\/setup/.test(String(url))
    ? { appId: 'com.thomassidor.widgetkeeper', homeyId: 'h', language: 'en', strings: {}, widgets: web.widgetTypes('en'), dashboards: web.list(), front: {}, designs: [], inputs: [], feeds: [], popups: { popups: [], now: 0 }, dim: {}, maxPages: 10, maxWidgets: 120 }
    : {}) });
  runFile('widgets/spacer/public/kit.js');
  runFile('widgets/spacer/public/icons.js');
  for (const m of readFileSync('settings/dashboard.html', 'utf8').matchAll(/<script src="((?:dashboard|app-settings|qrcode)[^"]*)"/g)) runFile(`settings/${m[1]}`);
  document.body.innerHTML = '<div id="app" class="wd"></div>';
  location.hash = hash;
  (window as any).mountWebDashboards(root());
  await pass(100);
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  width = 400;
  tops = {};
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('wd-frame') ? width : 0; });
  // happy-dom loads no frame, so gives none a window: one each, for the page to know a message's frame by.
  const windows = new WeakMap<object, { postMessage: () => void }>();
  vi.spyOn(HTMLIFrameElement.prototype, 'contentWindow', 'get').mockImplementation(function (this: HTMLIFrameElement) {
    if (!windows.has(this)) windows.set(this, { postMessage() {} });
    return windows.get(this) as any;
  });
  vi.spyOn(HTMLIFrameElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLIFrameElement) {
    const top = tops[this.src.split('-').at(-1)!] ?? 0;
    return { top, bottom: top + 50, left: 0, right: 0, width: 0, height: 50, x: 0, y: top, toJSON() {} } as DOMRect;
  });
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); document.body.innerHTML = ''; location.hash = ''; });

describe("each widget's last height", () => {
  it('is where its frame starts the next time, at the same width', async () => {
    await open('#/d/hall');
    const guess = frame('a').style.height;
    ready('a', 141);
    ready('c', 260);
    say('c', 'setHeight', { height: 275 });
    await pass(1100);
    expect(stored()).toEqual({ 'web-hall-a@400': 141, 'web-hall-c@400': 275 });

    await open('#/d/hall');
    expect(['a', 'b', 'c'].map(id => frame(id).style.height)).toEqual(['141px', guess, '275px']);
    width = 700; // a turned tablet: other heights
    await open('#/d/hall');
    expect(frame('a').style.height).toBe(guess);
  });

  it('gives way to the widget\'s own, and is forgotten for a share of the width', async () => {
    localStorage.setItem(HEIGHTS, JSON.stringify({ 'web-hall-a@400': 141, 'web-hall-b@400': 99 }));
    await open('#/d/hall');
    ready('a', 60);
    say('b', 'ready', { height: '50%' });
    expect([frame('a').style.height, frame('b').style.height]).toEqual(['60px', '']);
    await pass(1100);
    expect(stored()).toEqual({ 'web-hall-a@400': 60 });
  });

  it('survives a damaged store, and keeps the 600 used last', async () => {
    localStorage.setItem(HEIGHTS, '{"x":');
    await open('#/d/hall');
    expect(frame('a')).toBeTruthy();
    localStorage.setItem(HEIGHTS, JSON.stringify(Object.fromEntries([['web-hall-a@400', 141], ...Array.from({ length: 599 }, (_, i) => [`old${i}@1`, i])])));
    await open('#/d/hall');
    ready('b', 70);
    await pass(1100);
    const now = stored();
    expect([Object.keys(now).length, now['web-hall-a@400'], now['web-hall-b@400'], 'old0@1' in now, 'old1@1' in now]).toEqual([600, 141, 70, false, true]);
  });
});

describe('Show everything at once', () => {
  it('is off until this browser asks for it', async () => {
    await open('#/d/hall');
    expect(held()).toBe(false);
  });

  describe('on', () => {
    beforeEach(() => { localStorage.setItem(TOGETHER, '1'); });

    it('shows the dashboard with the last widget on screen, not waiting for one further down', async () => {
      tops = { b: 5000 };
      await open('#/d/hall');
      expect(held()).toBe(true);
      ready('a');
      expect(held()).toBe(true);
      ready('c');
      expect([held(), root().classList.contains('wd-together')]).toEqual([false, true]);
    });

    it('waits 1.5 seconds for a slow widget once half are up, and 8 seconds at most', async () => {
      await open('#/d/hall');
      ready('a'); // one of three, as a Clock that needs no answer from a busy Homey
      await pass(3000);
      expect(held()).toBe(true);
      ready('b');
      await pass(1400);
      expect(held()).toBe(true);
      await pass(200);
      expect(held()).toBe(false);

      await open('#/d/hall');
      await pass(7800);
      expect(held()).toBe(true); // nothing came up at all
      await pass(200);
      expect(held()).toBe(false);
    });

    it('goes for another dashboard and a page too, and a widget once waited for isn\'t again', async () => {
      await open('#/d/hall');
      for (const id of ['a', 'b', 'c']) ready(id);
      location.hash = '#/d/paged';
      window.dispatchEvent(Object.assign(new Event('hashchange'), { oldURL: `${location.origin}/#/d/hall` }));
      await pass(50);
      expect(held()).toBe(true);
      ready('a');
      expect(held()).toBe(false);
      const tab = (name: string) => [...document.querySelectorAll<HTMLElement>('.wd-page-tab')].find(x => x.textContent === name)!.click();
      tab('Two');
      expect(held()).toBe(true);
      ready('b');
      await pass(1500); // c never says a word
      expect(held()).toBe(false);
      tab('One');
      expect(held()).toBe(false);
      tab('Two');
      expect(held()).toBe(false);
    });

    it('leaves the editor and the front page alone', async () => {
      await open('#/d/hall/edit');
      expect(held()).toBe(false);
      await open('#/d/hall');
      expect(held()).toBe(true);
      location.hash = '#/';
      window.dispatchEvent(Object.assign(new Event('hashchange'), { oldURL: `${location.origin}/#/d/hall` }));
      await pass(50);
      expect(held()).toBe(false);
    });
  });
});
