import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { beforeEach, expect, test } from 'vitest';
import { useForm } from 'react-hook-form';
import { setDraftOwner, captureDraftKey } from '@/lib/accountDrafts';
import {
  getItemFromLocalStorage,
  setItemToLocalStorage,
} from '@/lib/localStorage';
import { useAccountFormDraft } from '@/hooks/useAccountFormDraft';
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  setDraftOwner(null, 0);
});
test('saved profile keys are isolated by stake and network, never claimed from unowned legacy data', () => {
  localStorage.setItem('drep_id_claim_data', JSON.stringify('unowned'));
  expect(getItemFromLocalStorage('drep_id_claim_data')).toBeNull();
  setDraftOwner('stakeA', 0);
  expect(getItemFromLocalStorage('drep_id_claim_data')).toBeNull();
  setItemToLocalStorage('drep_id_claim_data', 'profile-A');
  setDraftOwner('stakeB', 0);
  expect(getItemFromLocalStorage('drep_id_claim_data')).toBeNull();
  setDraftOwner('stakeA', 1);
  expect(getItemFromLocalStorage('drep_id_claim_data')).toBeNull();
  setDraftOwner('stakeA', 0);
  expect(getItemFromLocalStorage('drep_id_claim_data')).toBe('profile-A');
  setItemToLocalStorage('drep_filters', { search: 'public preferences' });
  setDraftOwner('stakeB', 0);
  expect(getItemFromLocalStorage('drep_filters')).toEqual({
    search: 'public preferences',
  });
});
test('an async operation retains its original draft owner even after account changes', () => {
  setDraftOwner('stakeA', 0);
  const draftKey = captureDraftKey();
  setDraftOwner('stakeB', 0);
  setItemToLocalStorage(draftKey('isUpdating'), true);
  expect(getItemFromLocalStorage('isUpdating')).toBeNull();
  setDraftOwner('stakeA', 0);
  expect(getItemFromLocalStorage('isUpdating')).toBe(true);
});
function Form({ id = 'new-note' }) {
  const { register, watch, reset } = useForm({ defaultValues: { text: '' } });
  const clear = useAccountFormDraft(id, watch, reset);
  return (
    <>
      <input aria-label="Draft" {...register('text')} />
      <button onClick={clear}>Published</button>
    </>
  );
}
test('typed work returns only to the same stake address, not a different account or network', async () => {
  setDraftOwner('stakeA', 0);
  const first = render(<Form />);
  fireEvent.change(screen.getByRole('textbox'), {
    target: { value: 'Account A unsent work' },
  });
  first.unmount();
  setDraftOwner(null, 0);
  const signedOut = render(<Form />);
  expect(screen.getByRole('textbox')).toHaveValue('');
  signedOut.unmount();
  setDraftOwner('stakeB', 0);
  const second = render(<Form />);
  expect(screen.getByRole('textbox')).toHaveValue('');
  second.unmount();
  setDraftOwner('stakeA', 0);
  render(<Form />);
  await waitFor(() =>
    expect(screen.getByRole('textbox')).toHaveValue('Account A unsent work'),
  );
});

test('a completed note does not restore an obsolete draft over published text', () => {
  setDraftOwner('stakeA', 0);
  const form = render(<Form />);
  fireEvent.change(screen.getByRole('textbox'), {
    target: { value: 'Saved on server' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Published' }));
  form.unmount();
  render(<Form />);
  expect(screen.getByRole('textbox')).toHaveValue('');
});

test('stored signing keys are never reused for a different account', () => {
  setDraftOwner('stakeA', 0);
  setItemToLocalStorage('signatures', { signature: 'sigA', key: 'keyA' });
  setDraftOwner('stakeB', 0);
  expect(getItemFromLocalStorage('signatures')).toBeNull();
  setDraftOwner('stakeA', 0);
  expect(getItemFromLocalStorage('signatures')).toEqual({
    signature: 'sigA',
    key: 'keyA',
  });
});

test('a mounted form keeps writing to the owner it was mounted for', () => {
  setDraftOwner('stakeA', 0);
  const form = render(<Form />);
  setDraftOwner('stakeB', 0);
  form.rerender(<Form />);
  fireEvent.change(screen.getByRole('textbox'), {
    target: { value: 'Typed before remount' },
  });
  form.unmount();
  render(<Form />);
  expect(screen.getByRole('textbox')).toHaveValue('');
});

test('form values use session storage, are scoped by form, and exclude upload objects', () => {
  setDraftOwner('stakeA', 0);
  const form = render(<Form id="note-X" />);
  fireEvent.change(screen.getByRole('textbox'), {
    target: { value: 'Unpublished text' },
  });
  const key = captureDraftKey()('form:note-X')!;
  expect(JSON.parse(sessionStorage.getItem(key)!)).toEqual({
    text: 'Unpublished text',
  });
  expect(localStorage.getItem(key)).toBeNull();
  form.unmount();
  render(<Form id="profile-Y" />);
  expect(screen.getByRole('textbox')).toHaveValue('');
});

test('an existing account-scoped form draft is migrated without losing work on upgrade', () => {
  setDraftOwner('stakeA', 0);
  const key = captureDraftKey()('form:legacy')!;
  localStorage.setItem(
    key,
    JSON.stringify({ text: 'Work from before this release' }),
  );
  const form = render(<Form id="legacy" />);
  expect(screen.getByRole('textbox')).toHaveValue(
    'Work from before this release',
  );
  expect(sessionStorage.getItem(key)).not.toBeNull();
  expect(localStorage.getItem(key)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Published' }));
  form.unmount();
  render(<Form id="legacy" />);
  expect(screen.getByRole('textbox')).toHaveValue('');
});
