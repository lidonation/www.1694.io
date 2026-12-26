import { expect, test } from 'vitest';
import { ToolError } from '../../../../packages/agent-tools/src/tool-error';
import recordedNotes from './fixtures/noteResponses.json';
import { run, siteUrl } from './runRecorded';

const drep = `drep1${'q'.repeat(51)}`;
const action = `gov_action1${'q'.repeat(59)}`;
const stake = `stake1${'q'.repeat(53)}`;
const hash = 'ab'.repeat(32);
const { note } = recordedNotes;

const pages: [string, string | number, Record<string, unknown>, string][] = [
  ['drep', drep, { [`dreps/${drep}/voter`]: {} }, `dreps/${drep}`],
  [
    'drep',
    'drep_always_abstain',
    { 'dreps/drep_always_abstain/voter': {} },
    'dreps/drep_always_abstain',
  ],
  [
    'governance_action',
    `${hash}#1`,
    { [`governance-actions/${hash}#1`]: { id: action } },
    `cardano-governance-actions/${action}`,
  ],
  [
    'budget_proposal',
    `${hash}%232`,
    {
      [`actions-proposals/records/${hash}#2`]: { record: { id: `${hash}#2` } },
    },
    `cardano-governance-proposals/${hash}%232`,
  ],
  [
    'survey',
    `${hash.toUpperCase()}/0`,
    { [`surveys/${hash}/0`]: {} },
    `cardano-governance-surveys/${hash}/0`,
  ],
  [
    'survey',
    12,
    { 'surveys/govtool/proposals/12': { routeId: '12' } },
    'cardano-governance-proposals/12',
  ],
  [
    'entity',
    'old-name',
    { 'entities/old-name': { slug: 'new-name', redirected: true } },
    'cardano-treasury-funded-entities/new-name',
  ],
  [
    'mbo',
    'intersect',
    { 'funding-groups': { entries: [{ slug: 'intersect' }] } },
    'cardano-mbos-groups/intersect',
  ],
  [
    'note',
    note.id,
    { [`notes/${note.id}/single`]: note },
    `dreps/${note.author.voterId}/notes/${note.id}`,
  ],
  ['voter', stake, { [`voters/${stake}`]: {} }, `voters/${stake}`],
];

test.each(pages)('finds the page of a %s', async (type, id, answers, path) => {
  const { result } = await run('open_page', { type, id }, answers);
  expect(result).toEqual({ url: `${siteUrl}/${path}` });
});

const types = [...new Set(pages.map(([type]) => type))];
test.each(
  types.flatMap((type) =>
    [
      `https://www.1694.io/en/dreps/${drep}`,
      '//evil.example',
      `/en/dreps/${drep}`,
      '../dreps/list',
    ].map((id) => [type, id]),
  ),
)('%s: refuses the address %s without a request', async (type, id) => {
  const { outcome, requests } = await run('open_page', { type, id });
  expect(outcome).toMatchObject({
    status: 'error',
    error: {
      code: 'invalid_input',
      message: expect.stringContaining('web address is not an ID'),
    },
  });
  expect(requests).toEqual([]);
});

test('has no field for an address', async () => {
  const { outcome } = await run('open_page', {
    type: 'drep',
    id: drep,
    url: 'https://evil.example',
  });
  expect(outcome).toMatchObject({ error: { code: 'invalid_input' } });
});

test.each([
  [
    'an unknown record',
    'drep',
    drep,
    { [`dreps/${drep}/voter`]: new ToolError('not_found') },
  ],
  ['an unknown group', 'mbo', 'nobody', { 'funding-groups': [] }],
  [
    'a private note',
    'note',
    note.id,
    { [`notes/${note.id}/single`]: { ...note, visibility: 'myself' } },
  ],
])('%s has no page to open', async (_label, type, id, answers) => {
  const { outcome } = await run('open_page', { type, id }, answers);
  expect(outcome).toEqual({ status: 'not_found' });
});

test.each([
  [
    'a stake address with a mistake',
    'voter',
    stake,
    { [`voters/${stake}`]: new ToolError('invalid_input') },
    /mistyped/,
  ],
  [
    'an old GovTool number',
    'budget_proposal',
    12,
    { 'actions-proposals/records/12': new ToolError('not_found') },
    /Use search to find the proposal/,
  ],
])('says what is wrong with %s', async (_label, type, id, answers, reason) => {
  const { outcome } = await run('open_page', { type, id }, answers);
  expect(outcome).toMatchObject({
    status: 'error',
    error: { code: 'invalid_input', message: expect.stringMatching(reason) },
  });
});
