import { render, screen, fireEvent } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import SingleNote from '@/components/dreps/notes/SingleNote';
const read = vi.hoisted(() =>
  vi.fn(() => ({ Note: undefined, isNoteLoading: false })),
);
vi.mock('@/hooks/useGetSingleNoteQuery', () => ({
  useGetSingleNoteQuery: read,
}));
vi.mock('@/context/globalContext', () => ({
  ModalType: {},
  useModals: () => ({ openModal: vi.fn() }),
}));
vi.mock('@/components/formatting/Values', () => ({ DateValue: () => null }));
vi.mock('@/components/atoms/MarkdownEditor', () => ({ default: () => null }));
vi.mock('@/components/atoms/UserMarkdown', () => ({
  default: ({ source }: { source: string }) => <p>{source}</p>,
}));
vi.mock('@/components/dreps/notes/SingleNoteResponses', () => ({
  default: () => <p>Response panel</p>,
}));
afterEach(() => vi.useRealTimers());
test('shows compact summary counts and fetches the thread only when opened', () => {
  vi.useFakeTimers();
  render(
    <SingleNote
      note={{
        note_id: 1,
        note_title: 'Public',
        note_content: 'Excerpt',
        responseCount: 42,
        reactions: [{ type: 'like', count: 100000, mine: true }],
      }}
      currentVoter="owner"
      isConnected={true}
    />,
  );
  expect(screen.getByText('100000')).toBeVisible();
  expect(read).toHaveBeenLastCalledWith(1, false);
  fireEvent.click(screen.getByRole('button', { name: 'View Responses (42)' }));
  expect(read).toHaveBeenLastCalledWith(1, true);
  expect(screen.getByText('Response panel')).toBeVisible();
});
