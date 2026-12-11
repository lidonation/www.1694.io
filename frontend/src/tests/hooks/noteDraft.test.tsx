import 'fake-indexeddb/auto';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { beforeEach, expect, test, vi } from 'vitest';
import { useNoteDraft } from '@/hooks/useNoteDraft';
import { emptyNote } from '@/lib/noteComposer.types';
import { setDraftOwner } from '@/lib/accountDrafts';
import { loadNoteDraft, saveNoteDraft } from '@/lib/noteDraft';
let id = 0;
const key = () => ({
  stakeAddress: 'stakeA',
  network: 0,
  drepId: `drep${++id}`,
  noteId: 'new',
});
beforeEach(() => setDraftOwner('stakeA', 0));
function Editor({
  drepId,
  noteId = 'new',
}: {
  drepId: string;
  noteId?: string;
}) {
  const form = useForm({ defaultValues: emptyNote });
  const draft = useNoteDraft({ drepId, noteId, form, seed: emptyNote });
  const [cleared, setCleared] = useState(false);
  return (
    <>
      <input
        aria-label="Title"
        {...form.register('postTitle')}
        disabled={!draft.ready}
      />
      <textarea aria-label="Text" {...form.register('postText')} />
      <output>{draft.restoredAt ? 'Restored' : draft.state}</output>
      <button onClick={() => void draft.discard()}>Discard</button>
      <button
        data-complete={cleared}
        onClick={async () => {
          await draft.clear();
          setCleared(true);
        }}
      >
        Success
      </button>
    </>
  );
}
/** Waits for the restored editor, then flushes passive effects so typing reaches its subscriptions. */
async function editorReady() {
  await waitFor(() =>
    expect(screen.getByLabelText('Title')).not.toBeDisabled(),
  );
  await act(async () => {
    await Promise.resolve();
  });
}
test('typing persists, remount restores, discard clears form and only its stored draft', async () => {
  const scope = key();
  const view = render(<Editor drepId={scope.drepId} />);
  await editorReady();
  fireEvent.change(screen.getByLabelText('Title'), {
    target: { value: 'My draft' },
  });
  fireEvent.change(screen.getByLabelText('Text'), {
    target: { value: 'Only on this device' },
  });
  await waitFor(() =>
    expect(screen.getByRole('status')).toHaveTextContent('saved'),
  );
  expect((await loadNoteDraft(scope))?.values.postText).toBe(
    'Only on this device',
  );
  view.unmount();
  render(<Editor drepId={scope.drepId} />);
  await screen.findByText('Restored');
  expect(screen.getByLabelText('Title')).toHaveValue('My draft');
  fireEvent.click(screen.getByText('Discard'));
  await waitFor(() => expect(screen.getByLabelText('Title')).toHaveValue(''));
  expect(await loadNoteDraft(scope)).toBeNull();
});
test('storage errors preserve text without claiming saved', async () => {
  const scope = key();
  const save = vi
    .spyOn(await import('@/lib/noteDraft'), 'saveNoteDraft')
    .mockResolvedValue(null);
  render(<Editor drepId={scope.drepId} />);
  await editorReady();
  fireEvent.change(screen.getByLabelText('Text'), {
    target: { value: 'Do not lose this' },
  });
  await screen.findByText('failed');
  expect(screen.getByLabelText('Text')).toHaveValue('Do not lose this');
  save.mockRestore();
});
test('edit draft uses its note, and a success retires queued writes', async () => {
  const scope = { ...key(), noteId: '7' };
  await saveNoteDraft(scope, { ...emptyNote, postText: 'Edit recovery' });
  render(<Editor drepId={scope.drepId} noteId="7" />);
  await screen.findByText('Restored');
  fireEvent.change(screen.getByLabelText('Text'), {
    target: { value: 'New edit' },
  });
  fireEvent.click(screen.getByText('Success'));
  await waitFor(() =>
    expect(screen.getByText('Success')).toHaveAttribute(
      'data-complete',
      'true',
    ),
  );
  expect(screen.getByRole('status')).toHaveTextContent('none');
  expect(await loadNoteDraft(scope)).toBeNull();
});
test('account change prevents writes from a still-mounted editor', async () => {
  const scope = key();
  render(<Editor drepId={scope.drepId} />);
  await editorReady();
  await act(async () => {
    fireEvent.change(screen.getByLabelText('Text'), {
      target: { value: 'Account A work' },
    });
  });
  await screen.findByText('saved');
  setDraftOwner('stakeB', 0);
  fireEvent.change(screen.getByLabelText('Text'), {
    target: { value: 'Account B must not overwrite A' },
  });
  setDraftOwner('stakeA', 0);
  expect((await loadNoteDraft(scope))?.values.postText).toBe('Account A work');
});
test('cleared site storage offers no stale cached draft on reopen', async () => {
  const scope = key();
  await saveNoteDraft(scope, { ...emptyNote, postText: 'Removed site data' });
  const { openDB } = await import('idb');
  const db = await openDB('profile-drafts');
  await db.delete('drafts', [1, 0, 'stakeA', scope.drepId, 'note', 'new']);
  render(<Editor drepId={scope.drepId} />);
  await editorReady();
  expect(screen.queryByText('Restored')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Text')).toHaveValue('');
});
test('discard after a successful save returns to that latest saved baseline', async () => {
  const scope = { ...key(), noteId: '7' };
  render(<Editor drepId={scope.drepId} noteId="7" />);
  await editorReady();
  fireEvent.change(screen.getByLabelText('Title'), {
    target: { value: 'Saved update' },
  });
  fireEvent.click(screen.getByText('Success'));
  await waitFor(() =>
    expect(screen.getByText('Success')).toHaveAttribute(
      'data-complete',
      'true',
    ),
  );
  expect(screen.getByRole('status')).toHaveTextContent('none');
  fireEvent.change(screen.getByLabelText('Title'), {
    target: { value: 'Later unsaved edit' },
  });
  await screen.findByText('saved');
  fireEvent.click(screen.getByText('Discard'));
  await waitFor(() =>
    expect(screen.getByLabelText('Title')).toHaveValue('Saved update'),
  );
  expect(await loadNoteDraft(scope)).toBeNull();
});
test('failed discard leaves the editor and stored draft intact', async () => {
  const scope = key();
  await saveNoteDraft(scope, { ...emptyNote, postText: 'Keep me' });
  const storage = await import('@/lib/noteDraft');
  const remove = vi.spyOn(storage, 'clearNoteDraft').mockResolvedValue(false);
  render(<Editor drepId={scope.drepId} />);
  await screen.findByText('Restored');
  fireEvent.click(screen.getByText('Discard'));
  await waitFor(() => expect(remove).toHaveBeenCalled());
  expect(screen.getByLabelText('Text')).toHaveValue('Keep me');
  expect((await loadNoteDraft(scope))?.values.postText).toBe('Keep me');
  remove.mockRestore();
});
