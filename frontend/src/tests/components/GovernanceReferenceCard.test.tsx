import fs from 'node:fs';
import path from 'node:path';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { AddVoteRationale } from '@/components/dreps/votes/AddVoteRationale';
import { GovernanceReferenceCard } from '@/components/governance/GovernanceReferenceCard';
import { GovernanceReferenceCompact } from '@/components/governance/GovernanceReferenceCompact';
import { GovToolCta } from '@/components/governance/GovToolCta';
import { ReferenceLabels } from '@/components/governance/ReferenceLabels';
import { resetPreferences } from '@/lib/preferences/store';
import type {
  GovernanceReference,
  ReferenceStatus,
  ReferenceType,
  ReferenceVote,
} from '@/lib/governanceReference.types';
import axiosInstance from '@/services/axiosInstance';
import { expectNoAxeViolations, renderUi } from './ui/helpers';

vi.mock('@/navigation', () => ({
  Link: ({ children, ...props }: React.ComponentProps<'a'>) => (
    <a {...props}>{children}</a>
  ),
}));
vi.mock('@/services/axiosInstance', () => ({ default: { get: vi.fn() } }));

const get = vi.mocked(axiosInstance.get);
const hash = 'ab'.repeat(32);
const id = `gov_action1${'q'.repeat(52)}`;
const anchor = { url: 'https://example.org/rationale.json', hash: 'h' };

const reference = (
  fields: Partial<GovernanceReference> = {},
): GovernanceReference => ({
  id,
  link: { id: hash, txHash: hash, index: 0 },
  found: true,
  vote: 'yes',
  type: 'info_action',
  status: 'voting_open',
  openUntilEpoch: 600,
  title: 'Fund the thing',
  votedAt: '2026-11-01T10:00:00Z',
  votedEpoch: 590,
  voteTxHash: 'cd'.repeat(32),
  rationale: null,
  ...fields,
});

function show(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return renderUi(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
}

const mark = (word: string) =>
  screen
    .getByText(word)
    .parentElement?.querySelector('[aria-hidden="true"]')
    ?.getAttribute('data-mark');

beforeEach(() => {
  resetPreferences();
  get.mockReset();
  get.mockResolvedValue({ data: { body: { comment: 'Because it helps.' } } });
});

describe('labels', () => {
  const votes: [ReferenceVote, string, string][] = [
    ['yes', 'Voted Yes', 'dot'],
    ['no', 'Voted No', 'square'],
    ['abstain', 'Abstained', 'dash'],
    ['countedAbstain', 'Counted as Abstain', 'dash'],
    ['notVoted', 'Did not vote', 'ring'],
  ];
  test.each(votes)('vote %s reads "%s" with a %s mark', (vote, word, shape) => {
    show(
      <ReferenceLabels reference={reference({ vote, status: 'expired' })} />,
    );
    expect(mark(word)).toBe(shape);
  });

  test('Yes, No and Abstain differ by the shape of the mark', () => {
    expect(new Set(votes.slice(0, 3).map(([, , shape]) => shape)).size).toBe(3);
  });

  const statuses: [ReferenceStatus, string][] = [
    ['voting_open', 'Voting open until epoch 600'],
    ['ratified', 'Ratified'],
    ['enacted', 'Enacted'],
    ['expired', 'Expired'],
    ['dropped', 'Dropped'],
    ['unknown', 'Status unknown'],
  ];
  test.each(statuses)('status %s reads "%s" with a mark', (status, word) => {
    show(<ReferenceLabels reference={reference({ status })} />);
    expect(mark(word)).toBeTruthy();
  });

  const types: [ReferenceType, string][] = [
    ['treasury_withdrawals', 'Treasury withdrawal'],
    ['parameter_change', 'Parameter change'],
    ['hard_fork_initiation', 'Hard fork'],
    ['new_committee', 'Committee update'],
    ['new_constitution', 'New constitution'],
    ['no_confidence', 'No confidence'],
    ['info_action', 'Info action'],
    ['unknown', 'Type unknown'],
  ];
  test.each(types)('type %s reads "%s" with a mark', (type, word) => {
    show(<ReferenceLabels reference={reference({ type })} />);
    expect(mark(word)).toBeTruthy();
  });

  test('an epoch is written as a plain number', () => {
    show(<ReferenceLabels reference={reference({ openUntilEpoch: 1234 })} />);
    expect(
      screen.getByText('Voting open until epoch 1234'),
    ).toBeInTheDocument();
  });

  test('voting open without a known epoch still says so', () => {
    show(<ReferenceLabels reference={reference({ openUntilEpoch: null })} />);
    expect(screen.getByText('Voting open')).toBeInTheDocument();
  });
});

const shortId = `${id.slice(0, 23)}…${id.slice(-10)}`;
const expectVoteAndId = () => {
  expect(screen.getByText('Voted Yes')).toBeInTheDocument();
  expect(screen.getByText(shortId)).toBeInTheDocument();
};

describe('full card', () => {
  test('shows labels, date, title, ID and the links out as real anchors', async () => {
    const { container } = show(
      <GovernanceReferenceCard reference={reference()} />,
    );
    expect(
      screen.getByRole('heading', { level: 3, name: 'Fund the thing' }),
    ).toBeInTheDocument();
    expect(container.querySelector('article')).toHaveAttribute(
      'id',
      `action-${id}`,
    );
    expect(container.querySelector('time')).toBeInTheDocument();
    expectVoteAndId();
    const govtool = screen.getByRole('link', {
      name: 'View on GovTool, opens in a new tab',
    });
    const adastat = screen.getByRole('link', {
      name: 'AdaStat, opens in a new tab',
    });
    expect(govtool).toHaveAttribute(
      'href',
      expect.stringContaining('gov.tools'),
    );
    expect(adastat).toHaveAttribute(
      'href',
      expect.stringContaining('adastat.net/governances/'),
    );
    for (const link of [govtool, adastat]) {
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }
    expect(
      govtool.compareDocumentPosition(adastat) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    await expectNoAxeViolations(container);
  });

  test('copy puts the whole ID on the clipboard and announces the governance action outcome', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    show(<GovernanceReferenceCard reference={reference()} />);
    expect(screen.queryByText(id)).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: 'Copy governance action ID' }),
    );
    expect(writeText).toHaveBeenCalledWith(id);
    await waitFor(() =>
      expect(
        screen
          .getAllByRole('status')
          .some(
            (status) => status.textContent === 'Governance action ID copied',
          ),
      ).toBe(true),
    );
  });

  test('a reference without any ID offers nothing to copy', () => {
    show(<GovernanceReferenceCard reference={reference({ id: '' })} />);
    expect(screen.queryByRole('button', { name: /Copy/ })).toBeNull();
    expect(screen.getByText('Voted Yes')).toBeInTheDocument();
  });

  test('has slots for the tally rows, the DRep and further actions', () => {
    show(
      <GovernanceReferenceCard
        reference={reference()}
        tally={<p>Tally rows</p>}
        drep={<a href="https://example.org/drep">A DRep</a>}
        actions={<button type="button">Add rationale</button>}
      />,
    );
    expect(screen.getByText('Tally rows')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'A DRep' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Add rationale' }),
    ).toBeInTheDocument();
  });

  test('metadata that could not be read says so and keeps the vote, ID and links', () => {
    show(<GovernanceReferenceCard reference={reference({ title: null })} />);
    expect(
      screen.getByRole('heading', { name: 'Title unavailable' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/The action ID, type and vote come from the chain/),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /GovTool/ })).toBeInTheDocument();
    expectVoteAndId();
  });

  test('an action the source does not have links to the vote transaction instead', () => {
    show(<GovernanceReferenceCard reference={reference({ found: false })} />);
    expect(
      screen.getByRole('heading', { name: 'Governance action not found' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /^View the vote transaction/ }),
    ).toHaveAttribute('href', expect.stringContaining('cd'.repeat(32)));
    expect(screen.queryByRole('link', { name: /GovTool/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /AdaStat/ })).toBeNull();
    expectVoteAndId();
  });

  test('a missing action without a vote transaction shows text, never an empty link', () => {
    const { container } = show(
      <GovernanceReferenceCard
        reference={reference({ found: false, voteTxHash: null })}
      />,
    );
    expect(screen.getByText('Governance action not found')).toBeInTheDocument();
    expect(
      container.querySelectorAll('a:not([href]), a[href=""]'),
    ).toHaveLength(0);
    expectVoteAndId();
  });

  test('unknown type and status are labelled, never blank', () => {
    show(
      <GovernanceReferenceCard
        reference={reference({ type: 'unknown', status: 'unknown' })}
      />,
    );
    expect(screen.getByText('Type unknown')).toBeInTheDocument();
    expect(screen.getByText('Status unknown')).toBeInTheDocument();
    expectVoteAndId();
  });

  test('no rationale says so', () => {
    show(<GovernanceReferenceCard reference={reference()} />);
    expect(screen.getByText('No rationale published.')).toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
    expectVoteAndId();
  });

  test('an unknown date is words in the warning colour, in the date position', () => {
    const { container } = show(
      <GovernanceReferenceCard reference={reference({ votedAt: null })} />,
    );
    expect(screen.getByText('Date unknown').closest('span')).toHaveClass(
      'text-status-warning',
    );
    expect(container.querySelector('time')).toBeNull();
    expectVoteAndId();
  });

  test('a rationale that fails to load offers Try again and the file, then shows the text as written', async () => {
    get.mockReset();
    get.mockRejectedValueOnce(new Error('gateway'));
    get.mockResolvedValue({
      data: { body: { comment: 'Weil es hilft.\\n\\n**Wirklich.**' } },
    });
    show(
      <GovernanceReferenceCard reference={reference({ rationale: anchor })} />,
    );
    expect(
      await screen.findByText('The rationale file could not be loaded.'),
    ).toBeInTheDocument();
    expectVoteAndId();
    expect(
      screen.getByRole('link', { name: /^Open the rationale file/ }),
    ).toHaveAttribute('href', anchor.url);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    const more = await screen.findByRole('button', {
      name: 'Read full rationale',
    });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText(/Weil es hilft\./)).toHaveClass('line-clamp-2');
    fireEvent.click(more);
    const text = await screen.findByText('Weil es hilft.');
    expect(text.closest('[translate="no"]')).toBeInTheDocument();
    expect(screen.getByText('Wirklich.').tagName).toBe('STRONG');
    expect(screen.getByRole('button', { name: 'Show less' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(
      screen.queryByText('The rationale file could not be loaded.'),
    ).toBeNull();
  });

  test.each([true, false])(
    'the not-voted card has no date and no rationale block; muted=%s keeps the badge outlined',
    (muted) => {
      const { container } = show(
        <GovernanceReferenceCard
          muted={muted}
          reference={reference({
            vote: 'notVoted',
            status: 'expired',
            votedAt: null,
            rationale: null,
          })}
        />,
      );
      expect(container.querySelector('time')).toBeNull();
      expect(screen.queryByText('Date unknown')).toBeNull();
      expect(screen.queryByText('No rationale published.')).toBeNull();
      expect(
        screen.getByText('This DRep did not vote on this action.'),
      ).toBeInTheDocument();
      expect(screen.getByText('Did not vote').parentElement).toHaveAttribute(
        'data-outlined',
        'true',
      );
      const article = container.querySelector('article')!;
      if (muted) expect(article).toHaveAttribute('data-muted', 'true');
      else expect(article).not.toHaveAttribute('data-muted');
    },
  );
});

describe('compact card', () => {
  const long = 'A very long governance action title '.repeat(12).trim();

  test('truncates a long title and keeps the whole title for assistive technology', () => {
    show(
      <GovernanceReferenceCompact
        drepId="drep1xyz"
        reference={reference({ title: long })}
      />,
    );
    const heading = screen.getByRole('heading', { level: 3, name: long });
    expect(heading).toHaveClass('line-clamp-3', 'md:line-clamp-2');
    expect(heading).toHaveAttribute('title', long);
  });

  test('has one link out, Rationale and tally to the Votes tab at that action, and no tally', () => {
    const { container } = show(
      <GovernanceReferenceCompact drepId="drep1xyz" reference={reference()} />,
    );
    expect(
      screen.getByRole('link', { name: 'View on GovTool, opens in a new tab' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /AdaStat/ })).toBeNull();
    expect(
      screen.getByRole('link', { name: 'Rationale and tally' }),
    ).toHaveAttribute(
      'href',
      `/dreps/drep1xyz/votes?action=${id}#action-${id}`,
    );
    expect(container.querySelector('time')).toBeNull();
    expectVoteAndId();
  });

  test('quotes the rationale when there is one', async () => {
    show(
      <GovernanceReferenceCompact
        drepId="drep1xyz"
        reference={reference({ rationale: anchor })}
      />,
    );
    const quote = await screen.findByText('“Because it helps.”');
    expect(quote).toHaveClass('line-clamp-2');
    expect(quote).toHaveAttribute('translate', 'no');
  });

  test('a missing action keeps the vote and ID and links to the vote transaction only', () => {
    show(
      <GovernanceReferenceCompact
        drepId="drep1xyz"
        reference={reference({ found: false })}
      />,
    );
    expect(
      screen.getByRole('heading', { name: 'Governance action not found' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /^View the vote transaction/ }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /GovTool/ })).toBeNull();
    expect(
      screen.queryByRole('link', { name: 'Rationale and tally' }),
    ).toBeNull();
    expectVoteAndId();
  });
});

describe('GovTool call to action', () => {
  test('names GovTool, says why and links there in a new tab', async () => {
    const { container } = show(
      <GovToolCta actionId={{ id: hash, txHash: hash, index: 0 }} />,
    );
    expect(screen.getByText('Voting happens on GovTool')).toBeInTheDocument();
    expect(
      screen.getByText(/^Opens (preview\.)?gov\.tools in a new tab$/),
    ).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /^Vote on GovTool/ });
    expect(link).toHaveAttribute('href', expect.stringContaining('gov.tools'));
    expect(link).toHaveAttribute('href', expect.stringContaining(hash));
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    await expectNoAxeViolations(container);
  });

  test('an ID it cannot read still leads to GovTool', () => {
    show(<GovToolCta actionId="gov_action1broken" />);
    expect(
      screen.getByRole('link', { name: /^Vote on GovTool/ }),
    ).toHaveAttribute('href', expect.stringContaining('gov.tools'));
  });
});

test('the card parts read no host, no environment and no preference themselves', () => {
  const directory = 'src/components/governance';
  const offenders = fs
    .readdirSync(directory)
    .filter((file) =>
      /gov\.tools|adastat\.net|cardanoscan|cexplorer|process\.env|usePreferences|lib\/preferences|external\/config|constants\/urls/.test(
        fs.readFileSync(path.join(directory, file), 'utf8'),
      ),
    );
  expect(offenders).toEqual([]);
});

test('a malformed date uses the explicit unknown-date label', () => {
  show(
    <GovernanceReferenceCard
      reference={reference({ votedAt: 'not a date' })}
    />,
  );
  expect(screen.getByText('Date unknown')).toBeInTheDocument();
});

test.each<ReferenceVote>(['countedAbstain', 'countedYes', 'countedNo'])(
  'automatic %s never offers to publish a DRep vote rationale',
  (vote) => {
    const { container } = show(
      <AddVoteRationale reference={reference({ vote })} drepId="drep1" />,
    );
    expect(container).toBeEmptyDOMElement();
  },
);

test.each<ReferenceVote>(['countedAbstain', 'countedYes', 'countedNo'])(
  'automatic %s has no cast date, so it never warns that one is unknown',
  (vote) => {
    show(
      <GovernanceReferenceCard
        reference={reference({ vote, votedAt: null, votedEpoch: null })}
      />,
    );
    expect(screen.queryByText('Date unknown')).not.toBeInTheDocument();
  },
);

test('full layout exposes a tally column only when a tally exists and retains reading order', () => {
  const view = show(
    <GovernanceReferenceCard
      reference={reference()}
      tally={<div>Tally fixture</div>}
    />,
  );
  expect(
    view.container.querySelector('[data-reference-tally]'),
  ).toHaveTextContent('Tally fixture');
  expect(view.container.querySelector('.reference-full-layout')).toHaveStyle({
    gridTemplateRows: 'repeat(4, auto)',
  });
  const title = screen.getByRole('heading', { name: 'Fund the thing' });
  const tally = screen.getByText('Tally fixture');
  expect(
    title.compareDocumentPosition(tally) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  view.unmount();
  const noTally = show(
    <GovernanceReferenceCard reference={reference({ found: false })} />,
  );
  expect(noTally.container.querySelector('[data-reference-tally]')).toBeNull();
});
