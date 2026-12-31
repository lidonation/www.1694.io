import { describe, test, expect, beforeEach, vi, type Mock } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import { ActionsProposalsService } from './actions-proposals.service';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import {
  BadGatewayException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { of, throwError } from 'rxjs';

function buildService(cxUrl: string, http: { get: Mock }) {
  return Test.createTestingModule({
    providers: [
      ActionsProposalsService,
      { provide: HttpService, useValue: http },
      {
        provide: ConfigService,
        useValue: {
          get: (k: string) =>
            k === 'PDF_BASE_URL'
              ? 'http://pdf'
              : k === 'METRICS_BASE_URL'
                ? cxUrl
                : cxUrl,
        },
      },
    ],
  }).compile();
}

describe('ActionsProposalsService upstream mapping (issues 226, 227)', () => {
  let http: { get: Mock };

  beforeEach(() => {
    http = { get: vi.fn() };
  });

  test('findOne maps upstream 404 to 404', async () => {
    const module: TestingModule = await buildService('http://cx', http);
    const service = module.get(ActionsProposalsService);
    http.get.mockReturnValue(
      throwError(() => ({ response: { status: 404, data: 'nope' } })),
    );
    await expect(service.findOne('20')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  test('findOne maps DNS failure to 503, not bare 500', async () => {
    const module: TestingModule = await buildService('http://cx', http);
    const service = module.get(ActionsProposalsService);
    http.get.mockReturnValue(
      throwError(() => ({ code: 'ENOTFOUND', message: 'getaddrinfo' })),
    );
    await expect(service.findOne('20')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  test('findOne maps upstream 500 to 502', async () => {
    const module: TestingModule = await buildService('http://cx', http);
    const service = module.get(ActionsProposalsService);
    http.get.mockReturnValue(
      throwError(() => ({ response: { status: 500, data: 'bad' } })),
    );
    await expect(service.findOne('20')).rejects.toBeInstanceOf(
      BadGatewayException,
    );
  });

  test('findOne preserves mapped status when upstream body is circular', async () => {
    const module: TestingModule = await buildService('http://cx', http);
    const service = module.get(ActionsProposalsService);
    const upstreamBody: Record<string, unknown> = {};
    upstreamBody.self = upstreamBody;
    http.get.mockReturnValue(
      throwError(() => ({ response: { status: 500, data: upstreamBody } })),
    );
    await expect(service.findOne('20')).rejects.toBeInstanceOf(
      BadGatewayException,
    );
  });

  test('findComments maps connection failure to 503', async () => {
    const module: TestingModule = await buildService('http://cx', http);
    const service = module.get(ActionsProposalsService);
    http.get.mockReturnValue(
      throwError(() => ({ code: 'ENOTFOUND', message: 'dns' })),
    );
    await expect(service.findComments('20')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  test('findPoll maps upstream 404 to 404', async () => {
    const module: TestingModule = await buildService('http://cx', http);
    const service = module.get(ActionsProposalsService);
    http.get.mockReturnValue(
      throwError(() => ({ response: { status: 404, data: 'nope' } })),
    );
    await expect(service.findPoll('20')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  test('findOne passes through healthy data', async () => {
    const module: TestingModule = await buildService('http://cx', http);
    const service = module.get(ActionsProposalsService);
    http.get.mockReturnValue(of({ data: { data: { id: 20 } } }));
    await expect(service.findOne('20')).resolves.toEqual({ data: { id: 20 } });
  });
});

// #370 uses curated membership/snapshots, never a cross-cycle upstream search.
import { proposalListSchema } from './proposal-list.contract';
import { CycleProposalsService } from './cycle-proposals.service';
import catalogue from '../funding-groups/data/catalogue-v2.json';
import lists from '../funding-groups/data/proposal-lists-2026-11-19.json';
import amaru from '../funding-groups/data/amaru-agreements-2026-12-28.json';
import builderDao from '../funding-groups/data/builder-dao-rounds-2026-12-28.json';
import { agreementCycleSeedSchema } from '../funding-groups/agreement-cycles';
import { memberRoundSeedSchema } from '../funding-groups/member-rounds';
import { listActionsProposalsQuerySchema } from './actions-proposals.schemas';

function cycleFixture() {
  const group = structuredClone(catalogue.groups[0]);
  const cycle = {
    ...structuredClone(catalogue.cycles[0]),
    proposalList: proposalListSchema.parse(
      structuredClone(lists[0].proposalList),
    ),
  };
  const registry = {
    findAll: vi.fn(async () => [
      {
        ...group,
        defaultCycle: cycle.slug,
        cycles: [{ slug: cycle.slug, hasRecords: true }],
      },
    ]),
    findCycle: vi.fn(async () => ({ group, cycle })),
  };
  return {
    group,
    cycle,
    registry,
    service: new CycleProposalsService(registry as never),
  };
}

const currencyColumns = [
  'agreement_currency',
  'agreement_total',
  'agreement_paid',
  'requested_usd',
  'payout_price_usd',
  'withdrawal_pot',
  'withdrawal_epoch',
  'withdrawal_test',
  'withdrawal_paid_lovelace',
];
/** Downloads one cycle and reads the file back into a header and its cells. */
async function downloadCells(slug: string, cycle: { slug: string }) {
  const group = catalogue.groups.find((g) => g.slug === slug);
  const { csv } = await new CycleProposalsService({
    findAll: vi.fn().mockResolvedValue([
      {
        ...group,
        defaultCycle: cycle.slug,
        cycles: [{ slug: cycle.slug, hasRecords: true }],
      },
    ]),
    findCycle: vi.fn().mockResolvedValue({ group, cycle }),
  } as never).download({ group: slug });
  const lines: string[][] = [[]];
  for (const [, text, end] of csv.matchAll(/"((?:[^"]|"")*)"(,|\r\n)/g)) {
    lines.at(-1).push(text.replaceAll('""', '"'));
    if (end !== ',') lines.push([]);
  }
  const [header, ...rows] = lines.slice(0, -1);
  return { header, rows };
}
const rowCells = async (slug: string, cycle: { slug: string }, id: string) => {
  const { header, rows } = await downloadCells(slug, cycle);
  const row = rows.find((cells) => cells[header.indexOf('id')] === id);
  return Object.fromEntries(header.map((name, i) => [name, row[i]]));
};

describe('#370 group/cycle lists', () => {
  test('a no-process directory entry cannot be used as a proposal cycle or borrow its related project', async () => {
    const pragma = catalogue.groups.find((g) => g.slug === 'pragma');
    const registry = {
      findAll: vi.fn(() =>
        Promise.resolve([{ ...pragma, cycles: [], defaultCycle: null }]),
      ),
      findCycle: vi.fn(),
    };
    const service = new CycleProposalsService(registry as never);
    await expect(
      service.findAll({
        group: 'pragma',
        cycle: 'amaru-treasury-withdrawal-2025',
      }),
    ).rejects.toMatchObject({
      status: 400,
      response: { code: 'no_funding_process', group: 'pragma' },
    });
    expect(registry.findCycle).not.toHaveBeenCalled();
  });
  test('defaults to Intersect/newest registry cycle, twelve rows, named scope and unfiltered totals', async () => {
    const { service, registry } = cycleFixture();
    const result = await service.findAll({});
    expect(registry.findCycle).toHaveBeenCalledWith(
      'intersect',
      '2025-cardano-budget',
    );
    expect(result).toMatchObject({
      group: 'intersect',
      cycle: '2025-cardano-budget',
      total: 39,
      last_page: 4,
      cycleTotals: { onchain: 39, submittedNotImported: { value: 155 } },
    });
    expect(result.data).toHaveLength(12);
  });
  test('preserves explicit action network in the cycle card response', async () => {
    const { service, cycle } = cycleFixture();
    const row = cycle.proposalList.rows[0];
    if (!row.action) throw new Error('Expected an on-chain fixture');
    row.action = { ...row.action, network: 'preview' };
    const result = await service.findAll({ search: row.title });
    expect(result.data.find(({ id }) => id === row.id)?.action).toMatchObject({
      id: row.action.id,
      network: 'preview',
    });
  });
  test('#378 supplies registry-defined mechanism/cycle and whole-cycle award report presence', async () => {
    const { service, group, cycle } = cycleFixture();
    const first = await service.findAll({});
    expect(first.cardContext).toMatchObject({
      mechanism: 'drep-poll',
      cycleState: cycle.state,
      cycleLabel: cycle.label,
      hasAwardReports: false,
      programmeRecord: null,
    });
    const award = cycle.proposalList.rows[15];
    award.kind = 'award';
    award.reportedFigures = {
      awarded: structuredClone(cycle.proposalList.rows[0].requested),
    };
    const filtered = await service.findAll({ search: 'no match' });
    expect(filtered.cardContext.hasAwardReports).toBe(true);
    group.mechanism = {
      ...group.mechanism,
      kind: 'operating-group',
      recordedAt: [
        {
          label: 'Cardano PRIME',
          url: 'https://alphagrowth.io/cardano-prime/',
        },
      ],
    };
    const programme = await service.findAll({});
    expect(programme.cardContext.programmeRecord).toEqual(
      group.mechanism.recordedAt[0],
    );
    expect(programme.cardContext.mechanism).toBe('operating-group');
  });
  test('#378 preserves optional award identity/date and explicit poll provider identity; rejects invalid dates', async () => {
    const { service, cycle } = cycleFixture();
    cycle.proposalList.rows[0].recipientName = 'Recipient as published';
    cycle.proposalList.rows[0].distributionDate = '2025-09-29';
    cycle.proposalList.rows[0].poll = {
      proposalId: '123',
      yesShare: 72,
      responses: 9,
    };
    const result = await service.findAll({
      search: cycle.proposalList.rows[0].title,
    });
    expect(result.data[0]).toMatchObject({
      recipientName: 'Recipient as published',
      distributionDate: '2025-09-29',
      poll: { proposalId: '123' },
    });
    cycle.proposalList.rows[0].distributionDate = '2025-02-31';
    await expect(service.findAll({})).rejects.toThrow('snapshot is invalid');
  });
  test('group alone uses its own default; unknown identities are named corrections', async () => {
    const { service, group, cycle } = cycleFixture();
    group.slug = 'amaru';
    cycle.groupSlug = 'amaru';
    expect((await service.findAll({ group: 'amaru' })).group).toBe('amaru');
    const f = cycleFixture();
    expect(
      (await f.service.findAll({ group: 'missing', cycle: 'round-1' }))
        .corrections,
    ).toEqual({ group: 'missing', cycle: 'round-1' });
  });
  test('group filters work only for their declared group and unknown filters are named', async () => {
    const { service, cycle, group } = cycleFixture();
    cycle.proposalList.rows[0].filters = { categories: ['Core'] };
    expect((await service.findAll({ categories: 'Core' })).total).toBe(1);
    group.slug = 'amaru';
    group.filters = [];
    const result = await service.findAll({
      group: 'amaru',
      categories: 'Core',
      invented: 'x',
    });
    expect(result.total).toBe(39);
    expect(result.droppedFilters).toEqual(['categories', 'invented']);
  });
  test('linked/not-linked partition; totals are unaffected by search or filters', async () => {
    const { service, cycle } = cycleFixture();
    cycle.proposalList.rows[0].action = null;
    const a = await service.findAll({ onchain: 'linked' });
    const b = await service.findAll({ onchain: 'not-linked' });
    expect(a.total + b.total).toBe(39);
    expect(b.total).toBe(1);
    expect(a.cycleTotals).toEqual(b.cycleTotals);
    expect(
      (await service.findAll({ search: 'zzzz' })).cycleTotals.onchain,
    ).toBe(38);
  });
  test('status is the furthest cycle step, not a global action vocabulary', async () => {
    const { service, cycle } = cycleFixture();
    cycle.proposalList.rows[0].reachedSteps = [
      'submission',
      'milestone-payments',
    ];
    const result = await service.findAll({ search: 'Midgard' });
    expect(result.data[0].status).toMatchObject({
      key: 'milestone-payments',
      label: 'Milestone payments',
    });
  });
  test('DAO award has its own cycle step, recipient and transaction but no own action', async () => {
    const { service, group, cycle } = cycleFixture();
    group.slug = 'cardano-builder-dao';
    group.fundingModel = 'lump-sum';
    cycle.steps = [
      {
        position: 1,
        key: 'funded',
        label: 'Funded',
        where: 'on-chain',
        detail: 'Distribution',
      },
    ];
    cycle.proposalList.rows = [
      {
        ...cycle.proposalList.rows[0],
        kind: 'award',
        action: null,
        reachedSteps: ['funded'],
        recipientAddress: 'addr_test1recipient',
        distributionTransaction: 'a'.repeat(64),
      },
    ];
    const row = (await service.findAll({ group: group.slug })).data[0];
    expect(row).toMatchObject({
      kind: 'award',
      status: { label: 'Funded' },
      action: null,
      recipientAddress: 'addr_test1recipient',
      distributionTransaction: 'a'.repeat(64),
    });
  });
  test('unknown payment is explicit and true zero retains source/scan evidence', async () => {
    const { service, cycle } = cycleFixture();
    const row = cycle.proposalList.rows[0];
    row.paid = {
      availability: 'not published',
      reason: 'No scan published.',
    };
    if (!('value' in row.awarded))
      throw new Error('Expected measured award fixture');
    row.awarded = {
      ...row.awarded,
      availability: 'measured',
      value: 0,
    };
    const data = (await service.findAll({ search: 'Midgard' })).data[0];
    expect(data.paid).toEqual({
      availability: 'not published',
      reason: 'No scan published.',
    });
    expect(data.awarded).toMatchObject({
      availability: 'measured',
      value: 0,
      source: { readAt: '2026-11-19' },
    });
  });
  test('closed is final regardless of flag/age; open uses only the manual flag', async () => {
    const { service, cycle } = cycleFixture();
    cycle.stale = true;
    expect(await service.getFreshness({})).toMatchObject({
      final: true,
      stale: false,
    });
    cycle.state = 'open';
    expect(await service.getFreshness({})).toMatchObject({
      final: false,
      stale: true,
      basis: 'manual-cycle-flag',
    });
    cycle.stale = false;
    cycle.proposalList.readAt = '2000-01-01';
    expect(await service.getFreshness({})).toMatchObject({ stale: false });
  });
  test('CSV ignores page and includes all 30 filtered rows in list sort order, chain preferred', async () => {
    const { service, cycle } = cycleFixture();
    cycle.proposalList.rows = cycle.proposalList.rows.slice(0, 30);
    for (const row of cycle.proposalList.rows)
      row.filters = { categories: ['Core'] };
    const first = cycle.proposalList.rows[0];
    first.reportedFigures = {
      awarded: {
        ...first.awarded,
        availability: 'reported',
        value: 999999999,
      } as never,
    };
    const result = await service.download({
      page: 3,
      categories: 'Core',
      sort: 'alphabetical',
      order: 'asc',
    });
    expect(result.csv.split('\r\n')).toHaveLength(32);
    expect(result.csv).toContain(first.title);
    expect(result.csv).not.toContain('999999999');
    expect(result.csv).not.toContain('undefined');
  });
  test('CSV quotes multiline and formula-like fields, excludes rows outside filters', async () => {
    const { service, cycle } = cycleFixture();
    cycle.proposalList.rows = [cycle.proposalList.rows[0]];
    cycle.proposalList.rows[0].title = '=HYPERLINK("bad")\nsecond';
    expect((await service.download({})).csv).toContain(
      '"\'=HYPERLINK(""bad"")\nsecond"',
    );
    expect(
      (await service.download({ search: 'not-found' })).csv.split('\r\n'),
    ).toHaveLength(2);
  });
  describe('CSV amounts in USDM and dollars (#885)', () => {
    const amaruCycle = agreementCycleSeedSchema.parse(amaru).cycles[1];
    const [, round] = memberRoundSeedSchema.parse(builderDao).cycles;

    test.each([
      [
        'a USDM agreement without a known total',
        'amaru-2026-core-development-sundae',
        {
          agreement_currency: 'USDM',
          agreement_total: '',
          agreement_paid: '500850',
          paid: 'not published',
        },
      ],
      [
        'a USDM agreement with a total',
        'amaru-2026-spo-devops',
        {
          agreement_currency: 'USDM',
          agreement_total: '108000',
          agreement_paid: '72000',
          paid: 'not published',
        },
      ],
      [
        'an ada agreement, paid the same in both columns',
        'amaru-2026-networking-rksw-h1',
        {
          agreement_currency: 'ADA',
          agreement_total: '360000',
          agreement_paid: '300000',
          paid: '300000',
        },
      ],
    ])('%s', async (_, id, cells) => {
      expect(await rowCells('amaru', amaruCycle, id)).toMatchObject({
        ...cells,
        requested_usd: '',
        payout_price_usd: '',
      });
    });

    test.each([
      ['a paid request has its payout price', 'clarity', '150000', '0.21152'],
      [
        'a request that passed but was not paid has none, though its round had a price',
        'atrium',
        '85000',
        '',
      ],
      ['a request that did not pass has none', 'orcfax', '90000', ''],
    ])('%s', async (_, id, usd, price) => {
      expect(
        await rowCells('cardano-builder-dao', round, `cbdao-r2-${id}`),
      ).toMatchObject({
        requested_usd: usd,
        payout_price_usd: price,
        agreement_currency: '',
        agreement_total: '',
        agreement_paid: '',
      });
    });

    test('the columns come last and stay empty on an Intersect list', async () => {
      const { header, rows } = await downloadCells(
        'intersect',
        cycleFixture().cycle,
      );
      expect(rows).toHaveLength(39);
      expect(header).toEqual([
        ...['group', 'cycle', 'id', 'kind', 'title', 'vendor', 'status'],
        ...['action_id', 'action_type', 'action_status', 'drep_yes_share'],
        ...['recipient_address', 'distribution_transaction'],
        ...['module_proposal_id', 'ekklesia_proposal_id', 'pillar'],
        ...['requested', 'awarded', 'paid'].flatMap((key) => [
          key,
          ...['availability', 'source', 'source_url', 'read_at', 'mark'].map(
            (part) => `${key}_${part}`,
          ),
          `${key}_note`,
        ]),
        ...currencyColumns,
      ]);
      for (const cells of rows) {
        expect(cells).toHaveLength(header.length);
        expect(cells.slice(-currencyColumns.length)).toEqual(
          currencyColumns.map(() => ''),
        );
      }
    });

    test('every line has as many cells as the header', async () => {
      for (const [slug, cycle] of [
        ['amaru', amaruCycle],
        ['cardano-builder-dao', round],
      ] as const) {
        const { header, rows } = await downloadCells(slug, cycle);
        expect(rows).toHaveLength(cycle.proposalList.rows.length);
        for (const cells of rows) expect(cells).toHaveLength(header.length);
      }
    });
  });
  test('poll-dependent sorts are rejected outside DRep-poll mechanisms', async () => {
    const { service, group } = cycleFixture();
    group.mechanism.kind = 'committee';
    await expect(
      service.findAll({ sort: 'pollYesShare' }),
    ).rejects.toMatchObject({ status: 400 });
  });
  test('search is canonical and s/old page-size are not read', () => {
    const parsed = listActionsProposalsQuerySchema.parse({
      search: 'Midgard',
      s: 'wrong',
      pageSize: '10000',
    });
    expect(parsed.search).toBe('Midgard');
    expect(parsed).not.toHaveProperty('s');
    expect(parsed).not.toHaveProperty('pageSize');
  });
  test('empty undated group is explicit; action-bearing cycle without snapshot fails unavailable', async () => {
    const { service, registry } = cycleFixture();
    registry.findAll.mockResolvedValue([
      { ...catalogue.groups[0], defaultCycle: null, cycles: [] },
    ] as never);
    expect(await service.findAll({})).toMatchObject({
      cycle: null,
      data: [],
      total: 0,
      recordState: 'no-cycle',
    });
    const f = cycleFixture();
    delete (f.cycle as { proposalList?: unknown }).proposalList;
    await expect(f.service.findAll({})).rejects.toMatchObject({ status: 503 });
  });
});

import { beforeAll, afterAll } from 'vitest';
import { DataSource } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { FundingGroupsService } from '../funding-groups/funding-groups.service';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { CycleProposalLists1796202000000 } from '../migrations/1796202000000-CycleProposalLists';
import { validateCatalogue } from '../funding-groups/funding-groups.seed';
import research from '../funding-groups/data/research-2026-11-19.json';

describe('#370 snapshot integrity', () => {
  test('all 50 rows validate against their exact registry cycle and preserve published chain titles/amounts', () => {
    const data = structuredClone(catalogue);
    for (const list of lists)
      Object.assign(
        data.cycles.find(
          (c) => c.groupSlug === list.group && c.slug === list.cycle,
        ),
        { proposalList: list.proposalList },
      );
    const parsed = validateCatalogue(data);
    expect(
      parsed.cycles.reduce((n, c) => n + (c.proposalList?.rows.length ?? 0), 0),
    ).toBe(50);
    for (let i = 0; i < 2; i++) {
      const originals = (
        research.groups[0].cycles[i] as unknown as {
          proposals: {
            id: string;
            title: string;
            requested_ada: { value: number };
            awarded_ada: { value: number };
          }[];
        }
      ).proposals;
      expect(lists[i].proposalList.rows.map((r) => r.id)).toEqual(
        originals.map((r) => r.id),
      );
      for (let j = 0; j < originals.length; j++) {
        expect(lists[i].proposalList.rows[j]).toMatchObject({
          title: originals[j].title,
          requested: { value: originals[j].requested_ada.value },
          awarded: { value: originals[j].awarded_ada.value },
        });
      }
    }
  });
  test('the importer refuses rows assigned to another cycle or an unknown step', () => {
    const data = structuredClone(catalogue);
    Object.assign(data.cycles[0], {
      proposalList: structuredClone(lists[1].proposalList),
    });
    expect(() => validateCatalogue(data)).toThrow(/Unknown (action|step)/);
  });
});

describe.skipIf(!process.env.FUNDING_TEST_DATABASE_URL)(
  '#370 real PostgreSQL list migration/read',
  () => {
    let db: DataSource, admin: DataSource;
    const schema = `list_${randomUUID().replaceAll('-', '')}`;
    beforeAll(async () => {
      admin = await new DataSource({
        type: 'postgres',
        url: process.env.FUNDING_TEST_DATABASE_URL,
      }).initialize();
      await admin.query(`CREATE SCHEMA "${schema}"`);
      db = await new DataSource({
        type: 'postgres',
        url: process.env.FUNDING_TEST_DATABASE_URL,
        extra: { options: `-c search_path=${schema}` },
      }).initialize();
      const runner = db.createQueryRunner();
      await new FundingGroups1796175000000().up(runner);
      await new CycleProposalLists1796202000000().up(runner);
      await runner.release();
    });
    afterAll(async () => {
      await db?.destroy();
      if (admin?.isInitialized) {
        await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
        await admin.destroy();
      }
    });
    test('reads seeded defaults and historic cycle through the actual registry SQL', async () => {
      const service = new CycleProposalsService(new FundingGroupsService(db));
      expect(await service.findAll({})).toMatchObject({
        group: 'intersect',
        cycle: 'cardano-budget-2026',
        total: 11,
      });
      const old = await service.findAll({
        cycle: '2025-cardano-budget',
        page: 2,
      });
      expect(old.total).toBe(39);
      expect(old.data).toHaveLength(12);
      expect(old.cycleTotals.submittedNotImported).toMatchObject({
        value: 155,
      });
      expect(
        await service.getFreshness({ cycle: '2025-cardano-budget' }),
      ).toMatchObject({ final: true, stale: false });
      expect(
        (await service.download({ cycle: '2025-cardano-budget' })).csv.split(
          '\r\n',
        ),
      ).toHaveLength(41);
      expect(await service.findAll({ group: 'amaru' })).toMatchObject({
        group: 'amaru',
        cycle: null,
        recordState: 'no-cycle',
      });
    });
    test('list migration down/up preserves the original registry exactly', async () => {
      const runner = db.createQueryRunner();
      await new CycleProposalLists1796202000000().down(runner);
      expect(
        (
          await db.query(
            "SELECT record->'proposalList' AS list FROM funding_cycles",
          )
        ).every((r: { list: unknown }) => r.list === null),
      ).toBe(true);
      await new CycleProposalLists1796202000000().up(runner);
      expect(
        (
          await new CycleProposalsService(new FundingGroupsService(db)).findAll(
            {},
          )
        ).total,
      ).toBe(11);
      await runner.release();
    });
  },
);

describe('proposal detail legacy source compatibility (#372)', () => {
  test('legacy record retains source text without converting Markdown or source HTML into rendered HTML', async () => {
    const text = '<script>alert(1)</script> **problem**';
    const upstream = {
      data: {
        id: 'legacy-document',
        attributes: {
          problem_statement: text,
          supporting_links: ['https://example.test'],
        },
      },
    };
    const http = { get: vi.fn().mockReturnValue(of({ data: upstream })) };
    const records = {
      findOne: vi.fn().mockResolvedValue({ id: 'canonical-record' }),
    };
    const service = new ActionsProposalsService(
      { get: () => 'http://pdf' } as never,
      http as never,
      undefined,
      undefined,
      records as never,
    );
    const answer = await service.findOne('legacy-document');
    expect(answer.data).toEqual(upstream.data);
    expect(answer.record.offchainText).toEqual({
      availability: 'imported',
      format: 'source',
      value: upstream,
    });
    expect(answer.data.attributes.problem_statement).toBe(text);
  });
  test('a legacy document is requested while its record is still being composed', async () => {
    const upstream = { data: { id: 'legacy-document' } };
    const http = { get: vi.fn().mockReturnValue(of({ data: upstream })) };
    let finish: (value: unknown) => void = () => undefined;
    const records = {
      findOne: vi.fn(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      ),
    };
    const service = new ActionsProposalsService(
      { get: () => 'http://pdf' } as never,
      http as never,
      undefined,
      undefined,
      records as never,
    );
    const pending = service.findOne('legacy-document');
    await Promise.resolve();
    expect(http.get).toHaveBeenCalledTimes(1);
    finish(null);
    expect(await pending).toEqual({ ...upstream, record: null });
  });
  test('a curated chain record never requests a discussion document with the action ID', async () => {
    const http = { get: vi.fn() };
    const records = { findOne: vi.fn().mockResolvedValue({ id: 'curated' }) };
    const service = new ActionsProposalsService(
      { get: () => 'http://pdf' } as never,
      http as never,
      undefined,
      undefined,
      records as never,
    );
    expect(await service.findOne(`${'a'.repeat(64)}#2`)).toEqual({
      data: null,
      record: { id: 'curated' },
    });
    expect(http.get).not.toHaveBeenCalled();
  });
});

test('#378 reads a curated award directly without making a discussion-provider request', async () => {
  const http = { get: vi.fn() };
  const records = {
    findOne: vi.fn().mockResolvedValue({ id: 'award-1', kind: 'award' }),
  };
  const service = new ActionsProposalsService(
    { get: () => 'http://pdf' } as never,
    http as never,
    undefined,
    undefined,
    records as never,
  );
  expect(await service.findSourceRecord('award-1')).toEqual({
    record: { id: 'award-1', kind: 'award' },
  });
  expect(http.get).not.toHaveBeenCalled();
  records.findOne.mockResolvedValue(null);
  await expect(service.findSourceRecord('missing')).rejects.toBeInstanceOf(
    NotFoundException,
  );
});
