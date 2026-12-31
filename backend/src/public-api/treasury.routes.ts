import { z } from 'zod';
import {
  defineRoute,
  epoch,
  exampleFreshness,
  lovelace,
  noInput,
  pageAnswer,
  pageQuery,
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
