import { describe, expect, it, vi } from 'vitest';
import type { OgNode } from '../kit';
import { ogContentHash } from '../og-hash';
import { OgRenderRunner } from '../og-render';
import { OgRenderer } from '../og-renderer';
import { OgTypeRegistry } from '../og-type';
import { BUDGET_PROPOSAL_OG_THROTTLE_MS } from '../queue';
import {
  backendBudgetProposalReader,
  BUDGET_PROPOSAL_OG,
  budgetProposalOg,
  budgetProposalType,
  linkedActionId,
  renderBudgetProposal,
  type BudgetActionSource,
  type BudgetProposalReader,
  type BudgetProposalSource,
} from './budget-proposal';

const ID = 'b3d452bff7769d7f557ec6b8974760ee6c5e496c276652b654032966621e0ccf#4';
const ACTION = 'gov_action1fixture';
/** The kit draws ADA's non-breaking space as a plain one. */
const NBSP = ' ';

/** The proposal behind the Penpot board "OG — Budget proposal — open" (#790). */
const proposal = (
  overrides: Partial<BudgetProposalSource['record']> = {},
): BudgetProposalSource['record'] => ({
  id: ID,
  title: 'Intersect 2027 Open Source Committee operating budget',
  requested: { availability: 'reported', value: 3_750_000 },
  action: { id: ACTION, status: 'voting' },
  ...overrides,
});

/** Its linked action: DReps 54.2% of 67%, CC 6 of 7, 71.8% of stake voted. */
const action = (
  overrides: Partial<BudgetActionSource> = {},
): BudgetActionSource => ({
  id: ACTION,
  title: 'Withdraw ₳ 3,750,000',
  type: 'treasury-withdrawal',
  status: 'voting',
  expirationEpoch: 612,
  lifecycle: { ratification: null, enactment: null, expiry: null, drop: null },
  votes: {
    tallyState: 'open',
    votingBodies: ['drep', 'committee'],
    tallies: [
      {
        body: 'drep',
        yesPercentage: 54.2,
        threshold: 67,
        membersSeated: null,
        seatedYes: null,
      },
      {
        body: 'committee',
        yesPercentage: 85.71,
        threshold: 66.666666,
        membersSeated: 7,
        seatedYes: 6,
      },
    ],
    cast: [
      {
        body: 'drep',
        yesStakeLovelace: '12000000000000000',
        noStakeLovelace: '3000000000000000',
        abstainStakeLovelace: '1900000000000000',
        didNotVoteStakeLovelace: '6638000000000000',
      },
      {
        body: 'committee',
        yesStakeLovelace: null,
        noStakeLovelace: null,
        abstainStakeLovelace: null,
        didNotVoteStakeLovelace: null,
      },
    ],
  },
  ...overrides,
});

const enacted = () =>
  action({
    status: 'enacted',
    lifecycle: {
      ratification: { epoch: 603 },
      enactment: { epoch: 604 },
      expiry: null,
      drop: null,
    },
  });

const texts = (node: OgNode): string[] => {
  if (node === null || node === undefined || node === false) return [];
  if (typeof node === 'string' || typeof node === 'number')
    return [String(node)];
  if (Array.isArray(node)) return node.flatMap(texts);
  return texts(node.props.children);
};
const pngSize = (png: Buffer) => ({
  width: png.readUInt32BE(16),
  height: png.readUInt32BE(20),
});

const reader = (
  record: BudgetProposalSource['record'] | null,
  linked: BudgetActionSource | null = action(),
  live: string[] = [ID],
): BudgetProposalReader => ({
  proposal: vi.fn(async () => record),
  action: vi.fn(async () => linked),
  liveIds: vi.fn(async () => live),
  allIds: vi.fn(async () => live),
});

describe('budget proposal OG image', () => {
  it('draws the open Penpot board text, in order, and renders a 1200×630 PNG', async () => {
    const node = renderBudgetProposal(budgetProposalOg(proposal(), action()));
    expect(texts(node)).toEqual([
      'Budget proposal',
      'Open',
      'Intersect 2027 Open Source Committee operating budget',
      `Requested ₳${NBSP}3,750,000`,
      'DReps',
      '54.2% Yes',
      '· needs 67%',
      'Constitutional Committee',
      '6 of 7 Yes',
      '· needs 66.67%',
      'Turnout',
      '71.8% of active stake',
      `₳${NBSP}16.9B stake voted`,
      '1694.io · by 2 Lovelaces',
    ]);
    expect(node).toMatchSnapshot();
    const png = await new OgRenderer().png(node);
    expect(pngSize(png)).toEqual({ width: 1200, height: 630 });
  });

  it('draws the enacted board: green chip and the withdrawal epoch', async () => {
    const node = renderBudgetProposal(budgetProposalOg(proposal(), enacted()));
    const drawn = texts(node);
    expect(drawn.slice(1, 4)).toEqual([
      'Enacted',
      'Intersect 2027 Open Source Committee operating budget',
      `Requested ₳${NBSP}3,750,000 · withdrawn epoch 604`,
    ]);
    expect(node).toMatchSnapshot();
    const png = await new OgRenderer().png(node);
    expect(pngSize(png)).toEqual({ width: 1200, height: 630 });
  });

  it('labels each status and shows the withdrawal epoch only once enacted', () => {
    const cases = [
      ['voting', 'Open'],
      ['ratified', 'Ratified'],
      ['expired', 'Expired'],
      ['dropped', 'Dropped'],
    ] as const;
    for (const [status, chip] of cases) {
      const drawn = texts(
        renderBudgetProposal(
          budgetProposalOg(
            proposal(),
            action({ status, lifecycle: enacted().lifecycle }),
          ),
        ),
      );
      expect(drawn).toContain(chip);
      expect(drawn.join('\n')).not.toMatch(/withdrawn epoch/);
    }
  });

  it('leaves out the amount when it is not published and the turnout when stake is unknown', () => {
    const quiet = action();
    quiet.votes.cast = [];
    const data = budgetProposalOg(
      proposal({ requested: { availability: 'not published' } }),
      quiet,
    );
    expect(data).toMatchObject({ requestedAda: null, turnout: null });
    const drawn = texts(renderBudgetProposal(data));
    expect(drawn.join('\n')).not.toMatch(/Requested|Turnout/);
  });

  it('reads the linked action from a bare or an imported envelope only', () => {
    expect(linkedActionId({ id: ACTION })).toBe(ACTION);
    expect(
      linkedActionId({ availability: 'imported', action: { id: ACTION } }),
    ).toBe(ACTION);
    expect(
      linkedActionId({ availability: 'unavailable', id: ACTION, reason: 'x' }),
    ).toBeNull();
    expect(linkedActionId(null)).toBeNull();
  });

  it('hashes only what the image prints: a figure change moves it, sub-display noise does not', () => {
    const definition = budgetProposalType(reader(proposal()));
    const hash = (linked: BudgetActionSource) =>
      ogContentHash(definition.hashInput(budgetProposalOg(proposal(), linked)));
    const base = hash(action());
    const noisy = action();
    noisy.votes.tallies[0].yesPercentage = 54.2001;
    noisy.votes.cast[0].didNotVoteStakeLovelace = '6638000000000001';
    expect(hash(noisy)).toBe(base);
    const moved = action();
    moved.votes.tallies[0].yesPercentage = 55.3;
    expect(hash(moved)).not.toBe(base);
    const turnout = action();
    turnout.votes.cast[0].didNotVoteStakeLovelace = '5000000000000000';
    expect(hash(turnout)).not.toBe(base);
    expect(hash(enacted())).not.toBe(base);
  });

  it('draws the figures in the language of the page', async () => {
    const definition = budgetProposalType(reader(proposal(), action()));
    const model = await definition.source(ID);
    const drawn = texts(renderBudgetProposal(model('de'), 'de')).join('\n');
    expect(drawn).toMatch(/\d von \d Ja/);
    expect(drawn).toMatch(/Mrd\.\sStake abgestimmt/);
    expect(drawn).not.toMatch(/ of | Yes/);
  });

  it('throttles to one hour, sweeps open ballots daily and freezes terminal proposals', async () => {
    const definition = budgetProposalType(reader(proposal(), action(), ['a']));
    expect(definition.type).toBe(BUDGET_PROPOSAL_OG);
    expect(definition.cadence.throttleMs).toBe(BUDGET_PROPOSAL_OG_THROTTLE_MS);
    expect(BUDGET_PROPOSAL_OG_THROTTLE_MS).toBe(60 * 60_000);
    expect(definition.cadence.sweep?.pattern).toBe('20 3 * * *');
    await expect(definition.cadence.sweep?.ids()).resolves.toEqual(['a']);
    for (const status of ['voting', 'ratified'] as const)
      expect(
        definition.cadence.frozen?.(
          budgetProposalOg(proposal(), action({ status })),
        ),
      ).toBe(false);
    for (const status of ['enacted', 'expired', 'dropped'] as const)
      expect(
        definition.cadence.frozen?.(
          budgetProposalOg(proposal(), action({ status })),
        ),
      ).toBe(true);
  });

  it('renders the final enacted image once, then sweeps leave it frozen', async () => {
    const saved: string[] = [];
    let latest: string | null = null;
    const store = {
      latestHash: vi.fn(async () => latest),
      save: vi.fn(async (_t: string, _i: string, hash: string) => {
        saved.push(hash);
        latest = hash;
      }),
    };
    let linked = action();
    const runner = new OgRenderRunner(
      new OgTypeRegistry([
        budgetProposalType({
          proposal: async () => proposal(),
          action: async () => linked,
          liveIds: async () => [ID],
          allIds: async () => [ID],
        }),
      ]),
      store,
      { png: vi.fn(async () => Buffer.from('png')) },
      { add: vi.fn() },
    );
    const job = (source: 'event' | 'sweep') => ({
      type: BUDGET_PROPOSAL_OG,
      id: ID,
      source,
    });
    expect(await runner.render(job('event'))).toMatchObject({ rendered: true });
    linked = enacted();
    expect(await runner.render(job('event'))).toMatchObject({ rendered: true });
    linked.votes.tallies[0].yesPercentage = 10;
    expect(await runner.render(job('sweep'))).toMatchObject({
      skipped: 'frozen',
    });
    expect(saved).toHaveLength(2);
  });

  it('has no image for a proposal without an on-chain action, a missing one, or no tally yet', async () => {
    await expect(budgetProposalType(reader(null)).load(ID)).resolves.toBeNull();
    await expect(
      budgetProposalType(reader(proposal({ action: null }))).load(ID),
    ).resolves.toBeNull();
    await expect(
      budgetProposalType(reader(proposal(), null)).load(ID),
    ).resolves.toBeNull();
    const down = action();
    down.votes = { tallyState: 'unavailable', votingBodies: [], tallies: [] };
    await expect(
      budgetProposalType(reader(proposal(), down)).load(ID),
    ).resolves.toBeNull();
  });
});

describe('backend budget proposal reader', () => {
  const respond = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status });

  it('reads the proposal record and refuses another spelling of the id', async () => {
    const fetcher = vi.fn(async () => respond({ record: proposal() }));
    const read = backendBudgetProposalReader(() => 'http://backend/', fetcher);
    await expect(read.proposal(ID)).resolves.toMatchObject({ id: ID });
    expect(fetcher).toHaveBeenCalledWith(
      `http://backend/actions-proposals/records/${encodeURIComponent(ID)}`,
      expect.objectContaining({ redirect: 'error' }),
    );
    await expect(read.proposal('other')).resolves.toBeNull();
  });

  it('answers null on 404 and throws on other failures so the job retries', async () => {
    const missing = backendBudgetProposalReader(
      () => 'http://backend',
      async () => respond({}, 404),
    );
    await expect(missing.proposal(ID)).resolves.toBeNull();
    await expect(missing.action(ACTION)).resolves.toBeNull();
    const down = backendBudgetProposalReader(
      () => 'http://backend',
      async () => respond({}, 503),
    );
    await expect(down.proposal(ID)).rejects.toThrow(/503/);
  });

  it('sweeps the proposals tied to live treasury actions', async () => {
    const answers: Record<string, unknown> = {
      '/governance-actions?status=voting&type=treasury-withdrawal&pageSize=100&page=1':
        { data: [{ id: 'a1' }, { id: 'a2' }], totalPages: 1 },
      '/governance-actions?status=pending&type=treasury-withdrawal&pageSize=100&page=1':
        { data: [], totalPages: 0 },
      // Ratified is not final: enactment adds the withdrawal epoch.
      '/governance-actions?status=ratified&type=treasury-withdrawal&pageSize=100&page=1':
        { data: [{ id: 'a3' }], totalPages: 1 },
      '/governance-actions/a1': { origin: { proposals: [{ id: 'p1' }] } },
      '/governance-actions/a2': { origin: { kind: 'none' } },
      '/governance-actions/a3': {
        origin: { proposals: [{ id: 'p2' }, { id: 'p1' }] },
      },
    };
    const fetcher = vi.fn(async (url: string) =>
      respond(answers[url.replace('http://backend', '')]),
    );
    const read = backendBudgetProposalReader(() => 'http://backend', fetcher);
    await expect(read.liveIds()).resolves.toEqual(['p1', 'p2']);
  });

  it('lists the proposals tied to treasury actions of every status for the backfill', async () => {
    const answers: Record<string, unknown> = {
      '/governance-actions?type=treasury-withdrawal&pageSize=100&page=1': {
        data: [{ id: 'a1' }, { id: 'a2' }],
        totalPages: 1,
      },
      '/governance-actions/a1': { origin: { proposals: [{ id: 'p1' }] } },
      '/governance-actions/a2': { origin: { proposals: [{ id: 'p9' }] } },
    };
    const fetcher = vi.fn(async (url: string) =>
      respond(answers[url.replace('http://backend', '')]),
    );
    const read = backendBudgetProposalReader(() => 'http://backend', fetcher);
    await expect(budgetProposalType(read).backfillIds?.()).resolves.toEqual([
      'p1',
      'p9',
    ]);
  });
});
