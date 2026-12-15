import { describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import catalogue from './data/catalogue-v2.json';
import {
  GroupDetailService,
  publishedDetailCycle,
} from './group-detail.service';

describe('group reports are independent of cycle publication', () => {
  it.each(['cardano-builder-dao', 'alphagrowth'])(
    'returns sourced reports for %s without publishing a cycle',
    async (slug) => {
      const group = catalogue.groups.find((entry) => entry.slug === slug);
      if (!group) throw new Error(`Missing catalogue group: ${slug}`);
      const query = vi
        .fn()
        .mockResolvedValueOnce([
          {
            slug,
            position: group.position,
            record: {
              ...group,
              reportedFigures: group.reportedFigures.flatMap((figure) => [
                figure,
                { ...figure, mark: 'derived' },
              ]),
            },
          },
        ])
        .mockResolvedValue([]);
      const detail = await new GroupDetailService({
        query,
      } as unknown as DataSource).read(slug, 'unpublished');

      expect(detail).toHaveProperty('reportedFigures', group.reportedFigures);
      if (slug === 'cardano-builder-dao') {
        expect(detail).toHaveProperty(
          'reportedFigures.0',
          expect.objectContaining({
            value: '11.1 M ADA across 34 proposals',
            mark: 'reported',
            url: expect.stringMatching(/^https:\/\/gov\.tools\//),
            readAt: '2026-11-19',
          }),
        );
      }
      expect(detail.process).toMatchObject({
        status: 'dates-unconfirmed',
        cycles: [],
        selectedCycle: null,
        defaultCycle: null,
      });
      expect(detail.correction).toMatchObject({ corrected: true, cycle: null });
    },
  );
});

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
