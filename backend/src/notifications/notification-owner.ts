import { ConflictException } from '@nestjs/common';
import {
  governanceIdentitySchema,
  type GovernanceIdentity,
} from '../auth/governance-session.contract';

export const expectedNotificationOwnerSchema =
  governanceIdentitySchema.strict();

// Expected identity is a stale-screen guard, never authority to select a recipient.
export function requireExpectedNotificationOwner(
  owner: GovernanceIdentity,
  expected: GovernanceIdentity,
) {
  if (owner.role !== expected.role || owner.credential !== expected.credential)
    throw new ConflictException(
      'Governance session changed; refresh before saving',
    );
  return owner;
}
