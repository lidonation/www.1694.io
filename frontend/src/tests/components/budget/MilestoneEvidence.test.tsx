import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ProposalOnchain } from '@/components/budget/ProposalOnchain';
import { ActionTreasury } from '@/components/governance/GovernanceActionFunding';
import { locales } from '@/constants/locales';
import { onchainEnvelope } from '@/dev/fixtures/proposalOnchain';
import {
  trackedDistributions,
  trackedTreasury,
} from '@/dev/fixtures/treasuryTracking';
import { detailFromEnvelope } from '@/lib/proposalDetail';
import { actionCards } from '@/services/requests/governanceActionCards.contract';
import { expectNoAxeViolations, renderUi } from '../ui/helpers';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime('2026-12-28T12:00:00Z');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const cards = ['action', 'proposal'] as const;
/** The four milestones paid, ready, scheduled and paused, with what Sundae says of them. */
function show(
  card: (typeof cards)[number] = 'action',
  evidence?: unknown,
  locale = 'en',
  catalog?: object,
) {
  const [contract] = trackedDistributions.stablecoin.contracts;
  const distribution = {
    ...trackedDistributions.stablecoin,
    contracts: [
      { ...contract, ...(evidence === undefined ? {} : { evidence }) },
    ],
  };
  if (card === 'action') {
    const treasury = trackedTreasury('stablecoin');
    return renderUi(
      <ActionTreasury
        treasury={actionCards.shape.treasury.parse({
          ...treasury,
          distribution: { ...treasury.distribution, ...distribution },
        })}
        status="enacted"
        groupName="Intersect"
      />,
      locale,
      catalog,
    );
  }
  const envelope = onchainEnvelope();
  const { record } = detailFromEnvelope({
    ...envelope,
    record: { ...envelope.record, distribution },
  })!;
  return renderUi(<ProposalOnchain record={record!} />, locale, catalog);
}
/** Opens a milestone's text by keyboard, and gives its row. */
function open(name: string) {
  const trigger = screen.getByRole('button', { name });
  fireEvent.keyDown(trigger, { key: 'Enter' });
  expect(trigger).toHaveAttribute('aria-expanded', 'true');
  return trigger.closest('li')!;
}
/** The text under each label of an open milestone. */
const facts = (row: HTMLElement) =>
  Object.fromEntries(
    [...row.querySelectorAll('dt')].map((dt) => [
      dt.textContent,
      dt.nextElementSibling!.textContent,
    ]),
  );

test.each(cards)(
  'the %s page keeps every milestone closed, and says why one was paid when it is opened',
  async (card) => {
    const { container } = show(card);
    const triggers = screen.getAllByRole('button', { name: /MS-\d$/ });
    expect(triggers.map((b) => b.getAttribute('aria-expanded'))).toEqual(
      Array(4).fill('false'),
    );
    expect(container).not.toHaveTextContent('Acceptance criteria');

    const row = open('Evidence and approvals MS-1');
    expect(within(row).getByText(/^From Sundae, read on/)).toHaveTextContent(
      'From Sundae, read on December 26, 2026',
    );
    expect(facts(row)).toEqual({
      'Reason for an earlier pause': 'No MAFs submitted',
      'Why it resumed': 'Evidence reviewed and uploaded.',
      Description: 'MS16.2 - Alpha version of the backend',
      'Acceptance criteria':
        'Release in the open source repository.\nLive version on a testnet, <b>with a rough UI</b>.',
      Evidence: expect.stringMatching(
        /^Submitted on September 2, 2026Signed acceptance form/,
      ),
      Approvals: expect.stringMatching(
        /^Approved on September 2, 2026Evidence reviewed and approved\.Signer’s key hash69463ff5…bbc434fd/,
      ),
    });
    await expectNoAxeViolations(container);

    fireEvent.keyDown(
      screen.getByRole('button', { name: 'Evidence and approvals MS-1' }),
      { key: ' ' },
    );
    expect(container).not.toHaveTextContent('Acceptance criteria');
  },
);

test('text from Sundae is never markup, and only https and IPFS addresses are links', () => {
  show();
  const row = open('Evidence and approvals MS-1');
  expect(row.querySelector('b, script')).toBeNull();
  const files = within(row).getAllByRole('listitem');
  expect(
    files.map((file) => [
      file.textContent!.replace(/opens in.*$/i, '').trim(),
      file.querySelector('a')?.getAttribute('href'),
    ]),
  ).toEqual([
    [
      expect.stringContaining('IOE_MS16.2_MAF_signed'),
      'https://ipfs.2lovelaces.com/cid/bafybeie4hnbuvkrjjfwy6k72325l3t2ph4t2ptkjhoh2zqegb5y634akie',
    ],
    [
      expect.stringContaining('Report'),
      'https://drive.google.com/file/d/1/view',
    ],
    ['Script', undefined],
    ['Evidence file', undefined],
  ]);
  expect(row.innerHTML).not.toMatch(/javascript:|http:\/\/example/);
});

test("copying a signer's key hash does not say that an action ID was copied", async () => {
  const writeText = vi.fn(() => Promise.resolve());
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
  show();
  const row = open('Evidence and approvals MS-1');
  await act(async () => {
    fireEvent.click(
      within(row).getByRole('button', { name: 'Copy the signer’s key hash' }),
    );
  });
  expect(writeText).toHaveBeenCalledWith(
    '69463ff5fe094dd65ef41de954edf61ce3cd6d3e9861060dbbc434fd',
  );
  expect(within(row).getByRole('status')).toHaveTextContent(/^Copied$/);
});

test('evidence that is not required is not the same as evidence that is missing', () => {
  show();
  expect(facts(open('Evidence and approvals MS-2'))).toEqual({
    'Acceptance criteria': 'None published',
    Evidence: 'No evidence is required for this milestone.',
    Approvals: 'None published',
  });
  expect(facts(open('Evidence and approvals MS-3'))).toEqual({
    'Acceptance criteria': 'None published',
    Evidence: 'None published',
    Approvals: 'None published',
  });
});

test('a paused milestone gives its reason first, and nothing about an older pause', () => {
  show();
  const said = facts(open('Reason for the pause and evidence MS-4'));
  expect(Object.entries(said).slice(0, 2)).toEqual([
    ['Reason for the pause', 'No MAF Submitted'],
    ['Needed to resume', 'MAF to be submitted'],
  ]);
  expect(Object.values(said)).not.toContain('About an older pause');
});

test('a milestone that Sundae does not list says so, with the date', () => {
  show('action', { readAt: '2026-12-26T03:00:00.000Z', milestones: [] });
  const row = open('Evidence and approvals MS-1');
  expect(row).toHaveTextContent('read on December 26, 2026');
  expect(row).toHaveTextContent(
    'Sundae publishes nothing about this milestone.',
  );
});

test.each([
  ['was never read', null],
  ['has another form', { readAt: 'yesterday', milestones: [{}] }],
])('when Sundae %s, the figures stay', (_, evidence) => {
  show('proposal', evidence);
  const row = open('Evidence and approvals MS-1');
  expect(row).toHaveTextContent('The evidence could not be read from Sundae.');
  expect(row).not.toHaveTextContent('From Sundae, read on');
  expect(row).toHaveTextContent(/18,474\.4974 USDM/);
  expect(row).toHaveTextContent('Paid on August 20, 2026');
});

test.each(locales.variants)('%s has every word of it', async (locale) => {
  const { default: catalog } = await import(
    `../../../../messages/${locale}.json`
  );
  const { container } = show('action', undefined, locale, catalog);
  for (const trigger of container.querySelectorAll('ol li > div > button'))
    fireEvent.keyDown(trigger, { key: 'Enter' });
  expect(container.querySelectorAll('ol dl')).toHaveLength(4);
  expect(container.textContent).not.toMatch(
    /treasuryTracking\.|\{\w+\}|<\/?date>/,
  );
});
