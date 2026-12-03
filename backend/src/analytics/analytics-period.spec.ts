import { describe, expect, it } from 'vitest';
import { analyticsPeriod } from './analytics-period';

describe('analytics period', () => {
  it('defaults to 73 inclusive epochs, clamps future ends and allows queries before records exist', () => {
    expect(analyticsPeriod(undefined, undefined, 671)).toEqual({
      from: 599,
      to: 671,
    });
    expect(analyticsPeriod('1', '900', 671)).toEqual({ from: 1, to: 671 });
    expect(analyticsPeriod(undefined, '10', 671)).toEqual({ from: 0, to: 10 });
  });
  it('bounds the work of a single history request', () => {
    expect(analyticsPeriod('1', '4096', 6000)).toEqual({ from: 1, to: 4096 });
    expect(() => analyticsPeriod('0', '4096', 6000)).toThrow('4096 epochs');
  });
  it('accepts already-validated integer epochs without a string round trip', () => {
    expect(analyticsPeriod(599, 671, 700)).toEqual({ from: 599, to: 671 });
    expect(() => analyticsPeriod(1.5, 10, 100)).toThrow();
    expect(() => analyticsPeriod(-1, 10, 100)).toThrow();
  });
  it.each([
    ['abc', '100'],
    [['90', '91'], '100'],
    ['-1', '100'],
    ['1', '1e2'],
    ['101', '120'],
  ])('rejects an invalid or reversed range (%j, %j)', (from, to) => {
    expect(() => analyticsPeriod(from, to, 100)).toThrow();
  });
});
