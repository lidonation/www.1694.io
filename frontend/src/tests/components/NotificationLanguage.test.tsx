import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, expect, test, vi } from 'vitest';
import german from '../../../messages/de.json';
import { NotificationLanguage } from '@/components/notifications/NotificationLanguage';
import type { GovernanceSession } from '@/auth/governanceSession';
import { governanceSessionKey } from '@/components/votingCenter/useVotingCenter';
import {
  notificationPreferencesKey,
  useNotificationPreferences,
} from '@/hooks/useNotificationPreferences';
import axiosInstance from '@/services/axiosInstance';
import { expectNoAxeViolations, renderUi } from './ui/helpers';

vi.mock('@/services/axiosInstance', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));

const session: GovernanceSession = {
  role: 'drep',
  credential: 'drep-a',
  expiresAt: '2027-01-01T00:00:00Z',
};
const echo = { role: session.role, credential: session.credential };
const path = '/voting-center/notification-preferences';

let cache: QueryClient;

function mount(
  locale: string | null,
  language = 'en',
  catalog?: typeof german,
) {
  vi.mocked(axiosInstance.get).mockResolvedValue({
    data: { ...echo, locale, events: [] },
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  cache = client;
  client.setQueryData(governanceSessionKey, session);
  return renderUi(
    <QueryClientProvider client={client}>
      <Loaded />
    </QueryClientProvider>,
    language,
    catalog,
  );
}
/** The settings page reads preferences and language together. */
function Loaded() {
  useNotificationPreferences(session);
  return <NotificationLanguage session={session} />;
}
const picker = (name: RegExp) => screen.findByRole('combobox', { name });
async function pick(name: RegExp, option: string) {
  const trigger = await picker(name);
  await waitFor(() => expect(trigger).toBeEnabled());
  await act(async () => fireEvent.click(trigger));
  const item = await screen.findByRole('option', { name: option });
  await act(async () => fireEvent.click(item));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(axiosInstance.post).mockResolvedValue({});
});

test('starts from the browsing language, says it is not saved, and saves it', async () => {
  const { container } = mount(null, 'de', german);
  expect(await picker(/Sprache der Benachrichtigungen/)).toHaveTextContent(
    'Deutsch',
  );
  expect(await screen.findByText(/^Noch nicht gespeichert/)).toBeVisible();
  await expectNoAxeViolations(container);
  await act(async () =>
    fireEvent.click(screen.getByRole('button', { name: 'Deutsch speichern' })),
  );
  expect(axiosInstance.post).toHaveBeenCalledWith(`${path}/locale`, {
    ...echo,
    locale: 'de',
  });
  expect(screen.getByRole('status')).toHaveTextContent(
    'Sprache der Benachrichtigungen gespeichert: Deutsch.',
  );
  expect(screen.queryByText(/^Noch nicht gespeichert/)).toBeNull();
});

test('shows the saved language over the browsing one and announces a change', async () => {
  mount('ja');
  await waitFor(async () =>
    expect(await picker(/Notification language/)).toHaveTextContent('日本語'),
  );
  await pick(/Notification language/, 'Kiswahili');
  expect(axiosInstance.post).toHaveBeenCalledWith(`${path}/locale`, {
    ...echo,
    locale: 'sw',
  });
  expect(screen.getByRole('status')).toHaveTextContent(
    'Notification language saved: Kiswahili.',
  );
  expect(await picker(/Notification language/)).toHaveTextContent('Kiswahili');
});

test('puts the previous language back when saving fails', async () => {
  vi.mocked(axiosInstance.post).mockRejectedValue(new Error('offline'));
  mount('ja');
  await pick(/Notification language/, 'Deutsch');
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'We could not save your language. Try again.',
  );
  expect(await picker(/Notification language/)).toHaveTextContent('日本語');
});

test('a read already on its way does not undo the language just saved', async () => {
  mount('ja');
  await waitFor(async () =>
    expect(await picker(/Notification language/)).toHaveTextContent('日本語'),
  );
  let answer = (_: unknown) => {};
  vi.mocked(axiosInstance.get).mockImplementation(
    (_, config) =>
      new Promise((resolve, reject) => {
        answer = resolve;
        config?.signal?.addEventListener?.('abort', () =>
          reject(new Error('canceled')),
        );
      }),
  );
  void cache.invalidateQueries({
    queryKey: notificationPreferencesKey(session),
  });
  await pick(/Notification language/, 'Kiswahili');
  await act(async () =>
    answer({ data: { ...echo, locale: 'ja', events: [] } }),
  );
  expect(await picker(/Notification language/)).toHaveTextContent('Kiswahili');
});

test('is not announced as busy once the preferences could not be read', async () => {
  const { container } = mount('ja');
  cache.clear();
  cache.setQueryData(governanceSessionKey, session);
  vi.mocked(axiosInstance.get).mockRejectedValue(new Error('offline'));
  await waitFor(() =>
    expect(container.querySelector('[aria-busy="true"]')).toBeNull(),
  );
  expect(await picker(/Notification language/)).toBeDisabled();
});
