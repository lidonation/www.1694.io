import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import record from './data/early-treasury-purposes-2026-12-31.json';
import { labelFileSchema } from './payment-labels.contract';

const [sourced] = record.entries;
const parse = (change: object, file: object = {}) =>
  labelFileSchema.safeParse({
    ...record,
    entries: [{ ...sourced, ...change }],
    ...file,
  }).success;

describe('payment label file', () => {
  it('accepts the first file', () => {
    expect(labelFileSchema.parse(record).entries).toHaveLength(22);
    expect(parse({})).toBe(true);
  });

  // A deployed database never loads this file again, so an edit would reach new databases only.
  it('has not changed since its migration: a correction is a new dated file', () => {
    const file = readFileSync(
      join(__dirname, 'data/early-treasury-purposes-2026-12-31.json'),
    );
    expect(createHash('sha256').update(file).digest('hex')).toBe(
      'dffba40f799bceb46cbdfe9fd9f58237c5309ba316ed06e391ee73c3c74a1234',
    );
  });

  it.each([
    ['a pot that does not exist', { id: 'mir-fees-241-transfer' }],
    ['a transaction as the key', { id: 'a'.repeat(64) }],
    [
      'a source that is not https',
      { sources: [{ url: 'http://a.io', supports: 'x' }] },
    ],
    [
      'a source that supports nothing',
      { sources: [{ url: 'https://a.io', supports: ' ' }] },
    ],
    ['a purpose without a source', { sources: [] }],
    ['a sourced entry without a purpose', { purpose: null }],
    ['an open entry with a purpose', { status: 'open' }],
    [
      'a fund on an entry without a purpose',
      { status: 'report-only', purpose: null },
    ],
    ['the same fund twice', { catalystFunds: [8, 8] }],
    ['a date that does not exist', { readAt: '2026-02-30' }],
    ['a review without a reviewer', { checkedAt: '2027-01-02' }],
    [
      'a review from before the sources were read',
      { checkedBy: 'Reader', checkedAt: '2026-12-30' },
    ],
    ['an amount', { amount: '1' }],
  ])('refuses %s', (_, change) => {
    expect(parse(change)).toBe(false);
  });

  it('refuses the same entry twice, and an unknown network', () => {
    expect(parse({}, { entries: [sourced, sourced] })).toBe(false);
    expect(parse({}, { network: 'testnet' })).toBe(false);
  });
});
