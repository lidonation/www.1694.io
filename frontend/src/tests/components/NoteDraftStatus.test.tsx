import Link from 'next/link';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import { createAgent } from '@ui-sdk/react/agent';
import { NoteDraftStatus } from '@/components/dreps/notes/NoteDraftStatus';
import { UnsavedChangesProvider } from '@/components/providers/UnsavedChangesProvider';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import messages from '../../../messages/en.json';
import text from '../../../messages/note-draft.en.json';
import { setNoteDraftRecovery } from '@/lib/noteDraftRecovery';
import { SessionEndedNotice } from '@/components/organisms/SessionEndedNotice';
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/en/dreps/workflow/notes/new',
}));
beforeEach(() => setNoteDraftRecovery(null));
function wrap(child: React.ReactNode) {
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      {child}
    </NextIntlClientProvider>,
  );
}
for (const edit of [false, true])
  test(`status and restored timestamp carry all privacy warnings (${edit})`, () => {
    const discard = vi.fn(async () => {});
    wrap(
      <NoteDraftStatus
        edit={edit}
        state="saved"
        restoredAt={Date.UTC(2026, 6, 7, 14, 2)}
        onDiscard={discard}
      />,
    );
    expect(screen.getByText(edit ? text.editDraft : text.draft)).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('Draft restored.');
    expect(screen.getByRole('status')).toHaveTextContent('14:02 UTC');
    expect(screen.getByRole('status')).not.toHaveTextContent('Unknown epoch');
    expect(screen.getByRole('status')).toHaveTextContent(
      edit ? 'The published note has not changed.' : 'nobody else can see it.',
    );
    const agent = createAgent();
    expect(agent.snapshot().some((x) => x.label === text.discard)).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: text.discard }));
    expect(discard).toHaveBeenCalledOnce();
  });
function Editor({ saved, edit = false }: { saved: boolean; edit?: boolean }) {
  useUnsavedChanges({
    dirty: true,
    noteDraft: () => ({ edit, saved, copy: () => 'My unsent text' }),
  });
  return <Link href="/en/learn">Leave editor</Link>;
}
for (const edit of [false, true])
  test(`leave warns about unpublished/unsaved work and only promises storage after success (${edit})`, async () => {
    wrap(
      <UnsavedChangesProvider>
        <Editor saved edit={edit} />
      </UnsavedChangesProvider>,
    );
    fireEvent.click(screen.getByText('Leave editor'));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveAccessibleName(
      edit ? text.editLeaveTitle : text.leaveTitle,
    );
    expect(dialog).toHaveTextContent(
      edit ? text.editLeaveSaved : text.leaveSaved,
    );
    fireEvent.click(
      screen.getByRole('button', {
        name: edit ? text.keepEditing : text.keepWriting,
      }),
    );
    await waitFor(() => expect(dialog).not.toBeVisible());
  });
test('failed storage offers clipboard plus selectable fallback and never promises recovery', async () => {
  wrap(
    <UnsavedChangesProvider>
      <Editor saved={false} />
    </UnsavedChangesProvider>,
  );
  fireEvent.click(screen.getByText('Leave editor'));
  const dialog = await screen.findByRole('alertdialog');
  expect(dialog).toHaveTextContent(text.leaveLost);
  expect(dialog).not.toHaveTextContent(text.leaveSaved);
  fireEvent.click(screen.getByRole('button', { name: text.copy }));
  expect(
    await screen.findByRole('textbox', { name: text.copyLabel }),
  ).toHaveValue('My unsent text');
});
test('ended note session explains recovery, sharing and unfinished attachments', () => {
  setNoteDraftRecovery({ edit: false, saved: true });
  const signIn = vi.fn();
  wrap(<SessionEndedNotice onSignIn={signIn} onDismiss={vi.fn()} />);
  expect(screen.getByRole('dialog')).toHaveTextContent(text.session);
  fireEvent.click(screen.getByRole('button', { name: text.signIn }));
  expect(signIn).toHaveBeenCalledOnce();
  expect(screen.getByRole('button', { name: text.close })).toBeVisible();
});
