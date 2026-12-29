import { act, render, screen } from '@testing-library/react';
import {
  QueryClient,
  QueryClientProvider,
  type UseQueryResult,
} from '@tanstack/react-query';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import {
  governanceSessionKey,
  useGovernanceSession,
  useVerifiedRoles,
  verifiedRolesKey,
} from '@/components/votingCenter/useVotingCenter';

vi.mock('@/auth/governanceSession', async (original) => ({
  ...(await original<object>()),
  getGovernanceSession: vi.fn(() => new Promise(() => {})),
  getVerifiedRoles: vi.fn(() => new Promise(() => {})),
}));

afterEach(() => {
  document.body.replaceChildren();
});

const describeRead = (read: UseQueryResult<unknown>) =>
  [read.status, read.fetchStatus, read.isLoading, read.data === undefined].join(
    ' ',
  );

function Session() {
  const read = useGovernanceSession();
  return read.isPending ? <i>{describeRead(read)}</i> : <p>answered</p>;
}
function PausedSession() {
  const read = useGovernanceSession(false);
  return read.isPending ? <i>{describeRead(read)}</i> : <p>answered</p>;
}
function Roles() {
  const read = useVerifiedRoles();
  return read.isPending ? <i>{describeRead(read)}</i> : <p>answered</p>;
}

const answered = (key: readonly string[], data: unknown) => {
  const client = new QueryClient();
  client.setQueryData(key, data);
  return client;
};

// The header reads the session first, so its answer can be cached before React
// reaches a later part of the page, whose server HTML still says "loading".
test.each([
  ['a signed-out session', Session, governanceSessionKey, null],
  ['a session read paused here', PausedSession, governanceSessionKey, null],
  ['verified roles', Roles, verifiedRolesKey, []],
])(
  '%s cached before hydration matches the server HTML, then shows',
  async (_, Read, key, data) => {
    const page = (client: QueryClient) => (
      <QueryClientProvider client={client}>
        <Read />
      </QueryClientProvider>
    );
    const container = document.createElement('div');
    document.body.append(container);
    container.innerHTML = renderToString(page(new QueryClient()));
    expect(container.querySelector('i')).not.toBeNull();
    const onRecoverableError = vi.fn();
    const root = await act(async () =>
      hydrateRoot(container, page(answered(key, data)), { onRecoverableError }),
    );
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(container).toHaveTextContent('answered');
    await act(async () => root.unmount());
  },
);

test('a part added after hydration shows the cached answer at once', () => {
  const seen: string[] = [];
  function Watch() {
    seen.push(useGovernanceSession().status);
    return <p>{seen.at(-1)}</p>;
  }
  render(
    <QueryClientProvider client={answered(governanceSessionKey, null)}>
      <Watch />
    </QueryClientProvider>,
  );
  expect(screen.getByText('success')).toBeInTheDocument();
  expect(new Set(seen)).toEqual(new Set(['success']));
});
