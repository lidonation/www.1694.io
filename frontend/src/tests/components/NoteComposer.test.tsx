import 'fake-indexeddb/auto';
import { AuthMethod } from '../../../types/auth';
import { loadNoteDraft, clearNoteDraft, saveNoteDraft } from '@/lib/noteDraft';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { beforeAll, beforeEach, afterEach, expect, test, vi } from 'vitest';
import { createAgent } from '@ui-sdk/react/agent';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import NewNoteForm from '@/components/organisms/NewNoteForm';
import { NotePublishBanner } from '@/components/dreps/notes/NotePublishBanner';
import { UnsavedChangesProvider } from '@/components/providers/UnsavedChangesProvider';
import { setDraftOwner, captureDraftKey } from '@/lib/accountDrafts';
import { keepNotePublishReceipt } from '@/lib/notePublishReceipt';
const composer = messages.noteComposer;

const state = vi.hoisted(() => ({
  wide: false,
  authenticated: true,
  checking: false,
  ownership: 'owner-claimed',
  target: 'drep',
  submit: vi.fn(),
  push: vi.fn(),
  post: vi.fn(),
  success: vi.fn(),
  signIn: vi.fn(),
  retry: vi.fn(),
  formatted: false,
}));
vi.mock('@/components/editor/loadRichTextEditor', () => ({
  loadRichTextEditor: () =>
    state.formatted
      ? import('@/components/editor/RichTextEditor')
      : new Promise(() => {}),
}));
vi.mock('@/hooks/useWideLayout', () => ({ useWideLayout: () => state.wide }));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    isAuthenticated: state.authenticated,
    isAuthenticating: state.checking,
    accountInfo: {
      stakeKeyBech32: 'stake',
      addressBech32: 'addr',
      dRepInfo: { dRepIdBech32: 'drep' },
    },
    requestSignIn: state.signIn,
    logout: vi.fn(async () => {}),
  }),
}));
vi.mock('@/context/accountMenuContext', () => ({
  useAccountMenu: () => ({ profileId: 'drep' }),
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({ wallet: { dRepIdBech32: 'drep' } }),
}));
vi.mock('@/hooks/useProfileOwnership', () => ({
  useProfileOwnership: () => ({ state: state.ownership, retry: state.retry }),
}));
vi.mock('@/hooks/usePostNewNoteMutation', () => ({
  usePostNewNoteMutation: () => ({ mutateAsync: state.submit }),
}));
vi.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({ addSuccessAlert: state.success }),
}));
vi.mock('@/services/axiosInstance', () => ({
  default: { post: (...args: unknown[]) => state.post(...args) },
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useSearchParams: () => new URLSearchParams({ drep: state.target }),
  usePathname: () => '/en/dreps/workflow/notes/new',
}));
vi.mock('@/navigation', () => ({
  useRouter: () => ({ push: state.push }),
  Link: ({ href, children, ...props }: React.ComponentProps<'a'>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
async function mount() {
  const view = render(
    <NextIntlClientProvider
      locale="en"
      messages={{ ...messages, noteComposer: composer }}
    >
      <UnsavedChangesProvider>
        <NewNoteForm />
      </UnsavedChangesProvider>
    </NextIntlClientProvider>,
  );
  if (
    state.authenticated &&
    state.ownership === 'owner-claimed' &&
    !state.checking
  )
    await waitFor(() =>
      expect(document.querySelector('form')).toHaveAttribute(
        'data-draft-ready',
        'true',
      ),
    );
  return view;
}
const draftScope = (drepId = state.target) => ({
  stakeAddress: 'stake',
  network: 0,
  drepId,
  noteId: 'new',
});
function fill() {
  fireEvent.change(screen.getByLabelText('Title'), {
    target: { value: 'Useful title' },
  });
  fireEvent.input(screen.getByRole('textbox', { name: 'Note' }), {
    target: { value: 'A useful note body' },
  });
}
function publish() {
  fireEvent.submit(screen.getByRole('form', { name: 'Write a note' }));
}
const uploadInput = () => document.querySelector('input[type=file]')!;
const receipt = {
  id: 8,
  publicId: '11111111-1111-4111-8111-111111111111',
  name: 'minutes.pdf',
  mediaType: 'application/pdf',
  sizeBytes: 12,
  url: '/attachments/files/11111111-1111-4111-8111-111111111111',
};
// Load the real editor up front, so a slow first import is not counted against
// the one-second wait for its toolbar.
beforeAll(async () => {
  await import('@/components/editor/RichTextEditor');
}, 30_000);
beforeEach(async () => {
  vi.clearAllMocks();
  state.wide = false;
  state.formatted = false;
  state.authenticated = true;
  state.checking = false;
  state.ownership = 'owner-claimed';
  state.target = 'drep';
  sessionStorage.clear();
  localStorage.clear();
  setDraftOwner('stake', 0);
  await clearNoteDraft(draftScope('drep'));
  await clearNoteDraft(draftScope('another-profile'));
  state.submit.mockResolvedValue({ noteAdded: 73 });
  state.post.mockResolvedValue({ data: receipt });
});
afterEach(() => vi.useRealTimers());

test('new note starts on Everyone, full sharing sentences are accessible, and device line is above actions before typing', async () => {
  await mount();
  expect(
    screen.getByRole('radio', { name: /Everyone — Anyone, signed in or not/ }),
  ).toBeChecked();
  expect(
    screen.getByRole('radio', {
      name: /Delegators only — Wallets that delegate/,
    }),
  ).not.toBeChecked();
  expect(
    screen.getByRole('radio', { name: /Only me — A private draft/ }),
  ).not.toBeChecked();
  expect(screen.getByText(composer.draft)).toBeVisible();
  expect(
    screen
      .getByText(composer.draft)
      .compareDocumentPosition(
        screen.getByRole('button', { name: 'Publish note' }),
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});
test('empty title, four body characters and large PDF produce a focused linked three-error summary', async () => {
  await mount();
  fireEvent.input(screen.getByRole('textbox', { name: 'Note' }), {
    target: { value: 'Four' },
  });
  fireEvent.change(uploadInput(), {
    target: {
      files: [
        {
          name: 'scan-of-minutes.pdf',
          size: 14_200_000,
          type: 'application/pdf',
        },
      ],
    },
  });
  await screen.findByText(/file is 14.2 MB/);
  publish();
  const heading = await screen.findByRole('heading', {
    name: 'Three things to fix before you can publish',
  });
  const summary = heading.parentElement!;
  expect(summary).toHaveFocus();
  expect(within(summary).getAllByRole('link')).toHaveLength(3);
  fireEvent.click(within(summary).getByRole('link', { name: /Write a title/ }));
  await waitFor(() => expect(screen.getByLabelText('Title')).toHaveFocus());
  expect(state.submit).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Title'), {
    target: { value: 'Valid title' },
  });
  fireEvent.blur(screen.getByLabelText('Title'));
  expect(screen.queryByText(composer.titleError)).not.toBeInTheDocument();
});
test.each(['image/svg+xml', 'video/quicktime'])(
  'refuses %s without touching the rest of the form',
  async (type) => {
    await mount();
    fill();
    fireEvent.change(uploadInput(), {
      target: { files: [new File(['bad'], 'bad.file', { type })] },
    });
    await screen.findByText(/This kind of file is not accepted/);
    expect(state.post).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Title')).toHaveValue('Useful title');
    expect(screen.getByRole('textbox', { name: 'Note' })).toHaveValue(
      'A useful note body',
    );
  },
);
test('GIF uploads as a row, not Markdown, and its ID is submitted without caller identity', async () => {
  state.post.mockResolvedValue({
    data: { ...receipt, name: 'test.gif', mediaType: 'image/gif' },
  });
  await mount();
  fill();
  fireEvent.change(uploadInput(), {
    target: { files: [new File(['gif'], 'test.gif', { type: 'image/gif' })] },
  });
  await screen.findByText('test.gif');
  publish();
  await waitFor(() =>
    expect(state.push).toHaveBeenCalledWith('/dreps/drep/notes/73'),
  );
  const note = state.submit.mock.calls[0][0].note;
  expect(note.attachments).toEqual([8]);
  expect(note.content).toBe('A useful note body');
  expect(note.tag).toEqual([]);
  expect(note).not.toHaveProperty('stake_addr');
  expect(note).not.toHaveProperty('drep');
  expect(note.idempotencyKey).toEqual(expect.any(String));
});
test('upload progress blocks publishing, cancellation aborts and allows publishing without it explicitly', async () => {
  state.post.mockImplementation((_url, _body, config) => {
    config.onUploadProgress({ loaded: 5, total: 10 });
    return new Promise(() => {});
  });
  await mount();
  fill();
  fireEvent.change(uploadInput(), {
    target: { files: [new File(['gif'], 'test.gif', { type: 'image/gif' })] },
  });
  expect(await screen.findByText('Attaching test.gif: 50%')).toBeVisible();
  publish();
  expect(state.submit).not.toHaveBeenCalled();
  expect(screen.getByText(composer.waiting, { selector: 'p' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel test.gif' }));
  expect(state.post.mock.calls[0][2].signal.aborted).toBe(true);
  publish();
  await waitFor(() => expect(state.submit).toHaveBeenCalledTimes(1));
});
test('links reject http and javascript and tags normalize, deduplicate and remove by Backspace', async () => {
  await mount();
  fireEvent.click(screen.getByRole('button', { name: 'Add a link' }));
  fireEvent.input(screen.getByLabelText('Link text'), {
    target: { value: 'Source' },
  });
  for (const url of ['http://example.com', 'javascript:alert(1)']) {
    fireEvent.input(screen.getByLabelText('HTTPS address'), {
      target: { value: url },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Use this link' }));
    expect(
      screen.getByText(composer.linkError, { selector: 'p' }),
    ).toBeVisible();
  }
  fireEvent.input(screen.getByLabelText('HTTPS address'), {
    target: { value: 'https://example.com/doc' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Use this link' }));
  expect(screen.getByText('example.com')).toBeVisible();
  const tag = screen.getByLabelText('Tags (optional)');
  for (const value of [' Town  hall ', 'town hall']) {
    fireEvent.input(tag, { target: { value } });
    fireEvent.keyDown(tag, { key: 'Enter' });
  }
  expect(
    screen.getAllByRole('button', { name: 'Remove Town hall' }),
  ).toHaveLength(1);
  fireEvent.keyDown(tag, { key: 'Backspace' });
  expect(
    screen.queryByRole('button', { name: 'Remove Town hall' }),
  ).not.toBeInTheDocument();
});
test('409 preserves fields and sharing and focuses the title-conflict summary', async () => {
  state.submit.mockRejectedValueOnce({
    response: { status: 409, data: { field: 'title' } },
  });
  await mount();
  fill();
  fireEvent.click(screen.getByRole('radio', { name: /Only me —/ }));
  expect(
    screen.getByRole('button', { name: 'Save for only me' }),
  ).toBeVisible();
  publish();
  await waitFor(() =>
    expect(
      screen.getByRole('heading', {
        name: 'One thing to fix before you can publish',
      }).parentElement,
    ).toHaveFocus(),
  );
  expect(screen.getByLabelText('Title')).toHaveValue('Useful title');
  expect(screen.getByRole('radio', { name: /Only me —/ })).toBeChecked();
  expect(screen.getAllByText(composer.titleTaken)).toHaveLength(2);
});
test('30-second uncertain timeout keeps work, ignores late response, retries same key, and double press sends once', async () => {
  let resolve!: (value: unknown) => void;
  state.submit.mockReturnValueOnce(
    new Promise((done) => {
      resolve = done;
    }),
  );
  await mount();
  vi.useFakeTimers();
  fill();
  await act(async () => {
    publish();
    publish();
  });
  expect(state.submit).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText('Title')).toBeDisabled();
  await act(async () => vi.advanceTimersByTimeAsync(29_000));
  expect(screen.getByRole('button', { name: /Publishing…/ })).toBeVisible();
  expect(screen.queryByText(composer.failure)).not.toBeInTheDocument();
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  expect(screen.getByText(composer.failure)).toBeVisible();
  expect(screen.getByText(composer.uncertain)).toBeVisible();
  expect(screen.getByRole('textbox', { name: 'Note' })).toHaveValue(
    'A useful note body',
  );
  await act(async () => resolve({ noteAdded: 73 }));
  expect(state.push).not.toHaveBeenCalled();
  vi.useRealTimers();
  await act(async () => publish());
  await waitFor(() => expect(state.push).toHaveBeenCalled());
  expect(state.submit).toHaveBeenCalledTimes(2);
  expect(state.submit.mock.calls[1][0].note.idempotencyKey).toBe(
    state.submit.mock.calls[0][0].note.idempotencyKey,
  );
  expect(state.push).toHaveBeenCalledWith('/dreps/drep/notes/73');
});
test('success alone clears the account draft and request; failure retains text and attachments', async () => {
  state.submit.mockRejectedValueOnce(new Error('offline'));
  await mount();
  fill();
  fireEvent.change(uploadInput(), {
    target: {
      files: [new File(['pdf'], 'minutes.pdf', { type: 'application/pdf' })],
    },
  });
  await screen.findByText('minutes.pdf');
  publish();
  await screen.findByText(composer.failure);
  expect(
    JSON.stringify((await loadNoteDraft(draftScope()))?.values ?? null),
  ).toContain('Useful title');
  expect(
    screen.getByRole('button', { name: 'Remove minutes.pdf' }),
  ).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(state.push).toHaveBeenCalled());
  expect(state.submit.mock.calls[1][0].note.attachments).toEqual([8]);
  expect(
    JSON.stringify((await loadNoteDraft(draftScope()))?.values ?? null),
  ).toBe('null');
  expect(
    sessionStorage.getItem(captureDraftKey()('note-request:drep')!),
  ).toBeNull();
});
test.each([
  'visitor',
  'owner-unclaimed',
  'not-owner',
  'checking',
  'unavailable',
])('no form or note requests while ownership is %s', async (ownership) => {
  state.ownership = ownership;
  if (ownership === 'visitor') state.authenticated = false;
  await mount();
  expect(screen.queryByRole('form')).not.toBeInTheDocument();
  expect(state.submit).not.toHaveBeenCalled();
  expect(state.post).not.toHaveBeenCalled();
});
test('Preview uses the shared allow-list without interpreting raw HTML or remote images', async () => {
  await mount();
  fireEvent.input(screen.getByRole('textbox', { name: 'Note' }), {
    target: {
      value:
        '# A heading\n<script>alert(1)</script>\n![bad](https://evil.example/x.png)',
    },
  });
  fireEvent.click(screen.getByRole('tab', { name: 'Preview' }));
  expect(
    await screen.findByRole('heading', { level: 4, name: 'A heading' }),
  ).toBeVisible();
  expect(screen.getByText(composer.previewHint)).toBeVisible();
  expect(document.querySelector('img')).toBeNull();
  expect(document.querySelector('script')).toBeNull();
});
test.each(['everyone', 'delegators', 'myself'] as const)(
  'success banner for %s comes from an account-scoped receipt',
  (sharing) => {
    keepNotePublishReceipt('73', sharing);
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <NotePublishBanner noteId="73" />
      </NextIntlClientProvider>,
    );
    expect(
      screen.getByText(
        {
          myself: composer.publishedMyself,
          everyone: composer.publishedEveryone,
          delegators: composer.publishedDelegators,
        }[sharing],
      ),
    ).toBeVisible();
  },
);

test('UI SDK agents can name and fill the composer, but cannot publish without confirmation', async () => {
  const agent = createAgent();
  await mount();
  const components = agent
    .snapshot()
    .filter((entry) => !entry.offPage && entry.component !== 'more');
  for (const entry of components)
    expect(
      entry.label,
      `${entry.component} ${entry.ref} has no name`,
    ).toBeTruthy();
  const labels = components.map((entry) => entry.label);
  for (const label of [
    'Title',
    'Note',
    'Tags (optional)',
    'Who can read this note',
    'Attachments',
  ])
    expect(labels).toContain(label);
  let result: Awaited<ReturnType<typeof agent.act>>;
  await act(async () => {
    result = await agent.act({
      steps: [
        { ref: 'Title', action: 'setValue', args: ['An authored title'] },
      ],
    });
  });
  expect(result!.ok, result!.error?.message).toBe(true);
  expect(screen.getByLabelText('Title')).toHaveValue('An authored title');
  expect(
    JSON.stringify((await loadNoteDraft(draftScope()))?.values ?? null),
  ).toContain('An authored title');
  await act(async () => {
    result = await agent.act({
      steps: [{ ref: 'Publish note', action: 'press' }],
    });
  });
  expect(result!.ok).toBe(false);
  expect(state.submit).not.toHaveBeenCalled();
});
test('links, attachment receipts and sharing changes are included in the device copy', async () => {
  await mount();
  fill();
  fireEvent.click(screen.getByRole('radio', { name: /Only me —/ }));
  fireEvent.change(uploadInput(), {
    target: {
      files: [new File(['pdf'], 'minutes.pdf', { type: 'application/pdf' })],
    },
  });
  await screen.findByText('minutes.pdf');
  await waitFor(async () =>
    expect((await loadNoteDraft(draftScope()))?.values.uploads).toHaveLength(1),
  );
  const saved = (await loadNoteDraft(draftScope()))!.values;
  expect(saved.postVisibility).toBe('myself');
  expect(saved.uploads[0].id).toBe(8);
});

test('remounting after an uncertain publish restores the exact pending request and keeps its key', async () => {
  state.submit.mockRejectedValueOnce(new Error('offline'));
  const view = await mount();
  fill();
  publish();
  await screen.findByText(composer.failure);
  const key = state.submit.mock.calls[0][0].note.idempotencyKey;
  view.unmount();
  await mount();
  expect(screen.getByLabelText('Title')).toHaveValue('Useful title');
  expect(screen.getByLabelText('Title')).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(state.push).toHaveBeenCalled());
  expect(state.submit.mock.calls[1][0].note.idempotencyKey).toBe(key);
});
test('a selected-profile success clears only that profile draft and releases the unsaved warning', async () => {
  state.target = 'another-profile';
  const otherKey = captureDraftKey()('form:new-note:drep')!;
  sessionStorage.setItem(
    otherKey,
    JSON.stringify({ postTitle: 'Other profile' }),
  );
  await mount();
  fill();
  const unload = () =>
    fireEvent(window, new Event('beforeunload', { cancelable: true }));
  expect(unload()).toBe(false);
  publish();
  await waitFor(() =>
    expect(state.push).toHaveBeenCalledWith('/dreps/another-profile/notes/73'),
  );
  expect(unload()).toBe(true);
  expect(sessionStorage.getItem(otherKey)).toContain('Other profile');
});
test('a rejected publish says the note was not accepted, not that the service was silent, and unlocks editing', async () => {
  state.submit.mockRejectedValueOnce({ response: { status: 403 } });
  await mount();
  fill();
  publish();
  await screen.findByText(composer.rejected);
  expect(screen.queryByText(composer.failure)).not.toBeInTheDocument();
  expect(screen.queryByText(composer.uncertain)).not.toBeInTheDocument();
  expect(screen.getByLabelText('Title')).toBeEnabled();
  expect(
    sessionStorage.getItem(captureDraftKey()('note-request:drep')!),
  ).toBeNull();
});
test('an unavailable ownership check names the page once and offers a retry', async () => {
  state.ownership = 'unavailable';
  await mount();
  expect(
    screen.getByRole('heading', { level: 2, name: composer.heading }),
  ).toBeVisible();
  expect(screen.getAllByText(composer.unavailable)).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: composer.retry }));
  expect(state.retry).toHaveBeenCalled();
});

test('a rejected 401 retires the retry receipt so same-account sign-in restores editable work', async () => {
  const { startSession, endSession, sessionGeneration, clearSession } =
    await import('@/auth/sessionState');
  const session = {
    stakeKey: 'stake',
    loginMethod: AuthMethod.HOT_WALLET,
    expiresAt: '2099-01-01',
  };
  startSession(session);
  state.submit.mockImplementationOnce(async () => {
    endSession(sessionGeneration());
    throw { response: { status: 401 } };
  });
  const view = await mount();
  fill();
  await waitFor(async () =>
    expect((await loadNoteDraft(draftScope()))?.values.postText).toBe(
      'A useful note body',
    ),
  );
  publish();
  await waitFor(() => expect(state.submit).toHaveBeenCalledOnce());
  view.unmount();
  startSession(session);
  await mount();
  expect(screen.getByLabelText('Title')).toBeEnabled();
  expect(screen.getByLabelText('Title')).toHaveValue('Useful title');
  expect(
    sessionStorage.getItem(captureDraftKey()('note-request:drep')!),
  ).toBeNull();
  clearSession();
});

test('wide preview replaces tabs, updates safely without live announcements and is locked while publishing', async () => {
  state.wide = true;
  state.submit.mockReturnValue(new Promise(() => {}));
  await mount();
  expect(screen.queryByRole('tablist')).toBeNull();
  const pane = screen.getByRole('region', { name: 'Preview' });
  expect(pane).toHaveTextContent(
    'Nothing to preview yet. What you write appears here as readers will see it.',
  );
  expect(pane).not.toHaveAttribute('aria-live');
  fill();
  fireEvent.input(screen.getByRole('textbox', { name: 'Note' }), {
    target: {
      value: '<script>alert(1)</script>\n![bad](https://evil.example/x.png)',
    },
  });
  expect(pane).toHaveTextContent('<script>alert(1)</script>');
  expect(pane.querySelector('script')).toBeNull();
  expect(pane.querySelector('img')).toBeNull();
  expect(screen.getAllByRole('textbox', { name: 'Note' })).toHaveLength(1);
  publish();
  await waitFor(() => expect(pane).toHaveAttribute('inert'));
  expect(screen.getByRole('textbox', { name: 'Note' })).toBeDisabled();
});

test('upload quota uses the shared refusal and preserves the authored draft', async () => {
  state.post.mockRejectedValueOnce({
    isAxiosError: true,
    response: { status: 429 },
  });
  await mount();
  fill();
  fireEvent.change(uploadInput(), {
    target: {
      files: [new File(['pdf'], 'minutes.pdf', { type: 'application/pdf' })],
    },
  });
  expect(
    await screen.findByText(messages.noteResponses.imageQuota),
  ).toBeVisible();
  expect(screen.getByLabelText('Title')).toHaveValue('Useful title');
  expect(screen.getByRole('textbox', { name: 'Note' })).toHaveValue(
    'A useful note body',
  );
});

test('a picture added in the text goes in at the cursor and is attached once', async () => {
  state.formatted = true;
  state.post.mockResolvedValue({
    data: { ...receipt, name: 'chart.png', mediaType: 'image/png' },
  });
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  await mount();
  const picker = await screen.findByRole('button', { name: 'Add a picture' });
  const chart = new File(['x'], 'chart.png', { type: 'image/png' });
  await act(async () => {
    fireEvent.change(picker.parentElement!.querySelector('input')!, {
      target: { files: [chart] },
    });
  });
  const text = screen.getByRole('textbox', { name: 'Note' });
  await waitFor(() => expect(text.querySelector('img')).not.toBeNull());
  expect(screen.getAllByText('chart.png')).toHaveLength(1);
  fireEvent.change(screen.getByLabelText('Title'), {
    target: { value: 'Useful title' },
  });
  publish();
  await waitFor(() => expect(state.submit).toHaveBeenCalled());
  expect(JSON.stringify(state.submit.mock.calls[0])).toContain(
    `![](${receipt.url})`,
  );
});

test('a picture that finishes uploading during Preview still goes in the text', async () => {
  state.formatted = true;
  state.wide = false;
  let finish!: (value: unknown) => void;
  state.post.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  await mount();
  const picker = await screen.findByRole('button', { name: 'Add a picture' });
  await act(async () => {
    fireEvent.change(picker.parentElement!.querySelector('input')!, {
      target: { files: [new File(['x'], 'chart.png', { type: 'image/png' })] },
    });
  });
  fireEvent.click(screen.getByRole('tab', { name: composer.preview }));
  await act(async () =>
    finish({ data: { ...receipt, name: 'chart.png', mediaType: 'image/png' } }),
  );
  fireEvent.click(screen.getByRole('tab', { name: composer.write }));
  const text = await screen.findByRole('textbox', { name: 'Note' });
  await waitFor(() => expect(text.querySelector('img')).not.toBeNull());
});
