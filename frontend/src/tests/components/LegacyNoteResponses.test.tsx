import { act, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, test, vi } from 'vitest';
import SingleNote from '@/components/dreps/notes/SingleNote';
import { getSingleNote } from '@/services/requests/getSingleNote';

vi.mock('@/services/requests/getSingleNote', () => ({
  getSingleNote: vi.fn(),
}));
vi.mock('@/context/globalContext', () => ({
  ModalType: {},
  useModals: () => ({ openModal: vi.fn() }),
}));
vi.mock('@/components/formatting/Values', () => ({ DateValue: () => null }));
vi.mock('@/components/atoms/MarkdownEditor', () => ({ default: () => null }));
vi.mock('@/components/atoms/UserMarkdown', () => ({
  default: ({ source }: { source: string }) => (
    <div data-testid="markdown">{source}</div>
  ),
}));
vi.mock('@/components/dreps/notes/SingleNoteResponses', () => ({
  default: ({ comments }: { comments: { id: number }[] }) => (
    <p>{`Loaded responses: ${comments.length}`}</p>
  ),
}));
afterEach(() => vi.useRealTimers());

test('keeps a slow on-demand thread once it arrives', async () => {
  vi.useFakeTimers();
  vi.mocked(getSingleNote).mockImplementation(
    () =>
      new Promise((resolve) =>
        setTimeout(
          () => resolve({ editedAt: null, comments: [{ id: 7 }, { id: 8 }] }),
          500,
        ),
      ),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <SingleNote
        note={{
          note_id: 1,
          note_title: 'Public',
          note_content: 'Excerpt',
          responseCount: 2,
          reactions: [],
        }}
        currentVoter="owner"
        isConnected={true}
      />
    </QueryClientProvider>,
  );
  expect(getSingleNote).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'View Responses (2)' }));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1000);
  });
  expect(getSingleNote).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Loaded responses: 2')).toBeVisible();
});

test('renders the summary excerpt as plain text, not Markdown', () => {
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <SingleNote
        note={{
          note_id: 2,
          note_title: 'Literal',
          note_content: '# not a heading *not emphasis*',
          responseCount: 0,
          reactions: [],
        }}
        currentVoter="owner"
        isConnected={true}
      />
    </QueryClientProvider>,
  );
  expect(screen.getByText('# not a heading *not emphasis*')).toBeVisible();
  expect(screen.queryByTestId('markdown')).toBeNull();
});
