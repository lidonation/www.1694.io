import { describe, expect, test } from 'vitest';
import {
  analyticsHref,
  readAnalyticsAddress,
  writeAnalyticsQuery,
} from '@/lib/analyticsAddress';
import {
  analyticsCalendar,
  epochBoundary,
  epochPresets,
} from '@/lib/analyticsEpochs';

const read = (query = '', currentEpoch = 671) =>
  readAnalyticsAddress('/analytics', new URLSearchParams(query), currentEpoch);

describe('Analytics address', () => {
  test('round-trips the selected epochs and view between route links', () => {
    const query = writeAnalyticsQuery(new URLSearchParams('network=preview'), {
      period: { from: 599, to: 671 },
      view: 'table',
    });
    const href = analyticsHref('dreps', query);
    expect(href).toBe(
      '/analytics/dreps?network=preview&from=599&to=671&view=table',
    );
    const [path, search] = href.split('?');
    expect(
      readAnalyticsAddress(path!, new URLSearchParams(search), 672),
    ).toMatchObject({
      tab: 'dreps',
      period: { from: 599, to: 671 },
      view: 'table',
    });
    expect(
      readAnalyticsAddress('/analytics/unbuilt', query, 671).tab,
    ).toBeNull();
  });

  test('does not write implicit defaults; changing view preserves the explicit period', () => {
    expect(read()).toMatchObject({
      period: null,
      view: 'chart',
      replace: false,
    });
    expect(
      writeAnalyticsQuery(new URLSearchParams('from=599&to=671&view=table'), {
        view: 'chart',
      }).toString(),
    ).toBe('from=599&to=671');
  });

  test.each([
    ['from=abc&to=671', ['from=abc']],
    ['from=671&to=670', ['from=671', 'to=670']],
    ['from=1&from=2&to=3', ['from=1', 'from=2']],
    ['to=670', ['to=670']],
    ['from=9007199254740992&to=671', ['from=9007199254740992']],
    ['from=672&to=800', ['from=672']],
  ])(
    'drops the unusable period pair from %s and reports the offending input',
    (query, droppedPeriod) => {
      const result = read(`${query}&view=table&network=preview`);
      expect(result).toMatchObject({
        period: null,
        droppedPeriod,
        droppedView: [],
        replace: true,
      });
      expect(result.query.toString()).toBe('view=table&network=preview');
    },
  );

  test('reports an unknown view independently and clamps a future end silently', () => {
    const result = read('from=599&to=999&view=pie');
    expect(result).toMatchObject({
      period: { from: 599, to: 671 },
      droppedPeriod: [],
      droppedView: ['view=pie'],
      view: 'chart',
      replace: true,
    });
    expect(result.query.toString()).toBe('from=599&to=671');
    expect(read(result.query.toString()).replace).toBe(false);
  });
});

test('presets use the configured network and include their last epoch', () => {
  expect(epochPresets(671, analyticsCalendar.mainnet)).toEqual({
    recent: { from: 642, to: 671 },
    year: { from: 599, to: 671 },
    governance: { from: 508, to: 671 },
    all: { from: 209, to: 671 },
  });
  expect(epochPresets(12, analyticsCalendar.preview).year).toEqual({
    from: 0,
    to: 12,
  });
  expect(epochPresets(671, analyticsCalendar.preview).governance.from).toBe(
    646,
  );
  expect(epochBoundary(599, analyticsCalendar.mainnet).toISOString()).toBe(
    '2025-12-05T21:44:51.000Z',
  );
  expect(epochBoundary(1, analyticsCalendar.preview).toISOString()).toBe(
    '2022-10-26T00:00:00.000Z',
  );
});
