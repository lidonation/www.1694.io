import { describe, expect, it } from 'vitest';
import type { StakeObservation } from './contract';
import { compareStake } from './parity';

const now = Date.parse('2026-12-04T08:30:00Z');
function observation(source = 'dingo'): StakeObservation {
  return {
    network: 'preview',
    source,
    version: 'test-fixture-v1',
    evidence: 'synthetic: not a live observation',
    blockHash: 'a'.repeat(64),
    slot: 130000000,
    epoch: 1500,
    semantics: 'epoch-snapshot',
    capturedAt: new Date(now).toISOString(),
    complete: true,
    members: { drep1: '9007199254740993', drep2: '0' },
  };
}
const compare = (a = observation(), b = observation('independent')) =>
  compareStake(a, b, now, 60000);

describe('offline stake parity evidence (not live acceptance)', () => {
  it('sums exact integers without rounding and accepts a known true zero', () => {
    expect(compare()).toEqual({
      status: 'verified',
      reason: 'equal supplied observations',
      totalLovelace: '9007199254740993',
    });
  });
  it('rejects equal-total distributions with different members or amounts', () => {
    const other = observation('independent');
    other.members = { drep1: '9007199254740992', drep2: '1' };
    expect(compare(undefined, other).status).toBe('unverified');
    other.members = { drep1: '9007199254740993', drep3: '0' };
    expect(compare(undefined, other).status).toBe('unverified');
  });
  it.each([
    null,
    '',
    '-1',
    '1.0',
    '01',
    '1e6',
    '9007199254740993x',
    9007199254740992,
  ])('does not coerce missing/invalid stake %s to zero', (value) => {
    const a = observation();
    a.members.drep2 = value as string | null;
    expect(compare(a).status).toBe('unverified');
    expect(compare(a).totalLovelace).toBeNull();
  });
  it.each([
    { network: 'mainnet' },
    { complete: false },
    { version: '' },
    { evidence: ' ' },
    { blockHash: '' },
    { blockHash: 'A'.repeat(64) },
    { epoch: -1 },
    { slot: Number.MAX_SAFE_INTEGER + 1 },
    { slot: 1.5 },
    { slot: '130000000' },
    { semantics: 'unknown' },
    { capturedAt: 'not-a-date' },
    { capturedAt: '2026-12-04T08:30:00' },
    { capturedAt: 'Dec 4 2026 08:30' },
  ])('rejects a malformed envelope on either side %j', (change) => {
    const bad = (source: string) =>
      ({ ...observation(source), ...change }) as unknown as StakeObservation;
    for (const [a, b] of [
      [bad('dingo'), observation('independent')],
      [observation(), bad('independent')],
      [bad('dingo'), bad('independent')],
    ])
      expect(compare(a, b)).toEqual({
        status: 'unverified',
        reason: 'invalid or incomplete evidence envelope',
        totalLovelace: null,
      });
  });
  it.each([
    [{ epoch: 1499 }, 'chain point, epoch or semantics differ'],
    [{ slot: 129999999 }, 'chain point, epoch or semantics differ'],
    [{ blockHash: 'b'.repeat(64) }, 'chain point, epoch or semantics differ'],
    [{ semantics: 'live' }, 'chain point, epoch or semantics differ'],
    [{ source: ' Dingo ' }, 'independent source required'],
    [
      { capturedAt: new Date(now - 60001).toISOString() },
      'stale or future capture',
    ],
    [
      { capturedAt: new Date(now + 1).toISOString() },
      'stale or future capture',
    ],
  ])(
    'does not verify mismatched or unattributed evidence %j',
    (change, reason) => {
      expect(
        compare(undefined, {
          ...observation('independent'),
          ...change,
        } as unknown as StakeObservation).reason,
      ).toBe(reason);
    },
  );
  it('accepts an explicit UTC offset on the capture instant', () => {
    expect(
      compare(undefined, {
        ...observation('independent'),
        capturedAt: '2026-12-04T11:29:30+03:00',
      }).status,
    ).toBe('verified');
  });
  it('requires an explicit finite nonnegative freshness budget and clock', () => {
    for (const budget of [-1, NaN, Infinity])
      expect(
        compareStake(observation(), observation('independent'), now, budget)
          .status,
      ).toBe('unverified');
    expect(
      compareStake(observation(), observation('independent'), NaN, 60000)
        .status,
    ).toBe('unverified');
  });
  it('compares both sides of an epoch boundary independently, never mixes epochs', () => {
    const before = observation();
    const after = {
      ...before,
      epoch: 1501,
      slot: before.slot + 1,
      blockHash: 'b'.repeat(64),
      members: { drep1: '42', drep2: '0' },
    };
    expect(compare(before, { ...before, source: 'independent' }).status).toBe(
      'verified',
    );
    expect(
      compare(after, { ...after, source: 'independent' }).totalLovelace,
    ).toBe('42');
    expect(compare(before, { ...after, source: 'independent' }).status).toBe(
      'unverified',
    );
  });
  it.each([
    null,
    {},
    { ...observation(), complete: 'true' },
    { ...observation(), members: [] },
    { ...observation(), members: null },
    { ...observation(), source: 12 },
  ])('rejects malformed JSON evidence %j', (value) => {
    expect(
      compareStake(value, observation('independent'), now, 60000).status,
    ).toBe('unverified');
  });
  it('does not call an empty population complete', () => {
    expect(
      compare(
        { ...observation(), members: {} },
        { ...observation('independent'), members: {} },
      ).status,
    ).toBe('unverified');
  });
});
