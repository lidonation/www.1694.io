import { render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { NoteEditedDate } from '@/components/dreps/notes/NoteEditedDate';
vi.mock('@/components/formatting/Values', () => ({
  DateValue: ({ value }: { value: string }) => (
    <time dateTime={value}>{value}</time>
  ),
}));
test('readers see an edited date only after a real edit', () => {
  const view = render(<NoteEditedDate editedAt={null} />);
  expect(screen.queryByText(/Edited/)).not.toBeInTheDocument();
  view.rerender(<NoteEditedDate editedAt="2026-12-01T10:00:00Z" />);
  expect(screen.getByText(/Edited/)).toBeVisible();
  expect(screen.getByText('2026-12-01T10:00:00Z')).toHaveAttribute(
    'dateTime',
    '2026-12-01T10:00:00Z',
  );
});
