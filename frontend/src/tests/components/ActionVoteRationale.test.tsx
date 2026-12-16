import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, test, vi } from 'vitest';
import { ActionVoteRationale } from '@/components/governance/ActionVoteRationale';
import { expectNoAxeViolations, renderUi } from './ui/helpers';

const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/services/axiosInstance', () => ({ default: api }));
afterEach(() => vi.resetAllMocks());
const rationale = { url: 'https://example.com/vote.json', hash: 'anchor-hash' };
function view(hash: string | null = rationale.hash) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return renderUi(
    <QueryClientProvider client={client}>
      <ActionVoteRationale
        rationale={{ ...rationale, hash }}
        fileUrl={rationale.url}
      />
    </QueryClientProvider>,
  );
}

test('loads the selected anchor only when opened and shows actual author markdown', async () => {
  api.get.mockResolvedValue({
    data: { body: { comment: 'I support **community governance**.' } },
  });
  view();
  expect(api.get).not.toHaveBeenCalled();
  const trigger = screen.getByRole('button', { name: 'Read rationale' });
  trigger.focus();
  fireEvent.click(trigger);
  const dialog = screen.getByRole('dialog', { name: 'Rationale' });
  expect(
    await within(dialog).findByText('community governance'),
  ).toHaveProperty('tagName', 'STRONG');
  expect(api.get).toHaveBeenCalledWith(
    '/dreps/vote-rationale',
    expect.objectContaining({ params: rationale }),
  );
  expect(
    within(dialog)
      .getByText('community governance')
      .closest('[translate="no"]'),
  ).toBeInTheDocument();
  await expectNoAxeViolations(dialog);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  await waitFor(() => expect(trigger).toHaveFocus());
});

test('shows loading, failure, source fallback and retries without leaving the modal', async () => {
  let reject!: (reason: Error) => void;
  api.get.mockReturnValueOnce(
    new Promise((_, no) => {
      reject = no;
    }),
  );
  view();
  fireEvent.click(screen.getByRole('button', { name: 'Read rationale' }));
  expect(screen.getByRole('status')).toBeInTheDocument();
  await act(async () => reject(new Error('Unavailable')));
  const dialog = screen.getByRole('dialog');
  const source = await within(dialog).findByRole('link', {
    name: /open the rationale file/i,
  });
  expect(source).toHaveAttribute('href', rationale.url);
  api.get.mockResolvedValueOnce({
    data: { body: { comment: 'Recovered rationale' } },
  });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Try again' }));
  expect(
    await within(dialog).findByText('Recovered rationale'),
  ).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledTimes(2);
});

test('a missing hash keeps the source available without fetching unverifiable content', () => {
  view(null);
  fireEvent.click(screen.getByRole('button', { name: 'Read rationale' }));
  expect(
    within(screen.getByRole('dialog')).getByRole('link', {
      name: /open the rationale file/i,
    }),
  ).toHaveAttribute('href', rationale.url);
  expect(api.get).not.toHaveBeenCalled();
});

test('UI SDK agents discover and open the rationale control', async () => {
  const { createAgent } = await import('@ui-sdk/react/agent');
  const agent = createAgent();
  api.get.mockResolvedValue({
    data: { body: { comment: 'Agent-readable rationale' } },
  });
  view();
  expect(
    agent.snapshot().some((entry) => entry.label === 'Read rationale'),
  ).toBe(true);
  await act(async () => {
    await agent.act({ steps: [{ ref: 'Read rationale', action: 'press' }] });
  });
  expect(
    await within(screen.getByRole('dialog')).findByText(
      'Agent-readable rationale',
    ),
  ).toBeInTheDocument();
});

test('Escape dismisses the modal and returns focus to its invoker', async () => {
  api.get.mockResolvedValue({
    data: { body: { comment: 'Keyboard rationale' } },
  });
  view();
  const trigger = screen.getByRole('button', { name: 'Read rationale' });
  trigger.focus();
  fireEvent.click(trigger);
  await within(screen.getByRole('dialog')).findByText('Keyboard rationale');
  fireEvent.keyDown(document, { key: 'Escape' });
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  await waitFor(() => expect(trigger).toHaveFocus());
});
