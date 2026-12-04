import { describe, it, expect } from 'vitest';
import { proposalListRowSchema } from '../actions-proposals/proposal-list.contract';
import lists from './data/proposal-lists-2026-11-19.json';
import {
  awardAttributionSchema,
  fundingRoleSchema,
} from './directory-identity.contract';

const source = {
  url: 'https://example.org/',
  readAt: '2026-11-19',
  note: 'Source reviewed',
};
describe('directory and award contracts', () => {
  it('distinguishes confirmed, evidenced none and unresolved roles', () => {
    for (const status of ['confirmed', 'none']) {
      expect(
        fundingRoleSchema.safeParse({ status, evidence: [] }).success,
      ).toBe(false);
      expect(
        fundingRoleSchema.safeParse({ status, evidence: [source] }).success,
      ).toBe(true);
    }
    expect(
      fundingRoleSchema.safeParse({
        status: 'unresolved',
        reason: 'Review pending',
      }).success,
    ).toBe(true);
    expect(fundingRoleSchema.safeParse({ status: 'unresolved' }).success).toBe(
      false,
    );
  });
  it('keeps origin, approval process, administrator and recipient independent', () => {
    const known = (id: string) => ({ status: 'known', id, source });
    const attribution = {
      origin: known('cardano-treasury'),
      approvalProcess: known('direct-governance-action'),
      administrator: {
        status: 'not-applicable',
        reason: 'Direct award',
        source,
      },
      recipient: known('amaru'),
    };
    expect(awardAttributionSchema.parse(attribution)).toEqual(attribution);
    const row = { ...lists[0].proposalList.rows[0], attribution };
    const parsed = proposalListRowSchema.parse(row);
    expect(parsed.id).toBe(row.id);
    expect(parsed.attribution).toEqual(attribution);
    expect(
      awardAttributionSchema.safeParse({
        ...attribution,
        administrator: { status: 'known', id: 'intersect' },
      }).success,
    ).toBe(false);
  });
});
