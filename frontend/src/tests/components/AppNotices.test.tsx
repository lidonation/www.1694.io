import { act, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import messages from '../../../messages/en.json';
import { AppNotices } from '@/components/layout/AppNotices';
import { UnsavedChangesProvider } from '@/components/providers/UnsavedChangesProvider';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { watchAppWorker } from '@/lib/appWorker';

vi.mock('@/lib/appWorker', async (original) => ({
  ...(await original<typeof import('@/lib/appWorker')>()),
  watchAppWorker: vi.fn(() => () => {}),
}));

const copy = messages.appNotices;
const container = new EventTarget();
const postMessage = vi.fn();
const reload = vi.fn();
const registration = {
  waiting: { postMessage },
} as unknown as ServiceWorkerRegistration;
const offer = () =>
  act(() => vi.mocked(watchAppWorker).mock.lastCall![0](registration));
const takeOver = () => container.dispatchEvent(new Event('controllerchange'));
const connection = (online: boolean) => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
  act(() => {
    window.dispatchEvent(new Event(online ? 'online' : 'offline'));
  });
};
const press = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }));

function Draft({ dirty }: { dirty: boolean }) {
  useUnsavedChanges({ dirty });
  return null;
}
const page = ({ dirty = false } = {}) => (
  <NextIntlClientProvider locale="en" messages={messages}>
    <UnsavedChangesProvider>
      <Draft dirty={dirty} />
      <AppNotices />
    </UnsavedChangesProvider>
  </NextIntlClientProvider>
);
const mount = (props?: { dirty?: boolean }) => render(page(props));

beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: container,
  });
  vi.stubGlobal('location', { href: 'https://www.1694.io/en', reload });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

test('announces going offline and clears the banner on reconnect', () => {
  mount();
  const region = screen.getByRole('status');
  expect(region).toBeEmptyDOMElement();
  connection(false);
  expect(region).toHaveTextContent(copy.offlineTitle);
  connection(true);
  expect(region).toBeEmptyDOMElement();
});

test('activates and reloads only after the person agrees', () => {
  mount();
  offer();
  expect(screen.getByRole('status')).toHaveTextContent(copy.updateTitle);
  takeOver();
  expect(postMessage).not.toHaveBeenCalled();
  expect(reload).not.toHaveBeenCalled();
  press(copy.reload);
  expect(postMessage).toHaveBeenCalledWith({ type: 'activate' });
  expect(reload).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: copy.reload })).toHaveAttribute(
    'aria-busy',
    'true',
  );
  takeOver();
  expect(reload).toHaveBeenCalledOnce();
});

test('goes away with Later, and is held back while offline', () => {
  mount();
  offer();
  connection(false);
  expect(screen.queryByText(copy.updateTitle)).not.toBeInTheDocument();
  connection(true);
  press(copy.later);
  expect(screen.getByRole('status')).toBeEmptyDOMElement();
  expect(postMessage).not.toHaveBeenCalled();
});

test('asks about unsaved work before anything changes', async () => {
  mount({ dirty: true });
  offer();
  press(copy.reload);
  await screen.findByRole('alertdialog');
  press(messages.unsavedChanges.keepEditing);
  expect(postMessage).not.toHaveBeenCalled();

  press(copy.reload);
  await screen.findByRole('alertdialog');
  press(messages.unsavedChanges.leave);
  expect(postMessage).toHaveBeenCalledOnce();
  takeOver();
  expect(reload).toHaveBeenCalledOnce();
  // The person has already answered, so the browser does not ask again.
  const leaving = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(leaving);
  expect(leaving.defaultPrevented).toBe(false);
});

test('does not silence the browser about work started after agreeing', () => {
  const view = mount();
  offer();
  press(copy.reload);
  view.rerender(page({ dirty: true }));
  takeOver();
  expect(reload).toHaveBeenCalledOnce();
  const leaving = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(leaving);
  expect(leaving.defaultPrevented).toBe(true);
});
