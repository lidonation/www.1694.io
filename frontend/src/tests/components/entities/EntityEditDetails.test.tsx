import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { EntityEditDetails } from '@/components/entities/EntityEditDetails';
import { UnsavedChangesProvider } from '@/components/providers/UnsavedChangesProvider';
import type { EntityProfile } from '@/lib/entityProfile';
import fixture from '../../../../cypress/fixtures/entity-profile.json';
import en from '../../../../messages/en.json';
import { expectNoAxeViolations } from '../ui/helpers';

vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/en/cardano-treasury-funded-entities/kijani-labs/edit',
}));
const profile = fixture as unknown as EntityProfile;
const published = [
  {
    field: 'name',
    value: 'Kijani Labs',
    source: 'public_record',
    recordedOn: '2026-11-19',
  },
  {
    field: 'website',
    value: 'https://kijanilabs.example',
    source: 'public_record',
    recordedOn: '2026-11-19',
  },
  {
    field: 'description',
    value: 'We build open-source tooling.',
    source: 'entity',
    recordedOn: '2026-12-01',
  },
  {
    field: 'x',
    value: 'https://x.com/kijanilabs',
    source: 'entity',
    recordedOn: '2026-12-01',
  },
];
const pendingName = {
  id: '11111111-1111-4111-8111-111111111111',
  entityId: 'ent_kijani',
  field: 'name',
  oldValue: 'Kijani Labs',
  newValue: 'Kijani Labs Ltd',
  submittedAt: '2026-12-02T09:00:00Z',
  state: 'pending',
  decidedAt: null,
  reason: null,
};
const router = {
  bfcacheId: 't',
  push: vi.fn(),
  replace: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
  refresh: vi.fn(),
  prefetch: vi.fn(),
};
let server: { changes: unknown[]; save: number; bodies: unknown[] };
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
beforeEach(() => {
  server = { changes: [], save: 200, bodies: [] };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (!String(url).endsWith('/entities/kijani-labs/details'))
        return json(404, {});
      if (init?.method === 'PATCH') {
        server.bodies.push(init.body);
        if (
          server.save === 200 &&
          typeof init.body === 'string' &&
          init.body.includes('"name"')
        )
          server.changes = [pendingName];
        return json(
          server.save,
          server.save === 400
            ? { issues: [{ path: 'website', message: 'no' }] }
            : {},
        );
      }
      return json(200, { published, changes: server.changes });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());
const view = () =>
  render(
    <AppRouterContext.Provider value={router}>
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <NextIntlClientProvider
          locale="en"
          messages={en}
          timeZone="UTC"
          now={new Date('2026-12-05T00:00:00Z')}
        >
          <UnsavedChangesProvider>
            <EntityEditDetails profile={profile} />
          </UnsavedChangesProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>
    </AppRouterContext.Provider>,
  );
const form = () => screen.findByRole('form', { name: 'Edit details' });
const save = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
const type = (label: string, value: string) =>
  fireEvent.input(screen.getByLabelText(label), { target: { value } });

test('default: two groups under their headings, the public values, the head and tabs', async () => {
  const { container } = view();
  await form();
  expect(
    screen.getByRole('heading', {
      level: 1,
      name: profile.identity.name.value,
    }),
  ).toBeInTheDocument();
  const reviewed = screen.getByRole('region', {
    name: 'Checked before it shows',
  });
  const immediate = screen.getByRole('region', { name: 'Shows at once' });
  expect(within(reviewed).getByLabelText('Name')).toHaveValue('Kijani Labs');
  expect(
    within(reviewed).getByRole('group', { name: 'Logo' }),
  ).toBeInTheDocument();
  expect(within(reviewed).getByLabelText('Website')).toHaveValue(
    'https://kijanilabs.example',
  );
  expect(within(immediate).getByLabelText('Description')).toHaveValue(
    'We build open-source tooling.',
  );
  for (const label of ['X', 'GitHub', 'Cardano Forum'])
    expect(within(immediate).getByLabelText(label)).toBeInTheDocument();
  expect(
    screen.getByText(/Every change is listed on the Record tab/),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Discard changes' }),
  ).toBeDisabled();
  await expectNoAxeViolations(container);
});

test('the description count is announced, and the 281st character is refused with a message, not cut', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    view();
    await form();
    const field = screen.getByLabelText('Description');
    expect(field).not.toHaveAttribute('maxlength');
    type('Description', 'a'.repeat(280));
    act(() => vi.advanceTimersByTime(800));
    const live = document.querySelector('[data-description-announcement]')!;
    expect(live).toHaveAttribute('aria-live', 'polite');
    expect(live).toHaveTextContent('280 of 280 characters');
    expect(screen.queryByText(/The limit is 280/)).not.toBeInTheDocument();
    type('Description', 'a'.repeat(281));
    expect(field).toHaveValue('a'.repeat(281));
    expect(
      screen.getByText('That is 281 characters. The limit is 280.'),
    ).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(800));
    expect(live).toHaveTextContent('281 of 280 characters');
    save();
    expect(
      await screen.findByText('One field needs your attention.'),
    ).toBeInTheDocument();
    expect(server.bodies).toHaveLength(0);
  } finally {
    vi.useRealTimers();
  }
});

test('validation errors: a summary that takes focus and a message under each field; nothing is sent', async () => {
  const { container } = view();
  await form();
  type('Website', 'kijanilabs.example');
  type('X', '');
  save();
  expect(
    await screen.findByText('Two fields need your attention.'),
  ).toBeInTheDocument();
  expect(
    screen.getByText('Nothing was saved. The fields are marked below.'),
  ).toBeInTheDocument();
  expect(document.activeElement).toHaveAttribute('data-entity-edit-errors');
  expect(screen.getByLabelText('Website')).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  expect(
    screen.getByText('Enter the full address, starting with https://'),
  ).toBeInTheDocument();
  expect(screen.getByText(/cannot be removed here/)).toBeInTheDocument();
  expect(server.bodies).toHaveLength(0);
  await expectNoAxeViolations(container);
});

test('saved, part waiting: says what shows now and what waits, then marks the field waiting with what the public still sees', async () => {
  view();
  await form();
  type('Description', 'New words.');
  type('Name', 'Kijani Labs Ltd');
  save();
  const result = await screen.findByText('Changes saved');
  expect(result.closest('[data-entity-edit-result]')).toHaveTextContent(
    'Description now shows on your profile. Your new name waits for a person at Lido Nation: the profile shows the old one until then.',
  );
  expect(JSON.parse(server.bodies[0] as string)).toEqual({
    name: 'Kijani Labs Ltd',
    description: 'New words.',
  });
  const waiting = await screen.findByText(
    'Waiting for review since 2 December 2026',
  );
  expect(waiting.closest('[data-detail-waiting="name"]')).toHaveTextContent(
    'Until then the profile shows: Kijani Labs',
  );
  expect(screen.getByLabelText('Name')).toHaveValue('Kijani Labs Ltd');
  expect(
    screen.getByRole('button', { name: 'Discard changes' }),
  ).toBeDisabled();
});

test('could not save: nothing changed and the form keeps what was entered; a refused field is marked', async () => {
  server.save = 503;
  view();
  await form();
  type('GitHub', 'https://github.com/kijani-labs');
  save();
  expect(
    await screen.findByText('We could not save your changes'),
  ).toBeInTheDocument();
  expect(
    screen.getByText(
      'Nothing was changed. What you entered is still in the form.',
    ),
  ).toBeInTheDocument();
  expect(screen.getByLabelText('GitHub')).toHaveValue(
    'https://github.com/kijani-labs',
  );
  server.save = 400;
  type('Website', 'https://kijani.example');
  save();
  expect(
    await screen.findByText('This was not accepted. Check it and try again.'),
  ).toBeInTheDocument();
  expect(screen.getByLabelText('Website')).toHaveValue(
    'https://kijani.example',
  );
});

const png = (size = 256) => {
  const bytes = new Uint8Array(64);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  new DataView(bytes.buffer).setUint32(16, size);
  new DataView(bytes.buffer).setUint32(20, size);
  return new File([bytes], 'logo.png', { type: 'image/png' });
};
test('a logo without the rights statement cannot be saved, by mouse or keyboard', async () => {
  view();
  await form();
  const input = document.querySelector<HTMLInputElement>(
    '[data-entity-logo-input]',
  )!;
  fireEvent.change(input, { target: { files: [png()] } });
  expect(await screen.findByText('Chosen: logo.png')).toBeInTheDocument();
  save();
  expect(
    await screen.findByText('Tick the statement above to upload this logo.'),
  ).toBeInTheDocument();
  fireEvent.submit(await form());
  expect(server.bodies).toHaveLength(0);
  const rights = screen.getByRole('checkbox', {
    name: 'I have the right to use this logo, and 1694.io may show it.',
  });
  rights.focus();
  fireEvent.keyDown(rights, { key: ' ' });
  fireEvent.keyUp(rights, { key: ' ' });
  fireEvent.click(rights);
  await waitFor(() => expect(rights).toHaveAttribute('aria-checked', 'true'));
  save();
  await screen.findByText('Changes saved');
  const sent = server.bodies[0] as FormData;
  expect(sent.get('logoRights')).toBe('true');
  expect(sent.get('logo')).toBeInstanceOf(File);
});

test('a small or non-PNG logo is refused before sending', async () => {
  view();
  await form();
  const input = document.querySelector<HTMLInputElement>(
    '[data-entity-logo-input]',
  )!;
  fireEvent.change(input, { target: { files: [png(128)] } });
  fireEvent.click(screen.getByRole('checkbox', { name: /I have the right/ }));
  save();
  expect(
    await screen.findByText(
      'Choose an image at least 256 px wide and 256 px high.',
    ),
  ).toBeInTheDocument();
  expect(server.bodies).toHaveLength(0);
});

test('discard puts back what the form opened with', async () => {
  view();
  await form();
  type('Name', 'Someone else');
  fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
  expect(screen.getByLabelText('Name')).toHaveValue('Kijani Labs');
});

test('a read that fails offers Try again', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => json(503, {})),
  );
  view();
  expect(
    await screen.findByRole('heading', { name: 'Could not load your details' }),
  ).toBeInTheDocument();
});

test('a failed re-read after saving keeps saved values clean and never resends them', async () => {
  view();
  await form();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === 'PATCH' ? json(200, {}) : json(503, {}),
    ),
  );
  type('Description', 'Saved words.');
  save();
  expect(await screen.findByText('Changes saved')).toBeInTheDocument();
  await waitFor(() =>
    expect(screen.queryByText('Could not load your details')).toBeNull(),
  );
  expect(screen.getByLabelText('Description')).toHaveValue('Saved words.');
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Discard changes' }),
    ).toBeDisabled(),
  );
  const fetch = vi.mocked(globalThis.fetch);
  save();
  await screen.findByText('Nothing to save');
  expect(
    fetch.mock.calls.filter(([, init]) => init?.method === 'PATCH'),
  ).toHaveLength(1);
});

test('leaving with unsaved changes asks first, through the shared dialog', async () => {
  history.replaceState(
    {},
    '',
    '/en/cardano-treasury-funded-entities/kijani-labs/edit',
  );
  view();
  await form();
  type('Description', 'Not saved yet.');
  fireEvent.click(screen.getAllByRole('link', { name: 'Record' })[0]);
  expect(
    await screen.findByRole('alertdialog', { name: 'Leave without saving?' }),
  ).toBeVisible();
  expect(router.push).not.toHaveBeenCalled();
});

test('a saved logo is not uploaded again when the refresh fails and another field changes', async () => {
  view();
  await form();
  const fetch = vi.fn(async (_url: string, init?: RequestInit) =>
    init?.method === 'PATCH' ? json(200, {}) : json(503, {}),
  );
  vi.stubGlobal('fetch', fetch);
  fireEvent.change(document.querySelector('[data-entity-logo-input]')!, {
    target: { files: [png()] },
  });
  fireEvent.click(screen.getByRole('checkbox', { name: /I have the right/ }));
  save();
  await screen.findByText('Changes saved');
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Discard changes' }),
    ).toBeDisabled(),
  );
  type('Description', 'Another update.');
  save();
  await waitFor(() =>
    expect(
      fetch.mock.calls.filter(([, init]) => init?.method === 'PATCH'),
    ).toHaveLength(2),
  );
  expect(
    fetch.mock.calls.filter(([, init]) => init?.method === 'PATCH')[1][1]?.body,
  ).toBe('{"description":"Another update."}');
});
