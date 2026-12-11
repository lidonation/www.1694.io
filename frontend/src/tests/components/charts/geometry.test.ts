import { expect, test } from 'vitest';
import {
  chartGeometry,
  chartNumber,
  chartRows,
  formatChartValue,
} from '@/components/charts/chartGeometry';
import type { ChartModel } from '@/components/charts/chart.types';
const model: ChartModel = {
  kind: 'bars',
  unit: 'count',
  series: [
    { key: 'a', label: 'A' },
    { key: 'b', label: 'B' },
  ],
  period: { from: 600, to: 612 },
  rows: Array.from({ length: 13 }, (_, i) => ({
    id: String(i),
    epoch: 600 + i,
    ended: '2026-01-01',
    values: { a: 100, b: 50 },
  })),
};
test('phone bars sum six epochs and use the scale of stacked totals drawn', () => {
  const g = chartGeometry(model, 375);
  expect(g.bars.map((b) => b.values)).toEqual([
    [600, 300],
    [600, 300],
    [100, 50],
  ]);
  expect(g.max).toBeGreaterThanOrEqual(900);
  expect(g.min).toBe(0);
  expect(g.ticks.length).toBeGreaterThanOrEqual(3);
  expect(g.ticks.length).toBeLessThanOrEqual(5);
  expect(g.epochTicks).toEqual([600, 606, 612]);
  for (const b of g.bars)
    expect(
      g.y(b.values.reduce((a, b) => a + (b ?? 0), 0)),
    ).toBeGreaterThanOrEqual(g.top);
});
test('wide bars are per epoch; bands and bars use zero, a single line can omit zero', () => {
  expect(chartGeometry(model, 1280).bars).toHaveLength(13);
  expect(chartGeometry({ ...model, kind: 'bands' }, 375).min).toBe(0);
  const g = chartGeometry(
    { ...model, kind: 'line', series: [model.series[0]] },
    768,
  );
  expect(g.min).toBeGreaterThan(0);
  expect(g.max).toBeGreaterThan(g.min);
  expect(g.epochTicks[0]).toBe(600);
  expect(g.epochTicks.at(-1)).toBe(612);
});
test('marks average every item, including multiple items in an epoch', () => {
  const m = {
    ...model,
    kind: 'marks' as const,
    series: [model.series[0]],
    rows: [
      ...model.rows.slice(0, 2),
      { ...model.rows[0], id: 'extra', values: { a: 400 } },
    ],
  };
  expect(chartGeometry(m, 768).average).toBe(200);
});
test('sort without mutating; filter unavailable history and keep null gaps', () => {
  const rows = [
    model.rows[2],
    model.rows[0],
    { ...model.rows[1], values: { a: null, b: 0 } },
  ];
  const m = { ...model, rows };
  expect(chartRows(m).map((r) => r.epoch)).toEqual([600, 601, 602]);
  expect(rows[0].epoch).toBe(602);
  expect(chartGeometry(m, 375).bars[0].values[0]).toBeNull();
});
test('format full decimal ada without an intermediate Number conversion', () => {
  expect(formatChartValue('9007199254740993.123456', 'ada', 'en')).toBe(
    '₳\u00a09,007,199,254,740,993.123456',
  );
  expect(formatChartValue(null, 'count', 'en')).toBe('—');
  expect(chartNumber('12.3')).toBe(12.3);
});
test('reject malformed values, too many series, duplicate ids and negative stacks', () => {
  expect(() => chartNumber('wat')).toThrow();
  expect(() =>
    chartGeometry({ ...model, series: Array(6).fill(model.series[0]) }, 375),
  ).toThrow();
  expect(() =>
    chartRows({ ...model, rows: [model.rows[0], model.rows[0]] }),
  ).toThrow();
  expect(() =>
    chartGeometry(
      { ...model, rows: [{ ...model.rows[0], values: { a: -1, b: 0 } }] },
      375,
    ),
  ).toThrow();
});

test('bounded varied ranges have three to five round scale labels and contain every drawn bar', () => {
  let seed = 480;
  for (let trial = 0; trial < 100; trial++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const value = (seed % 1000000) / 100;
    const m = {
      ...model,
      rows: model.rows.map((r, i) => ({
        ...r,
        values: { a: value + i, b: value / 10 },
      })),
    };
    for (const width of [375, 1280]) {
      const g = chartGeometry(m, width);
      expect(g.ticks.length).toBeGreaterThanOrEqual(3);
      expect(g.ticks.length).toBeLessThanOrEqual(5);
      for (const bar of g.bars)
        expect(
          g.y(bar.values.reduce<number>((a, b) => a + (b ?? 0), 0)),
        ).toBeGreaterThanOrEqual(g.top);
    }
  }
});
test('desktop half cards do not aggregate bars; viewport adaptation is explicit', () => {
  expect(chartGeometry(model, 500, false).bars).toHaveLength(13);
  expect(chartGeometry(model, 500, true).bars).toHaveLength(3);
});
test('bar positions, reading line and pointer mapping share one slot-centre scale', () => {
  for (const [width, phone] of [
    [1280, false],
    [375, true],
  ] as const) {
    const g = chartGeometry(model, width, phone);
    const slot = (g.right - g.left) / 13;
    expect(g.x(600)).toBeCloseTo(g.left + slot / 2);
    expect(g.x(612)).toBeCloseTo(g.right - slot / 2);
    expect(g.edge(600)).toBeCloseTo(g.left);
    for (const epoch of [600, 605, 612])
      expect(g.epochAt(g.x(epoch))).toBeCloseTo(epoch);
  }
  const line = chartGeometry({ ...model, kind: 'line' }, 1280);
  expect(line.x(600)).toBeCloseTo(line.left);
  expect(line.x(612)).toBeCloseTo(line.right);
  expect(line.epochAt(line.x(606))).toBeCloseTo(606);
});
