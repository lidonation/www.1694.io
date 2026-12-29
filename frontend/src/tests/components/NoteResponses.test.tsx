import 'fake-indexeddb/auto';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { expectNoAxeViolations } from './ui/helpers';
vi.mock('@/navigation', () => ({
  Link: ({ children, href, ...props }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { NoteReading } from '@/components/dreps/notes/NoteReading';
import detailMessagesCatalog from '../../../messages/en.json';
import { createAgent } from '@ui-sdk/react/agent';
import { NoteConversation } from '@/components/dreps/notes/NoteConversation';
import { ResponseComposer } from '@/components/dreps/notes/ResponseComposer';
import { ComposerImageUpload } from '@/components/molecules/ComposerImageUpload';
import type { UploadComposerImage } from '@/services/requests/composerImageUpload.contract';
import * as api from '@/services/requests/noteInteractions';
import { getPublicDRep } from '@/services/requests/getPublicDRep';
const messages = detailMessagesCatalog.noteResponses;
import {
  clearSession,
  startSession,
  type SignInIntent,
} from '@/auth/sessionState';
import { setDraftOwner } from '@/lib/accountDrafts';
import { removeTextDrafts } from '@/lib/profileDraft';
import { inDraftOrder } from '@/lib/textDraft';
import { AuthMethod } from '../../../types/auth';
import type {
  NoteResponse,
  NoteResponsePage,
} from '@/services/requests/noteInteractions.contract';
const detailMessages = detailMessagesCatalog.noteDetail;
const auth = vi.hoisted(() => ({
  isAuthenticated: true,
  accountInfo: { stakeKeyBech32: 'stake_reader' },
  requestSignIn: vi.fn(),
  pendingIntent: null as SignInIntent | null,
  takeIntent: vi.fn(),
}));
vi.mock('@/context/authContext', () => ({ useAuth: () => auth }));
const handleState = vi.hoisted(() => ({
  value: null as string | null,
  show: true,
}));
vi.mock('@/hooks/useVisibleAdaHandle', async (original) => {
  const actual = await original<typeof import('@/hooks/useVisibleAdaHandle')>();
  return {
    ...actual,
    useVisibleAdaHandle: (id: string | null | undefined) => ({
      ref: () => {},
      result:
        id &&
        actual.isLookupIdentifier(id, 'preview') &&
        handleState.show &&
        handleState.value
          ? { handle: handleState.value }
          : null,
      status: 'settled',
    }),
  };
});

vi.mock('@/services/requests/noteInteractions', async (original) => ({
  ...(await original<typeof api>()),
  getNoteResponses: vi.fn(),
  getNoteReactions: vi.fn(),
  addNoteResponse: vi.fn(),
  removeNoteResponse: vi.fn(),
  setNoteReaction: vi.fn(),
}));
vi.mock('@/services/requests/getPublicDRep', () => ({
  getPublicDRep: vi.fn().mockResolvedValue({ status: 'not-found' }),
}));
const row = (id = 11, overrides: Partial<NoteResponse> = {}): NoteResponse => ({
  id,
  parentId: 8,
  parentEntity: 'note',
  voter: 'stake_reader',
  content: '**Hello**',
  createdAt: '2026-11-20T00:00:00.000Z',
  uploads: [],
  reactions: [],
  comments: [],
  identity: {
    isAuthor: true,
    claimedProfile: { id: 7, voterId: 'drep_author' },
  },
  ...overrides,
});
function wrap(element: React.ReactNode) {
  return (
    <NextIntlClientProvider
      locale="en"
      timeZone="UTC"
      messages={{
        noteResponses: messages,
        noteDetail: detailMessages,
        delegators: detailMessagesCatalog.delegators,
        directory: detailMessagesCatalog.directory,
        common: { loading: 'Loading…', close: 'Close' },
        ui: { opensInNewTab: 'opens in a new tab' },
      }}
    >
      {element}
    </NextIntlClientProvider>
  );
}
function show() {
  return render(wrap(<NoteConversation noteId={8} />));
}
beforeEach(async () => {
  await inDraftOrder(() => removeTextDrafts(() => true));
  vi.resetAllMocks();
  vi.mocked(getPublicDRep).mockResolvedValue({ status: 'not-found' });
  auth.isAuthenticated = true;
  handleState.value = null;
  handleState.show = true;
  auth.pendingIntent = null;
  auth.accountInfo.stakeKeyBech32 = 'stake_reader';
  clearSession();
  startSession({
    stakeKey: 'stake_reader',
    loginMethod: AuthMethod.HOT_WALLET,
    expiresAt: '2030-01-01T00:00:00.000Z',
  });
  setDraftOwner('stake_reader', 0);
  sessionStorage.clear();
  vi.mocked(api.getNoteResponses).mockResolvedValue({
    comments: [],
    total: 0,
    nextOffset: null,
  });
  vi.mocked(api.getNoteReactions).mockResolvedValue([
    { type: 'like', voter: 'stake_reader' },
  ]);
  vi.mocked(api.addNoteResponse).mockResolvedValue();
  vi.mocked(api.removeNoteResponse).mockResolvedValue();
  vi.mocked(api.setNoteReaction).mockResolvedValue();
});
afterEach(() => vi.restoreAllMocks());

test('four ordered toggles expose count/pressed, optimistic rollback announces failure', async () => {
  show();
  const like = await screen.findByRole('button', { name: 'Heart, 1' });
  expect(like).toHaveAttribute('aria-pressed', 'true');
  const buttons = within(like.parentElement!).getAllByRole('button');
  expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([
    'Heart, 1',
    'Thumbs up, 0',
    'Thumbs down, 0',
    'Rocket, 0',
  ]);
  const pending = Promise.withResolvers<void>();
  vi.mocked(api.setNoteReaction).mockReturnValueOnce(pending.promise);
  fireEvent.click(like);
  expect(like).toHaveAttribute('aria-pressed', 'false');
  await act(async () => pending.reject(new Error('offline')));
  expect(like).toHaveAttribute('aria-pressed', 'true');
  expect(await screen.findByText(messages.reactionFailed)).toBeVisible();
});
test('signed out reaction opens sign-in and resumes once after authenticated counts load', async () => {
  auth.isAuthenticated = false;
  clearSession();
  vi.mocked(api.getNoteReactions).mockResolvedValue([]);
  const view = show();
  fireEvent.click(await screen.findByRole('button', { name: 'Rocket, 0' }));
  expect(auth.requestSignIn).toHaveBeenCalledWith({
    kind: 'note-reaction',
    noteId: 8,
    parentId: 8,
    parentEntity: 'note',
    reaction: 'rocket',
  });
  expect(api.setNoteReaction).not.toHaveBeenCalled();
  expect(screen.getByText(messages.reactionSignIn)).toBeVisible();
  expect(screen.getByRole('button', { name: messages.signIn })).toBeVisible();
  auth.isAuthenticated = true;
  auth.pendingIntent = auth.requestSignIn.mock.calls[0][0];
  auth.takeIntent.mockImplementation(() => {
    const intent = auth.pendingIntent;
    auth.pendingIntent = null;
    return intent;
  });
  startSession({
    stakeKey: 'stake_reader',
    loginMethod: AuthMethod.HOT_WALLET,
    expiresAt: '2030-01-01T00:00:00.000Z',
  });
  view.unmount();
  show();
  await waitFor(() =>
    expect(api.setNoteReaction).toHaveBeenCalledExactlyOnceWith(
      8,
      'note',
      'rocket',
      true,
    ),
  );
});
test('empty composer disables send; Preview/Edit keeps source, uses shared Markdown, sends no request', async () => {
  render(wrap(<ResponseComposer noteId={8} onSent={vi.fn()} />));
  const box = screen.getByRole('textbox', { name: messages.write });
  expect(screen.getByRole('button', { name: messages.send })).toBeDisabled();
  expect(screen.queryByRole('button', { name: messages.preview })).toBeNull();
  expect(box).toHaveAccessibleDescription(
    `Markdown works here: headings, bold, italic, lists and links. Use "Add an image" for pictures. ${messages.privacy}`,
  );
  const text =
    '# First\n### Next\n\n- one\n  - two\n\n<b>raw</b> [Safe](https://example.org)';
  fireEvent.input(box, { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: messages.preview }));
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(
    screen.getByRole('heading', { name: 'First', level: 4 }),
  ).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Next', level: 5 })).toBeVisible();
  expect(document.querySelector('ul > li > ul')).not.toBeNull();
  expect(screen.getByText('<b>raw</b>')).toBeVisible();
  expect(screen.getByRole('link')).toHaveAttribute(
    'rel',
    'noopener noreferrer nofollow ugc',
  );
  expect(api.addNoteResponse).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: messages.edit }));
  expect(screen.getByRole('textbox')).toHaveValue(text);
});
test.each([2001, 20000])(
  'no character limit or counter at %i; send failure/413 keep source and retry',
  async (length) => {
    render(wrap(<ResponseComposer noteId={8} onSent={vi.fn()} />));
    const text = 'x'.repeat(length);
    fireEvent.input(screen.getByRole('textbox'), { target: { value: text } });
    expect(screen.getByRole('button', { name: messages.send })).toBeEnabled();
    expect(screen.getByRole('textbox')).not.toHaveAttribute('maxlength');
    vi.mocked(api.addNoteResponse).mockRejectedValueOnce(
      new api.InteractionError(413),
    );
    fireEvent.click(screen.getByRole('button', { name: messages.send }));
    expect(await screen.findByText(messages.tooLong)).toBeVisible();
    expect(screen.getByRole('textbox')).toHaveValue(text);
    vi.mocked(api.addNoteResponse).mockRejectedValueOnce(new Error('offline'));
    fireEvent.click(screen.getByRole('button', { name: messages.retry }));
    expect(await screen.findByText(messages.sendFailed)).toBeVisible();
    expect(screen.getByRole('textbox')).toHaveValue(text);
    fireEvent.click(screen.getByRole('button', { name: messages.retry }));
    await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue(''));
    expect(api.addNoteResponse).toHaveBeenLastCalledWith(8, 'note', text);
  },
);
test('paging count includes replies, badges render and reply to a reply has one visual depth', async () => {
  const child = row(12, {
    voter: 'stake_other',
    parentId: 11,
    parentEntity: 'comment',
    content: 'Child',
    identity: { isAuthor: false, claimedProfile: null },
    comments: [row(13, { voter: 'stake_third', content: 'Legacy deep' })],
  });
  vi.mocked(api.getNoteResponses)
    .mockResolvedValueOnce({
      comments: [row(11, { comments: [child] })],
      total: 4,
      nextOffset: 10,
    })
    .mockResolvedValueOnce({
      comments: [row(14, { content: 'Older' })],
      total: 4,
      nextOffset: null,
    });
  show();
  expect(
    await screen.findByRole('heading', { name: 'Responses (4)', level: 2 }),
  ).toBeVisible();
  expect(screen.getAllByText(messages.drep)[0]).toBeVisible();
  expect(screen.getAllByText(messages.author)[0]).toBeVisible();
  expect(screen.getAllByText(messages.you)[0]).toBeVisible();
  const deep = screen.getByText('Legacy deep').closest('article')!;
  const shallow = screen.getByText('Child').closest('article')!;
  expect(deep.getAttribute('data-reply')).toBe('true');
  expect(shallow.getAttribute('data-reply')).toBe('true');
  expect(shallow.contains(deep)).toBe(false);
  fireEvent.click(within(deep).getByRole('button', { name: messages.reply }));
  fireEvent.input(within(deep).getByRole('textbox'), {
    target: { value: 'Reply to reply' },
  });
  fireEvent.click(within(deep).getByRole('button', { name: messages.send }));
  await waitFor(() =>
    expect(api.addNoteResponse).toHaveBeenCalledWith(
      11,
      'comment',
      'Reply to reply',
    ),
  );
});
test('load error leaves note alone; retry loads; no more button when complete', async () => {
  vi.mocked(api.getNoteResponses).mockRejectedValueOnce(new Error('down'));
  render(
    wrap(
      <>
        <h1>A complete note</h1>
        <NoteConversation noteId={8} />
      </>,
    ),
  );
  expect(await screen.findByText(messages.loadFailed)).toBeVisible();
  expect(
    screen.getByRole('heading', { name: 'A complete note' }),
  ).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: messages.retry }));
  expect(await screen.findByText(messages.noResponses)).toBeVisible();
  expect(screen.queryByRole('button', { name: /more responses/ })).toBeNull();
});
test('remove only own: plain quote, Cancel first focus/return, failed remove and descendants removed', async () => {
  vi.mocked(api.getNoteResponses).mockResolvedValue({
    comments: [
      row(11, {
        comments: [
          row(12, { content: 'Other response', voter: 'stake_other' }),
        ],
      }),
    ],
    total: 2,
    nextOffset: null,
  });
  show();
  const trigger = await screen.findByRole('button', { name: messages.remove });
  expect(screen.getAllByRole('button', { name: messages.remove })).toHaveLength(
    1,
  );
  trigger.focus();
  fireEvent.click(trigger);
  const dialog = await screen.findByRole('dialog', {
    name: messages.removeTitle,
  });
  expect(within(dialog).getByText('Hello')).toBeVisible();
  expect(dialog.querySelector('strong')).toBeNull();
  await waitFor(() =>
    expect(
      within(dialog).getByRole('button', { name: messages.cancel }),
    ).toHaveFocus(),
  );
  fireEvent.click(
    within(dialog).getByRole('button', { name: messages.cancel }),
  );
  await waitFor(() => expect(trigger).toHaveFocus());
  fireEvent.click(trigger);
  vi.mocked(api.removeNoteResponse).mockRejectedValueOnce(new Error('down'));
  fireEvent.click(screen.getByRole('button', { name: messages.removeConfirm }));
  expect(await screen.findByText(messages.removeFailed)).toBeVisible();
  vi.mocked(api.getNoteResponses).mockResolvedValue({
    comments: [],
    total: 0,
    nextOffset: null,
  });
  fireEvent.click(screen.getByRole('button', { name: messages.removeConfirm }));
  await waitFor(() => expect(screen.queryByText('Other response')).toBeNull());
  expect(screen.getByRole('heading', { name: 'Responses (0)' })).toBeVisible();
  expect(api.removeNoteResponse).toHaveBeenLastCalledWith(
    expect.objectContaining({ id: 11, parentId: 8, parentEntity: 'note' }),
  );
});
test('wallet-scoped draft survives unmount but never restores under another wallet', async () => {
  const first = render(wrap(<ResponseComposer noteId={8} onSent={vi.fn()} />));
  fireEvent.input(screen.getByRole('textbox'), {
    target: { value: 'Preserved draft' },
  });
  first.unmount();
  const second = render(wrap(<ResponseComposer noteId={8} onSent={vi.fn()} />));
  await waitFor(() =>
    expect(screen.getByRole('textbox')).toHaveValue('Preserved draft'),
  );
  second.unmount();
  setDraftOwner('stake_other', 0);
  render(wrap(<ResponseComposer noteId={8} onSent={vi.fn()} />));
  await act(() => inDraftOrder(async () => {}));
  expect(screen.getByRole('textbox')).toHaveValue('');
});
test('a response keeps its pictures, a failed send keeps the draft, and a confirmed send clears it', async () => {
  const open = () =>
    render(wrap(<ResponseComposer noteId={8} onSent={vi.fn()} />));
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
    Response.json(firstUpload),
  );
  const first = open();
  fireEvent.change(document.querySelector('input[type=file]')!, {
    target: { files: [imageFile()] },
  });
  const source = `![](${firstUpload.url})`;
  await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue(source));
  vi.mocked(api.addNoteResponse).mockRejectedValueOnce(new Error('offline'));
  fireEvent.click(screen.getByRole('button', { name: messages.send }));
  await screen.findByText(messages.sendFailed);
  first.unmount();

  const second = open();
  await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue(source));
  expect(api.addNoteResponse).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: messages.preview }));
  expect(second.container.querySelector('section img')).not.toBeNull();
  fireEvent.click(screen.getByRole('button', { name: messages.send }));
  await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue(''));
  second.unmount();
  open();
  await act(() => inDraftOrder(async () => {}));
  expect(screen.getByRole('textbox')).toHaveValue('');
});
test('agent can find and fill the named composer without bypassing the send confirmation', async () => {
  const agent = createAgent();
  render(wrap(<ResponseComposer noteId={8} onSent={vi.fn()} />));
  const controls = agent.snapshot().filter((entry) => !entry.offPage);
  expect(controls.every((entry) => !!entry.label)).toBe(true);
  await act(async () => {
    await agent.act({
      steps: [
        { ref: messages.write, action: 'setValue', args: ['Agent draft'] },
      ],
    });
  });
  expect(screen.getByRole('textbox')).toHaveValue('Agent draft');
  expect(screen.getByRole('button', { name: messages.send })).toHaveAttribute(
    'data-agent-confirm',
  );
});

test('only-you notes have no interaction controls or requests', () => {
  render(
    wrap(
      <NoteReading
        author={{ id: 'drep_author', profileId: 7, name: 'Ada' }}
        note={{
          id: 8,
          author: { drepId: 7, voterId: 'drep_author' },
          title: 'Only me',
          content: 'Private',
          visibility: 'myself',
          createdAt: '2026-11-20T00:00:00.000Z',
          editedAt: null,
          uploads: [],
          links: [],
          tag: [],
        }}
      />,
    ),
  );
  expect(api.getNoteResponses).not.toHaveBeenCalled();
  expect(api.getNoteReactions).not.toHaveBeenCalled();
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(screen.queryByRole('button', { name: /Like,/ })).toBeNull();
});
test('sending locks the source, announces Sending and never clears on failure', async () => {
  const pending = Promise.withResolvers<void>();
  vi.mocked(api.addNoteResponse).mockReturnValueOnce(pending.promise);
  render(wrap(<ResponseComposer noteId={8} onSent={vi.fn()} />));
  fireEvent.input(screen.getByRole('textbox'), {
    target: { value: 'Still mine' },
  });
  fireEvent.click(screen.getByRole('button', { name: messages.send }));
  expect(screen.getByRole('textbox')).toBeDisabled();
  expect(
    screen.getByRole('button', { name: messages.sending }),
  ).toHaveAttribute('aria-busy', 'true');
  await act(async () => pending.reject(new Error('offline')));
  expect(screen.getByRole('textbox')).toHaveValue('Still mine');
  expect(screen.getByRole('textbox')).toBeEnabled();
});
test('more responses appends once, keeps existing rows after a failure, and disappears on the last page', async () => {
  vi.mocked(api.getNoteResponses)
    .mockResolvedValueOnce({ comments: [row()], total: 2, nextOffset: 10 })
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({
      comments: [
        row(20, {
          content: 'Older response',
          voter: 'stake_other',
          identity: { isAuthor: false, claimedProfile: null },
        }),
      ],
      total: 2,
      nextOffset: null,
    });
  show();
  fireEvent.click(
    await screen.findByRole('button', { name: 'Show 1 more response' }),
  );
  expect(await screen.findByText(messages.loadFailed)).toBeVisible();
  expect(screen.getByText('Hello')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: messages.retry }));
  expect(await screen.findByText('Older response')).toBeVisible();
  expect(screen.queryByRole('button', { name: /more responses/ })).toBeNull();
  expect(api.getNoteResponses).toHaveBeenLastCalledWith(8, 10);
});
const firstUpload = {
  id: 1,
  publicId: '2eb039fd-bef9-4ca4-8229-34fb621ce3d2',
  url: '/attachments/files/2eb039fd-bef9-4ca4-8229-34fb621ce3d2',
  name: 'a.png',
  mediaType: 'image/png' as const,
  sizeBytes: 10,
};
const secondUpload = {
  ...firstUpload,
  id: 2,
  publicId: 'dfa410db-baff-48a3-801f-47a399bdcfcd',
  url: '/attachments/files/dfa410db-baff-48a3-801f-47a399bdcfcd',
};
function imageFile(type = 'image/png', size = 10) {
  return new File([new Uint8Array(size)], 'picture.png', { type });
}

function openImageComposer() {
  const view = render(wrap(<ResponseComposer noteId={8} onSent={vi.fn()} />));
  return {
    ...view,
    box: screen.getByRole<HTMLTextAreaElement>('textbox'),
    fileInput:
      view.container.querySelector<HTMLInputElement>('input[type=file]')!,
  };
}

test('picker uploads only the file; text can change before caret insertion', async () => {
  const pending = Promise.withResolvers<Response>();
  const fetchUpload = vi
    .spyOn(globalThis, 'fetch')
    .mockReturnValue(pending.promise);
  const { box, fileInput, container } = openImageComposer();
  const picker = screen.getByRole('button', { name: 'Add an image' });
  const open = vi.spyOn(fileInput, 'click');
  await expectNoAxeViolations(container);
  picker.focus();
  fireEvent.click(picker);
  expect(open).toHaveBeenCalledOnce();
  const file = imageFile();
  fireEvent.change(fileInput, { target: { files: [file] } });
  const [url, options] = fetchUpload.mock.calls[0];
  expect(url).toMatch(/\/attachments\/responses\/8$/);
  expect(options).toMatchObject({ method: 'POST', credentials: 'include' });
  expect([...(options?.body as FormData).entries()]).toEqual([
    ['attachment', file],
  ]);
  expect(screen.getByRole('button', { name: 'Uploading…' })).toBeDisabled();
  expect(
    container.querySelector('[aria-live="polite"]:not(:empty).sr-only'),
  ).toHaveTextContent('Uploading…');
  fireEvent.input(box, { target: { value: 'New unsent words' } });
  box.setSelectionRange(4, 10);
  expect(screen.getByRole('button', { name: messages.send })).toBeDisabled();
  fireEvent.submit(box.form!);
  expect(api.addNoteResponse).not.toHaveBeenCalled();
  await expectNoAxeViolations(container);
  await act(async () => pending.resolve(Response.json(firstUpload)));
  expect(box).toHaveValue(`New ![](${firstUpload.url})unsent words`);
  expect(box).toHaveFocus();
  expect(box.selectionStart).toBe(6);
  expect(box.selectionEnd).toBe(6);
  expect(screen.getByRole('button', { name: messages.send })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Add an image' })).toBeEnabled();
});

test('the shared comment control uses its supplied uploader and comment refusal copy', async () => {
  const upload = vi
    .fn<UploadComposerImage>()
    .mockResolvedValue({ kind: 'type' });
  const { container } = render(
    wrap(
      <ComposerImageUpload
        context="comment"
        upload={upload}
        disabled={false}
        onUploaded={vi.fn()}
      >
        {({ picker, feedback }) => (
          <>
            {picker}
            {feedback}
          </>
        )}
      </ComposerImageUpload>,
    ),
  );
  const file = imageFile();
  fireEvent.change(container.querySelector('input[type=file]')!, {
    target: { files: [file] },
  });
  expect(
    await screen.findByText(
      'Only PNG, JPG, GIF and WebP images can be added to a comment.',
    ),
  ).toBeVisible();
  expect(upload).toHaveBeenCalledExactlyOnceWith(file, expect.any(AbortSignal));
});

test('normal text paste keeps the browser default and does not upload', () => {
  const fetchUpload = vi.spyOn(globalThis, 'fetch');
  const { box } = openImageComposer();
  box.focus();
  expect(
    fireEvent.paste(box, {
      clipboardData: { files: [], items: [], types: ['text/plain'] },
    }),
  ).toBe(true);
  expect(fetchUpload).not.toHaveBeenCalled();
});

const sizeRefusal = 'The file is 14.2 MB. The limit is 10 MB.';
const typeRefusal =
  'Only PNG, JPG, GIF and WebP images can be added to a response.';
const quotaRefusal = 'You have reached the upload limit. Try again later.';
const uploadFailure =
  'The image could not be uploaded. Your text is still in the box.';

test.each([
  { file: () => imageFile('image/png', 14_200_000), message: sizeRefusal },
  {
    file: () => imageFile('image/png', 10_040_000),
    message: 'The file is 10.1 MB. The limit is 10 MB.',
  },
  { file: () => imageFile('application/pdf'), message: typeRefusal },
  {
    reply: () => Response.json({ sizeBytes: 14_200_000 }, { status: 413 }),
    message: sizeRefusal,
  },
  {
    reply: () =>
      Response.json(
        { issues: [{ location: 'body', path: 'attachment', code: 'custom' }] },
        { status: 400 },
      ),
    message: typeRefusal,
  },
  { reply: () => Response.json({}, { status: 429 }), message: quotaRefusal },
])(
  'refuses without changing the draft: $message',
  async ({ file, reply, message }) => {
    const fetchUpload = vi.spyOn(globalThis, 'fetch');
    if (reply) fetchUpload.mockResolvedValue(reply());
    const { box, fileInput, container } = openImageComposer();
    fireEvent.input(box, { target: { value: 'Draft untouched' } });
    fireEvent.change(fileInput, {
      target: { files: [file?.() ?? imageFile()] },
    });
    expect(await screen.findByText(message)).toHaveAttribute(
      'aria-live',
      'polite',
    );
    expect(box).toHaveAccessibleDescription(expect.stringContaining(message));
    expect(box).toHaveValue('Draft untouched');
    expect(fetchUpload).toHaveBeenCalledTimes(reply ? 1 : 0);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    if (message === quotaRefusal) await expectNoAxeViolations(container);
  },
);

test('storage addresses fail closed and Try again uploads the same file', async () => {
  const fetchUpload = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(
      Response.json({
        ...firstUpload,
        url: `https://objects.example${firstUpload.url}`,
      }),
    )
    .mockResolvedValueOnce(Response.json(firstUpload));
  const { box, fileInput } = openImageComposer();
  const file = imageFile();
  fireEvent.input(box, { target: { value: 'Draft' } });
  fireEvent.change(fileInput, { target: { files: [file] } });
  expect(await screen.findByText(uploadFailure)).toHaveAttribute(
    'aria-live',
    'polite',
  );
  expect(box).toHaveAccessibleDescription(
    expect.stringContaining(uploadFailure),
  );
  expect(box).toHaveValue('Draft');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(box).toHaveValue(`Draft![](${firstUpload.url})`));
  expect(
    (fetchUpload.mock.calls[1][1]?.body as FormData).get('attachment'),
  ).toBe(file);
});

test('signing out hides the main and open reply image controls and aborts the upload', async () => {
  vi.mocked(api.getNoteResponses).mockResolvedValue({
    comments: [row()],
    total: 1,
    nextOffset: null,
  });
  const pending = Promise.withResolvers<Response>();
  const fetchUpload = vi
    .spyOn(globalThis, 'fetch')
    .mockReturnValue(pending.promise);
  const view = show();
  const article = (await screen.findByText('Hello')).closest('article')!;
  fireEvent.click(
    within(article).getByRole('button', { name: messages.reply }),
  );
  expect(screen.getAllByRole('button', { name: 'Add an image' })).toHaveLength(
    2,
  );
  fireEvent.change(article.querySelector('input[type=file]')!, {
    target: { files: [imageFile()] },
  });
  expect(fetchUpload.mock.calls[0][0]).toMatch(/\/attachments\/responses\/8$/);
  auth.isAuthenticated = false;
  clearSession();
  view.rerender(wrap(<NoteConversation noteId={8} />));
  expect(
    screen.queryByRole('button', { name: /Add an image|Uploading…/ }),
  ).toBeNull();
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(fetchUpload.mock.calls[0][1]?.signal?.aborted).toBe(true);
  await act(async () => pending.resolve(Response.json(firstUpload)));
});

test('preview passes only pending own uploads and leaves other uploads/hosts literal', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(firstUpload));
  const { box, fileInput } = openImageComposer();
  fireEvent.change(fileInput, { target: { files: [imageFile()] } });
  await waitFor(() => expect(box).toHaveValue(`![](${firstUpload.url})`));
  fireEvent.input(screen.getByRole('textbox'), {
    target: {
      value: `![Own](${firstUpload.url})\n\n![Other](${secondUpload.url})\n\n![Remote](https://other.example/a.png)`,
    },
  });
  fireEvent.click(screen.getByRole('button', { name: messages.preview }));
  expect(screen.getByRole('img', { name: 'Own' })).toHaveAttribute(
    'crossorigin',
    'use-credentials',
  );
  expect(screen.getAllByRole('img')).toHaveLength(1);
  expect(screen.getByText(`![Other](${secondUpload.url})`)).toBeVisible();
  expect(
    screen.getByText('![Remote](https://other.example/a.png)'),
  ).toBeVisible();
});
test('removing the image sends only the remaining Markdown and makes no cleanup request', async () => {
  const fetchUpload = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(Response.json(firstUpload));
  const { box, fileInput } = openImageComposer();
  fireEvent.input(box, { target: { value: 'Keep this text' } });
  fireEvent.change(fileInput, { target: { files: [imageFile()] } });
  await waitFor(() =>
    expect(box).toHaveValue(`Keep this text![](${firstUpload.url})`),
  );
  fireEvent.input(box, { target: { value: 'Keep this text' } });
  fireEvent.click(screen.getByRole('button', { name: messages.send }));
  await waitFor(() => expect(box).toHaveValue(''));
  expect(api.addNoteResponse).toHaveBeenCalledExactlyOnceWith(
    8,
    'note',
    'Keep this text',
  );
  expect(fetchUpload).toHaveBeenCalledOnce();
});

test('two response sources show only their own tied upload receipts', async () => {
  const source = `![A](${firstUpload.url})\n\n![B](${secondUpload.url})`;
  vi.mocked(api.getNoteResponses).mockResolvedValue({
    comments: [
      row(11, { content: source, uploads: [firstUpload] }),
      row(12, {
        content: source,
        uploads: [secondUpload],
        identity: { isAuthor: false, claimedProfile: null },
      }),
    ],
    total: 2,
    nextOffset: null,
  });
  show();
  await screen.findByRole('img', { name: 'A' });
  expect(screen.getAllByRole('img')).toHaveLength(2);
  const first = screen.getByRole('img', { name: 'A' }).closest('article')!;
  const second = screen.getByRole('img', { name: 'B' }).closest('article')!;
  expect(within(first).queryByRole('img', { name: 'B' })).toBeNull();
  expect(within(second).queryByRole('img', { name: 'A' })).toBeNull();
});

test('a stale more-page response cannot overwrite a reload after sending', async () => {
  const pending = Promise.withResolvers<NoteResponsePage>();
  vi.mocked(api.getNoteResponses)
    .mockResolvedValueOnce({ comments: [row()], total: 2, nextOffset: 10 })
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValueOnce({
      comments: [
        row(21, {
          content: 'Fresh response',
          identity: { isAuthor: false, claimedProfile: null },
        }),
      ],
      total: 1,
      nextOffset: null,
    });
  show();
  fireEvent.click(
    await screen.findByRole('button', { name: 'Show 1 more response' }),
  );
  fireEvent.input(screen.getByRole('textbox'), {
    target: { value: 'New draft' },
  });
  fireEvent.click(screen.getByRole('button', { name: messages.send }));
  await screen.findByText('Fresh response');
  await act(async () =>
    pending.resolve({
      comments: [row(99, { content: 'Stale response' })],
      total: 2,
      nextOffset: null,
    }),
  );
  expect(screen.queryByText('Stale response')).toBeNull();
  expect(screen.getByText('Fresh response')).toBeVisible();
});
test('repeated claimed writers share one validated public profile name lookup', async () => {
  const id = 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
  vi.mocked(getPublicDRep).mockResolvedValue({
    status: 'found',
    drep: {
      view: id,
      drep_id: 7,
      metadata: { json_metadata: { body: { givenName: 'Ada Lovelace' } } },
    } as never,
  });
  vi.mocked(api.getNoteResponses).mockResolvedValue({
    comments: [
      row(11, {
        identity: { isAuthor: true, claimedProfile: { id: 7, voterId: id } },
      }),
      row(12, {
        identity: { isAuthor: false, claimedProfile: { id: 7, voterId: id } },
      }),
    ],
    total: 2,
    nextOffset: null,
  });
  show();
  await screen.findAllByText('Ada Lovelace');
  expect(getPublicDRep).toHaveBeenCalledTimes(1);
});
test('removing an own reply targets its parent and hides its legacy descendants at once', async () => {
  const reply = row(12, {
    parentId: 11,
    parentEntity: 'comment',
    content: 'My reply',
    identity: { isAuthor: false, claimedProfile: null },
  });
  const deep = row(13, {
    parentId: 12,
    parentEntity: 'comment',
    voter: 'stake_other',
    content: 'Reply to my reply',
    identity: { isAuthor: false, claimedProfile: null },
  });
  vi.mocked(api.getNoteResponses).mockResolvedValueOnce({
    comments: [
      row(11, {
        voter: 'stake_other',
        content: 'Root',
        comments: [reply, deep],
      }),
    ],
    total: 3,
    nextOffset: null,
  });
  const reload = Promise.withResolvers<NoteResponsePage>();
  vi.mocked(api.getNoteResponses).mockReturnValueOnce(reload.promise);
  show();
  const article = (await screen.findByText('My reply')).closest('article')!;
  fireEvent.click(
    within(article).getByRole('button', { name: messages.remove }),
  );
  fireEvent.click(
    await screen.findByRole('button', { name: messages.removeConfirm }),
  );
  await waitFor(() => expect(screen.queryByText('My reply')).toBeNull());
  expect(api.removeNoteResponse).toHaveBeenCalledWith(
    expect.objectContaining({ id: 12, parentId: 11, parentEntity: 'comment' }),
  );
  expect(screen.queryByText('Reply to my reply')).toBeNull();
  expect(screen.getByText('Root')).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Responses (1)' })).toBeVisible();
  await act(async () =>
    reload.resolve({ comments: [], total: 0, nextOffset: null }),
  );
});
test('retry after a failed reload reloads the first page instead of appending a stale next page', async () => {
  vi.mocked(api.getNoteResponses)
    .mockResolvedValueOnce({ comments: [row()], total: 2, nextOffset: 10 })
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({
      comments: [row(30, { content: 'Fresh first page' })],
      total: 1,
      nextOffset: null,
    });
  show();
  await screen.findByText('Hello');
  fireEvent.input(screen.getByRole('textbox'), {
    target: { value: 'New response' },
  });
  fireEvent.click(screen.getByRole('button', { name: messages.send }));
  fireEvent.click(await screen.findByRole('button', { name: messages.retry }));
  expect(await screen.findByText('Fresh first page')).toBeVisible();
  expect(api.getNoteResponses).toHaveBeenLastCalledWith(
    8,
    0,
    expect.anything(),
  );
});
test('a failed profile name lookup is not cached for the rest of the conversation', async () => {
  const id = 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
  vi.mocked(getPublicDRep)
    .mockResolvedValueOnce({ status: 'failed' })
    .mockResolvedValue({
      status: 'found',
      drep: {
        view: id,
        drep_id: 7,
        metadata: { json_metadata: { body: { givenName: 'Ada Lovelace' } } },
      } as never,
    });
  const claimed = {
    identity: { isAuthor: false, claimedProfile: { id: 7, voterId: id } },
  };
  vi.mocked(api.getNoteResponses)
    .mockResolvedValueOnce({
      comments: [row(11, claimed)],
      total: 1,
      nextOffset: null,
    })
    .mockResolvedValue({
      comments: [row(12, claimed), row(11, claimed)],
      total: 2,
      nextOffset: null,
    });
  show();
  await waitFor(() => expect(getPublicDRep).toHaveBeenCalledTimes(1));
  fireEvent.input(screen.getByRole('textbox'), {
    target: { value: 'Another response' },
  });
  fireEvent.click(screen.getByRole('button', { name: messages.send }));
  expect((await screen.findAllByText('Ada Lovelace')).length).toBeGreaterThan(
    0,
  );
});
test('the conversation region is named by its live heading', async () => {
  vi.mocked(api.getNoteResponses).mockResolvedValue({
    comments: [row()],
    total: 1,
    nextOffset: null,
  });
  show();
  const heading = await screen.findByRole('heading', { name: 'Responses (1)' });
  expect(screen.getByRole('region', { name: 'Responses (1)' })).toHaveAttribute(
    'aria-labelledby',
    heading.id,
  );
});

test('writer visibility line includes their handle only while handles are shown', () => {
  handleState.value = 'hopper';
  auth.accountInfo.stakeKeyBech32 = 'stake_test1abc';
  const view = render(wrap(<ResponseComposer noteId={8} onSent={vi.fn()} />));
  const box = screen.getByRole('textbox', { name: messages.write });
  expect(box).toHaveAccessibleDescription(/\$hopper/);
  handleState.show = false;
  view.rerender(wrap(<ResponseComposer noteId={8} onSent={vi.fn()} />));
  expect(box).toHaveAccessibleDescription(
    `Markdown works here: headings, bold, italic, lists and links. Use "Add an image" for pictures. ${messages.privacy}`,
  );
});

test('response identity copies the full stake address, not the handle', async () => {
  const id = 'stake_test1abc';
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
  vi.mocked(api.getNoteResponses).mockResolvedValue({
    comments: [row(11, { voter: id, identity: undefined })],
    total: 1,
    nextOffset: null,
  });
  show();
  const copy = await screen.findByRole('button', {
    name: /Copy stake address/,
  });
  fireEvent.click(copy);
  await waitFor(() => expect(writeText).toHaveBeenCalledWith(id));
  vi.unstubAllGlobals();
});
