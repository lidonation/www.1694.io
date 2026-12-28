import { describe, expect, it } from 'vitest';
import {
  upstreamProposalSchema,
  type UpstreamProposal,
} from './catalyst-proposals.contract';
import { addSums, catalystAwards, sourceSummary } from './entity-awards';

const proposal = (over: Partial<UpstreamProposal> = {}) =>
  upstreamProposalSchema.parse({
    id: 'p1',
    title: 'Pallas',
    slug: 'pallas-f10',
    status: 'complete',
    funding_status: 'funded',
    amount_requested: 100000,
    amount_received: 100000,
    currency: 'ADA',
    link: null,
    fund: { title: 'Fund 10' },
    campaign: null,
    ...over,
  });
const summaryOf = (rows: UpstreamProposal[]) =>
  sourceSummary({
    source: 'project-catalyst',
    readAt: '2026-12-28',
    awards: catalystAwards(rows),
  });

describe('catalystAwards', () => {
  it('lists funded proposals only, newest fund first', () => {
    const awards = catalystAwards([
      proposal(),
      proposal({ id: 'p2', funding_status: 'over_budget' }),
      proposal({ id: 'p3', fund: { title: 'Fund 13' } }),
    ]);
    expect(awards.map(({ id }) => id)).toEqual(['p3', 'p1']);
    expect(awards[1]).toEqual({
      source: 'project-catalyst',
      id: 'p1',
      round: { label: 'Fund 10', page: null },
      title: 'Pallas',
      record: {
        kind: 'catalyst-proposal',
        id: 'p1',
        url: 'https://www.catalystexplorer.com/en/proposals/pallas-f10',
      },
      status: 'completed',
      date: null,
      amount: {
        availability: 'published',
        meaning: 'received',
        currency: 'ADA',
        value: '100000',
      },
      // Catalyst Explorer lists a team's proposal under each of its companies.
      shared: null,
    });
  });

  it('adds what was awarded only when it is not what was received', () => {
    const [award] = catalystAwards([proposal({ amount_received: 0 })]);
    expect(award).toMatchObject({
      amount: { value: '0' },
      awarded: { currency: 'ADA', value: '100000' },
    });
  });

  it('says an amount is not published, never 0', () => {
    const [award] = catalystAwards([proposal({ amount_received: null })]);
    expect(award.amount).toEqual({
      availability: 'not published',
      meaning: 'received',
    });
  });
});

describe('sourceSummary', () => {
  it('gives each currency its own totals, and awarded where it differs', () => {
    const summary = summaryOf([
      proposal(),
      proposal({ id: 'p2', amount_received: 40000.5 }),
      proposal({
        id: 'p3',
        currency: 'USD',
        amount_requested: 500,
        amount_received: 500,
      }),
      proposal({ id: 'p4', amount_received: null }),
    ]);
    expect(summary).toMatchObject({ awards: 4, notPublished: 1, shared: 0 });
    expect('totals' in summary && summary.totals).toEqual([
      { meaning: 'received', currency: 'ADA', value: '140000.5' },
      { meaning: 'received', currency: 'USD', value: '500' },
      { meaning: 'awarded', currency: 'ADA', value: '300000' },
    ]);
  });
});

it('addSums is exact', () => {
  expect(
    addSums([
      { currency: 'USDM', value: '0.1' },
      { currency: 'USDM', value: '0.2' },
    ]),
  ).toEqual([{ currency: 'USDM', value: '0.3' }]);
});
