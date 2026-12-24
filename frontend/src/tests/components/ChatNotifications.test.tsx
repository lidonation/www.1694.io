import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createAgent } from '@ui-sdk/react/agent';
import { ChatNotifications } from '@/components/molecules/ChatNotifications';
import type { ChatChannel } from '@/hooks/useChatNotifications';
import { renderUi, expectNoAxeViolations } from './ui/helpers';
import type { GovernanceSession } from '@/auth/governanceSession';
import axiosInstance from '@/services/axiosInstance';

vi.mock('@/services/axiosInstance', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));
const session = { role: 'drep', credential: 'owner-a' } as GovernanceSession;
const identity = { role: session.role, credential: session.credential };
const status = (overrides = {}) => ({
  data: {
    ...identity,
    enabled: true,
    connected: false,
    pending: 0,
    failed: 0,
    ...overrides,
  },
});
const agent = createAgent();
function mount(channel: ChatChannel = 'telegram') {
  return renderUi(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ChatNotifications channel={channel} session={session} />
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(axiosInstance.get).mockResolvedValue(status());
  vi.mocked(axiosInstance.post).mockResolvedValue({ data: {} });
});
test('link creation requires verification; refresh alone confirms connection', async () => {
  vi.mocked(axiosInstance.post).mockResolvedValue({
    data: {
      url: 'https://t.me/example_bot?start=secret',
      expiresInSeconds: 300,
    },
  });
  mount();
  await screen.findByRole('button', {
    name: 'Connect Telegram',
  });
  const controls = agent
    .snapshot()
    .filter((entry) => !entry.offPage && entry.component !== 'more');
  for (const control of controls) expect(control.label).toBeTruthy();
  expect(controls.map((entry) => entry.label)).toEqual(
    expect.arrayContaining(['Connect Telegram']),
  );
  await act(async () => {
    expect(
      (
        await agent.act({
          steps: [{ ref: 'Connect Telegram', action: 'press' }],
        })
      ).ok,
    ).toBe(true);
  });
  expect(
    await screen.findByRole('link', { name: /Open the Telegram bot/ }),
  ).toHaveAttribute('href', 'https://t.me/example_bot?start=secret');
  expect(axiosInstance.post).toHaveBeenCalledWith(
    '/voting-center/telegram/link',
    { ...identity, locale: 'en' },
  );
  expect(screen.queryByText('Connected')).not.toBeInTheDocument();
  expect(
    screen.getByText(/Nothing is connected until you press Start/),
  ).toBeVisible();
  vi.mocked(axiosInstance.get).mockResolvedValue(status({ connected: true }));
  fireEvent.click(
    screen.getByRole('button', { name: 'I pressed Start, check now' }),
  );
  expect(await screen.findByRole('status')).toHaveTextContent('Connected');
  expect(
    screen.queryByRole('link', { name: /Open the Telegram bot/ }),
  ).not.toBeInTheDocument();
  await expectNoAxeViolations(
    screen
      .getByRole('heading', { name: 'Telegram' })
      .closest<HTMLElement>('[data-chat-state]')!,
  );
});
test('retry reports queued deliveries, unlink waits for refreshed status', async () => {
  vi.mocked(axiosInstance.get).mockResolvedValue(
    status({ connected: true, pending: 1, failed: 2 }),
  );
  vi.mocked(axiosInstance.post).mockResolvedValue({ data: { retried: 2 } });
  mount();
  await screen.findByRole('button', {
    name: 'Retry failed Telegram deliveries',
  });
  await act(async () => {
    expect(
      (
        await agent.act({
          steps: [{ ref: 'Retry failed Telegram deliveries', action: 'press' }],
        })
      ).ok,
    ).toBe(true);
  });
  expect(
    await screen.findByText(
      'Queued 2 Telegram deliveries for retry. This does not confirm delivery.',
    ),
  ).toBeVisible();
  expect(axiosInstance.post).toHaveBeenCalledWith(
    '/voting-center/telegram/retry',
    identity,
  );
  vi.mocked(axiosInstance.get).mockResolvedValue(status());
  await act(async () => {
    expect(
      (
        await agent.act({
          steps: [{ ref: 'Unlink Telegram', action: 'press' }],
        })
      ).ok,
    ).toBe(true);
  });
  expect(await screen.findByText('Telegram unlinked.')).toBeVisible();
  expect(axiosInstance.post).toHaveBeenCalledWith(
    '/voting-center/telegram/unlink',
    identity,
  );
  expect(screen.queryByText('Connected')).not.toBeInTheDocument();
});
test.each([401, 403, 409, 503])(
  'failed link %s never implies connection',
  async (code) => {
    vi.mocked(axiosInstance.post).mockRejectedValue({
      isAxiosError: true,
      response: { status: code },
    });
    mount();
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Connect Telegram',
      }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      code === 503
        ? 'disabled or not configured'
        : 'Your governance session expired or changed.',
    );
    expect(screen.queryByText('Connected')).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  },
);
test('disabled, offline, and foreign identity states cannot create links', async () => {
  vi.mocked(axiosInstance.get).mockResolvedValue(status({ enabled: false }));
  mount();
  expect(await screen.findByText(/disabled or not configured/)).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Connect Telegram' }),
  ).not.toBeInTheDocument();
  vi.mocked(axiosInstance.get).mockRejectedValue(new Error('offline'));
  fireEvent.click(screen.getByRole('button', { name: 'Refresh status' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'We could not load Telegram status.',
  );
  expect(
    screen.queryByText(/disabled or not configured/),
  ).not.toBeInTheDocument();
  vi.mocked(axiosInstance.get).mockResolvedValue(
    status({ credential: 'other', connected: true }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Refresh status' }));
  await waitFor(() => expect(axiosInstance.get).toHaveBeenCalledTimes(3));
  expect(screen.queryByText('Connected')).not.toBeInTheDocument();
  expect(axiosInstance.post).not.toHaveBeenCalled();
});

test('unconfigured status is distinct from an offline load', async () => {
  vi.mocked(axiosInstance.get).mockRejectedValue({
    isAxiosError: true,
    response: { status: 503 },
  });
  mount();
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'disabled or not configured',
  );
  expect(
    screen.queryByRole('button', { name: 'Connect Telegram' }),
  ).not.toBeInTheDocument();
});
test('unsafe verification URLs never render a navigable link', async () => {
  vi.mocked(axiosInstance.post).mockResolvedValue({
    data: { url: 'javascript:alert(1)', expiresInSeconds: 300 },
  });
  mount();
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Connect Telegram',
    }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'We could not update Telegram delivery.',
  );
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
});
test('accepted mutation with offline refresh never implies delivery or connection', async () => {
  vi.mocked(axiosInstance.post).mockResolvedValue({
    data: {
      url: 'https://t.me/example_bot?start=secret',
      expiresInSeconds: 300,
    },
  });
  mount();
  await screen.findByRole('button', {
    name: 'Connect Telegram',
  });
  vi.mocked(axiosInstance.get).mockRejectedValue(new Error('offline'));
  fireEvent.click(screen.getByRole('button', { name: 'Connect Telegram' }));
  expect(
    await screen.findByText(
      'Your Telegram request was accepted, but status could not be refreshed. Refresh verification.',
    ),
  ).toBeVisible();
  expect(screen.queryByText('Connected')).not.toBeInTheDocument();
});
test('a single retried delivery is reported in the singular', async () => {
  vi.mocked(axiosInstance.get).mockResolvedValue(
    status({ connected: true, pending: 0, failed: 1 }),
  );
  vi.mocked(axiosInstance.post).mockResolvedValue({ data: { retried: 1 } });
  mount();
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Retry failed Telegram deliveries',
    }),
  );
  expect(
    await screen.findByText(
      'Queued 1 Telegram delivery for retry. This does not confirm delivery.',
    ),
  ).toBeVisible();
});

test('Discord setup ticks off consent live, offers both servers, and proves delivery with a test', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    const install =
      'https://discord.com/oauth2/authorize?client_id=1&scope=bot&permissions=0&integration_type=0';
    vi.mocked(axiosInstance.post).mockImplementation((url: string) =>
      Promise.resolve({
        data: url.endsWith('/link')
          ? {
              url: 'https://discord.com/oauth2/authorize?client_id=1&state=secret',
              expiresInSeconds: 600,
              invite: 'https://discord.gg/example',
              install,
            }
          : { delivered: false },
      }),
    );
    mount('discord');
    fireEvent.click(
      await screen.findByRole('button', { name: 'Connect Discord' }),
    );
    const setup = await screen.findByTestId('discord-setup');
    expect(
      within(setup).getByRole('link', { name: /Open Discord authorization/ }),
    ).toHaveAttribute(
      'href',
      'https://discord.com/oauth2/authorize?client_id=1&state=secret',
    );
    const [account, reach] = within(setup).getAllByRole('listitem');
    expect(account).toHaveAttribute('aria-current', 'step');
    expect(reach).toHaveAttribute('data-step-state', 'upcoming');

    // Consent happens in another tab; polling notices it without any click.
    vi.mocked(axiosInstance.get).mockResolvedValue(status({ connected: true }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3500);
    });
    await waitFor(() =>
      expect(account).toHaveAttribute('data-step-state', 'done'),
    );
    expect(reach).toHaveAttribute('aria-current', 'step');
    expect(
      within(setup).getByRole('link', { name: /Join the 1694 server/ }),
    ).toHaveAttribute('href', 'https://discord.gg/example');
    expect(
      within(setup).getByRole('link', { name: /Add the bot to my server/ }),
    ).toHaveAttribute('href', install);

    fireEvent.click(
      within(setup).getByRole('button', { name: 'Send a test message' }),
    );
    expect(await within(setup).findByRole('alert')).toHaveTextContent(
      'Discord did not deliver the test.',
    );
    expect(axiosInstance.post).toHaveBeenLastCalledWith(
      '/voting-center/discord/test',
      identity,
    );

    // A failed test offers the same action as a retry.
    expect(
      within(setup).queryByRole('button', { name: 'Send a test message' }),
    ).not.toBeInTheDocument();
    vi.mocked(axiosInstance.post).mockResolvedValue({
      data: { delivered: true },
    });
    fireEvent.click(within(setup).getByRole('button', { name: 'Try again' }));
    await waitFor(() =>
      expect(within(setup).getAllByRole('listitem')[2]).toHaveTextContent(
        'Test delivered',
      ),
    );
    // The milestone is also announced to screen readers without moving focus.
    expect(within(setup).getByRole('status')).toHaveTextContent(
      'Test delivered',
    );
    expect(reach).toHaveAttribute('data-step-state', 'done');
    await expectNoAxeViolations(setup);
    fireEvent.click(within(setup).getByRole('button', { name: 'Done' }));
    expect(screen.queryByTestId('discord-setup')).not.toBeInTheDocument();
  } finally {
    vi.useRealTimers();
  }
});

test('Signal setup shows the code to send, ticks off the link live, and proves delivery with a test', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const writeText = vi.fn(() => Promise.resolve());
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  try {
    vi.mocked(axiosInstance.post).mockImplementation((url: string) =>
      Promise.resolve({
        data: url.endsWith('/link')
          ? {
              url: 'https://signal.me/#p/+15550001694',
              number: '+15550001694',
              code: 'ABCD-EFGH-JKMN-PQRS',
              expiresInSeconds: 600,
            }
          : { delivered: true },
      }),
    );
    mount('signal');
    fireEvent.click(
      await screen.findByRole('button', { name: 'Connect Signal' }),
    );
    const setup = await screen.findByTestId('signal-setup');
    expect(
      within(setup).getByRole('link', { name: /Open a chat with 1694/ }),
    ).toHaveAttribute('href', 'https://signal.me/#p/+15550001694');
    expect(within(setup).getByText('ABCD-EFGH-JKMN-PQRS')).toBeVisible();
    expect(within(setup).getByText(/\+15550001694/)).toBeVisible();
    fireEvent.click(within(setup).getByRole('button', { name: 'Copy code' }));
    expect(writeText).toHaveBeenCalledWith('ABCD-EFGH-JKMN-PQRS');
    expect(await within(setup).findByText('Code copied.')).toBeVisible();
    const [account, reach] = within(setup).getAllByRole('listitem');
    expect(account).toHaveAttribute('aria-current', 'step');

    // The code arrives on Signal; polling notices the link without any click.
    vi.mocked(axiosInstance.get).mockResolvedValue(status({ connected: true }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3500);
    });
    await waitFor(() =>
      expect(account).toHaveAttribute('data-step-state', 'done'),
    );
    expect(reach).toHaveAttribute('aria-current', 'step');
    expect(
      within(setup).queryByText('ABCD-EFGH-JKMN-PQRS'),
    ).not.toBeInTheDocument();
    fireEvent.click(
      within(setup).getByRole('button', { name: 'Send a test message' }),
    );
    await waitFor(() =>
      expect(within(setup).getAllByRole('listitem')[2]).toHaveTextContent(
        'Test delivered',
      ),
    );
    expect(axiosInstance.post).toHaveBeenLastCalledWith(
      '/voting-center/signal/test',
      identity,
    );
    await expectNoAxeViolations(setup);
    fireEvent.click(within(setup).getByRole('button', { name: 'Done' }));
    expect(screen.queryByTestId('signal-setup')).not.toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: 'Unlink Signal' }),
    ).toBeVisible();
  } finally {
    Reflect.deleteProperty(navigator, 'clipboard');
    vi.useRealTimers();
  }
});

test('a new Signal code clears the earlier copy confirmation', async () => {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn(() => Promise.resolve()) },
  });
  try {
    const codes = ['ABCD-EFGH-JKMN-PQRS', 'TVWX-YZ01-2345-6789'];
    vi.mocked(axiosInstance.post).mockImplementation(() =>
      Promise.resolve({
        data: {
          url: 'https://signal.me/#p/+15550001694',
          number: '+15550001694',
          code: codes.shift(),
          expiresInSeconds: 600,
        },
      }),
    );
    mount('signal');
    fireEvent.click(
      await screen.findByRole('button', { name: 'Connect Signal' }),
    );
    const setup = await screen.findByTestId('signal-setup');
    fireEvent.click(within(setup).getByRole('button', { name: 'Copy code' }));
    expect(await within(setup).findByText('Code copied.')).toBeVisible();
    fireEvent.click(within(setup).getByRole('button', { name: 'New code' }));
    const renewed = await screen.findByTestId('signal-setup');
    expect(
      await within(renewed).findByText('TVWX-YZ01-2345-6789'),
    ).toBeVisible();
    expect(within(renewed).queryByText('Code copied.')).not.toBeInTheDocument();
  } finally {
    Reflect.deleteProperty(navigator, 'clipboard');
  }
});

test.each([
  ['a link off signal.me', { url: 'https://evil.example/#p/+15550001694' }],
  ['a malformed code', { code: 'ABCD-EFGH-JKMN-PQRS<script>' }],
  ['a code outside the Crockford alphabet', { code: 'ABCD-EFGH-IJKL-MNOU' }],
  ['a malformed number', { number: '15550001694' }],
])('Signal refuses %s from the server', async (_, override) => {
  vi.mocked(axiosInstance.post).mockResolvedValue({
    data: {
      url: 'https://signal.me/#p/+15550001694',
      number: '+15550001694',
      code: 'ABCD-EFGH-JKMN-PQRS',
      expiresInSeconds: 600,
      ...override,
    },
  });
  mount('signal');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Connect Signal' }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'We could not update Signal delivery. Try again.',
  );
  expect(screen.queryByTestId('signal-setup')).not.toBeInTheDocument();
});

test('Discord relinking waits for new consent even though the old destination is connected', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    const connected = { connected: true, failed: 1 };
    vi.mocked(axiosInstance.get).mockResolvedValue(status(connected));
    vi.mocked(axiosInstance.post).mockResolvedValue({
      data: {
        url: 'https://discord.com/oauth2/authorize',
        expiresInSeconds: 600,
      },
    });
    mount('discord');
    const relink = await screen.findByRole('button', {
      name: 'Relink Discord',
    });
    vi.mocked(axiosInstance.get).mockResolvedValue(
      status({ ...connected, consentPending: true }),
    );
    fireEvent.click(relink);
    const setup = await screen.findByTestId('discord-setup');
    expect(
      within(setup).getByRole('link', { name: /Open Discord authorization/ }),
    ).toBeVisible();
    expect(
      within(setup).queryByRole('button', { name: 'Send a test message' }),
    ).toBeNull();
    vi.mocked(axiosInstance.get).mockResolvedValue(
      status({ ...connected, consentPending: false }),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3500);
    });
    expect(
      await within(setup).findByRole('button', { name: 'Send a test message' }),
    ).toBeVisible();
    expect(screen.queryByText('Waiting for you in Discord')).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

test('Discord setup discards untrusted links on a status-only recheck', async () => {
  vi.mocked(axiosInstance.get).mockResolvedValue(
    status({
      connected: true,
      invite: 'https://evil.example',
      install: 'https://discord.com/other',
    }),
  );
  mount('discord');
  fireEvent.click(await screen.findByRole('button', { name: 'Test delivery' }));
  expect(
    within(await screen.findByTestId('discord-setup')).queryAllByRole('link'),
  ).toHaveLength(0);
});

test('a connected Discord account can re-check delivery from the row', async () => {
  vi.mocked(axiosInstance.get).mockResolvedValue(
    status({
      connected: true,
      invite: 'https://discord.gg/example',
      install:
        'https://discord.com/oauth2/authorize?client_id=1&scope=bot&permissions=0&integration_type=0',
    }),
  );
  vi.mocked(axiosInstance.post).mockRejectedValue({
    isAxiosError: true,
    response: { status: 429 },
  });
  mount('discord');
  fireEvent.click(await screen.findByRole('button', { name: 'Test delivery' }));
  const setup = await screen.findByTestId('discord-setup');
  expect(within(setup).getAllByRole('listitem')[0]).toHaveAttribute(
    'data-step-state',
    'done',
  );
  fireEvent.click(
    within(setup).getByRole('button', { name: 'Send a test message' }),
  );
  expect(await within(setup).findByRole('alert')).toHaveTextContent(
    'Wait a few seconds',
  );
});

test('Discord refuses a consent or invite link on another host', async () => {
  for (const data of [
    { url: 'https://evil.example/oauth2/authorize', expiresInSeconds: 600 },
    {
      url: 'https://discord.com/oauth2/authorize',
      expiresInSeconds: 600,
      invite: 'https://evil.example/invite',
    },
    {
      url: 'https://discord.com/oauth2/authorize',
      expiresInSeconds: 600,
      install: 'https://evil.example/oauth2/authorize',
    },
  ]) {
    vi.mocked(axiosInstance.post).mockResolvedValue({ data });
    const view = mount('discord');
    fireEvent.click(
      await screen.findByRole('button', { name: 'Connect Discord' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'We could not update Discord delivery. Try again.',
    );
    expect(screen.queryByTestId('discord-setup')).not.toBeInTheDocument();
    view.unmount();
  }
});

const refusal = (code: number) => ({
  isAxiosError: true,
  response: { status: code },
});
async function enterAddress(value = 'ada@example.test') {
  mount('email');
  fireEvent.click(await screen.findByRole('button', { name: 'Connect email' }));
  const field = await screen.findByRole('textbox', { name: 'Email address' });
  fireEvent.input(field, { target: { value } });
  fireEvent.click(
    screen.getByRole('button', { name: 'Send confirmation link' }),
  );
}

test('email asks for an address, waits for its confirmation live, and proves delivery with a test', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    const address = 'ada@example.test';
    vi.mocked(axiosInstance.post).mockImplementation((url: string) =>
      Promise.resolve({
        data: url.endsWith('/link')
          ? { address, expiresInSeconds: 86400 }
          : { delivered: true },
      }),
    );
    await enterAddress(address);
    expect(await screen.findByText(/We sent a link to ada@/)).toBeVisible();
    expect(axiosInstance.post).toHaveBeenCalledExactlyOnceWith(
      '/voting-center/email/link',
      { ...identity, locale: 'en', address },
    );
    const setup = screen.getByTestId('email-setup');
    const [account, reach] = within(setup).getAllByRole('listitem');
    expect(account).toHaveAttribute('aria-current', 'step');
    expect(within(setup).queryByRole('link')).not.toBeInTheDocument();
    fireEvent.click(
      within(setup).getByRole('button', { name: 'Send a new link' }),
    );
    await waitFor(() => expect(axiosInstance.post).toHaveBeenCalledTimes(2));
    expect(axiosInstance.post).toHaveBeenLastCalledWith(
      '/voting-center/email/link',
      { ...identity, locale: 'en', address },
    );

    // The link is opened in the mailbox, maybe on a phone; polling notices it.
    vi.mocked(axiosInstance.get).mockResolvedValue(
      status({ connected: true, address }),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3500);
    });
    await waitFor(() =>
      expect(account).toHaveAttribute('data-step-state', 'done'),
    );
    expect(reach).toHaveAttribute('aria-current', 'step');
    fireEvent.click(
      within(setup).getByRole('button', { name: 'Send a test email' }),
    );
    await waitFor(() =>
      expect(within(setup).getAllByRole('listitem')[2]).toHaveTextContent(
        'Test sent.',
      ),
    );
    await expectNoAxeViolations(setup);
    fireEvent.click(within(setup).getByRole('button', { name: 'Done' }));
    expect(await screen.findByText(`Connected: ${address}`)).toBeVisible();
  } finally {
    vi.useRealTimers();
  }
});

test.each([
  [400, 'Enter a valid email address.'],
  [422, 'We cannot send mail to this address.'],
  [429, 'A link was sent recently'],
  [502, 'The confirmation email could not be sent.'],
  [401, 'Your governance session expired or changed.'],
])(
  'a refused address (%s) says why and keeps what was typed',
  async (code, text) => {
    vi.mocked(axiosInstance.post).mockRejectedValue(refusal(code));
    await enterAddress('typo@example.test');
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(screen.getByRole('textbox', { name: 'Email address' })).toHaveValue(
      'typo@example.test',
    );
  },
);

test('an unconfirmed address is checked rarely once its setup is closed', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    vi.mocked(axiosInstance.get).mockResolvedValue(
      status({ consentPending: true, pendingAddress: 'ada@example.test' }),
    );
    mount('email');
    await screen.findByText('Waiting for you to confirm ada@example.test');
    const before = vi.mocked(axiosInstance.get).mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
    });
    expect(axiosInstance.get).toHaveBeenCalledTimes(before);
    vi.mocked(axiosInstance.get).mockResolvedValue(
      status({ connected: true, address: 'ada@example.test' }),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(11_000);
    });
    expect(
      await screen.findByText('Connected: ada@example.test'),
    ).toBeVisible();
  } finally {
    vi.useRealTimers();
  }
});

test('an unconfirmed address survives a reload and can be corrected', async () => {
  vi.mocked(axiosInstance.get).mockResolvedValue(
    status({ consentPending: true, pendingAddress: 'typo@example.test' }),
  );
  mount('email');
  expect(
    await screen.findByText('Waiting for you to confirm typo@example.test'),
  ).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Connect email' }));
  expect(
    await screen.findByRole('textbox', { name: 'Email address' }),
  ).toHaveValue('typo@example.test');
});

test.each([
  ['bounced', /mail to your address came back/],
  ['complained', /reported as spam or unsubscribed/],
])(
  'an address that %s is explained, with a way to connect another',
  async (disabled, text) => {
    vi.mocked(axiosInstance.get).mockResolvedValue(status({ disabled }));
    mount('email');
    expect(await screen.findByText(text)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Connect email' })).toBeEnabled();
  },
);

test('a connected address can switch to a daily summary', async () => {
  const connected = { connected: true, address: 'ada@example.test' };
  vi.mocked(axiosInstance.get).mockResolvedValue(status(connected));
  mount('email');
  const choice = await screen.findByRole('combobox', {
    name: /How often to email/,
  });
  expect(choice).toHaveTextContent('Every alert');
  vi.mocked(axiosInstance.get).mockResolvedValue(
    status({ ...connected, daily: true }),
  );
  fireEvent.click(choice);
  fireEvent.click(await screen.findByRole('option', { name: 'Daily summary' }));
  await waitFor(() =>
    expect(axiosInstance.post).toHaveBeenCalledWith(
      '/notification-email/daily',
      { ...identity, daily: true },
    ),
  );
  expect(await screen.findByText(/One email a day at 09:00 UTC/)).toBeVisible();
});

test('a failed change of frequency goes back and says so', async () => {
  vi.mocked(axiosInstance.get).mockResolvedValue(
    status({ connected: true, address: 'ada@example.test' }),
  );
  vi.mocked(axiosInstance.post).mockRejectedValue(refusal(500));
  mount('email');
  const choice = await screen.findByRole('combobox', {
    name: /How often to email/,
  });
  fireEvent.click(choice);
  fireEvent.click(await screen.findByRole('option', { name: 'Daily summary' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'We could not update your email settings.',
  );
  expect(choice).toHaveTextContent('Every alert');
});
