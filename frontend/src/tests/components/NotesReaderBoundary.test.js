import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import NotesPage from '@/components/dreps/notes/NotesPage';
import { useAuth } from '@/context/authContext';
import { useGetNotesQuery } from '@/hooks/useGetNotesQuery';
jest.mock('@/context/authContext', () => ({ useAuth: jest.fn() }));
jest.mock('@/context/globalContext', () => ({
  useWallet: () => ({ wallet: {} }),
}));
jest.mock('@/hooks/useGetNotesQuery', () => ({ useGetNotesQuery: jest.fn() }));
jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace: jest.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
jest.mock('react-easy-infinite-scroll-hook', () => () => null);
jest.mock('@/components/dreps/notes/NotesPageHeader', () => () => <div />);
jest.mock('@/components/dreps/notes/SingleNote', () => ({ note }) => (
  <div>{note.note_content}</div>
));
it('clears accumulated feed content immediately when the signed-in reader changes', async () => {
  useAuth.mockReturnValue({
    isAuthenticated: true,
    accountInfo: { stakeKeyBech32: 'owner' },
  });
  useGetNotesQuery.mockReturnValue({
    Notes: [{ note_id: 1, note_content: 'owner-only-body' }],
  });
  const { rerender } = render(<NotesPage />);
  await screen.findByText('owner-only-body');
  useAuth.mockReturnValue({ isAuthenticated: false, accountInfo: null });
  useGetNotesQuery.mockReturnValue({ Notes: undefined, isNotesLoading: true });
  rerender(<NotesPage />);
  expect(screen.queryByText('owner-only-body')).not.toBeInTheDocument();
  useAuth.mockReturnValue({
    isAuthenticated: true,
    accountInfo: { stakeKeyBech32: 'different' },
  });
  useGetNotesQuery.mockReturnValue({
    Notes: [{ note_id: 2, note_content: 'public-body' }],
  });
  rerender(<NotesPage />);
  await waitFor(() =>
    expect(screen.getByText('public-body')).toBeInTheDocument(),
  );
  expect(screen.queryByText('owner-only-body')).not.toBeInTheDocument();
});
