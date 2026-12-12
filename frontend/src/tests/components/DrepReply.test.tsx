import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import { beforeEach, expect, test, vi } from 'vitest';
import { DrepReply } from '@/components/votingCenter/DrepReply';
import { DelegatorRecord } from '@/components/votingCenter/DelegatorRecord';
import en from '../../../messages/en.json';
import { expectNoAxeViolations } from './ui/helpers';

const api = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
}));
vi.mock('@/services/axiosInstance', () => ({ default: api }));
const action = `${'a'.repeat(64)}#0`;
const credential = 'drep1fixture';
const reply = {
  id: '9580f6a4-4d61-4d62-a570-90de409cfe7c',
  text: 'My reasons',
};
const url = `/voting-center/actions/${encodeURIComponent(action)}/reply`;
const signals = {
  count: 10,
  yes: 7,
  no: 3,
  abstain: 0,
  lead: 'yes',
  tooClose: false,
} as const;

function renderPage(view: ReactElement) {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        {view}
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  api.get.mockResolvedValue({ data: { reply: null } });
});

test('offers a reply to a differing vote and enforces the 500-character boundary', async () => {
  api.post
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ data: { ...reply, text: 'a'.repeat(500) } });
  renderPage(
    <DrepReply
      action={action}
      credential={credential}
      vote="no"
      signals={signals}
    />,
  );
  expect(await screen.findByText(/Your vote differs/)).toBeInTheDocument();
  fireEvent.click(
    await screen.findByRole('button', { name: 'Reply to your delegators' }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Reply to your delegators',
  });
  const field = within(dialog).getByRole('textbox', { name: 'Your reply' });
  expect(field).toHaveAttribute('maxlength', '500');
  fireEvent.input(field, { target: { value: 'a'.repeat(501) } });
  const post = within(dialog).getByRole('button', { name: 'Post reply' });
  fireEvent.click(post);
  expect(api.post).not.toHaveBeenCalled();
  expect(
    within(dialog).getByText('Keep your reply to 500 characters.'),
  ).toBeInTheDocument();
  fireEvent.input(field, { target: { value: 'a'.repeat(500) } });
  expect(within(dialog).getByText(/500 \/ 500 characters/)).toBeInTheDocument();
  await expectNoAxeViolations(dialog);
  fireEvent.click(post);
  expect(await within(dialog).findByRole('alert')).toHaveTextContent(
    'Could not post the reply',
  );
  expect(field).toHaveValue('a'.repeat(500));
  fireEvent.click(post);
  expect(await screen.findByText('Reply posted.')).toBeInTheDocument();
  expect(api.post).toHaveBeenLastCalledWith(
    url,
    { text: 'a'.repeat(500) },
    expect.objectContaining({
      headers: { 'X-Governance-Credential': credential },
    }),
  );
});

test('an aligned vote can reply without the differing-vote prompt', async () => {
  renderPage(
    <DrepReply
      action={action}
      credential={credential}
      vote="yes"
      signals={signals}
    />,
  );
  expect(
    await screen.findByRole('button', { name: 'Reply to your delegators' }),
  ).toBeInTheDocument();
  expect(screen.queryByText(/Your vote differs/)).not.toBeInTheDocument();
});

test('renders nothing on a closed action without a reply or vote', async () => {
  const { container } = renderPage(
    <DrepReply action={action} credential={credential} />,
  );
  await vi.waitFor(() => expect(api.get).toHaveBeenCalled());
  await vi.waitFor(() => expect(container).toBeEmptyDOMElement());
  expect(screen.queryByText('Reply to delegators')).not.toBeInTheDocument();
});

test('edits by reply ID and requires confirmation before removal', async () => {
  api.get.mockResolvedValue({ data: { reply } });
  api.patch.mockResolvedValue({ data: { ...reply, text: 'New reasons' } });
  api.delete.mockResolvedValue({ status: 204 });
  renderPage(<DrepReply action={action} credential={credential} />);
  expect(await screen.findByText(reply.text)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Edit reply' }));
  fireEvent.input(await screen.findByRole('textbox', { name: 'Your reply' }), {
    target: { value: 'New reasons' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save reply' }));
  expect(await screen.findByText('Reply updated.')).toBeInTheDocument();
  expect(
    screen.getByText('New reasons', { selector: 'p' }),
  ).toBeInTheDocument();
  expect(api.patch).toHaveBeenCalledWith(
    `${url}/${reply.id}`,
    { text: 'New reasons' },
    expect.anything(),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Remove reply' }));
  expect(api.delete).not.toHaveBeenCalled();
  const dialog = await screen.findByRole('dialog', { name: 'Remove reply' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Remove reply' }));
  expect(await screen.findByText('Reply removed.')).toBeInTheDocument();
  expect(screen.queryByText('New reasons')).not.toBeInTheDocument();
});

test('shows reply text as plain text in a signed-in delegator’s action record', async () => {
  api.get.mockImplementation((path) =>
    path === '/auth/governance/session'
      ? Promise.resolve({
          data: {
            role: 'delegator',
            credential: 'stake_test1fixture',
            delegatedTo: credential,
          },
        })
      : Promise.resolve({
          data: {
            replies: [
              { ...reply, action, title: 'Action title', text: '<img src=x>' },
            ],
            hasMore: false,
          },
        }),
  );
  const view = renderPage(<DelegatorRecord />);
  expect(
    await screen.findByRole('link', { name: 'Action title' }),
  ).toBeInTheDocument();
  expect(screen.getByText('<img src=x>')).toBeInTheDocument();
  expect(view.container.querySelector('img[src="x"]')).toBeNull();
  expect(api.get).toHaveBeenCalledWith(
    '/voting-center/record/replies',
    expect.objectContaining({
      headers: { 'X-Governance-Credential': 'stake_test1fixture' },
    }),
  );
});

test('does not request replies without a delegator session', async () => {
  api.get.mockResolvedValue({ data: { role: 'drep', credential } });
  renderPage(<DelegatorRecord />);
  expect(
    await screen.findByText(/available in a delegator session/),
  ).toBeInTheDocument();
  expect(api.get.mock.calls.map(([path]) => path)).toEqual([
    '/auth/governance/session',
  ]);
});
