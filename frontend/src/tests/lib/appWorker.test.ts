import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { activateUpdate, TAKE_OVER_MS, watchAppWorker } from '@/lib/appWorker';

class FakeRegistration extends EventTarget {
  active: object | null = null;
  installing: EventTarget | null = null;
  waiting: { postMessage: (message: unknown) => void } | null = null;
  update = vi.fn(() => Promise.resolve());

  /** What a browser does when it finds a new worker file. */
  install() {
    const worker = Object.assign(new EventTarget(), { postMessage: vi.fn() });
    this.installing = worker;
    this.dispatchEvent(new Event('updatefound'));
    this.installing = null;
    if (this.active) this.waiting = worker;
    else this.active = worker;
    worker.dispatchEvent(new Event('statechange'));
    return worker;
  }
}
let registration: FakeRegistration;
const container = Object.assign(new EventTarget(), { register: vi.fn() });
const requestPermission = vi.fn();
const onUpdate = vi.fn();
let stop = () => {};
const watch = async () => {
  stop = watchAppWorker(onUpdate);
  await Promise.resolve();
  await Promise.resolve();
};

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubGlobal('Notification', { requestPermission });
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: container,
  });
  registration = new FakeRegistration();
  container.register.mockResolvedValue(registration);
});
afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

test('registers after the page has loaded, without asking for permission', async () => {
  const state = vi.spyOn(document, 'readyState', 'get');
  state.mockReturnValue('interactive');
  await watch();
  expect(container.register).not.toHaveBeenCalled();
  window.dispatchEvent(new Event('load'));
  expect(container.register).toHaveBeenCalledExactlyOnceWith('/push-worker.js');
  expect(requestPermission).not.toHaveBeenCalled();
});

test('registers nothing outside production builds', async () => {
  vi.stubEnv('NODE_ENV', 'development');
  await watch();
  expect(container.register).not.toHaveBeenCalled();
});

test('reports a new version, but not the first one', async () => {
  await watch();
  registration.install();
  expect(onUpdate).not.toHaveBeenCalled();
  registration.install();
  expect(onUpdate).toHaveBeenCalledExactlyOnceWith(registration);
});

test('reports a version that was already waiting', async () => {
  registration.install();
  registration.install();
  await watch();
  expect(onUpdate).toHaveBeenCalledExactlyOnceWith(registration);
});

test('looks for a new version on return to the tab, at most once an hour', async () => {
  vi.useFakeTimers();
  await watch();
  const comeBack = () => document.dispatchEvent(new Event('visibilitychange'));
  comeBack();
  expect(registration.update).not.toHaveBeenCalled();
  vi.advanceTimersByTime(60 * 60_000);
  comeBack();
  comeBack();
  expect(registration.update).toHaveBeenCalledOnce();
});

test('reloads once the waiting version has taken over', () => {
  registration.install();
  const waiting = registration.install();
  const reload = vi.fn();
  const worker = registration as unknown as ServiceWorkerRegistration;
  activateUpdate(worker, reload);
  expect(waiting.postMessage).toHaveBeenCalledWith({ type: 'activate' });
  expect(reload).not.toHaveBeenCalled();
  container.dispatchEvent(new Event('controllerchange'));
  expect(reload).toHaveBeenCalledOnce();

  // Another tab already let it take over.
  registration.waiting = null;
  activateUpdate(worker, reload);
  expect(reload).toHaveBeenCalledTimes(2);
});

test('reloads without a slow browser, and does not ask about that version again', async () => {
  vi.useFakeTimers();
  registration.install();
  registration.install();
  const reload = vi.fn();
  activateUpdate(registration as unknown as ServiceWorkerRegistration, reload);
  vi.advanceTimersByTime(TAKE_OVER_MS);
  expect(reload).toHaveBeenCalledOnce();
  // The late change must not start that reload over.
  container.dispatchEvent(new Event('controllerchange'));
  expect(reload).toHaveBeenCalledOnce();

  // The reloaded page finds the version still waiting.
  await watch();
  expect(onUpdate).not.toHaveBeenCalled();
  registration.install();
  expect(onUpdate).toHaveBeenCalledOnce();
});
