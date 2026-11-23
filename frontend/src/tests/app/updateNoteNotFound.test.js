import React from 'react';
import { render, screen } from '@testing-library/react';
import Page from '@/app/[locale]/dreps/workflow/notes/[noteid]/update/page';
import { useGetSingleNoteQuery } from '@/hooks/useGetSingleNoteQuery';
import { notFound } from 'next/navigation';
import { useWallet, useModals } from '@/context/globalContext';
jest.mock('@/hooks/useGetSingleNoteQuery', () => ({
  useGetSingleNoteQuery: jest.fn(),
}));
jest.mock('next/navigation', () => ({
  notFound: jest.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
}));
jest.mock('@/context/globalContext', () => ({
  ModalType: { WALLET_LIST: 'wallet', LOGIN: 'login' },
  useWallet: jest.fn(),
  useModals: jest.fn(),
}));
jest.mock('@/components/molecules/BreadCrumbs', () => () => <div />);
jest.mock('@/components/molecules/ViewDraftsButton', () => () => <div />);
jest.mock(
  '@/components/organisms/UpdateNoteForm',
  () =>
    ({ initialValues }) => <div>{initialValues.content}</div>,
);
const params = { status: 'fulfilled', value: { noteid: 1 }, then: () => {} };
beforeEach(() => {
  jest.clearAllMocks();
  useWallet.mockReturnValue({ wallet: { isConnected: true } });
  useModals.mockReturnValue({ openModal: jest.fn(), closeModal: jest.fn() });
});
afterEach(() => jest.restoreAllMocks());
it('does not cover a pending or unavailable note with a forced sign-in dialog', () => {
  useWallet.mockReturnValue({ wallet: { isConnected: false } });
  useGetSingleNoteQuery.mockReturnValue({ Note: undefined });
  render(<Page params={params} />);
  expect(useModals().openModal).not.toHaveBeenCalled();
});
it('uses the normal not-found boundary instead of leaving an empty editor on 404', () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  useGetSingleNoteQuery.mockReturnValue({ isNoteNotFound: true });
  expect(() => render(<Page params={params} />)).toThrow('NEXT_NOT_FOUND');
  expect(notFound).toHaveBeenCalled();
});
it('removes old editor values while the next reader loads', () => {
  useGetSingleNoteQuery.mockReturnValue({ Note: { content: 'owner-body' } });
  const { rerender } = render(<Page params={params} />);
  expect(screen.getByText('owner-body')).toBeInTheDocument();
  useGetSingleNoteQuery.mockReturnValue({ Note: undefined });
  rerender(<Page params={params} />);
  expect(screen.queryByText('owner-body')).not.toBeInTheDocument();
});

it('opens sign-in only for an available note and closes that dialog on unmount', () => {
  useWallet.mockReturnValue({ wallet: { isConnected: false } });
  useGetSingleNoteQuery.mockReturnValue({ Note: { content: 'public-body' } });
  const { unmount } = render(<Page params={params} />);
  expect(useModals().openModal).toHaveBeenCalledWith('login', {
    hideCloseButton: true,
  });
  unmount();
  expect(useModals().closeModal).toHaveBeenCalledWith('login');
});
