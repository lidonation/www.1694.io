import { z } from 'zod';
import {
  adaAmountSchema,
  cutTextSchema,
  lovelaceAsAda,
  oneLine,
  pageUrlSchema,
} from './fields';
import { pageInput, pageShape } from './paging';
import { cutTextSlot, defineTool, fillWithText } from './tool';
import { ToolError } from './tool-error';

/** As many rows as always fit, whatever their purposes say. */
const PAGE_SIZE = 5;
const PURPOSE_LIMIT = 56;

const count = z.int().nonnegative();
const pot = z.enum(['treasury', 'reserves']);
const kind = z.enum(['transfer', 'round']);

/** `wallets` is not named here, so no address reaches a result. */
const entrySource = z.object({
  id: z.string(),
  epoch: count,
  kind,
  test: z.boolean(),
  firstPaidAt: z.string(),
  lastPaidAt: z.string(),
  paid: lovelaceAsAda,
  recipients: count,
  transactions: z.array(z.object({ hash: z.string() })),
  purpose: z.string().nullable(),
  catalystFunds: z.array(count),
  entity: z.object({ slug: z.string() }).nullable(),
  sources: z.array(z.object({ url: z.string(), supports: z.string() })),
  sourcesReadOn: z.string().nullable(),
});
type Entry = z.output<typeof entrySource>;

const potSource = z.object({
  paid: lovelaceAsAda,
  payments: count,
  entries: z.array(entrySource),
});
const response = z.object({
  source: z.object({ readAt: z.string() }),
  treasury: potSource,
  reserves: potSource,
});

const totalShape = z.object({ paidAda: adaAmountSchema, payments: count });
const entryShape = {
  id: z.string(),
  epoch: count,
  kind: kind.describe(
    'Transfer: payments of a million ada or more, or the reserve payments of October 2021. Round: all others of the epoch.',
  ),
  test: z.literal(true).optional().describe('A test. It is in no total.'),
  date: z.string().describe('Of the first transaction.'),
  paidAda: adaAmountSchema,
  payments: count,
  purpose: z.string().nullable().describe('Null when it is not confirmed.'),
};

const entryFields = (entry: Entry, purposeLimit: number) => ({
  id: entry.id,
  epoch: entry.epoch,
  kind: entry.kind,
  test: entry.test || undefined,
  date: entry.firstPaidAt.slice(0, 10),
  paidAda: entry.paid,
  payments: entry.recipients,
  purpose: entry.purpose && oneLine(entry.purpose, purposeLimit),
});

/** One entry with its sources. What they say shares the room that the rest leaves. */
function oneEntry(entry: Entry) {
  const sources = entry.sources.map(({ url }) => ({
    url,
    supports: cutTextSlot(),
  }));
  const fields = {
    ...entryFields(entry, 120),
    lastDate: entry.lastPaidAt.slice(0, 10),
    transactions: entry.transactions.length,
    transaction:
      entry.transactions.length === 1 ? entry.transactions[0].hash : undefined,
    catalystFunds: entry.catalystFunds,
    entity: entry.entity?.slug,
    sourcesReadOn: entry.sourcesReadOn ?? undefined,
    sources,
  };
  const texts = entry.sources.map(({ supports }, index) => ({
    slot: sources[index].supports,
    text: supports,
  }));
  return { fields, texts };
}

export const getEarlyTreasuryPayments = defineTool({
  name: 'get_early_treasury_payments',
  description:
    'Gives the payments that left the Cardano treasury and reserves before DReps could vote (July 2020 to 2024, by MIR certificates). They are not governance withdrawals: genesis keys approved them, without a governance vote. Never add treasury and reserve payments together. Lists the entries of one pot, or gives one entry with its sources by id. Who received them is not given. For enacted withdrawals use list_governance_actions.',
  annotations: { readOnly: true, untrustedContent: true },
  input: z.object({
    pot: pot.default('treasury').describe('Which entries to list.'),
    page: pageInput,
    id: z
      .string()
      .trim()
      .regex(/^mir-(treasury|reserves)-\d{1,6}-(transfer|round)$/)
      .optional()
      .describe('One entry, such as mir-treasury-341-transfer.'),
  }),
  output: z.object({
    url: pageUrlSchema,
    updatedAt: z.string(),
    treasury: totalShape.describe('All payments from the treasury.'),
    reserves: totalShape.describe(
      'All payments from the reserves, which are not treasury money.',
    ),
    pot: pot.optional(),
    total: pageShape.total.optional(),
    page: pageShape.page.optional(),
    pages: pageShape.pages.optional(),
    entries: z
      .array(
        z.object({
          ...entryShape,
          sources: count.describe('How many. Ask for the id to read them.'),
        }),
      )
      .optional()
      .describe('Newest first.'),
    entry: z
      .object({
        ...entryShape,
        lastDate: z.string().describe('Of the last transaction.'),
        transactions: count,
        transaction: z
          .string()
          .optional()
          .describe('Its hash, when there is only one.'),
        catalystFunds: z.array(count),
        entity: z.string().optional().describe('For get_entity.'),
        sourcesReadOn: z.string().optional(),
        sources: z.array(z.object({ url: z.url(), supports: cutTextSchema })),
      })
      .optional(),
  }),
  read: (_, api) =>
    api.get(['analytics', 'treasury-before-governance'], response),
  project(raw, { input, pageUrl }) {
    const totals = {
      updatedAt: raw.source.readAt,
      treasury: {
        paidAda: raw.treasury.paid,
        payments: raw.treasury.payments,
      },
      reserves: {
        paidAda: raw.reserves.paid,
        payments: raw.reserves.payments,
      },
    };
    if (input.id) {
      const entry = [...raw.treasury.entries, ...raw.reserves.entries].find(
        ({ id }) => id === input.id,
      );
      if (!entry) throw new ToolError('not_found');
      const { fields, texts } = oneEntry(entry);
      return fillWithText(
        {
          url: pageUrl('cardano-governance-proposals', entry.id),
          ...totals,
          entry: fields,
        },
        texts,
      );
    }
    const { entries } = raw[input.pot];
    const start = (input.page - 1) * PAGE_SIZE;
    return {
      url: pageUrl('analytics', 'treasury-before-governance'),
      ...totals,
      pot: input.pot,
      total: entries.length,
      page: input.page,
      pages: Math.ceil(entries.length / PAGE_SIZE),
      entries: entries.slice(start, start + PAGE_SIZE).map((entry) => ({
        ...entryFields(entry, PURPOSE_LIMIT),
        sources: entry.sources.length,
      })),
    };
  },
});
