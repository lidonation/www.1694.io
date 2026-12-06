import { describe, expect, it } from 'vitest';
import catalogue from './data/catalogue-v2.json';
import { publishedDetailCycle } from './group-detail.service';

describe('group detail mandatory publication gate', () => {
  const cycle = catalogue.cycles[0];
  it('publishes ordered, sourced exact dates and native states without figures or mandate', () => {
    const result = publishedDetailCycle({
      ...cycle,
      steps: [...cycle.steps].reverse(),
    });
    expect(result).toMatchObject({
      startDate: '2025-04-01',
      endDate: '2025-05-05',
      state: 'closed',
      stale: false,
      pollThreshold: {
        percent: 50,
        comparison: 'gt',
        basis: 'participating DRep stake',
      },
      hasRecords: true,
    });
    expect(result?.steps).toEqual(cycle.steps);
    for (const key of [
      'mandateActionId',
      'reportedFigures',
      'snapshot',
      'proposalList',
    ])
      expect(result).not.toHaveProperty(key);
  });
  it.each([
    { startDate: null },
    { endDate: null },
    { startDate: '2025-02-29' },
    { endDate: '2025-04-31' },
    { endDate: '2025-03-31' },
    { startDate: 'infinity' },
    { evidence: [] },
    {
      evidence: [
        {
          path: 'dates',
          mark: 'unknown',
          sources: ['ix_info_2025'],
          note: 'Unresolved dates',
        },
      ],
    },
    {
      evidence: [
        {
          path: 'dates',
          mark: 'reported',
          sources: ['absent'],
          note: 'Unresolved source',
        },
      ],
    },
  ])('does not publish invalid or unsourced dates: %j', (patch) => {
    expect(publishedDetailCycle({ ...cycle, ...patch })).toBeNull();
  });
});
