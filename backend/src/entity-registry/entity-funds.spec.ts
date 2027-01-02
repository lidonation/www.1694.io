import { describe, expect, it } from 'vitest';
import type { ProposalListRow } from 'src/actions-proposals/proposal-list.contract';
import type { ContractFigures } from 'src/treasury-contracts/contract-figures';
import type { ActionTreasury } from 'src/governance-actions/governance-action-record.types';
import {
  ENTITY_FIGURES,
  type EntityFigure,
  type EntityFunds,
} from './entity-funds.contract';
import {
  actionPart,
  adaToLovelace,
  entityFunds,
  proposalPart,
  sharedPart,
  type FundsPart,
  type PaidProject,
  type PartFigure,
  type PartProjects,
  type SuppliedFigure,
  type UsdmAgreement,
} from './entity-funds';

const report = {
  name: 'Group report',
  url: 'https://example.org/r',
  readAt: '2026-11-20',
};
const chain = (
  ada: number,
  readAt = '2026-12-01',
  verified = true,
): PartFigure => ({
  availability: 'measured',
  lovelace: adaToLovelace(ada),
  readAt,
  source: null,
  verified,
});
const reported = (ada: number): PartFigure => ({
  availability: 'reported',
  lovelace: adaToLovelace(ada),
  readAt: report.readAt,
  source: report,
  verified: false,
});
const notPublished: PartFigure = { availability: 'not published' };
const shared: PartFigure = {
  availability: 'not attributable',
  reason: 'return-shared-by-group',
};
const part = (f: Partial<FundsPart>): FundsPart => ({
  awarded: chain(1),
  distributed: chain(1),
  returned: chain(1),
  ...f,
});
const withFigure = (
  name: (typeof ENTITY_FIGURES)[number],
  input: PartFigure,
): FundsPart => ({ ...part({}), [name]: input });
const figures = (funds: EntityFunds) => {
  if (funds.kind !== 'figures') throw new Error('expected figures');
  return funds;
};

describe('entityFunds: one entity per kind, for each figure', () => {
  const cases: Array<[string, PartFigure, EntityFigure]> = [
    [
      'amount on chain',
      chain(12.5),
      {
        kind: 'amount',
        amount: '12500000',
        source: { kind: 'on chain', readAt: '2026-12-01' },
      },
    ],
    [
      "amount from the group's own report",
      reported(3),
      {
        kind: 'amount',
        amount: '3000000',
        source: { kind: 'reported', reports: [report], readAt: '2026-11-20' },
      },
    ],
    [
      'a zero the chain shows',
      chain(0),
      {
        kind: 'zero',
        amount: '0',
        source: { kind: 'on chain', readAt: '2026-12-01' },
      },
    ],
    ['not published', notPublished, { kind: 'not published' }],
    [
      'not attributable',
      shared,
      { kind: 'not attributable', reason: 'return-shared-by-group' },
    ],
  ];
  for (const name of ENTITY_FIGURES)
    it.each(cases)(`${name}: %s`, (_label, input, expected) => {
      expect(figures(entityFunds([withFigure(name, input)]))[name]).toEqual(
        expected,
      );
    });

  it('an entity with nothing tied publishes nothing, never 0', () => {
    expect(entityFunds([])).toEqual({
      kind: 'figures',
      awards: { totals: [] },
      awarded: { kind: 'not published' },
      distributed: { kind: 'not published' },
      returned: { kind: 'not published' },
    });
  });
});

describe('entityFunds: totals of a mix', () => {
  it('adds chain and reported parts, names every report and the oldest date', () => {
    const funds = figures(
      entityFunds([
        part({ awarded: chain(100, '2026-12-02') }),
        part({ awarded: reported(50.000001) }),
        part({ awarded: reported(1) }),
      ]),
    );
    expect(funds.awarded).toEqual({
      kind: 'amount',
      amount: '151000001',
      source: { kind: 'reported', reports: [report], readAt: '2026-11-20' },
    });
  });

  it('one proposal whose figure is not published makes the total not published, not the sum of the others', () => {
    const funds = figures(
      entityFunds([
        part({ distributed: chain(10) }),
        part({ distributed: notPublished }),
        part({ distributed: reported(5) }),
      ]),
    );
    expect(funds.distributed).toEqual({ kind: 'not published' });
    expect(funds.awarded.kind).toBe('amount');
  });

  it('an amount that cannot be split makes the total not attributable', () => {
    expect(
      figures(entityFunds([part({}), part({ returned: shared })])).returned,
    ).toEqual({ kind: 'not attributable', reason: 'return-shared-by-group' });
  });

  it('an action shared with another recipient is left out of the sum and counted beside it', () => {
    const funds = figures(
      entityFunds([
        part({ awarded: chain(10), distributed: chain(4), returned: chain(0) }),
        sharedPart(),
      ]),
    );
    expect(funds.awarded).toMatchObject({
      kind: 'amount',
      amount: '10000000',
      excludesShared: 1,
    });
    expect(funds.distributed).toMatchObject({
      amount: '4000000',
      excludesShared: 1,
    });
    expect(funds.returned).toMatchObject({ kind: 'zero', excludesShared: 1 });
  });

  it('only shared actions keep the total not attributable', () => {
    expect(figures(entityFunds([sharedPart(), sharedPart()])).awarded).toEqual({
      kind: 'not attributable',
      reason: 'shared-between-entities',
    });
  });

  it('a zero the chain has not verified is not a true zero', () => {
    expect(
      figures(entityFunds([part({ returned: chain(0, '2026-12-01', false) })]))
        .returned,
    ).toEqual({ kind: 'not published' });
  });

  it("a zero in the group's report stays the report's amount, never the chain's zero", () => {
    expect(
      figures(entityFunds([part({ returned: reported(0) })])).returned,
    ).toMatchObject({
      kind: 'amount',
      amount: '0',
      source: { kind: 'reported' },
    });
  });
});

describe('entityFunds: vendor projects (#872)', () => {
  const project = (
    id: string,
    paid: PaidProject['paid'],
    sharedWith: string[] = [],
  ): PartProjects => ({
    availability: 'projects',
    projects: [
      {
        contract: {
          id,
          instance: 'a'.repeat(56),
          onSundae: true,
          title: `Title of ${id}`,
          currency: 'tokens' in paid ? 'USDCx' : 'ADA',
          source: { ...report, readAt: '2026-11-30' },
          link: 'matched',
          note: 'contract',
          sharedWith,
        },
        paid,
      },
    ],
  });
  const ada = (value: number) => ({ lovelace: adaToLovelace(value) });
  const usdcx = (amount: string, completed = 1, count = 2) => ({
    tokens: [{ ticker: 'USDCx', amount }],
    completed,
    total: count,
  });
  const fundsOf = (
    distributed: FundsPart['distributed'][],
    owns?: (ref: string) => boolean,
  ) =>
    figures(
      entityFunds(
        distributed.map((d) => part({ distributed: d })),
        [],
        [],
        owns,
      ),
    );

  it('shows two amounts for an entity paid in ada and in USDCx', () => {
    expect(
      fundsOf([
        project('p1', ada(12.5)),
        project('p2', usdcx('0.1')),
        project('p3', usdcx('1000.25')),
      ]).distributed,
    ).toEqual({
      kind: 'amount',
      amount: '12500000',
      source: { kind: 'on chain', readAt: '2026-11-30' },
      tokens: [{ ticker: 'USDCx', amount: '1000.35' }],
    });
  });

  it('dates a reported total by its oldest figure, tokens included', () => {
    const reported: PartFigure = {
      availability: 'reported',
      lovelace: 5n,
      readAt: '2026-12-20',
      source: { ...report, readAt: '2026-12-20' },
      verified: false,
    };
    expect(
      fundsOf([reported, project('p1', usdcx('10'))]).distributed,
    ).toMatchObject({
      amount: '5',
      source: { kind: 'reported', readAt: '2026-11-30' },
      tokens: [{ ticker: 'USDCx', amount: '10' }],
    });
  });

  it('gives milestones completed, with the amount, for an entity paid in stablecoins only', () => {
    const { distributed } = fundsOf([
      project('p1', usdcx('10', 3, 8)),
      project('p2', usdcx('5', 1, 2)),
      // An action that is not enacted yet has paid nothing.
      chain(0),
    ]);
    expect(distributed).toMatchObject({
      kind: 'milestones',
      completed: 4,
      total: 10,
      readAt: '2026-11-30',
      tokens: [{ ticker: 'USDCx', amount: '15' }],
    });
  });

  it('counts a project that covers several of its own actions once', () => {
    expect(
      fundsOf(
        [
          project('p1', ada(30), ['b#0', 'c#0']),
          project('p1', ada(30), ['a#0', 'c#0']),
          project('p2', ada(1)),
        ],
        (ref) => ['a#0', 'b#0', 'c#0'].includes(ref),
      ),
    ).toMatchObject({
      distributed: { kind: 'amount', amount: '31000000', countedOnce: 1 },
    });
  });

  it('lists a project shared with an action of others whole, and in no total', () => {
    const funds = fundsOf(
      [project('p1', ada(30), ['b#0']), project('p2', ada(1))],
      (ref) => ref === 'a#0',
    );
    expect(funds.distributed).toMatchObject({ amount: '1000000' });
    expect(funds.sharedProjects).toEqual([
      {
        id: 'p1',
        title: 'Title of p1',
        url: `https://treasury.sundae.fi/budgets/${'a'.repeat(56)}/project/p1`,
        paid: [{ ticker: 'ADA', amount: '30' }],
        readAt: '2026-11-30',
      },
    ]);
    expect(fundsOf([project('p1', ada(30), ['b#0'])]).distributed).toEqual({
      kind: 'not attributable',
      reason: 'shared-project',
    });
  });

  it('labels the project of an action that two entities received, for both', () => {
    const together = sharedPart(part({ distributed: project('p1', ada(30)) }));
    const funds = figures(
      entityFunds([together, part({ distributed: project('p2', ada(1)) })]),
    );
    expect(funds.distributed).toMatchObject({ amount: '1000000' });
    expect(funds.awarded).toMatchObject({ excludesShared: 1 });
    expect(funds.sharedProjects).toMatchObject([{ id: 'p1' }]);
  });

  it('gives no total when one figure is not published, and still lists what is shared', () => {
    const funds = fundsOf([notPublished, project('p1', ada(30), ['b#0'])]);
    expect(funds.distributed).toEqual({ kind: 'not published' });
    expect(funds.sharedProjects).toHaveLength(1);
  });

  it('leaves an action shared with another recipient out, and counts it', () => {
    expect(
      figures(
        entityFunds([
          part({ distributed: project('p1', usdcx('10', 3, 8)) }),
          sharedPart(),
        ]),
      ).distributed,
    ).toMatchObject({ kind: 'milestones', completed: 3, excludesShared: 1 });
  });

  it('shows a whole contract only when all its actions are the entity’s', () => {
    const contract = (instanceId: string, actions: string[]) => ({
      figures: { instanceId } as ContractFigures,
      actions,
    });
    const funds = entityFunds(
      [
        part({
          contracts: [
            contract('own', ['a#0', 'c#0']),
            contract('big', ['a#0', 'b#0']),
            // Not read yet, so nobody knows who else paid it.
            contract('unread', []),
          ],
        }),
        part({ contracts: [contract('own', ['a#0', 'c#0'])] }),
      ],
      [],
      [],
      (ref) => ['a#0', 'c#0'].includes(ref),
    );
    expect(figures(funds).contracts).toEqual([{ instanceId: 'own' }]);
  });
});

describe('entityFunds: a figure the entity supplies', () => {
  const own = {
    figure: 'distributed' as const,
    amountLovelace: '7000000',
    recordedOn: '2026-11-20',
  };

  it('is returned with the entity as its source, never "On chain"', () => {
    for (const parts of [[], [part({ distributed: notPublished })]]) {
      const distributed = figures(entityFunds(parts, [own])).distributed;
      expect(distributed).toEqual({
        kind: 'amount',
        amount: '7000000',
        source: { kind: 'entity', recordedOn: '2026-11-20' },
      });
    }
  });

  it('a supplied 0 is the entity’s amount, not a chain zero', () => {
    expect(
      figures(entityFunds([], [{ ...own, amountLovelace: '0' }])).distributed,
    ).toEqual({
      kind: 'amount',
      amount: '0',
      source: { kind: 'entity', recordedOn: '2026-11-20' },
    });
  });

  it('does not replace a published total, so one figure never has two values', () => {
    expect(
      figures(entityFunds([part({ distributed: chain(2) })], [own]))
        .distributed,
    ).toMatchObject({ amount: '2000000', source: { kind: 'on chain' } });
  });
});

describe('entityFunds: agreements paid in USDM (#884)', () => {
  const journal = {
    name: 'Payment journal',
    url: 'https://example.org/journal',
    readAt: '2026-12-28',
  };
  const agreement = (
    amounts: number[],
    source = journal,
  ): UsdmAgreement['agreement'] => ({
    payments: amounts.map((amount) => ({
      transaction: 'a'.repeat(64),
      paidOn: '2026-05-01',
      amount,
      treasury: 'Core',
      note: 'Work',
    })),
    source,
  });
  const own = (...args: Parameters<typeof agreement>): UsdmAgreement => ({
    agreement: agreement(...args),
    shared: false,
  });
  const funds = (
    agreements: UsdmAgreement[],
    parts: FundsPart[] = [],
    supplied: SuppliedFigure[] = [],
  ) => figures(entityFunds(parts, supplied, [], undefined, agreements));
  const nothingInAda = {
    awarded: { kind: 'not published' },
    distributed: { kind: 'not published' },
    returned: { kind: 'not published' },
  };

  it('gives an entity with only USDM agreements the exact sum of its payments', () => {
    const record = {
      ...journal,
      name: 'On-chain record',
      readAt: '2026-12-27',
    };
    expect(funds([own([0.1, 0.2]), own([64962.75], record), own([5])])).toEqual(
      {
        kind: 'figures',
        ...nothingInAda,
        awards: { totals: [{ ticker: 'USDM', amount: '64968.05' }] },
        paidInUsdm: {
          kind: 'amount',
          currency: 'USDM',
          amount: '64968.05',
          source: {
            kind: 'reported',
            reports: [journal, record],
            readAt: '2026-12-27',
          },
        },
        onlyUsdm: true,
      },
    );
  });

  it('keeps the ada totals of an entity that also has a USDM agreement', () => {
    const ada = [part({ awarded: chain(100) })];
    const both = funds([own([7])], ada);
    expect(both).toEqual({
      ...figures(entityFunds(ada)),
      awards: {
        totals: [
          { ticker: 'ADA', amount: '100' },
          { ticker: 'USDM', amount: '7' },
        ],
      },
      paidInUsdm: expect.objectContaining({ amount: '7' }) as unknown,
    });
    expect(both.awarded).toMatchObject({ amount: '100000000' });
  });

  it('does not call an entity USDM only when an ada figure is missing or its own', () => {
    const missing = [withFigure('awarded', notPublished)];
    expect(funds([own([7])], missing)).not.toHaveProperty('onlyUsdm');
    const supplied: SuppliedFigure = {
      figure: 'awarded',
      amountLovelace: '1',
      recordedOn: '2026-11-20',
    };
    expect(funds([own([7])], [], [supplied])).not.toHaveProperty('onlyUsdm');
  });

  it('leaves a shared agreement out of the sum and counts it', () => {
    const together = { agreement: agreement([1000]), shared: true };
    expect(funds([own([7]), together]).paidInUsdm).toMatchObject({
      kind: 'amount',
      amount: '7',
      excludesShared: 1,
    });
    expect(funds([together, together]).paidInUsdm).toEqual({
      kind: 'not attributable',
      reason: 'shared-between-entities',
    });
  });
});

it('an organisation that is also a group points to its group page and carries no figure', () => {
  expect(entityFunds([part({})], [], ['intersect'])).toEqual({
    kind: 'on group page',
    groups: ['intersect'],
  });
});

describe('contract: a missing figure has no amount field at all', () => {
  it.each([
    ['not published', notPublished],
    ['not attributable', shared],
  ])('%s', (_label, input) => {
    for (const name of ENTITY_FIGURES) {
      const value = figures(entityFunds([withFigure(name, input)]))[name];
      expect(
        Object.keys(JSON.parse(JSON.stringify(value)) as object),
      ).not.toContain('amount');
      expect(JSON.stringify(value)).not.toMatch(/"0"|:0\b/);
    }
  });
});

describe('totals hold for generated mixes', () => {
  // Seeded so a failure reproduces.
  let seed = 499;
  const next = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
  it('a total is the exact sum, and any missing part hides it', () => {
    for (let run = 0; run < 300; run++) {
      const parts: PartFigure[] = Array.from(
        { length: 1 + Math.floor(next() * 6) },
        () => {
          const roll = next();
          if (roll < 0.1) return notPublished;
          if (roll < 0.2) return shared;
          const ada = Math.floor(next() * 1e9) / 1e6;
          return roll < 0.6 ? chain(ada) : reported(ada);
        },
      );
      const awarded = figures(
        entityFunds(parts.map((awarded) => part({ awarded }))),
      ).awarded;
      if (parts.includes(notPublished))
        expect(awarded).toEqual({ kind: 'not published' });
      else if (parts.includes(shared))
        expect(awarded.kind).toBe('not attributable');
      else {
        const sum = parts.reduce(
          (s, p) => s + (p as { lovelace: bigint }).lovelace,
          0n,
        );
        expect('amount' in awarded && awarded.amount).toBe(sum.toString());
        if (awarded.kind === 'zero')
          expect(parts.every((p) => p.availability === 'measured')).toBe(true);
      }
    }
  });
});

it('converts published ADA to lovelace exactly', () => {
  expect(adaToLovelace(0.1)).toBe(100000n);
  expect(adaToLovelace(123456789.123456)).toBe(123456789123456n);
  expect(adaToLovelace(0)).toBe(0n);
});

describe('parts from the existing per-proposal and per-action figures', () => {
  const source = {
    name: 'Intersect',
    url: 'https://example.org/p',
    readAt: '2026-11-18',
  };
  const measured = (value: number) => ({
    availability: 'measured' as const,
    value,
    unit: 'ADA' as const,
    source,
    mark: 'verified' as const,
    note: 'n',
  });
  const row = (detail?: ProposalListRow['detail']): ProposalListRow => ({
    id: 'p1',
    kind: 'proposal',
    title: 'P',
    vendor: null,
    requested: measured(1),
    awarded: measured(10),
    paid: measured(4),
    reachedSteps: ['submitted'],
    statusEvidence: { mark: 'm', note: 'n' },
    action: null,
    recipientAddress: null,
    distributionTransaction: null,
    filters: {},
    poll: null,
    updatedAt: null,
    detail,
  });
  const detail = (
    over: Partial<NonNullable<ProposalListRow['detail']>>,
  ): NonNullable<ProposalListRow['detail']> => ({
    legacyIds: [],
    completed: false,
    administrator: null,
    contracts: [],
    noMatchedContract: { availability: 'not imported', reason: 'r' },
    returned: { availability: 'not imported', reason: 'r' },
    sources: [source],
    ...over,
  });

  it('a proposal row keeps its source date; a missing return scan is not published', () => {
    expect(proposalPart(row())).toEqual({
      awarded: {
        availability: 'measured',
        lovelace: 10000000n,
        readAt: '2026-11-18',
        source: null,
        verified: true,
      },
      distributed: {
        availability: 'measured',
        lovelace: 4000000n,
        readAt: '2026-11-18',
        source: null,
        verified: true,
      },
      returned: { availability: 'not published' },
    });
  });

  it('a stablecoin contract gives its amount and milestones, and a return shared by the cycle is not attributable', () => {
    const milestone = {
      id: 'm1',
      asset: 'USDM',
      amount: '10',
      claimFrom: '2026-12-01T00:00:00.000Z',
      changedAt: '2026-12-02T00:00:00.000Z',
      txHash: 'c'.repeat(64),
    };
    const contract = {
      id: 'c',
      instance: 'a'.repeat(56),
      currency: 'USDM',
      source,
      link: 'matched' as const,
      note: 'n',
      milestones: [
        { ...milestone, position: 1, state: 'paid' as const },
        { ...milestone, position: 2, state: 'scheduled' as const },
      ],
    };
    const p = proposalPart(
      row(
        detail({
          contracts: [contract],
          returned: {
            availability: 'not attributable',
            reason: 'shared',
            scope: 'cycle',
            figure: { ...measured(2), scanned: 's' },
          },
        }),
      ),
    );
    expect(p.distributed).toEqual({
      availability: 'projects',
      projects: [
        {
          contract,
          paid: {
            tokens: [{ ticker: 'USDM', amount: '10' }],
            completed: 1,
            total: 2,
          },
        },
      ],
    });
    expect(p.returned).toEqual({
      availability: 'not attributable',
      reason: 'return-shared-by-cycle',
    });
  });

  const treasury = (over: Partial<ActionTreasury>): ActionTreasury => ({
    kindOfWork: null,
    withdrawals: [],
    withdrawalsAvailability: 'measured',
    awarded: { availability: 'measured', amountLovelace: '0' },
    distributed: null,
    returned: null,
    distribution: null,
    tracking: null,
    netChangeLimit: null,
    ...over,
  });

  it('an action not yet enacted shows chain zeros dated by the read', () => {
    const p = actionPart(treasury({}), '2026-12-03');
    for (const name of ENTITY_FIGURES)
      expect(p[name]).toEqual({
        availability: 'measured',
        lovelace: 0n,
        readAt: '2026-12-03',
        source: null,
        verified: true,
      });
  });

  it('an enacted action gives its withdrawal total on chain and keeps unpublished figures unpublished', () => {
    const p = actionPart(
      treasury({
        awarded: { availability: 'measured', amountLovelace: '5000000000' },
        distributed: { availability: 'not published', reason: 'r' },
        returned: { availability: 'not published', reason: 'r' },
      }),
      '2026-12-03',
    );
    expect(p.awarded).toMatchObject({ lovelace: 5000000000n, source: null });
    expect(p.distributed).toEqual({ availability: 'not published' });
    expect(p.returned).toEqual({ availability: 'not published' });
  });
});
