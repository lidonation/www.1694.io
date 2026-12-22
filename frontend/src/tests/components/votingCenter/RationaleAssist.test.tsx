import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import {
  mergeAssistChecklist,
  RationaleAssist,
} from '@/components/votingCenter/RationaleAssist';
import type { ChecklistDraft } from '@/lib/votingCenter/constitutionChecklist.types';
import {
  getPreferencesSnapshot,
  updatePreferences,
} from '@/lib/preferences/store';
import en from '../../../../messages/en.json';

const api = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  delete: vi.fn(),
}));
vi.mock('@/services/axiosInstance', () => ({ default: api }));

const action = `${'a'.repeat(64)}#0`;
const keyHash = 'f'.repeat(64);
const connected = {
  available: true,
  providers: [
    {
      id: 'openrouter',
      connection: {
        provider: 'openrouter',
        keyHash,
        connectedAt: '2026-12-17T00:00:00Z',
      },
    },
  ],
};
const draftReply = {
  summary: 'Withdraws 1 ADA for tooling.',
  checklist: {
    'common.anchor': { mark: 'yes', comment: 'URL and hash present (II.6).' },
    'common.document': { mark: 'unsure', comment: 'Format not stated.' },
    'treasury-withdrawal.purpose': {
      mark: 'no',
      comment: 'No purpose (II.7).',
    },
  },
};

function show({
  checklist,
  role,
}: { checklist?: ChecklistDraft; role?: 'committee' } = {}) {
  const onSummary = vi.fn();
  const onChecklist = vi.fn();
  const { unmount } = render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <RationaleAssist
          scope={{ credential: 'drep1me', actionRef: action, network: 0, role }}
          actionType="treasury-withdrawal"
          checklist={checklist}
          onSummary={onSummary}
          onChecklist={onChecklist}
        />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return { onSummary, onChecklist, unmount };
}

beforeEach(() => {
  localStorage.clear();
  updatePreferences({ aiPanel: 'on' });
  api.get.mockReset().mockResolvedValue({ data: connected });
  api.post.mockReset();
  api.delete.mockReset().mockResolvedValue({});
});

test('offers to connect OpenRouter, says who pays, and checks the signed-in role', async () => {
  api.get.mockResolvedValue({
    data: {
      available: true,
      providers: [{ id: 'openrouter', connection: null }],
    },
  });
  show({ role: 'committee' });
  expect(
    await screen.findByRole('button', { name: 'Connect OpenRouter' }),
  ).toBeEnabled();
  expect(
    screen.getByText(/billed to your OpenRouter credits, not to 1694\.io/),
  ).toBeVisible();
  expect(screen.getByText(/Your draft is not/)).toBeVisible();
  expect(api.get).toHaveBeenCalledWith('/voting-center/ai/connections', {
    params: { role: 'committee', credential: 'drep1me' },
    signal: expect.any(AbortSignal),
  });
  expect(screen.queryByRole('button', { name: /Generate/ })).toBeNull();
});

test('starts collapsed under its title and remembers when the voter opens it', async () => {
  updatePreferences({ aiPanel: 'off' });
  show();
  const toggle = await screen.findByRole('button', { name: 'Draft with AI' });
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(await screen.findByText('OpenRouter connected.')).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Generate summary and checklist' }),
  ).toBeNull();
  fireEvent.click(toggle);
  expect(
    await screen.findByRole('button', {
      name: 'Generate summary and checklist',
    }),
  ).toBeVisible();
  expect(getPreferencesSnapshot().preferences.aiPanel).toBe('on');
  cleanup();
  show();
  expect(
    await screen.findByRole('button', {
      name: 'Generate summary and checklist',
    }),
  ).toBeVisible();
});

test('stays out of the way when the site has AI drafting turned off', async () => {
  api.get.mockResolvedValue({ data: { available: false, providers: [] } });
  show();
  await waitFor(() => expect(api.get).toHaveBeenCalled());
  await waitFor(() =>
    expect(screen.queryByRole('heading', { name: 'Draft with AI' })).toBeNull(),
  );
});

test('drafts with the checklist questions and their cited sections, fills only unanswered ones and offers the summary', async () => {
  api.post.mockResolvedValue({ data: draftReply });
  const { onSummary, onChecklist } = show({
    checklist: {
      version: 1,
      actionType: 'treasury-withdrawal',
      include: true,
      answers: {
        'common.document': { mark: null, comment: 'My own note' },
        'treasury-withdrawal.purpose': { mark: 'yes', comment: '' },
      },
    },
  });
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Generate summary and checklist',
    }),
  );
  expect(await screen.findByText('Withdraws 1 ADA for tooling.')).toBeVisible();
  const [url, body] = api.post.mock.calls[0];
  expect(url).toBe(
    `/voting-center/actions/${encodeURIComponent(action)}/rationale/assist`,
  );
  expect(body).toMatchObject({
    role: 'drep',
    credential: 'drep1me',
    provider: 'openrouter',
    locale: 'en',
    constitutionHash: expect.stringMatching(/^[a-f0-9]{64}$/),
  });
  expect(body.items).toContainEqual({
    id: 'common.anchor',
    question: en.votingCenter.checklist.questions['common-anchor'],
    sections: ['article-ii-section-6'],
  });
  expect(
    body.items.find(
      (item: { id: string }) => item.id === 'treasury-withdrawal.net-change',
    ).sections,
  ).toEqual(['article-ii-section-7', 'appendix-i-3']);

  expect(onChecklist).toHaveBeenCalledTimes(1);
  const next: ChecklistDraft = onChecklist.mock.calls[0][0];
  expect(next.include).toBe(true);
  expect(next.answers['common.anchor']).toEqual(
    draftReply.checklist['common.anchor'],
  );
  expect(next.answers['common.document']).toEqual({
    mark: null,
    comment: 'My own note',
  });
  expect(next.answers['treasury-withdrawal.purpose']).toEqual({
    mark: 'yes',
    comment: '',
  });
  expect(
    screen.getByText('1 unanswered checklist question was filled.'),
  ).toBeVisible();

  fireEvent.click(
    screen.getByRole('button', { name: 'Insert into rationale' }),
  );
  expect(onSummary).toHaveBeenCalledWith('Withdraws 1 ADA for tooling.');
  expect(
    screen.getByRole('button', { name: 'Insert into rationale' }),
  ).toBeDisabled();
  expect(
    screen.getByRole('link', { name: /Manage key on OpenRouter/ }),
  ).toHaveAttribute('href', `https://openrouter.ai/keys/${keyHash}`);
});

test.each([
  [{ status: 402, data: { code: 'ai_payment_required' } }, 'no credit left'],
  [
    {
      status: 402,
      data: { code: 'ai_payment_required', detail: 'Insufficient credits' },
    },
    'OpenRouter said: Insufficient credits',
  ],
  [{ status: 429, data: { code: 'ai_rate_limited' } }, 'OpenRouter is busy'],
  [
    { status: 409, data: { code: 'ai_unauthorized' } },
    'no longer accepts this key',
  ],
  [{ status: 502, data: { code: 'ai_invalid_reply' } }, 'Your text is intact'],
])(
  'explains a failed draft (%o) without touching the checklist',
  async (response, message) => {
    api.post.mockRejectedValue({ response });
    const { onChecklist, onSummary } = show();
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Generate summary and checklist',
      }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(onChecklist).not.toHaveBeenCalled();
    expect(onSummary).not.toHaveBeenCalled();
  },
);

test('merges a slow draft into the checklist as it is when the reply arrives', async () => {
  let resolve: (value: unknown) => void = () => {};
  api.post.mockReturnValue(new Promise((done) => (resolve = done)));
  const first = vi.fn();
  const latest = vi.fn();
  const props = {
    scope: { credential: 'drep1me', actionRef: action, network: 0 },
    actionType: 'treasury-withdrawal' as const,
    onSummary: vi.fn(),
  };
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const tree = (
    checklist: ChecklistDraft | undefined,
    onChecklist: typeof first,
  ) => (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <RationaleAssist
          {...props}
          checklist={checklist}
          onChecklist={onChecklist}
        />
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
  const { rerender } = render(tree(undefined, first));
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Generate summary and checklist',
    }),
  );
  const answered: ChecklistDraft = {
    version: 1,
    actionType: 'treasury-withdrawal',
    include: false,
    answers: { 'common.anchor': { mark: 'no', comment: 'Mine' } },
  };
  rerender(tree(answered, latest));
  resolve({ data: draftReply });
  expect(await screen.findByText('Withdraws 1 ADA for tooling.')).toBeVisible();
  expect(first).not.toHaveBeenCalled();
  const next: ChecklistDraft = latest.mock.calls[0][0];
  expect(next.answers['common.anchor']).toEqual({
    mark: 'no',
    comment: 'Mine',
  });
  expect(next.answers['common.document']).toEqual(
    draftReply.checklist['common.document'],
  );
});

test('does not save a late reply after leaving the draft', async () => {
  let resolve: (value: unknown) => void = () => {};
  api.post.mockReturnValue(
    new Promise((done) => {
      resolve = done;
    }),
  );
  const { unmount, onChecklist } = show();
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Generate summary and checklist',
    }),
  );
  expect(api.post).toHaveBeenCalled();
  unmount();
  await act(async () => {
    resolve({ data: draftReply });
  });
  expect(onChecklist).not.toHaveBeenCalled();
});

test('disconnects the key for this role', async () => {
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'Disconnect' }));
  await waitFor(() =>
    expect(api.delete).toHaveBeenCalledWith(
      '/voting-center/ai/openrouter/connection',
      { params: { role: 'drep', credential: 'drep1me' } },
    ),
  );
});

test('mergeAssistChecklist ignores questions outside the checklist version', () => {
  const { next, filled } = mergeAssistChecklist(
    { version: 1, actionType: 'info', include: false, answers: {} },
    {
      'common.anchor': { mark: 'no', comment: 'Missing.' },
      'treasury-withdrawal.purpose': { mark: 'yes', comment: 'Not this type.' },
    },
  );
  expect(filled).toBe(1);
  expect(Object.keys(next.answers)).toEqual(['common.anchor']);
});

test('searches model IDs and uses the selected model for the next assist', async () => {
  api.get.mockImplementation(async (url: string) => ({
    data: url.endsWith('/models')
      ? {
          defaultModel: 'anthropic/claude-sonnet-5.5',
          models: [
            { id: 'vendor/fast', name: 'Fast Writer' },
            { id: 'other/deep', name: 'Deep Writer' },
          ],
        }
      : connected,
  }));
  api.post.mockResolvedValue({ data: draftReply });
  const { unmount } = show();
  const picker = await screen.findByRole('combobox', {
    name: 'Drafting model',
  });
  expect(picker).toHaveValue('Site default — anthropic/claude-sonnet-5.5');
  fireEvent.click(picker);
  expect(picker).toHaveValue('');
  fireEvent.keyDown(picker, { key: 'Escape' });
  expect(picker).toHaveValue('Site default — anthropic/claude-sonnet-5.5');
  fireEvent.click(picker);
  fireEvent.change(picker, { target: { value: 'vendor/fast' } });
  const match = await screen.findByRole('option', { name: /Fast Writer/ });
  expect(screen.queryByRole('option', { name: /Deep Writer/ })).toBeNull();
  fireEvent.click(match);
  unmount();
  const other = show({ role: 'committee' });
  expect(
    await screen.findByRole('combobox', { name: 'Drafting model' }),
  ).toHaveValue('Site default — anthropic/claude-sonnet-5.5');
  other.unmount();
  const reopened = show();
  expect(
    await screen.findByRole('combobox', { name: 'Drafting model' }),
  ).toHaveValue('Fast Writer');
  fireEvent.click(screen.getByRole('button', { name: /Generate/ }));
  await waitFor(() =>
    expect(api.post).toHaveBeenCalledWith(
      expect.stringContaining('/rationale/assist'),
      expect.objectContaining({ model: 'vendor/fast' }),
      expect.anything(),
    ),
  );
  const savedPicker = screen.getByRole('combobox', { name: 'Drafting model' });
  await waitFor(() => expect(savedPicker).toBeEnabled());
  fireEvent.click(savedPicker);
  fireEvent.click(await screen.findByRole('option', { name: /Site default/ }));
  reopened.unmount();
  show();
  expect(
    await screen.findByRole('combobox', { name: 'Drafting model' }),
  ).toHaveValue('Site default — anthropic/claude-sonnet-5.5');
});

test('styles a billing failure with the danger text token', async () => {
  api.post.mockRejectedValue({
    response: { status: 402, data: { code: 'ai_payment_required' } },
  });
  show();
  fireEvent.click(await screen.findByRole('button', { name: /Generate/ }));
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent(/OpenRouter/);
  expect(alert).toHaveClass('text-status-danger');
});
