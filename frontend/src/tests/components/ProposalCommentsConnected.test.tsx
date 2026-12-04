import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import ProposalComments from '@/components/proposals/ProposalComments';
import { clearSession, startSession } from '@/auth/sessionState';
import { AuthMethod } from '../../../types/auth';
import { detailFromEnvelope } from '@/lib/proposalDetail';
import { envelope } from '@/dev/fixtures/proposalDetail';
import catalog from '../../../messages/en.json';
const api = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  signIn: vi.fn(),
  requestSignIn: vi.fn(),
}));
vi.mock('@/navigation', () => ({
  Link: ({ children, ...props }) => <a {...props}>{children}</a>,
}));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({ requestSignIn: api.requestSignIn }),
}));
vi.mock('@/hooks/usePollGovtoolSignIn', () => ({
  usePollGovtoolSignIn: () => api.signIn,
}));
vi.mock('@/services/axiosInstance', () => ({
  default: { get: api.get, post: api.post },
}));
const eligibility = {
  canComment: true,
  canRespond: false,
  canChange: false,
  canWithdraw: false,
  reason: 'not_a_drep',
  reasonText: null,
  drepId: null,
  drepName: null,
  votingPowerAda: null,
  response: null,
  network: 'preview',
  publishedTo: 'GovTool',
  pollId: '2',
  signing: { stakeKey: 'serverStake', drepId: null },
};
let eligible = { ...eligibility };
let username = 'ada';
let receiptId = 8;
const comment = (source = 'First') => ({
  id: receiptId,
  attributes: {
    comment_text: source,
    comment_parent_id: null,
    user_govtool_username: 'ada',
    createdAt: '2026-12-03T19:00:00Z',
    uploads: [],
  },
});
beforeEach(() => {
  clearSession();
  startSession({
    stakeKey: 'serverStake',
    loginMethod: AuthMethod.HOT_WALLET,
    expiresAt: '2030-01-01T00:00:00Z',
  });
  eligible = { ...eligibility };
  username = 'ada';
  receiptId = 8;
  api.get.mockReset().mockImplementation((path) => {
    if (path.includes('/eligibility'))
      return Promise.resolve({ data: eligible });
    if (path.includes('auth/govtool/status'))
      return Promise.resolve({
        data: {
          authenticated: true,
          staySignedIn: true,
          user: { govtool_username: username },
        },
      });
    return Promise.resolve({
      data: { data: [], meta: { pagination: { total: 0 } } },
    });
  });
  api.post
    .mockReset()
    .mockImplementation((_path, body) =>
      Promise.resolve({ data: { data: comment(body.data.comment_text) } }),
    );
  api.signIn.mockReset();
});
function mount(closed = false) {
  const detail = detailFromEnvelope(envelope)!;
  if (closed) detail.record!.cycle.state = 'closed';
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={catalog}>
        <ProposalComments id="20" detail={detail} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}
test('holder uses API username/network and publishes only source/parent, then receipt first', async () => {
  mount();
  const field = await screen.findByRole('textbox');
  expect(
    screen.getByText(/Published to GovTool as @ada, on Preview/),
  ).toBeInTheDocument();
  fireEvent.input(field, { target: { value: '**exact**' } });
  fireEvent.click(screen.getByRole('button', { name: 'Publish comment' }));
  await waitFor(() => expect(api.post).toHaveBeenCalledOnce());
  expect(api.post.mock.calls[0][1]).toEqual({
    data: { comment_text: '**exact**' },
  });
  expect(await screen.findByText('Comment published.')).toBeInTheDocument();
  expect(screen.getByText('exact')).toBeInTheDocument();
});
test('changed network stops the POST, refreshes disclosure and keeps the draft', async () => {
  mount();
  const field = await screen.findByRole('textbox');
  fireEvent.input(field, { target: { value: 'draft' } });
  eligible = { ...eligible, network: 'mainnet' };
  fireEvent.click(screen.getByRole('button', { name: 'Publish comment' }));
  expect(
    await screen.findByText(/publishing details changed/),
  ).toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();
  expect(screen.getByRole('textbox')).toHaveValue('draft');
  expect(screen.getByText(/on Mainnet/)).toBeInTheDocument();
});
test('new session during preflight cannot publish old-account source', async () => {
  mount();
  const field = await screen.findByRole('textbox');
  fireEvent.input(field, { target: { value: 'draft' } });
  api.get.mockImplementationOnce(async () => {
    clearSession();
    return { data: eligible };
  });
  fireEvent.click(screen.getByRole('button', { name: 'Publish comment' }));
  await waitFor(() =>
    expect(screen.queryByText(/GovTool sign-in has ended/)).toBeInTheDocument(),
  );
  expect(api.post).not.toHaveBeenCalled();
});
test('closed cycles do not fetch current comments or mount a draft', async () => {
  mount(true);
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(api.get).not.toHaveBeenCalled();
  expect(screen.getByText(/as they stood at the close/)).toBeInTheDocument();
});
test('a failed preflight read is retryable and does not end the GovTool sign-in', async () => {
  mount();
  const field = await screen.findByRole('textbox');
  fireEvent.input(field, { target: { value: 'draft' } });
  api.get.mockImplementationOnce(() => Promise.reject(new Error('offline')));
  fireEvent.click(screen.getByRole('button', { name: 'Publish comment' }));
  expect(await screen.findByText(/Comment not published/)).toBeInTheDocument();
  expect(
    screen.queryByText(/GovTool sign-in has ended/),
  ).not.toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();
  expect(screen.getByRole('textbox')).toHaveValue('draft');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(api.post).toHaveBeenCalledOnce());
});
test('the heading states no count until comments are loaded', async () => {
  mount(true);
  expect(
    screen.getByRole('heading', { level: 2, name: 'Comments' }),
  ).toBeInTheDocument();
});
