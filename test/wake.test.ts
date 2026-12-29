// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeApi, fakeDevice, fakeHomey, homeyApiMock } from './helpers/fakeHomey.js';
import CustomWidgetService, { CUSTOM_DESIGNS_SETTING } from '../lib/CustomWidgetService.js';
import VariableService, { VARIABLES_STATE_EVENT } from '../lib/VariableService.js';
import ValueService from '../lib/ValueService.js';
import { runFile } from './helpers/loadWidget.js';
import customApi from '../widgets/custom/api.js';
import OnceCalls from '../lib/onceCalls.js';

vi.mock('homey-api', () => homeyApiMock);

// A dashboard that slept: everything is followed again before, or together with, the first tap (.claude/rules/web-dashboards.md).
const MIN = 60e3;

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-28T07:30:00Z')); });
afterEach(() => { vi.useRealTimers(); });

/** What a realtime listener of the page got: `[event, id or device, value]`. */
const sent = (homey: any) => homey.api.realtime.mock.calls.map(([event, d]: any[]) => [event, d.id ?? d.deviceId, d.value]);

describe('the app: a tap after more than 10 minutes without a read', () => {
  /** A button that starts a Flow; the design also shows the text B and a lamp, which only the Flow changes. */
  async function setup() {
    const lamp = fakeDevice({ id: 'lamp', name: 'Lamp', caps: { onoff: { type: 'boolean', value: false } as any } });
    const homey = fakeHomey(fakeApi({
      devices: [lamp],
      variables: [{ id: 'A', name: 'Asked', type: 'boolean', value: false }, { id: 'B', name: 'Bar', type: 'string', value: '' }],
    }));
    const at = { x: 0, y: 0, w: 1, h: 1 };
    homey.settings.set(CUSTOM_DESIGNS_SETTING, [{ id: 'd', name: 'Curtains', grid: 12, parts: [
      { id: 'go', kind: 'button', at, actions: [{ do: 'flow', flowId: 'flow:main' }] },
      { id: 'bar', kind: 'text', at, text: '{1}', refs: [{ variable: 'B' }] },
      { id: 'lamp', kind: 'switch', at, slot: 'lamp:onoff' },
    ] }]);
    const values = new ValueService(homey, () => {});
    const variables = new VariableService(homey, () => {});
    values.start();
    variables.start();
    const logic = homey.fakeApi.logic;
    const flow = { getState: async () => [], trigger: vi.fn(async () => {
      logic.emit('variable.update', { id: 'B', name: 'Bar', type: 'string', value: 'pressed' });
      logic.emit('variable.update', { id: 'B', name: 'Bar', type: 'string', value: '' });
      lamp.report('onoff', true);
    }) };
    const custom = new CustomWidgetService(homey, { values, variables, flows: flow as any, sparklines: {} as any });
    homey.app = { custom, log: vi.fn(), debug: vi.fn() };
    await custom.getState('d');
    const tap = () => customApi.action({ homey, body: { design: 'd', part: 'go', index: 0, do: 'flow' } });
    return { homey, custom, variables, flow, tap };
  }

  it('sends every change after it, and starts the Flow once', async () => {
    const { homey, variables, flow, tap } = await setup();
    await vi.advanceTimersByTimeAsync(10 * MIN);
    expect(variables.describe().requested).toBe(1);
    await vi.advanceTimersByTimeAsync(MIN);
    expect(variables.describe()).toMatchObject({ requested: 0, connected: false });
    homey.api.realtime.mockClear();
    expect(await tap()).toEqual({ ok: true });
    expect(flow.trigger).toHaveBeenCalledTimes(1);
    expect(sent(homey)).toEqual([[VARIABLES_STATE_EVENT, 'B', 'pressed'], [VARIABLES_STATE_EVENT, 'B', ''], ['values:state', 'lamp', true]]);
  });

  it("waits for the widget's own read just before it, and reads nothing for a design that's followed", async () => {
    const { homey, custom, tap } = await setup();
    await vi.advanceTimersByTimeAsync(11 * MIN);
    homey.api.realtime.mockClear();
    const read = vi.spyOn(custom, 'getState');
    void custom.getState('d'); // the page woke
    await tap();
    expect(sent(homey)).toHaveLength(3);
    await tap();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('goes on after a second when Homey is too busy to follow anything', async () => {
    const { homey, flow, tap } = await setup();
    await vi.advanceTimersByTimeAsync(11 * MIN);
    homey.fakeApi.logic.connect.mockReturnValue(new Promise(() => {}));
    const done = tap();
    await vi.advanceTimersByTimeAsync(999);
    expect(flow.trigger).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(await done).toEqual({ ok: true });
    expect(flow.trigger).toHaveBeenCalledTimes(1);
  });
});

describe('a request the browser sent twice', () => {
  it('runs once, and both get its answer', async () => {
    const calls = new OnceCalls();
    const act = vi.fn(async () => ({ ok: true }));
    expect(await Promise.all([calls.run('a-1', act), calls.run('a-1', act)])).toEqual([{ ok: true }, { ok: true }]);
    expect(act).toHaveBeenCalledTimes(1);
    await calls.run('a-2', act); // the next tap
    await calls.run(undefined, act); // a read, or an older page's
    await calls.run(undefined, act);
    expect(act).toHaveBeenCalledTimes(4);
  });

  it('gives a failure again rather than trying, and forgets it after two minutes', async () => {
    const calls = new OnceCalls();
    const act = vi.fn(async () => { throw new Error('busy'); });
    await expect(calls.run('a-1', act)).rejects.toThrow('busy');
    await expect(calls.run('a-1', act)).rejects.toThrow('busy');
    expect(act).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + 2 * MIN);
    await calls.run('a-2', async () => null);
    expect((calls as any).calls.size).toBe(1);
  });
});

describe('the page: the live connection after sleep', () => {
  /** Homey's socket as socket.io v2 has it, per connection; `alive: false` is a connection lost without a word. */
  function sockets() {
    const made: any[] = [];
    const emitter = () => {
      const on: Record<string, ((...a: any[]) => void)[]> = {};
      return {
        on(e: string, f: any) { (on[e] ??= []).push(f); return this; },
        once(e: string, f: any) { (on[e] ??= []).push(f); return this; },
        fire(e: string, ...a: any[]) { for (const f of on[e] ?? []) f(...a); },
      };
    };
    (window as any).io = vi.fn(() => {
      const ns = { ...emitter(), connected: true, open() {}, emit: (_e: string, _d: any, cb: any) => cb(null, null) };
      const engine = emitter();
      const socket: any = { ...emitter(), engine, ns, closed: false };
      socket.io = { engine, socket: () => ns, close: () => { socket.closed = true; } };
      socket.open = () => { queueMicrotask(() => socket.fire('connect')); };
      socket.close = () => {};
      socket.emit = (_e: string, _d: any, cb: any) => cb(null, { namespace: '/api' });
      made.push(socket);
      return socket;
    });
    return made;
  }

  async function page() {
    const made = sockets();
    const wd: Record<string, any> = {
      APP_ID: 'app', root: document.createElement('div'), listeners: new Map(), saving: Promise.resolve(), live: false, key: 'k',
      setup: { codes: [], appVersion: '1', homeyId: 'h' }, dashboards: [], frontPage: {}, current: null, socketStarted: true,
      request: vi.fn(async () => ({ dashboards: [], front: {}, version: '1' })), route: vi.fn(), loadSetup: vi.fn(), updateDashboard: vi.fn(),
      reloadFrames: vi.fn(), readFrames: vi.fn(), refreshPopups: vi.fn(), refreshDim: vi.fn(),
    };
    (window as any).WidgetkeeperWeb = { part: (_: string, fn: (w: any) => void) => fn(wd) };
    runFile('settings/dashboard-realtime.js');
    wd.connectSocket();
    await vi.advanceTimersByTimeAsync(10);
    expect(wd.live).toBe(true);
    return { wd, made };
  }

  it('reads the widgets again when the connection is back, however soon after it was found lost', async () => {
    const { wd, made } = await page();
    vi.setSystemTime(Date.now() + 40 * MIN); // asleep: no timer runs
    made[0].fire('disconnect');
    await vi.advanceTimersByTimeAsync(3000);
    expect(made).toHaveLength(2);
    expect([wd.reloadFrames.mock.calls.length, wd.readFrames.mock.calls.length]).toEqual([0, 1]);
  });

  it('replaces a connection that may have died in its sleep at once, before anything says it did', async () => {
    const { wd, made } = await page();
    vi.setSystemTime(Date.now() + 40 * MIN);
    wd.checkAwake(); // a widget's first message, or the next look
    await vi.advanceTimersByTimeAsync(10);
    expect(made).toHaveLength(2);
    expect(made[0].closed).toBe(true);
    expect(wd.live).toBe(true);
    expect(wd.readFrames).toHaveBeenCalledExactlyOnceWith(true);
    expect(wd.refreshPopups).toHaveBeenCalledTimes(1);
  });

  it('keeps one that heard the Homey while the page was hidden', async () => {
    const { wd, made } = await page();
    vi.setSystemTime(Date.now() + 40 * MIN);
    made[0].engine.fire('packet', {});
    wd.checkAwake();
    await vi.advanceTimersByTimeAsync(10);
    expect(made).toHaveLength(1);
    expect(wd.readFrames).not.toHaveBeenCalled();
  });

  it("leaves other apps' widgets after a short loss", async () => {
    const { wd, made } = await page();
    made[0].fire('disconnect');
    await vi.advanceTimersByTimeAsync(3000);
    expect(wd.readFrames).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('tries at once when the Wi-Fi is back, or someone taps', async () => {
    for (const how of ['online', 'tap']) {
      const { wd, made } = await page();
      const open = (window as any).io;
      (window as any).io = vi.fn(() => { const s = open(); s.open = () => queueMicrotask(() => s.fire('disconnect')); return s; });
      made[0].fire('disconnect');
      await vi.advanceTimersByTimeAsync(50e3); // failing, each try later than the last
      expect(wd.live).toBe(false);
      (window as any).io = open;
      const tries = made.length;
      if (how === 'online') window.dispatchEvent(new Event('online')); else wd.hurry();
      await vi.advanceTimersByTimeAsync(10);
      expect([how, made.length, wd.live]).toEqual([how, tries + 1, true]);
      wd.stopSocket();
    }
  });
});

describe("the page: its widgets' frames", () => {
  function page() {
    const frames = new Set<any>();
    let taps = 0;
    const wd: Record<string, any> = {
      onceId: () => `page-${++taps}`,
      APP_ID: 'app', frames, listeners: new Map(), typeOf: () => ({}), clone: structuredClone, storageGet: () => null, live: true, key: 'k',
      request: vi.fn(async () => ({ ok: true })), homeyRequest: vi.fn(async () => ({})), checkAwake: vi.fn(), hurry: vi.fn(), current: null, failed: vi.fn(),
      keepAwake: { retry() {} },
    };
    (window as any).WidgetkeeperWeb = { part: (_: string, fn: (w: any) => void) => fn(wd) };
    runFile('settings/dashboard-frames.js');
    /** A frame with a stand-in for its window. */
    const add = (win: any, o: object = {}) => {
      const location = { href: 'http://h/w', replace: vi.fn() };
      const contentWindow = { location, document: { readyState: 'complete' }, postMessage: vi.fn(), ...win };
      const frame = { iframe: { contentWindow, isConnected: true, ownerDocument: document, src: 'http://h/w', dataset: {} }, widget: { type: 'custom' }, subs: new Map(), gen: 1, app: null, ...o };
      frames.add(frame);
      return { frame, contentWindow, loaded: contentWindow.location.replace };
    };
    const say = async (contentWindow: any, data: object) => {
      const hex = [...JSON.stringify({ type: 'tx', event: 'api', data, callbackId: 1 })].map(c => c.charCodeAt(0).toString(16).padStart(4, '0')).join('');
      window.dispatchEvent(Object.assign(new Event('message'), { data: `CF2_MESSAGE${hex}`, source: contentWindow }));
      await vi.advanceTimersByTimeAsync(0);
    };
    return { wd, add, say };
  }

  it('read again where they are, and only what never came up is loaded again', () => {
    const { wd, add } = page();
    const readAgain = vi.fn();
    const ours = add({ WidgetkeeperKit: { readAgain } });
    const lazy = add({ location: { href: 'about:blank', replace: vi.fn() } }, { gen: 0 });
    const broken = add({ get WidgetkeeperKit() { return undefined; } }, { gen: 0 });
    const theirs = add({}, { app: { appId: 'other', widgetId: 'w' } });
    wd.readFrames(false);
    const loads = () => [ours, lazy, broken, theirs].map(x => x.loaded.mock.calls.length);
    expect([readAgain.mock.calls.length, loads()]).toEqual([1, [0, 0, 1, 0]]);
    wd.readFrames(true);
    expect([readAgain.mock.calls.length, loads()]).toEqual([2, [0, 0, 2, 1]]);
  });

  it('give each tap an id of its own, reads none, and wake the connection', async () => {
    const { wd, add, say } = page();
    const { contentWindow } = add({});
    await say(contentWindow, { method: 'POST', path: '/action', body: { part: 'b' } });
    await say(contentWindow, { method: 'POST', path: '/action', body: { part: 'b' } });
    await say(contentWindow, { method: 'GET', path: '/state?design=d' });
    await say(contentWindow, { method: 'POST', path: '/call', body: { method: 'GET', path: '/state' } });
    const once = wd.request.mock.calls.map((c: any[]) => c[2].once);
    expect(once.map((x: unknown) => typeof x)).toEqual(['string', 'string', 'undefined', 'undefined']);
    expect(once[0]).not.toBe(once[1]);
    expect(wd.checkAwake).toHaveBeenCalledTimes(4);
    expect(wd.hurry).not.toHaveBeenCalled();
    wd.live = false;
    await say(contentWindow, { method: 'POST', path: '/action', body: {} });
    expect(wd.hurry).toHaveBeenCalledTimes(1);
  });
});
