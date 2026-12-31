import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { EntityWorkRequest } from '@/components/entities/EntityWorkRequest';
import type { EntityBodyOfWork } from '@/lib/entityBodyOfWork';
import workFixture from '../../../../cypress/fixtures/entity-body-of-work.json';
import { expectNoAxeViolations, renderUi } from '../ui/helpers';

const work = workFixture as unknown as EntityBodyOfWork;
const proof = 'https://example.test/report';
const address = 'https://github.com/kijani/new-tool';
const receipt = {
  id: '12345678-1234-4234-8234-123456789012',
  kind: 'suggest_work',
  submittedAt: '2026-12-30T10:00:00Z',
};
const linked = work.repositories.find(({ awards }) =>
  awards.some(({ award, organisation }) => award && !organisation),
)!;
const direct = linked.awards.find(
  ({ award, organisation }) => award && !organisation,
)!.award!;

afterEach(() => vi.unstubAllGlobals());

function view(answers: Response[] = [], record: EntityBodyOfWork = work) {
  const fetch = vi.fn();
  for (const answer of answers) fetch.mockResolvedValueOnce(answer);
  vi.stubGlobal('fetch', fetch);
  const close = vi.fn();
  const result = renderUi(
    <EntityWorkRequest
      slug="kijani-labs"
      name="Kijani Labs"
      work={record}
      onClose={close}
    />,
  );
  return { ...result, fetch, close };
}
const type = (label: string, value: string) =>
  fireEvent.input(screen.getByLabelText(label), { target: { value } });
const send = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
const sentBody = (fetch: ReturnType<typeof vi.fn>) => {
  const [url, init] = fetch.mock.calls.at(-1)!;
  expect(url).toMatch(/\/entities\/kijani-labs\/tie-requests$/);
  return JSON.parse(init.body);
};
async function choose(control: RegExp, option: string | RegExp) {
  fireEvent.click(screen.getByRole('combobox', { name: control }));
  fireEvent.click(await screen.findByRole('option', { name: option }));
}

test('checks the fields before it sends a repository, and says that nothing changes yet', async () => {
  const { container, fetch } = view([Response.json(receipt)]);
  expect(
    screen.getByRole('dialog', {
      name: 'Suggest work or report a wrong link',
    }),
  ).toBeVisible();
  type('Its address on GitHub', 'https://gitlab.com/kijani/new-tool');
  type('A public page that shows it', 'our report');
  send();
  expect(
    await screen.findByText(/Use the address of a public repository on GitHub/),
  ).toBeVisible();
  expect(
    screen.getByText('Use an https:// address without a username or password.'),
  ).toBeVisible();
  expect(fetch).not.toHaveBeenCalled();

  type('Its address on GitHub', address);
  type('A public page that shows it', proof);
  await expectNoAxeViolations(container);
  send();
  await screen.findByText('Request sent');
  expect(sentBody(fetch)).toEqual({
    kind: 'suggest_work',
    work: { kind: 'github_repository', address },
    evidenceUrl: proof,
  });
  expect(
    screen.getByText(/The page of Kijani Labs stays as it is until then/),
  ).toBeVisible();
});

test('sends an app with the award it belongs to', async () => {
  const { fetch } = view([Response.json(receipt)]);
  const award = work.awardsWithoutWork[0];
  fireEvent.click(screen.getByRole('radio', { name: 'An app' }));
  type('Its name on the cardano.org leaderboard', ' Kijani Swap ');
  type('A public page that shows it', proof);
  await choose(/^Award/, award.title!);
  send();
  await screen.findByText('Request sent');
  expect(sentBody(fetch)).toEqual({
    kind: 'suggest_work',
    work: { kind: 'leaderboard_app', name: 'Kijani Swap' },
    award: { source: award.source, id: award.id },
    evidenceUrl: proof,
  });
});

test('reports a wrong link that is chosen from the page', async () => {
  const { fetch } = view([Response.json(receipt)]);
  fireEvent.click(
    screen.getByRole('radio', { name: 'A link to an award is wrong' }),
  );
  type('A public page that shows it', proof);
  send();
  expect(
    await screen.findByText('Choose the link that is wrong.'),
  ).toBeVisible();
  expect(fetch).not.toHaveBeenCalled();
  await choose(
    /^Wrong link/,
    `${linked.name}: ${direct.title?.trim() || direct.id}`,
  );
  send();
  await screen.findByText('Request sent');
  expect(sentBody(fetch)).toEqual({
    kind: 'report_link',
    work: { kind: 'github_repository', ref: linked.name.toLowerCase() },
    award: { source: direct.source, id: direct.id },
    evidenceUrl: proof,
  });
});

test('names a link to a whole organisation once, and offers no report without links', async () => {
  const organised = {
    ...work,
    apps: [],
    repositories: ['one', 'two'].map((name) => ({
      ...linked,
      name: `kijani/${name}`,
      awards: [
        {
          link: 'confirmed' as const,
          organisation: 'kijani',
          source: direct.source,
          award: direct,
        },
      ],
    })),
  };
  const { unmount } = view([], organised);
  fireEvent.click(
    screen.getByRole('radio', { name: 'A link to an award is wrong' }),
  );
  fireEvent.click(screen.getByRole('combobox', { name: /^Wrong link/ }));
  expect(await screen.findAllByRole('option')).toHaveLength(2);
  expect(
    screen.getByRole('option', { name: /^kijani \(the whole organisation\):/ }),
  ).toBeVisible();
  unmount();

  view([], { ...work, repositories: [], apps: [], awardsWithoutWork: [] });
  expect(screen.queryByRole('radio', { name: /is wrong/ })).toBeNull();
  expect(screen.queryByRole('combobox')).toBeNull();
});

test('says why nothing was sent and keeps what was written', async () => {
  const answer = (status: number) => new Response('{}', { status });
  const { close, fetch } = view([answer(422), answer(409), answer(503)]);
  type('Its address on GitHub', address);
  type('A public page that shows it', proof);
  for (const title of [
    'Repository not found',
    'There is nothing to send',
    'We could not send your request',
  ]) {
    send();
    expect(await screen.findByText(title)).toBeVisible();
    expect(screen.getByLabelText('Its address on GitHub')).toHaveValue(address);
  }
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(close).toHaveBeenCalled());
  expect(fetch).toHaveBeenCalledTimes(3);
});
