import { z } from 'zod';
import {
  count,
  day,
  defineRoute,
  entityLink,
  epoch,
  exampleFreshness,
  lovelace,
  noInput,
  pageAnswer,
  pageQuery,
  recordAnswer,
  utcDate,
} from './contract';

const totals = z
  .object({
    epoch,
    startedAt: utcDate.describe('When the epoch started, in UTC.'),
    treasuryLovelace: lovelace.describe('Held by the treasury, in lovelace.'),
    reservesLovelace: lovelace.describe(
      'Ada not yet in circulation, in lovelace.',
    ),
    feesLovelace: lovelace.describe(
      'Fees collected and not yet shared out, in lovelace.',
    ),
    depositsLovelace: lovelace.describe(
      'Deposits held for registrations and governance actions, in lovelace.',
    ),
  })
  .meta({ id: 'TreasuryTotals' });

const bound = z.coerce.number().int().min(0).max(1_000_000).optional();

export const listTreasuryTotals = defineRoute({
  path: '/v1/treasury',
  operationId: 'listTreasuryTotals',
  tag: 'Treasury',
  summary: 'List treasury totals by epoch',
  description:
    'What the treasury and the other pots of the ledger held at the start of each epoch, the newest epoch first. Read from the Cardano blockchain.',
  params: noInput,
  query: z
    .object({
      ...pageQuery,
      from: bound.describe('First epoch. The first on record when left out.'),
      to: bound.describe('Last epoch. The current one when left out.'),
    })
    .refine(({ from, to }) => !(from > to), {
      path: ['from'],
      message: 'Must not be after `to`',
    }),
  output: pageAnswer(totals),
  cacheSeconds: 300,
  example: {
    params: {},
    query: { from: 560, to: 567 },
    answer: {
      data: [
        {
          epoch: 567,
          startedAt: '2025-06-22T21:44:51.000Z',
          treasuryLovelace: '1652701177062556',
          reservesLovelace: '6698238053792185',
          feesLovelace: '65522546433',
          depositsLovelace: '5286200000000',
        },
      ],
      page: { number: 1, size: 20, totalItems: 1, totalPages: 1 },
      freshness: exampleFreshness,
    },
  },
});

const earlyEntry = z
  .object({
    id: z
      .string()
      .describe(
        'Its pot, epoch and kind, such as `mir-treasury-341-transfer`.',
      ),
    epoch: epoch.describe(
      'Epoch of the transactions. The ada could be spent from the next one.',
    ),
    kind: z
      .enum(['transfer', 'round'])
      .describe(
        '`transfer`: the payments of one million ada or more from the treasury, or the reserve payments of October 2021. `round`: all other payments of the epoch together.',
      ),
    test: z
      .boolean()
      .describe('A test of the certificates. It is in no total.'),
    firstPaidAt: utcDate.describe('Time of its first transaction, in UTC.'),
    lastPaidAt: utcDate.describe('Time of its last transaction, in UTC.'),
    paidLovelace: lovelace.describe('Paid, in lovelace.'),
    payments: count.describe(
      'How many payments. Who received them is not given.',
    ),
    transactions: z
      .array(z.object({ hash: z.string(), at: utcDate }))
      .describe(
        'Oldest first. A transaction can be in two entries when it made payments of both kinds.',
      ),
    purpose: z
      .string()
      .nullable()
      .describe(
        'What it was for, in English. Null when that is not confirmed by a source that a person checked.',
      ),
    catalystFunds: z
      .array(count)
      .describe('Numbers of the Project Catalyst funds it was for.'),
    entity: entityLink
      .nullable()
      .describe('The entity on 1694.io it was for. Null when none is linked.'),
    sources: z
      .array(
        z.object({
          url: z.string(),
          supports: z.string().describe('What the source says, in English.'),
          readAt: day.describe('Day 1694.io read it.'),
        }),
      )
      .describe(
        'They can be there without a purpose, such as a report to read.',
      ),
    url: z.string().describe('Its page on 1694.io.'),
  })
  .meta({ id: 'EarlyTreasuryEntry' });

const earlyPot = (pot: string) =>
  z.object({
    paidLovelace: lovelace.describe(
      `Paid from the ${pot}, in lovelace. Never add it to the total of the other pot.`,
    ),
    payments: count.describe(
      'How many payments. One account paid in one epoch is one payment.',
    ),
    entries: z.array(earlyEntry).describe('The newest first.'),
  });

export const getTreasuryBeforeGovernance = defineRoute({
  path: '/v1/treasury/before-governance',
  operationId: 'getTreasuryBeforeGovernance',
  tag: 'Treasury',
  summary: 'Get the treasury payments from before governance',
  description:
    'What left the treasury and the reserves through Move Instantaneous Rewards (MIR) certificates, from July 2020 until the Chang upgrade of September 2024. These are not governance withdrawals: genesis keys approved them, and there was no governance vote. Treasury and reserve payments are two separate groups and must not be added together. Payments are given as totals for each epoch, without who received them. Amounts and transactions are read from the Cardano blockchain, and purposes come from sources that a person checked. Both groups are empty on a network without such payments.',
  params: noInput,
  query: noInput,
  output: recordAnswer(
    z
      .object({
        treasury: earlyPot('treasury'),
        reserves: earlyPot('reserves'),
      })
      .meta({ id: 'TreasuryBeforeGovernance' }),
  ),
  cacheSeconds: 300,
  example: {
    params: {},
    query: {},
    answer: {
      data: {
        treasury: {
          paidLovelace: '302274674814947',
          payments: 121598,
          entries: [
            {
              id: 'mir-treasury-341-transfer',
              epoch: 341,
              kind: 'transfer',
              test: false,
              firstPaidAt: '2022-05-26T13:14:28Z',
              lastPaidAt: '2022-05-26T13:14:28Z',
              paidLovelace: '28641975308642',
              payments: 1,
              transactions: [
                {
                  hash: '70b368bf7adb61d6149984d73f312eb51721145f0f0dd13e6e38ee02298c0382',
                  at: '2022-05-26T13:14:28Z',
                },
              ],
              purpose: 'Project Catalyst Fund 8',
              catalystFunds: [8],
              entity: null,
              sources: [
                {
                  url: 'https://adastat.net/transactions/70b368bf7adb61d6149984d73f312eb51721145f0f0dd13e6e38ee02298c0382',
                  supports: 'Note: "catalyst": "seed-fund8".',
                  readAt: '2026-12-31',
                },
              ],
              url: 'https://www.1694.io/cardano-governance-proposals/mir-treasury-341-transfer',
            },
          ],
        },
        reserves: {
          paidLovelace: '913000590686688',
          payments: 54829,
          entries: [],
        },
      },
      freshness: exampleFreshness,
    },
  },
});
