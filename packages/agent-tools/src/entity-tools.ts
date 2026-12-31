import { z } from 'zod';
import {
  adaAmountSchema,
  adaDecimal,
  cutText,
  cutTextSchema,
  inOneLine,
  lovelaceAsAda,
  oneLine,
  pageUrlSchema,
  slugInput,
} from './fields';
import { pageInput, pageShape } from './paging';
import type { PublicFetcher } from './public-fetcher';
import { defineTool, roomIn } from './tool';
import { readOrNull, ToolError } from './tool-error';

const LIST = 'entities';
const PAGES = 'cardano-treasury-funded-entities';

/** The API always sends this many entities; a result has room for a quarter. */
const API_PAGE_SIZE = 24;
const PAGE_SIZE = 6;
const PAGES_PER_READ = API_PAGE_SIZE / PAGE_SIZE;

/** An address cut short leads nowhere, so a longer one is left out. */
const MAX_WEBSITE_CHARACTERS = 200;

const annotations = { readOnly: true, untrustedContent: true } as const;
const count = z.int().nonnegative();
const text = z.string().nullish();

const kindSchema = z.enum([
  'organisation',
  'company',
  'open_source_project',
  'dao',
  'member_based_organisation',
  'community_group',
  'person',
]);

const unknownReasons = {
  'return-shared-by-cycle': 'returned_for_the_whole_round',
  'return-shared-by-group': 'returned_for_the_whole_group',
  'mixed-currencies': 'mixed_currencies',
  'shared-between-entities': 'shared_between_entities',
  'shared-project': 'shared_project',
} as const;

const tokensSchema = z
  .array(
    z.object({
      ticker: z.string(),
      amount: z.string().regex(/^\d+(?:\.\d+)?$/),
    }),
  )
  .optional();
const figureShape = z.object({
  amountAda: adaAmountSchema
    .optional()
    .describe('Absent when it is not known, which is not zero.'),
  milestones: z
    .object({ completed: count, total: count })
    .optional()
    .describe('In place of an amount when it is paid in stablecoins only.'),
  tokens: tokensSchema.describe('Also paid, in assets other than ada.'),
  source: z
    .enum(['on_chain', 'reported', 'entity'])
    .optional()
    .describe('Reported: by the organisation that funds. Entity: by itself.'),
  readAt: z.string().optional(),
  leavesOutActions: count
    .optional()
    .describe('Actions that another entity received too, not in the amount.'),
  leavesOutProjects: count
    .optional()
    .describe(
      'Projects that also pay for actions of others, not in the amount.',
    ),
  unknown: z
    .enum(['not_published', 'on_group_page', ...Object.values(unknownReasons)])
    .optional()
    .describe('Why there is no amount.'),
});
type Figure = z.input<typeof figureShape>;

const sourceNames = {
  'on chain': 'on_chain',
  reported: 'reported',
  entity: 'entity',
} as const;

/** One of an entity's figures, as its page shows it. */
const figure = z.union([
  z
    .object({
      kind: z.enum(['amount', 'zero']),
      amount: lovelaceAsAda,
      source: z.object({
        kind: z.enum(['on chain', 'reported', 'entity']),
        readAt: text,
        recordedOn: text,
      }),
      excludesShared: count.optional(),
      tokens: tokensSchema,
    })
    .transform(({ amount, source, excludesShared, tokens }): Figure => ({
      amountAda: amount,
      source: sourceNames[source.kind],
      tokens,
      readAt: (source.readAt ?? source.recordedOn)?.slice(0, 10),
      leavesOutActions: excludesShared,
    })),
  z
    .object({
      kind: z.literal('milestones'),
      completed: count,
      total: count,
      excludesShared: count.optional(),
      tokens: tokensSchema,
    })
    .transform(({ completed, total, excludesShared, tokens }): Figure => ({
      milestones: { completed, total },
      tokens,
      leavesOutActions: excludesShared,
    })),
  z
    .object({ kind: z.literal('not published') })
    .transform((): Figure => ({ unknown: 'not_published' })),
  z
    .object({
      kind: z.literal('not attributable'),
      reason: z.enum(
        Object.keys(unknownReasons) as (keyof typeof unknownReasons)[],
      ),
    })
    .transform(({ reason }): Figure => ({ unknown: unknownReasons[reason] })),
  z
    .object({ kind: z.literal('on group page') })
    .transform((): Figure => ({ unknown: 'on_group_page' })),
]);

const usdmShape = z.object({
  currency: z.literal('USDM').describe('A US dollar token. Not in ada.'),
  amount: z.string().optional(),
  source: z.literal('reported').optional(),
  readAt: z.string().optional(),
  leavesOutAgreements: count
    .optional()
    .describe('Agreements with another entity too, not in the amount.'),
  unknown: z
    .enum(['shared_between_entities'])
    .optional()
    .describe('Why there is no amount.'),
});
const currencySuffix = { ADA: 'Ada', USD: 'Usd', USDM: 'Usdm' } as const;
const allProgramsShape = z.object({
  amountAda: adaAmountSchema.optional(),
  amountUsd: z.string().optional(),
  amountUsdm: z.string().optional(),
});
/** Every program together, in each currency; absent for a group and from an older API. */
const awardedTotals = z
  .object({
    totals: z.array(z.object({ ticker: z.string(), amount: z.string() })),
    missing: z.array(z.string()).optional(),
  })
  .transform(({ totals, missing }) => {
    const amounts = Object.entries(currencySuffix).flatMap(
      ([currency, suffix]) =>
        totals
          .filter(({ ticker }) => ticker === currency)
          .map(({ amount }) => [`amount${suffix}`, amount]),
    );
    return {
      allPrograms: amounts.length
        ? (Object.fromEntries(amounts) as z.input<typeof allProgramsShape>)
        : undefined,
      // An amount in a currency not listed above is not shown, so it is said.
      incomplete:
        missing?.length || amounts.length < totals.length ? true : undefined,
    };
  });
const usdmPayments = z
  .discriminatedUnion('kind', [
    z.object({
      kind: z.literal('amount'),
      currency: z.literal('USDM'),
      amount: z.string().regex(/^\d+(?:\.\d+)?$/),
      source: z.object({ kind: z.literal('reported'), readAt: z.string() }),
      excludesShared: count.optional(),
    }),
    z.object({
      kind: z.literal('not attributable'),
      reason: z.literal('shared-between-entities'),
    }),
  ])
  .transform((paid): z.input<typeof usdmShape> =>
    paid.kind === 'amount'
      ? {
          currency: paid.currency,
          amount: paid.amount,
          source: paid.source.kind,
          readAt: paid.source.readAt.slice(0, 10),
          leavesOutAgreements: paid.excludesShared,
        }
      : { currency: 'USDM', unknown: unknownReasons[paid.reason] },
  );

const listResponse = z.object({
  data: z.array(
    z.object({
      slug: z.string(),
      name: z.string(),
      kind: kindSchema,
      governanceActionsCount: count,
      offChainProposalsCount: count,
      awarded: figure,
      awardedTotals: awardedTotals.optional(),
      paidInUsdm: usdmPayments.optional(),
    }),
  ),
  totalItems: count,
  itemsPerPage: z.literal(API_PAGE_SIZE),
  readAt: text,
});

const sorts = {
  awarded: 'awarded',
  name: 'name',
  budget_proposals: 'proposals',
} as const;

export const listEntities = defineTool({
  name: 'list_entities',
  description:
    'Lists the organisations, companies, projects and people that asked for Cardano treasury funds, six per page, with what all programs awarded each, Project Catalyst included, and how many governance actions and budget proposals they have. The most ada comes first. Use get_entity for what the funds were for. An entity has its page at /cardano-treasury-funded-entities/{entity}, after the language in the address.',
  annotations,
  input: z.object({
    query: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .optional()
      .describe('Part of a name.'),
    kind: kindSchema.optional(),
    sort: z
      .enum(['awarded', 'name', 'budget_proposals'])
      .default('awarded')
      .describe(
        'Most ada over all programs first, A to Z, or most proposals first.',
      ),
    page: pageInput,
  }),
  output: z.object({
    url: pageUrlSchema,
    ...pageShape,
    readAt: z
      .string()
      .nullable()
      .describe('Date of the oldest public record used.'),
    entities: z.array(
      z.object({
        entity: z.string().describe('As get_entity takes it.'),
        name: z.string(),
        kind: kindSchema,
        governanceActions: count,
        budgetProposals: count,
        awarded: figureShape
          .omit({ milestones: true, readAt: true })
          .optional()
          .describe(
            'Without allPrograms: all treasury funds and grants. on_group_page: see get_funding_group.',
          ),
        allPrograms: allProgramsShape
          .optional()
          .describe(
            'Awarded by the treasury, other programs and Project Catalyst together, per currency.',
          ),
        incomplete: z
          .boolean()
          .optional()
          .describe('Some awards are not counted.'),
        paidUsdm: z
          .string()
          .optional()
          .describe(
            'Without allPrograms: paid under agreements in USDM, a US dollar token. In no ada amount. See get_entity.',
          ),
      }),
    ),
  }),
  read: ({ query, kind, sort, page }, api) =>
    api.get([LIST], listResponse, {
      q: query,
      kind,
      sort: sorts[sort],
      page: Math.ceil(page / PAGES_PER_READ),
    }),
  project({ data, totalItems, readAt }, { input, pageUrl }) {
    const { query, kind, sort, page } = input;
    const start = ((page - 1) % PAGES_PER_READ) * PAGE_SIZE;
    const rows = data.slice(start, start + PAGE_SIZE);
    const sitePage = Math.ceil(page / PAGES_PER_READ);
    // The page leaves out what is the default there too.
    const filters = new URLSearchParams({
      ...(query && { q: query }),
      ...(kind && { kind }),
      ...(sort !== 'awarded' && { sort: sorts[sort] }),
      ...(sitePage > 1 && { page: String(sitePage) }),
    });
    const result = (nameLimit: number) => ({
      url: `${pageUrl(PAGES)}${filters.size ? `?${filters}` : ''}`,
      total: totalItems,
      page,
      pages: Math.ceil(totalItems / PAGE_SIZE),
      readAt: readAt ?? null,
      entities: rows.map((row) => ({
        entity: row.slug,
        name: oneLine(row.name, nameLimit),
        kind: row.kind,
        governanceActions: row.governanceActionsCount,
        budgetProposals: row.offChainProposalsCount,
        // One headline figure, as on the entity's card: six rows have no room for more.
        ...(row.awardedTotals?.allPrograms
          ? { allPrograms: row.awardedTotals.allPrograms }
          : { awarded: row.awarded, paidUsdm: row.paidInUsdm?.amount }),
        incomplete: row.awardedTotals?.incomplete,
      })),
    });
    // Names share the room that is left, so a full page always fits.
    const room = Math.floor(roomIn(result(0)) / Math.max(rows.length, 1));
    return result(Math.min(room, 60));
  },
});

const sectionSizes = {
  governance_actions: 4,
  budget_proposals: 4,
  catalyst_proposals: 5,
  record: 8,
} as const;
type Section = 'overview' | keyof typeof sectionSizes;

const value = <Value extends z.ZodType>(schema: Value) =>
  z.object({ value: schema });

const profileResponse = z.object({
  slug: z.string(),
  identity: z.object({
    name: value(z.string()),
    kind: value(kindSchema),
    description: value(z.string()).nullable(),
    links: z.array(z.object({ kind: z.string(), value: z.string() })),
  }),
  governanceActions: z.object({ totalItems: count }),
  // An entity that is also a group has neither: they are on the group's page.
  proposals: z.object({ totalItems: count }).optional(),
  funds: z
    .object({
      awarded: figure,
      distributed: figure,
      returned: figure,
      sharedProjects: z.array(z.unknown()).optional(),
      paidInUsdm: usdmPayments.optional(),
      onlyUsdm: z.literal(true).optional(),
    })
    .transform(
      ({ sharedProjects, distributed, paidInUsdm, onlyUsdm, ...funds }) => ({
        ...(!onlyUsdm && {
          ...funds,
          distributed: {
            ...distributed,
            leavesOutProjects: sharedProjects?.length || undefined,
          },
        }),
        paidInUsdm,
      }),
    )
    .optional(),
  alsoOn1694: z.object({
    groups: z.array(z.object({ slug: z.string() })),
    dreps: z.array(z.object({ id: z.string() })),
  }),
  catalystGroup: text,
  /** Older API builds send only the group. */
  hasCatalystProposals: z.boolean().optional(),
  readAt: z.string(),
  stale: z.boolean(),
});
type Profile = z.output<typeof profileResponse>;
const movedResponse = z.object({
  slug: z.string(),
  redirected: z.literal(true),
});

/** An entity's profile; the old address of a merged entity gives the current one. */
async function readProfile(slug: string, api: PublicFetcher): Promise<Profile> {
  const found = await api.get(
    [LIST, slug],
    z.union([movedResponse, profileResponse]),
  );
  return 'redirected' in found
    ? api.get([LIST, found.slug], profileResponse)
    : found;
}

const pageOf = <Row extends z.ZodType>(row: Row) =>
  z.object({ data: z.array(row), totalItems: count });

const actionsResponse = pageOf(
  z.object({
    id: z.string(),
    title: text,
    type: text,
    status: text,
    role: z.enum(['recipient', 'administrator']),
    shared: z.boolean(),
  }),
);
const proposalsResponse = pageOf(
  z.object({
    id: z.string(),
    title: z.string(),
    group: z.object({ slug: z.string() }),
    cycle: z.object({ slug: z.string() }),
    status: z.object({ label: z.string() }),
  }),
);
const recordResponse = pageOf(
  z.object({
    recordedAt: z.string(),
    author: z.string(),
    change: text,
    key: text,
    params: z
      .object({
        new: text,
        title: text,
        drepId: text,
        entry: text,
      })
      .optional(),
  }),
);

/**
 * The changes an agent may hear about. The record also has entries about
 * claims, managers, wallets and reviews, which no tool shows; a new sort of
 * entry stays out until it is added here.
 */
const publicChanges: ReadonlySet<string> = new Set([
  'Built from the public record',
  'Name changed',
  'Description changed',
  'Logo changed',
  'Website changed',
  'X changed',
  'GitHub changed',
  'Cardano Forum changed',
  'Governance action tied',
  'Governance action tie removed',
  'Proposal tied',
  'Proposal tie removed',
]);
const publicChangeKeys: Readonly<Record<string, string>> = {
  name_changed: 'Name changed',
  logo_added: 'Logo added',
  logo_changed: 'Logo changed',
  website_changed: 'Website changed',
  action_tied: 'Governance action tied',
  action_untied: 'Governance action tie removed',
  drep_linked: 'DRep linked',
  drep_unlinked: 'DRep link removed',
  work_added: 'Work added',
  work_linked: 'Work linked to an award',
  work_unlinked: 'Link between work and an award removed',
  merged: 'Another entry merged into this one',
};
const changeOf = ({
  key,
  change,
}: z.output<typeof recordResponse>['data'][number]) => {
  if (key) return publicChangeKeys[key];
  return change && publicChanges.has(change) ? change : undefined;
};

const currency = z.enum(['ADA', 'USD', 'USDM']);
const catalystStatus = z.enum([
  'funded',
  'not_approved',
  'over_budget',
  'pending',
  'withdrawn',
  'canceled',
  'leftover',
  'other',
]);
const completion = z.enum([
  'completed',
  'open',
  'did-not-finish',
  'not-started',
]);
const usd = z.number().nonnegative();
const catalystResponse = z.object({
  summary: z.object({
    total: count,
    funded: count,
    completed: count,
    open: count,
    didNotFinish: count,
    funding: z.array(z.object({ currency, awarded: usd, received: usd })),
  }),
  proposals: z.array(
    z.object({
      title: z.string(),
      fund: z.string(),
      fundingStatus: catalystStatus,
      completion,
      currency,
      amount: usd,
    }),
  ),
  readAt: z.string(),
});
type Catalyst = z.output<typeof catalystResponse>;

/** An amount under the name of its currency; currencies are never added up. */
const inCurrency = <Name extends string>(
  name: Name,
  unit: z.output<typeof currency>,
  amount: number,
) =>
  ({
    [`${name}${currencySuffix[unit]}`]:
      unit === 'ADA' ? adaDecimal.parse(amount) : amount,
  }) as Partial<
    Record<`${Name}Ada`, string> & Record<`${Name}${'Usd' | 'Usdm'}`, number>
  >;

const usdm = usd.describe('In USDM, a US dollar token.');
const catalystShape = z.object({
  proposals: count,
  funded: count,
  completed: count,
  open: count,
  didNotFinish: count,
  awardedAda: adaAmountSchema.optional(),
  receivedAda: adaAmountSchema.optional(),
  awardedUsd: usd.optional(),
  receivedUsd: usd.optional(),
  awardedUsdm: usdm.optional(),
  receivedUsdm: usdm.optional(),
  readAt: z.string(),
});
const catalystFields = ({
  summary: { total, funding, ...counts },
  readAt,
}: Catalyst): z.input<typeof catalystShape> => ({
  proposals: total,
  ...counts,
  ...Object.assign(
    {},
    ...funding.map((one) => ({
      ...inCurrency('awarded', one.currency, one.awarded),
      ...inCurrency('received', one.currency, one.received),
    })),
  ),
  readAt,
});

const readCatalyst = (
  { slug, catalystGroup, hasCatalystProposals }: Profile,
  api: PublicFetcher,
): Promise<Catalyst | undefined> =>
  (hasCatalystProposals ?? catalystGroup)
    ? api.get([LIST, slug, 'catalyst-proposals'], catalystResponse)
    : Promise.resolve(undefined);

/** One page of the section that was asked for; its failure fails the call. */
async function readSection(
  profile: Profile,
  { section, page }: { section: Section; page: number },
  api: PublicFetcher,
) {
  const { slug, alsoOn1694, proposals } = profile;
  const get = <Row extends z.ZodType>(
    route: string,
    rows: Row,
    pageSize: number,
  ) => api.get([LIST, slug, route], rows, { page, pageSize });
  switch (section) {
    case 'governance_actions':
      return {
        actions: await get(
          'governance-actions',
          actionsResponse,
          sectionSizes[section],
        ),
      };
    case 'budget_proposals':
      if (!proposals)
        throw new ToolError(
          'invalid_input',
          undefined,
          oneLine(
            `This entity runs funding rounds itself. Use list_budget_proposals with group ${alsoOn1694.groups.map((group) => group.slug).join(' or ')}.`,
            400,
          ),
        );
      return {
        budget: await get(
          'proposals',
          proposalsResponse,
          sectionSizes[section],
        ),
      };
    case 'record':
      return {
        record: await get('record', recordResponse, sectionSizes[section]),
      };
    case 'catalyst_proposals':
      return { catalyst: await readCatalyst(profile, api) };
    default: {
      const found = await readOrNull(
        readCatalyst(profile, api).then((catalyst) => ({ catalyst })),
      );
      return found ?? { catalystFailed: true };
    }
  }
}

export const getEntity = defineTool({
  name: 'get_entity',
  description:
    'Describes one organisation, company, project or person that asked for Cardano treasury funds: the ada awarded, paid out and returned, what agreements paid it in USDM, and its Project Catalyst funding, which is separate from the treasury. Name a section to page through its governance actions, budget proposals, Catalyst proposals or public record, which say what the funds were for. Use search or list_entities to find it.',
  annotations,
  input: z.object({
    entity: slugInput.describe(
      'Such as cardano-foundation. The address of its page ends in it.',
    ),
    section: z
      .enum([
        'overview',
        'governance_actions',
        'budget_proposals',
        'catalyst_proposals',
        'record',
      ])
      .default('overview'),
    page: pageInput.describe('Page of the section. The overview has one.'),
  }),
  output: z.object({
    url: pageUrlSchema,
    entity: z
      .string()
      .describe('Differs from the input when that entry was merged.'),
    name: z.string(),
    kind: kindSchema.optional(),
    website: z
      .string()
      .max(MAX_WEBSITE_CHARACTERS)
      .optional()
      .describe('Absent when it has none, or a very long one.'),
    groups: z
      .array(z.string())
      .optional()
      .describe(
        'Funding groups it runs. get_funding_group has their amounts, which are then absent here.',
      ),
    drepIds: z.array(z.string()).optional().describe('DReps it runs.'),
    awarded: figureShape
      .optional()
      .describe(
        'All treasury funds and grants it was awarded. Absent, like the two below, when it was paid in USDM only.',
      ),
    distributed: figureShape.optional().describe('Paid out to it so far.'),
    returned: figureShape.optional().describe('Given back to the treasury.'),
    paidInUsdm: usdmShape
      .optional()
      .describe('Paid so far under agreements. In none of the ada amounts.'),
    governanceActionsTotal: count.optional(),
    budgetProposalsTotal: count.optional(),
    catalyst: catalystShape
      .nullish()
      .describe('Null when 1694.io knows no Project Catalyst proposals of it.'),
    readAt: z
      .string()
      .optional()
      .describe(
        'Date of the oldest source of the overview, or of the read from Project Catalyst.',
      ),
    stale: z.boolean().optional().describe('True when a source is old.'),
    description: cutTextSchema.optional(),
    total: count.optional().describe('Rows of the section on all pages.'),
    page: count.optional(),
    pages: count.optional(),
    governanceActions: z
      .array(
        z.object({
          id: z
            .string()
            .describe(
              'Its page is at /cardano-governance-actions/{id}, after the language in the address, with the # written as %23.',
            ),
          title: z.string().nullable().describe('Null when it is not known.'),
          type: z.string().nullable(),
          status: z.string().nullable(),
          role: z
            .enum(['recipient', 'administrator'])
            .describe('An administrator holds the funds for others.'),
          shared: z
            .literal(true)
            .optional()
            .describe('Another entity received it too.'),
        }),
      )
      .optional(),
    budgetProposals: z
      .array(
        z.object({
          id: z
            .string()
            .describe(
              'As get_budget_proposal takes it. Its page is at /cardano-governance-proposals/{id}, after the language in the address, with a # written as %23.',
            ),
          title: z.string(),
          group: z.string(),
          round: z.string(),
          step: z.string().describe('The step of the round it reached.'),
        }),
      )
      .optional(),
    catalystProposals: z
      .array(
        z.object({
          title: z.string(),
          fund: z.string(),
          status: catalystStatus,
          completion,
          awardedAda: adaAmountSchema.optional(),
          awardedUsd: usd.optional(),
          awardedUsdm: usdm.optional(),
          requestedAda: adaAmountSchema
            .optional()
            .describe('Given when it was not funded.'),
          requestedUsd: usd.optional(),
          requestedUsdm: usdm.optional(),
        }),
      )
      .optional(),
    record: z
      .array(
        z.object({
          date: z.string(),
          change: z.string(),
          detail: z.string().optional(),
          by: z.string(),
        }),
      )
      .optional()
      .describe(
        'Newest first. Some kinds of entry are left out but counted, so a page can be short.',
      ),
    unavailable: z
      .array(z.enum(['catalyst']))
      .optional()
      .describe('Parts that could not be read now. They may exist.'),
  }),
  async read({ entity, section, page }, api) {
    const profile = await readProfile(entity, api);
    const found: {
      actions?: z.output<typeof actionsResponse>;
      budget?: z.output<typeof proposalsResponse>;
      record?: z.output<typeof recordResponse>;
      catalyst?: Catalyst;
      catalystFailed?: boolean;
    } = await readSection(profile, { section, page }, api);
    return { profile, ...found };
  },
  project(
    { profile, actions, budget, record, catalyst, catalystFailed },
    { input: { section, page }, pageUrl },
  ) {
    const { slug, identity, alsoOn1694, funds } = profile;
    const head = {
      url: pageUrl(PAGES, slug, ...(section === 'record' ? ['record'] : [])),
      entity: slug,
      name: oneLine(identity.name.value, 60),
    };
    if (section === 'overview') {
      const website = identity.links.find(
        ({ kind, value }) =>
          kind === 'website' && value.length <= MAX_WEBSITE_CHARACTERS,
      );
      const groups = alsoOn1694.groups.map((group) => group.slug);
      const drepIds = alsoOn1694.dreps.map(({ id }) => id);
      const result = {
        ...head,
        kind: identity.kind.value,
        website: website?.value,
        groups: groups.length ? groups : undefined,
        drepIds: drepIds.length ? drepIds : undefined,
        ...funds,
        governanceActionsTotal: profile.governanceActions.totalItems,
        budgetProposalsTotal: profile.proposals?.totalItems,
        ...(!catalystFailed && {
          catalyst: catalyst ? catalystFields(catalyst) : null,
        }),
        readAt: profile.readAt.slice(0, 10),
        stale: profile.stale,
        unavailable: catalystFailed ? ['catalyst' as const] : undefined,
      };
      const description = identity.description?.value;
      if (!description?.trim()) return result;
      const room = roomIn({ ...result, description: { text: '', cut: false } });
      return {
        ...result,
        description: cutText(inOneLine(description), room),
      };
    }

    const size = sectionSizes[section];
    const start = (page - 1) * size;
    const total =
      (actions ?? budget ?? record)?.totalItems ??
      catalyst?.proposals.length ??
      0;
    const rows = (limit: number) => {
      if (actions)
        return {
          governanceActions: actions.data.map((row) => ({
            id: row.id,
            title: row.title?.trim() ? oneLine(row.title, limit) : null,
            type: row.type ?? null,
            status: row.status ?? null,
            role: row.role,
            shared: row.shared || undefined,
          })),
        };
      if (budget)
        return {
          budgetProposals: budget.data.map((row) => ({
            id: row.id,
            title: oneLine(row.title, limit),
            group: row.group.slug,
            round: row.cycle.slug,
            step: oneLine(row.status.label, 40),
          })),
        };
      if (record)
        return {
          record: record.data.flatMap((row) => {
            const change = changeOf(row);
            if (!change) return [];
            const { params } = row;
            const detail =
              params?.new ?? params?.title ?? params?.drepId ?? params?.entry;
            return {
              date: row.recordedAt.slice(0, 10),
              change,
              detail: detail ? oneLine(detail, limit) : undefined,
              by: oneLine(row.author, 20),
            };
          }),
        };
      return {
        ...(!catalyst && { catalyst: null }),
        catalystProposals: (catalyst?.proposals ?? [])
          .slice(start, start + size)
          .map((row) => ({
            title: oneLine(row.title, limit),
            fund: oneLine(row.fund, 20),
            status: row.fundingStatus,
            completion: row.completion,
            ...inCurrency(
              row.fundingStatus === 'funded' ? 'awarded' : 'requested',
              row.currency,
              row.amount,
            ),
          })),
      };
    };
    const result = (limit: number) => ({
      ...head,
      total,
      page,
      pages: Math.ceil(total / size),
      readAt: catalyst?.readAt.slice(0, 10),
      ...rows(limit),
    });
    // Titles share the room that is left, so a full page always fits.
    return result(Math.min(Math.floor(roomIn(result(0)) / size), 120));
  },
});
