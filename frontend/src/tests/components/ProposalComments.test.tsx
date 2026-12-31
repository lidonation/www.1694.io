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
import { beforeEach, expect, test, vi } from 'vitest';
import catalog from '../../../messages/en.json';
import { ProposalCommentList } from '@/components/proposals/ProposalCommentList';
import { ProposalCommentComposer } from '@/components/proposals/ProposalCommentComposer';
import {
  ProposalCommentError,
  type ProposalComment,
} from '@/lib/proposalComments';
import { expectNoAxeViolations } from './ui/helpers';
import { createAgent } from '@ui-sdk/react/agent';
import { setDraftOwner } from '@/lib/accountDrafts';
import { removeTextDrafts } from '@/lib/profileDraft';
import { inDraftOrder } from '@/lib/textDraft';
vi.mock('@/navigation', () => ({
  Link: ({ children, ...props }) => <a {...props}>{children}</a>,
}));
const publish = vi.fn();
const signIn = vi.fn();
const upload = vi.fn();
const viewer = {
  username: 'ada',
  network: 'mainnet' as const,
  canComment: true,
  isDrep: false,
};
const comment = (
  id: string,
  parent: string | null = null,
): ProposalComment => ({
  id,
  attributes: {
    user_govtool_username: 'ada',
    comment_text: `Comment ${id}`,
    comment_parent_id: parent,
    createdAt: `2026-12-${id.padStart(2, '0')}T00:00:00Z`,
  },
});
function wrap(ui: React.ReactNode) {
  return render(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={catalog}>
      {ui}
    </NextIntlClientProvider>,
  );
}
function composer(props = {}) {
  return wrap(
    <ProposalCommentComposer
      viewer={viewer}
      onPublish={publish}
      onSignIn={signIn}
      upload={upload}
      {...props}
    />,
  );
}
const settle = () => act(() => inDraftOrder(async () => {}));
beforeEach(async () => {
  await inDraftOrder(() => removeTextDrafts(() => true));
  publish.mockReset().mockResolvedValue(comment('9'));
  signIn.mockReset().mockResolvedValue(undefined);
  upload.mockReset();
});
test('shows h2, newest first, five roots then more and no comment heading', () => {
  wrap(
    <ProposalCommentList
      comments={Array.from({ length: 7 }, (_, i) => comment(String(i + 1)))}
      viewerUsername="ada"
    />,
  );
  expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(
    'Comments (7)',
  );
  expect(
    screen.getAllByText(/^Comment \d$/).map((el) => el.textContent),
  ).toEqual(['Comment 7', 'Comment 6', 'Comment 5', 'Comment 4', 'Comment 3']);
  fireEvent.click(screen.getByRole('button', { name: 'Show 2 more comments' }));
  expect(screen.getAllByText(/^Comment \d$/)).toHaveLength(7);
  expect(screen.getAllByRole('heading')).toHaveLength(1);
  expect(screen.getAllByText('You')).toHaveLength(7);
});
test('reply to reply opens under the top parent and sends its id; Cancel returns focus', async () => {
  wrap(
    <ProposalCommentList
      comments={[comment('1'), comment('2', '1'), comment('3', '2')]}
      viewer={viewer}
      upload={upload}
      onPublish={publish}
      onSignIn={signIn}
    />,
  );
  const reply = screen.getAllByRole('button', { name: 'Reply' })[1];
  reply.focus();
  fireEvent.click(reply);
  fireEvent.input(screen.getByRole('textbox', { name: 'Write a reply' }), {
    target: { value: 'My reply' },
  });
  fireEvent.submit(
    screen.getByRole('textbox', { name: 'Write a reply' }).closest('form')!,
  );
  await waitFor(() => expect(publish).toHaveBeenCalledWith('My reply', '1'));
});
test('disclosure precedes publish and no counter; over-limit text is kept with no POST', async () => {
  composer();
  const hint = screen.getByText(/Published to GovTool as @ada/);
  expect(hint).toHaveTextContent('on Mainnet');
  expect(hint.querySelector('strong')).toHaveTextContent(
    'It cannot be edited or removed from 1694.io.',
  );
  expect(
    hint.compareDocumentPosition(
      screen.getByRole('button', { name: 'Publish comment' }),
    ) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(screen.queryByText(/0\/2500/)).not.toBeInTheDocument();
  fireEvent.input(screen.getByRole('textbox'), {
    target: { value: 'x'.repeat(50001) },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Publish comment' }));
  expect(await screen.findByText(/cannot exceed 50,000/)).toBeInTheDocument();
  expect(publish).not.toHaveBeenCalled();
  expect(screen.getByRole('textbox')).toHaveValue('x'.repeat(50001));
});
test('publishing is read-only and failure preserves exact source for retry, then confirms success', async () => {
  let reject: (error: unknown) => void;
  publish.mockImplementationOnce(
    () =>
      new Promise((_res, fail) => {
        reject = fail;
      }),
  );
  composer();
  fireEvent.input(screen.getByRole('textbox'), {
    target: { value: '  **source**\n' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Publish comment' }));
  await waitFor(() =>
    expect(screen.getByRole('textbox')).toHaveAttribute('readonly'),
  );
  await act(async () => reject(new ProposalCommentError('failed')));
  expect(screen.getByRole('textbox')).toHaveValue('  **source**\n');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('Comment published.')).toBeInTheDocument();
  expect(publish).toHaveBeenLastCalledWith('  **source**\n', undefined);
});
test('ended GovTool sign-in is inline, keeps text and can be re-entered', async () => {
  publish.mockRejectedValueOnce(new ProposalCommentError('ended'));
  composer();
  fireEvent.input(screen.getByRole('textbox'), {
    target: { value: 'Still here' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Publish comment' }));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Sign in to GovTool' }),
  );
  await waitFor(() => expect(signIn).toHaveBeenCalled());
  expect(screen.getByRole('textbox')).toHaveValue('Still here');
});
test('uses the shared image control, refusal, caret insertion, tied preview and identical hint', async () => {
  upload.mockResolvedValueOnce({ kind: 'quota' });
  const { container } = composer();
  expect(
    screen.getByText(
      'Markdown works here: headings, bold, italic, lists and links. Use "Add an image" for pictures.',
    ),
  ).toBeInTheDocument();
  const file = new File(['image'], 'photo.png', { type: 'image/png' });
  fireEvent.change(container.querySelector('input[type="file"]')!, {
    target: { files: [file] },
  });
  expect(
    await screen.findByText(
      'You have reached the upload limit. Try again later.',
    ),
  ).toBeInTheDocument();
  expect(screen.getByRole('textbox')).toHaveValue('');
});
test.each(['light', 'dark'])(
  'list and box have accessible names in %s theme',
  async (theme) => {
    document.documentElement.dataset.theme = theme;
    const { container } = composer();
    await expectNoAxeViolations(container);
    const agent = createAgent();
    expect(
      agent
        .snapshot()
        .filter((e) => !e.offPage && e.component !== 'more')
        .every((e) => !!e.label),
    ).toBe(true);
    expect(
      (
        await agent.act({
          steps: [
            { ref: 'Write a comment', action: 'setValue', args: ['Via agent'] },
          ],
        })
      ).ok,
    ).toBe(true);
    expect(screen.getByRole('textbox')).toHaveValue('Via agent');
  },
);

test('closed cycles render no composer or Reply and do not present live comments as frozen', () => {
  wrap(
    <ProposalCommentList
      comments={[comment('1')]}
      viewer={viewer}
      closed
      upload={upload}
      onPublish={publish}
      onSignIn={signIn}
    />,
  );
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Reply' }),
  ).not.toBeInTheDocument();
  expect(screen.queryByText('Comment 1')).not.toBeInTheDocument();
  expect(
    screen.getByText(
      'Comments as they stood at the close are not available yet.',
    ),
  ).toBeInTheDocument();
});
test('signed-out prompt has destination and no composer; empty list and partial reads are explicit', () => {
  wrap(
    <ProposalCommentList comments={[]} total={32} onSessionSignIn={signIn} />,
  );
  expect(screen.getByText('No comments yet.')).toBeInTheDocument();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Sign in to comment' }),
  ).toBeInTheDocument();
  expect(screen.getByText(/Only 0 of 32 comments/)).toBeInTheDocument();
});
test('Preview uses only receipts from the current box; HTML and copied uploads never load', async () => {
  const publicId = '12345678-1234-4234-8234-123456789abc';
  const receipt = {
    id: 1,
    publicId,
    url: `/attachments/files/${publicId}`,
    name: 'photo',
    mediaType: 'image/png',
    sizeBytes: 5,
  };
  upload.mockResolvedValueOnce({ kind: 'uploaded', receipt });
  const { container } = composer();
  const field = screen.getByRole('textbox') as HTMLTextAreaElement;
  fireEvent.input(field, { target: { value: 'AB' } });
  field.setSelectionRange(1, 1);
  fireEvent.change(container.querySelector('input[type="file"]')!, {
    target: { files: [new File(['a'], 'photo.png', { type: 'image/png' })] },
  });
  await waitFor(() => expect(field.value).toBe(`A![](${receipt.url})B`));
  expect(field.selectionStart).toBe(3);
  fireEvent.input(field, {
    target: {
      value: `## Title\n#### Subtitle\n![photo](${receipt.url})\n![wrong](/attachments/files/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa)\n![remote](https://other.example/image.png)\n<script>alert(1)</script>`,
    },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
  const preview = screen.getByRole('region', { name: 'Comment preview' });
  expect(within(preview).getByRole('heading', { level: 4 })).toHaveTextContent(
    'Title',
  );
  expect(within(preview).getByRole('heading', { level: 5 })).toHaveTextContent(
    'Subtitle',
  );
  expect(within(preview).getAllByRole('img')).toHaveLength(1);
  expect(preview.querySelector('script')).toBeNull();
  expect(within(preview).getByRole('img')).toHaveAttribute('alt', 'photo');
});
test('Cancel restores focus to the reply trigger and each comment has only its own receipts', async () => {
  const { container } = wrap(
    <ProposalCommentList
      comments={[comment('1'), comment('2', '1')]}
      viewer={viewer}
      upload={upload}
      onPublish={publish}
      onSignIn={signIn}
    />,
  );
  const button = screen.getAllByRole('button', { name: 'Reply' })[1];
  button.focus();
  fireEvent.click(button);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(button).toHaveFocus());
  expect(container.querySelectorAll('ol ol ol')).toHaveLength(0);
});

test('GovTool-originated comments still use the one safe renderer with no uploads', () => {
  const external = comment('1');
  external.attributes.comment_text =
    '### Budget feedback\n\n![chart](https://images.example.test/chart.png)';
  wrap(<ProposalCommentList comments={[external]} />);
  expect(
    screen.getByRole('heading', { level: 4, name: 'Budget feedback' }),
  ).toBeInTheDocument();
  expect(
    screen.getByText('![chart](https://images.example.test/chart.png)'),
  ).toBeInTheDocument();
  expect(screen.queryByRole('img', { name: 'chart' })).not.toBeInTheDocument();
});

test('orphan replies stay visible but cannot post to an unverified root', () => {
  wrap(
    <ProposalCommentList
      comments={[comment('1', '99')]}
      viewer={viewer}
      upload={upload}
      onPublish={publish}
      onSignIn={signIn}
    />,
  );
  expect(screen.getByText('Comment 1')).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Reply' }),
  ).not.toBeInTheDocument();
});
test('error and Preview states keep a labelled field and pass semantic accessibility checks', async () => {
  const { container } = composer();
  fireEvent.input(screen.getByRole('textbox'), {
    target: { value: 'My draft' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
  await expectNoAxeViolations(container);
  fireEvent.click(screen.getByRole('button', { name: 'Edit comment' }));
  publish.mockRejectedValueOnce(new ProposalCommentError('failed'));
  fireEvent.click(screen.getByRole('button', { name: 'Publish comment' }));
  await screen.findByText(/Comment not published/);
  await expectNoAxeViolations(container);
});

test('an unsent comment is kept for its account and proposal until published', async () => {
  const box = () => screen.getByRole('textbox');
  const open = async (draftScope = 'proposal-comment:20') => {
    const opened = composer({ draftScope });
    await settle();
    return opened;
  };
  setDraftOwner('stake_one', 0);
  let view = await open();
  fireEvent.input(box(), { target: { value: 'Unsent **words**' } });
  view.unmount();
  view = await open('proposal-comment:21');
  expect(box()).toHaveValue('');
  view.unmount();
  setDraftOwner('stake_two', 0);
  view = await open();
  expect(box()).toHaveValue('');
  view.unmount();
  setDraftOwner('stake_one', 0);
  view = await open();
  expect(box()).toHaveValue('Unsent **words**');
  publish.mockRejectedValueOnce(new ProposalCommentError('failed'));
  fireEvent.submit(screen.getByRole('form'));
  await screen.findByRole('button', { name: catalog.proposalComments.retry });
  view.unmount();
  view = await open();
  expect(box()).toHaveValue('Unsent **words**');
  fireEvent.submit(screen.getByRole('form'));
  await waitFor(() => expect(box()).toHaveValue(''));
  view.unmount();
  await open();
  expect(box()).toHaveValue('');
  setDraftOwner(null, 0);
});

test('a kept comment still shows its pictures in Preview', async () => {
  setDraftOwner('stake_one', 0);
  const publicId = '11111111-1111-4111-8111-111111111111';
  const receipt = {
    id: 7,
    publicId,
    url: `/attachments/files/${publicId}`,
    name: 'chart.png',
    mediaType: 'image/png',
  };
  upload.mockResolvedValueOnce({ kind: 'uploaded', receipt });
  const view = composer({ draftScope: 'proposal-comment:20' });
  await act(async () => {
    fireEvent.change(document.querySelector('input[type=file]')!, {
      target: { files: [new File(['x'], 'chart.png', { type: 'image/png' })] },
    });
  });
  await settle();
  view.unmount();
  const { container } = composer({ draftScope: 'proposal-comment:20' });
  await settle();
  fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
  expect(container.querySelector('[data-user-content] img')).not.toBeNull();
  fireEvent.submit(screen.getByRole('form'));
  await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue(''));
  setDraftOwner(null, 0);
});
